import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { useMetrics } from '../lib/MetricsProvider'
import { MonsterCard } from '../monster/MonsterCard'
import { MonsterFrame } from '../components/MonsterFrame'
import { RarityBadge } from '../monster/RarityBadge'
import { generateMonster } from '../monster/generator'
import { questionCreditArchetype, selectBattleQuestions } from '../lib/questions'
import { resolveRound, resolveBattle, simulateOpponentAnswer } from '../lib/battle'
import { REWARDS } from '../lib/metrics'
import { useRepositories } from '../data/DataProvider'
import { ARCHETYPES } from '../lib/constants'
import type { MonsterParams, Archetype } from '../monster/types'
import type { RoundResult } from '../lib/battle'
import type { Question } from '../lib/questions'

type Phase = 'intro' | 'question' | 'round-result' | 'final'

const QUESTION_TIME_LIMIT = 10000

export function BattlePage() {
  const { id: opponentId } = useParams<{ id: string }>()
  const location = useLocation()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { addMetricsReward } = useMetrics()
  const { battles, contacts } = useRepositories()

  const opponentData = (location.state as { name?: string; email?: string; archetype?: string }) ?? {}
  const opponentName = opponentData.name ?? 'Oponente'
  const opponentArchetype = (opponentData.archetype ?? 'developer') as Archetype

  const [phase, setPhase] = useState<Phase>('intro')
  const [playerParams, setPlayerParams] = useState<MonsterParams | null>(null)
  const [opponentParams, setOpponentParams] = useState<MonsterParams | null>(null)
  const [currentRound, setCurrentRound] = useState(0)
  const [rounds, setRounds] = useState<RoundResult[]>([])
  const [playerQuestions, setPlayerQuestions] = useState<Question[]>([])
  const [timeLeft, setTimeLeft] = useState(QUESTION_TIME_LIMIT)
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null)
  const [alreadyFought, setAlreadyFought] = useState(false)
  const [checkingHistory, setCheckingHistory] = useState(true)
  const [addedContact, setAddedContact] = useState(false)

  const startTimeRef = useRef(0)
  const timerRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined)

  useEffect(() => {
    if (!user || !opponentId) return

    let active = true
    setCheckingHistory(true)
    battles.hasFought(user.id, opponentId).then((fought) => {
      if (!active) return
      setCheckingHistory(false)
      if (fought) {
        setAlreadyFought(true)
        return
      }

      generateMonster(user.email).then(({ params }) => {
        if (active) setPlayerParams(params)
      })
      if (opponentData.email) {
        generateMonster(opponentData.email).then(({ params }) => {
          if (active) setOpponentParams(params)
        })
      }
      const { playerQuestions: pq } = selectBattleQuestions(user.archetype, opponentArchetype)
      setPlayerQuestions(pq)
    }).catch(() => {
      if (active) setCheckingHistory(false)
    })

    return () => {
      active = false
    }
  }, [user, opponentId, battles]) // eslint-disable-line react-hooks/exhaustive-deps

  const startRound = useCallback(() => {
    setPhase('question')
    setSelectedAnswer(null)
    setTimeLeft(QUESTION_TIME_LIMIT)
    startTimeRef.current = Date.now()
    timerRef.current = setInterval(() => {
      const elapsed = Date.now() - startTimeRef.current
      const remaining = Math.max(0, QUESTION_TIME_LIMIT - elapsed)
      setTimeLeft(remaining)
      if (remaining <= 0) {
        clearInterval(timerRef.current)
        submitAnswer(-1)
      }
    }, 100)
  }, [currentRound, playerQuestions]) // eslint-disable-line react-hooks/exhaustive-deps

  function submitAnswer(answerIndex: number) {
    if (timerRef.current) clearInterval(timerRef.current)

    const question = playerQuestions[currentRound]
    if (!question) return

    const playerTimeMs = Date.now() - startTimeRef.current
    const playerCorrect = answerIndex === question.correctIndex
    const opponent = simulateOpponentAnswer(question.difficulty)

    const roundResult: RoundResult = {
      ...resolveRound(playerCorrect, playerTimeMs, opponent.correct, opponent.timeMs),
      questionId: question.id,
      questionArchetype: question.archetype,
    }
    const newRounds = [...rounds, roundResult]
    setRounds(newRounds)
    setSelectedAnswer(answerIndex)

    // P1: cada acierto suma +1 al expertise del arquetipo de la pregunta;
    // el fallo no suma ni resta y no genera entrada de historial.
    if (playerCorrect) {
      const creditArchetype = questionCreditArchetype(question, user?.archetype ?? 'multiclass')
      void addMetricsReward('question_correct', undefined, creditArchetype)
    }

    setTimeout(() => {
      if (currentRound < 2) {
        setCurrentRound(currentRound + 1)
        setPhase('round-result')
      } else {
        finishBattle(newRounds)
      }
    }, 1500)
  }

  async function finishBattle(allRounds: RoundResult[]) {
    if (!user || !opponentId) return
    const outcome = resolveBattle(allRounds)

    await battles.save(user.id, {
      id: crypto.randomUUID(),
      opponentId,
      opponentName,
      opponentArchetype,
      rounds: allRounds,
      outcome,
      timestamp: new Date().toISOString(),
    })

    const alreadyContact = await contacts.isContact(user.id, opponentId)
    if (!alreadyContact && opponentData.email) {
      const origin = outcome === 'win'
        ? 'battle_win'
        : outcome === 'loss'
          ? 'battle_loss'
          : 'battle_draw'
      await contacts.add(user.id, {
        userId: opponentId,
        name: opponentName,
        email: opponentData.email,
        archetype: opponentArchetype,
        origin,
      })
      setAddedContact(true)
    }

    if (outcome === 'win') await addMetricsReward('battle_win')
    else if (outcome === 'loss') await addMetricsReward('battle_loss')
    else await addMetricsReward('battle_draw')

    setPhase('final')
  }

  if (!user || !opponentId) return null
  const currentUser = user

  if (checkingHistory) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="border-4 border-surface border-t-secondary rounded-full animate-spin w-10 h-10" />
      </div>
    )
  }

  if (alreadyFought) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-4 px-6">
        <p className="text-4xl">⚔️</p>
        <p className="text-white font-bold text-center">Ya has combatido contra {opponentName}</p>
        <p className="text-tech text-sm text-center">Solo puedes combatir una vez contra cada jugador</p>
        <button onClick={() => navigate('/')} className="snes-button has-ocean-color mt-4">Volver</button>
      </div>
    )
  }

  const playerArchInfo = ARCHETYPES.find(a => a.key === user.archetype)
  const opponentArchInfo = ARCHETYPES.find(a => a.key === opponentArchetype)

  function VersusHeader({ compact = false }: { compact?: boolean }) {
    const size = compact ? 64 : 96
    const inner = compact ? 52 : 78
    return (
      <div className="flex items-center gap-3 w-full max-w-sm justify-center mx-auto">
        <div className="flex flex-col items-center gap-1 flex-1 min-w-0">
          <MonsterFrame borderColor="#F5F340" size={size} innerSize={inner}>
            {playerParams && <MonsterCard params={playerParams} archetype={currentUser.archetype} evolution={0} size={inner} />}
          </MonsterFrame>
          <p className="text-white text-[9px] font-bold truncate max-w-full">{playerParams?.monsterName ?? currentUser.name}</p>
          <p className="text-tech text-[8px]">{playerArchInfo?.icon}</p>
        </div>
        <p className="text-xl font-bold text-accent">VS</p>
        <div className="flex flex-col items-center gap-1 flex-1 min-w-0">
          <MonsterFrame borderColor="#E20074" size={size} innerSize={inner}>
            {opponentParams && <MonsterCard params={opponentParams} archetype={opponentArchetype} evolution={0} size={inner} />}
          </MonsterFrame>
          <p className="text-white text-[9px] font-bold truncate max-w-full">{opponentParams?.monsterName ?? opponentName}</p>
          <p className="text-tech text-[8px]">{opponentArchInfo?.icon}</p>
        </div>
      </div>
    )
  }

  if (phase === 'intro') {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-6 px-6">
        <header className="page-header w-full -mx-6 px-6 py-4 mb-2">
          <h1 className="text-lg font-bold text-accent text-center">⚔️ COMBATE ⚔️</h1>
        </header>
        <VersusHeader />
        <div className="flex flex-col items-center gap-1">
          {playerParams && <RarityBadge rarity={playerParams.rarity} />}
        </div>
        <p className="text-tech text-xs text-center">
          3 preguntas: 2 de tu arquetipo + 1 de otro · 10s por pregunta
        </p>
        <button onClick={startRound} className="snes-button has-rose-color mt-2">Empezar</button>
      </div>
    )
  }

  if (phase === 'question') {
    const question = playerQuestions[currentRound]
    if (!question) return null
    const seconds = Math.ceil(timeLeft / 1000)
    const secondsLabel = String(Math.max(0, seconds)).padStart(2, '0')

    return (
      <div className="min-h-screen bg-background flex flex-col px-4 py-4">
        <header className="page-header w-full -mx-4 px-4 py-3 mb-4">
          <h1 className="text-base font-bold text-accent text-center">⚔️ COMBATE ⚔️</h1>
        </header>

        <VersusHeader compact />

        <div className="flex items-center justify-center gap-2 my-3">
          {[0, 1, 2].map(index => {
            const round = rounds[index]
            const isPast = round !== undefined
            const color = isPast
              ? round!.winner === 'player' ? '#F5F340' : '#E20074'
              : '#3B486E'
            return (
              <span
                key={index}
                className="w-3 h-3 rounded-full border"
                style={{
                  backgroundColor: isPast ? color : 'transparent',
                  borderColor: color,
                }}
              />
            )
          })}
        </div>

        <div className="flex flex-col items-center gap-1 mb-4">
          <p className="text-3xl font-bold text-accent">{secondsLabel}</p>
          <p className="text-tech text-[9px]">Ronda {currentRound + 1} · Tu pregunta</p>
        </div>

        <div className="w-full max-w-sm mx-auto p-3 border border-primary bg-surface mb-4" style={{ borderColor: '#4A5A8A' }}>
          <p className="text-white text-xs text-center leading-relaxed break-words">{question.text}</p>
        </div>

        <div className="flex flex-col gap-2 w-full max-w-sm mx-auto">
          {question.options.map((opt, i) => {
            let btnClass = 'snes-blockquote p-3 cursor-pointer transition-all text-left'
            let mark = ''
            if (selectedAnswer !== null) {
              if (i === question.correctIndex) {
                btnClass += ' answer-correct'
                mark = ' ✓'
              } else if (i === selectedAnswer) {
                btnClass += ' answer-wrong'
                mark = ' ✗'
              }
            }
            return (
              <button
                key={i}
                onClick={() => { if (selectedAnswer === null) { setSelectedAnswer(i); submitAnswer(i) } }}
                disabled={selectedAnswer !== null}
                className={btnClass}
              >
                <span className="text-xs text-white leading-relaxed">{opt}{mark}</span>
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  if (phase === 'round-result') {
    const lastRound = rounds[rounds.length - 1]
    const questionArchetype = ARCHETYPES.find(item => item.key === lastRound.questionArchetype)
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-6 px-6">
        <p className="text-tech text-xs">Ronda {currentRound} resultado</p>
        <p className="text-4xl">
          {lastRound.winner === 'player' ? '🏆' : lastRound.winner === 'opponent' ? '💀' : '🤝'}
        </p>
        <p className="text-white font-bold text-lg">
          {lastRound.winner === 'player' ? '¡Ronda ganada!' : lastRound.winner === 'opponent' ? 'Ronda perdida' : 'Empate'}
        </p>
        {questionArchetype && (
          <p className="text-tech text-[9px]">
            {questionArchetype.icon} Pregunta de {questionArchetype.name}
          </p>
        )}
        <div className="text-tech text-xs flex flex-col gap-1 items-center">
          <span>Tú: {lastRound.playerCorrect ? '✓' : '✗'} ({(lastRound.playerTimeMs / 1000).toFixed(1)}s)</span>
          <span>Rival: {lastRound.opponentCorrect ? '✓' : '✗'} ({(lastRound.opponentTimeMs / 1000).toFixed(1)}s)</span>
        </div>
        {lastRound.playerCorrect && questionArchetype && (
          <p className="text-accent text-[10px] font-bold">
            +1 Expertise {questionArchetype.name}
          </p>
        )}
        <button onClick={startRound} className="snes-button has-ocean-color mt-4">Siguiente ronda</button>
      </div>
    )
  }

  // phase === 'final'
  const outcome = resolveBattle(rounds)
  const reward = REWARDS[outcome === 'win' ? 'battle_win' : outcome === 'loss' ? 'battle_loss' : 'battle_draw']
  const correctAnswers = rounds.filter(round => round.playerCorrect).length
  const outcomeIcon = outcome === 'win' ? '👑' : outcome === 'loss' ? '💀' : '🤝'
  const outcomeTitle = outcome === 'win' ? '¡VICTORIA!' : outcome === 'loss' ? 'DERROTA' : 'EMPATE'

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-6 px-6 relative">
      <header className="page-header w-full -mx-6 px-6 py-4 mb-2">
        <h1 className="text-lg font-bold text-accent text-center">⚔️ COMBATE ⚔️</h1>
      </header>

      <VersusHeader compact />

      <div className="absolute inset-0 bg-black/80 z-10 flex flex-col items-center justify-center gap-6 px-6">
        <p className="text-6xl">{outcomeIcon}</p>
        <p className="text-2xl font-bold" style={{ color: '#F5F340', textShadow: '3px 3px 0 #E20074' }}>
          {outcomeTitle}
        </p>

        <div className="flex gap-8">
          <div className="flex flex-col items-center gap-1">
            <span className="text-2xl font-bold text-accent">+{correctAnswers}</span>
            <span className="text-tech text-[9px]">Expertise</span>
          </div>
          <div className="flex flex-col items-center gap-1">
            <span className="text-2xl font-bold text-secondary">+{reward.auraTech}</span>
            <span className="text-tech text-[9px]">Aura Tech</span>
          </div>
        </div>

        {addedContact && (
          <p className="text-tech text-[10px] text-center">
            💛 <span className="text-white">{opponentName}</span> se ha añadido como contacto.
          </p>
        )}

        <button onClick={() => navigate('/')} className="snes-button has-rose-color">
          Volver a Inicio
        </button>
      </div>
    </div>
  )
}
