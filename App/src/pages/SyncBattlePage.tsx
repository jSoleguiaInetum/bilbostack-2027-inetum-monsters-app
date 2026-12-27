import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { useMetrics } from '../lib/MetricsProvider'
import { useSyncBattles } from '../lib/SyncBattlesProvider'
import { MonsterCard } from '../monster/MonsterCard'
import { MonsterFrame } from '../components/MonsterFrame'
import { MonsterSkeleton } from '../components/MonsterSkeleton'
import { Spinner } from '../components/Spinner'
import { generateMonster } from '../monster/generator'
import { useRepositories } from '../data/DataProvider'
import { ARCHETYPES } from '../lib/constants'
import type {
  RoomConnection,
  RoomFinalView,
  RoomQuestionView,
  RoomRoundResultView,
  RoomStateView,
} from '../data/ports'
import type { Archetype, MonsterParams } from '../monster/types'

type SyncPhase = 'waiting' | 'question' | 'result' | 'final' | 'cancelled'
type ConnectionState = 'connecting' | 'open' | 'error'

export function SyncBattlePage() {
  const { roomId = '' } = useParams<{ roomId: string }>()
  const navigate = useNavigate()
  const { user, getUserById } = useAuth()
  const { syncBattles } = useRepositories()
  const { refreshMetrics } = useMetrics()
  const { endRoom } = useSyncBattles()

  const [connection, setConnection] = useState<ConnectionState>('connecting')
  const [view, setView] = useState<RoomStateView | null>(null)
  const [phase, setPhase] = useState<SyncPhase>('waiting')
  const [question, setQuestion] = useState<RoomQuestionView | null>(null)
  const [lastQuestion, setLastQuestion] = useState<RoomQuestionView | null>(null)
  const [deadlineAt, setDeadlineAt] = useState<number | null>(null)
  const [round, setRound] = useState(0)
  const [timeLeft, setTimeLeft] = useState(0)
  const [selectedOption, setSelectedOption] = useState<number | null>(null)
  const [locked, setLocked] = useState(false)
  const [result, setResult] = useState<RoomRoundResultView | null>(null)
  const [resultFromState, setResultFromState] = useState(false)
  const [final, setFinal] = useState<RoomFinalView | null>(null)
  const [finalized, setFinalized] = useState(false)
  const [finalizeFailed, setFinalizeFailed] = useState(false)
  const [playerParams, setPlayerParams] = useState<MonsterParams | null>(null)
  const [opponentParams, setOpponentParams] = useState<MonsterParams | null>(null)

  const offsetRef = useRef(0)
  const finalRef = useRef(false)
  const refreshedRef = useRef(false)
  const nudgeSentRef = useRef(false)
  const roundRef = useRef(0)
  const phaseRef = useRef<SyncPhase>('waiting')
  const connRef = useRef<RoomConnection | null>(null)
  const fetchedOpponentRef = useRef<string | null>(null)

  const userId = user?.id ?? null

  useEffect(() => {
    if (!userId || !roomId) return

    let disposed = false
    let attempt = 0
    let retryTimer: number | undefined
    let conn: RoomConnection | undefined

    const onServerNow = (serverNow: number) => {
      offsetRef.current = serverNow - Date.now()
    }

    const handleState = (state: RoomStateView) => {
      offsetRef.current = state.serverNow - Date.now()
      setView(state)
      if (state.final) setFinal(state.final)

      if (state.status === 'waiting') {
        phaseRef.current = 'waiting'
        setPhase('waiting')
        return
      }

      if (state.status === 'question' && state.question && state.deadlineAt !== undefined) {
        roundRef.current = state.roundIndex
        setRound(state.roundIndex)
        setQuestion(state.question)
        setLastQuestion(state.question)
        setDeadlineAt(state.deadlineAt)
        setTimeLeft(Math.max(0, state.deadlineAt - (Date.now() + offsetRef.current)))
        setSelectedOption(null)
        setLocked(false)
        setResult(null)
        setResultFromState(false)
        phaseRef.current = 'question'
        setPhase('question')
        return
      }

      if (state.status === 'revealing') {
        const stateRound = state.rounds[state.roundIndex]
        if (stateRound) {
          let yourWins = 0
          let opponentWins = 0
          for (const item of state.rounds) {
            if (item.winnerId === userId) yourWins++
            else if (item.winnerId !== null) opponentWins++
          }
          roundRef.current = state.roundIndex
          setRound(state.roundIndex)
          setResult({
            round: state.roundIndex,
            your: { correct: stateRound.yourCorrect, optionIndex: null, timeMs: stateRound.yourTimeMs },
            opponent: { correct: stateRound.opponentCorrect, timeMs: stateRound.opponentTimeMs },
            winnerId: stateRound.winnerId,
            yourRoundWins: yourWins,
            opponentRoundWins: opponentWins,
            serverNow: state.serverNow,
          })
          setResultFromState(true)
          setSelectedOption(null)
          phaseRef.current = 'result'
          setPhase('result')
        } else {
          phaseRef.current = 'waiting'
          setPhase('waiting')
        }
        return
      }

      if (state.status === 'finished') {
        finalRef.current = true
        phaseRef.current = 'final'
        setPhase('final')
        setFinalized(state.finalized)
        endRoom(roomId)
        if (state.final && !state.finalized && !nudgeSentRef.current) {
          nudgeSentRef.current = true
          void syncBattles.finalize(roomId).catch(() => {})
        }
        if (state.finalized && !refreshedRef.current) {
          refreshedRef.current = true
          void refreshMetrics()
        }
        return
      }

      if (state.status === 'cancelled') {
        phaseRef.current = 'cancelled'
        setPhase('cancelled')
        endRoom(roomId)
      }
    }

    const connect = () => {
      if (disposed) return
      conn = syncBattles.connectRoom(roomId, {
        onOpen: () => setConnection('open'),
        onClose: () => {
          if (disposed || finalRef.current || phaseRef.current === 'cancelled') return
          setConnection('connecting')
          attempt += 1
          if (attempt > 3) {
            setConnection('error')
            return
          }
          retryTimer = window.setTimeout(connect, 1_000 * attempt)
        },
        onServerNow,
        onState: (state) => {
          attempt = 0
          handleState(state)
        },
        onRoundStart: (nextRound, nextQuestion, nextDeadlineAt, serverNow) => {
          attempt = 0
          offsetRef.current = serverNow - Date.now()
          roundRef.current = nextRound
          setRound(nextRound)
          setQuestion(nextQuestion)
          setLastQuestion(nextQuestion)
          setDeadlineAt(nextDeadlineAt)
          setTimeLeft(Math.max(0, nextDeadlineAt - (Date.now() + offsetRef.current)))
          setSelectedOption(null)
          setLocked(false)
          setResult(null)
          setResultFromState(false)
          phaseRef.current = 'question'
          setPhase('question')
        },
        onAnswerAck: () => {},
        onRoundResult: (nextResult) => {
          attempt = 0
          offsetRef.current = nextResult.serverNow - Date.now()
          setResult(nextResult)
          setSelectedOption(nextResult.your.optionIndex)
          setResultFromState(false)
          phaseRef.current = 'result'
          setPhase('result')
        },
        onFinal: (nextFinal, isFinalized) => {
          attempt = 0
          finalRef.current = true
          setFinal(nextFinal)
          setFinalized(isFinalized)
          phaseRef.current = 'final'
          setPhase('final')
          endRoom(roomId)
          if (!isFinalized && !nudgeSentRef.current) {
            nudgeSentRef.current = true
            void syncBattles.finalize(roomId).catch(() => {})
          }
          if (isFinalized && !refreshedRef.current) {
            refreshedRef.current = true
            void refreshMetrics()
          }
        },
        onError: (code) => {
          if (code === 'FINALIZE_FAILED') setFinalizeFailed(true)
          else if (code === 'INVALID_ANSWER') setLocked(true)
          else setConnection('error')
        },
      })
      connRef.current = conn
    }

    connect()

    return () => {
      disposed = true
      window.clearTimeout(retryTimer)
      conn?.close()
      if (connRef.current === conn) connRef.current = null
    }
  }, [roomId, syncBattles, userId, refreshMetrics, endRoom])

  useEffect(() => {
    if (!user?.email) return
    let active = true
    generateMonster(user.email).then(({ params }) => {
      if (active) setPlayerParams(params)
    }).catch(() => {
      if (active) setPlayerParams(null)
    })
    return () => {
      active = false
    }
  }, [user?.email])

  const opponentId = view?.opponent.id ?? null
  const opponentName = view?.opponent.name ?? 'el rival'
  const opponentArchetype = (view?.opponent.archetype ?? 'developer') as Archetype

  useEffect(() => {
    if (!opponentId || fetchedOpponentRef.current === opponentId) return
    fetchedOpponentRef.current = opponentId
    let active = true
    getUserById(opponentId).then((found) => {
      if (!active || !found?.email) return
      return generateMonster(found.email).then(({ params }) => {
        if (active) setOpponentParams(params)
      })
    }).catch(() => {
      if (active) setOpponentParams(null)
    })
    return () => {
      active = false
    }
  }, [opponentId, getUserById])

  useEffect(() => {
    if (phase !== 'question' || deadlineAt === null) return
    const tick = () => {
      setTimeLeft(Math.max(0, deadlineAt - (Date.now() + offsetRef.current)))
    }
    tick()
    const timer = window.setInterval(tick, 100)
    return () => window.clearInterval(timer)
  }, [phase, deadlineAt])

  if (!user) return null

  const handleAnswer = (optionIndex: number) => {
    if (phase !== 'question' || locked || selectedOption !== null || timeLeft <= 0 || !question || result) return
    setSelectedOption(optionIndex)
    setLocked(true)
    connRef.current?.sendAnswer(roundRef.current, optionIndex)
  }

  const backHome = () => navigate('/')

  if (connection === 'error') {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-4 px-6">
        <p className="text-4xl" aria-hidden="true">📡</p>
        <p className="text-white text-xs font-bold text-center">No se pudo conectar con el combate</p>
        <button type="button" onClick={backHome} className="snes-button has-ocean-color min-h-[44px]">
          Volver
        </button>
      </div>
    )
  }

  const playerArchInfo = ARCHETYPES.find(item => item.key === user.archetype)
  const opponentArchInfo = ARCHETYPES.find(item => item.key === opponentArchetype)

  const VersusHeader = ({ compact = false }: { compact?: boolean }) => {
    const size = compact ? 64 : 96
    const inner = compact ? 52 : 78
    return (
      <div className="flex items-center gap-3 w-full max-w-sm justify-center mx-auto">
        <div className="flex flex-col items-center gap-1 flex-1 min-w-0">
          <MonsterFrame borderColor="#F5F340" size={size} innerSize={inner}>
            {playerParams
              ? <MonsterCard params={playerParams} archetype={user.archetype} evolution={0} size={inner} />
              : <MonsterSkeleton size={inner} />}
          </MonsterFrame>
          <p className="text-white text-[9px] font-bold truncate max-w-full">{playerParams?.monsterName ?? user.name}</p>
          <p className="text-tech text-[8px]">{playerArchInfo?.icon}</p>
        </div>
        <p className="text-xl font-bold text-accent">VS</p>
        <div className="flex flex-col items-center gap-1 flex-1 min-w-0">
          <MonsterFrame borderColor="#E20074" size={size} innerSize={inner}>
            {opponentParams
              ? <MonsterCard params={opponentParams} archetype={opponentArchetype} evolution={0} size={inner} />
              : <MonsterSkeleton size={inner} />}
          </MonsterFrame>
          <p className="text-white text-[9px] font-bold truncate max-w-full">{opponentParams?.monsterName ?? opponentName}</p>
          <p className="text-tech text-[8px]">{opponentArchInfo?.icon}</p>
        </div>
      </div>
    )
  }

  if (phase === 'waiting') {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-6 px-6 py-6">
        <header className="page-header w-full -mx-6 px-6 py-4 mb-2">
          <h1 className="text-base font-bold text-accent text-center">⚔️ COMBATE ⚔️</h1>
        </header>
        <VersusHeader compact />
        <Spinner size={32} />
        <p className="text-tech text-[10px] text-center">Esperando a que {opponentName} se conecte…</p>
      </div>
    )
  }

  const yourWins = result
    ? result.yourRoundWins
    : (view?.rounds ?? []).filter(item => item.winnerId === user.id).length
  const opponentWins = result
    ? result.opponentRoundWins
    : (view?.rounds ?? []).filter(item => item.winnerId !== null && item.winnerId !== user.id).length

  const renderMarkers = () => (
    <div className="flex items-center justify-center gap-2 my-3">
      {[0, 1, 2].map(index => {
        let color = '#3B486E'
        if (index < yourWins) color = '#F5F340'
        else if (index < yourWins + opponentWins) color = '#E20074'
        const filled = index < yourWins + opponentWins
        return (
          <span
            key={index}
            className="w-3 h-3 rounded-full border"
            style={{
              backgroundColor: filled ? color : 'transparent',
              borderColor: color,
            }}
          />
        )
      })}
    </div>
  )

  if (phase === 'question' && question) {
    const secondsLabel = String(Math.max(0, Math.ceil(timeLeft / 1000))).padStart(2, '0')
    const disabled = locked || selectedOption !== null || timeLeft <= 0
    return (
      <div className="min-h-screen bg-background flex flex-col px-4 py-4">
        <header className="page-header w-full -mx-4 px-4 py-3 mb-4">
          <h1 className="text-base font-bold text-accent text-center">⚔️ COMBATE ⚔️</h1>
        </header>

        <VersusHeader compact />
        {renderMarkers()}

        <div className="flex flex-col items-center gap-1 mb-4">
          <p className="text-3xl font-bold text-accent">{secondsLabel}</p>
          <p className="text-tech text-[9px]">Ronda {round + 1}/3 · Tu pregunta</p>
        </div>

        <div className="w-full max-w-sm mx-auto p-3 border border-primary bg-surface mb-4" style={{ borderColor: '#4A5A8A' }}>
          <p className="text-white text-xs text-center leading-relaxed break-words">{question.text}</p>
        </div>

        <div className="flex flex-col gap-2 w-full max-w-sm mx-auto">
          {question.options.map((option, index) => (
            <button
              key={index}
              type="button"
              onClick={() => handleAnswer(index)}
              disabled={disabled}
              className="snes-blockquote p-3 cursor-pointer transition-all text-left"
            >
              <span className="text-xs text-white leading-relaxed">{option}</span>
            </button>
          ))}
        </div>
      </div>
    )
  }

  if (phase === 'result' && result) {
    const winner = result.winnerId === user.id
    const draw = result.winnerId === null
    const questionArchetype = ARCHETYPES.find(item => item.key === lastQuestion?.archetype)
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-5 px-6 py-6">
        <p className="text-tech text-xs">Ronda {result.round + 1} resultado</p>
        <p className="text-4xl" aria-hidden="true">{winner ? '🏆' : draw ? '🤝' : '💀'}</p>
        <p className="text-white font-bold text-lg">
          {winner ? '¡Ronda ganada!' : draw ? 'Empate' : 'Ronda perdida'}
        </p>
        {questionArchetype && (
          <p className="text-tech text-[9px]">{questionArchetype.icon} Pregunta de {questionArchetype.name}</p>
        )}

        {lastQuestion && (
          <div className="flex flex-col gap-2 w-full max-w-sm">
            {lastQuestion.options.map((option, index) => {
              let btnClass = 'snes-blockquote p-3 text-left'
              let mark = ''
              if (!resultFromState && selectedOption !== null && index === selectedOption) {
                if (result.your.correct) {
                  btnClass += ' answer-correct'
                  mark = ' ✓'
                } else {
                  btnClass += ' answer-wrong'
                  mark = ' ✗'
                }
              }
              return (
                <div key={index} className={btnClass}>
                  <span className="text-xs text-white leading-relaxed">{option}{mark}</span>
                </div>
              )
            })}
          </div>
        )}

        <div className="text-tech text-xs flex flex-col gap-1 items-center">
          <span>Tú: {result.your.correct ? '✓' : '✗'} ({(result.your.timeMs / 1000).toFixed(1)}s)</span>
          <span>Rival: {result.opponent.correct ? '✓' : '✗'} ({(result.opponent.timeMs / 1000).toFixed(1)}s)</span>
        </div>
        {result.your.correct && lastQuestion && questionArchetype && (
          <p className="text-accent text-[10px] font-bold">
            +1 Expertise {questionArchetype.name}
          </p>
        )}
        <p className="text-tech text-[10px]">Siguiente ronda…</p>
      </div>
    )
  }

  if (phase === 'final') {
    const own = final?.roundsForBattles.find(item => item.playerId === user.id) ?? final?.roundsForBattles[0]
    const outcome = own?.outcome ?? 'draw'
    const outcomeIcon = outcome === 'win' ? '👑' : outcome === 'loss' ? '💀' : '🤝'
    const outcomeTitle = outcome === 'win' ? '¡VICTORIA!' : outcome === 'loss' ? 'DERROTA' : 'EMPATE'
    const myCorrect = own?.rounds.filter(item => item.playerCorrect).length ?? 0
    const rivalCorrect = own?.rounds.filter(item => item.opponentCorrect).length ?? 0
    const credits = new Map<string, number>()
    for (const credit of own?.expertiseCredits ?? []) {
      credits.set(credit.archetype, (credits.get(credit.archetype) ?? 0) + credit.amount)
    }

    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-5 px-6 py-8">
        <header className="page-header w-full -mx-6 px-6 py-4">
          <h1 className="text-base font-bold text-accent text-center">⚔️ COMBATE ⚔️</h1>
        </header>
        <p className="text-5xl" aria-hidden="true">{outcomeIcon}</p>
        <p className="text-2xl font-bold" style={{ color: '#F5F340', textShadow: '3px 3px 0 #E20074' }}>
          {outcomeTitle}
        </p>

        <div className="flex gap-8">
          <div className="flex flex-col items-center gap-1">
            <span className="text-2xl font-bold text-accent">+{myCorrect}</span>
            <span className="text-tech text-[9px]">Aciertos tú</span>
          </div>
          <div className="flex flex-col items-center gap-1">
            <span className="text-2xl font-bold text-white">{rivalCorrect}</span>
            <span className="text-tech text-[9px]">Aciertos rival</span>
          </div>
          <div className="flex flex-col items-center gap-1">
            <span className="text-2xl font-bold text-secondary">+{own?.auraReward ?? 0}</span>
            <span className="text-tech text-[9px]">Aura Tech</span>
          </div>
        </div>

        {credits.size > 0 && (
          <div className="flex flex-col items-center gap-1">
            {[...credits.entries()].map(([archetype, amount]) => {
              const info = ARCHETYPES.find(item => item.key === archetype)
              return (
                <p key={archetype} className="text-accent text-[10px] font-bold">
                  +{amount} Expertise {info?.name ?? archetype}
                </p>
              )
            })}
          </div>
        )}

        {!finalized && (
          <div className="flex items-center gap-2">
            <Spinner size={16} />
            <p className="text-tech text-[10px]">Guardando resultado…</p>
          </div>
        )}
        {finalizeFailed && (
          <p className="text-secondary text-[10px] text-center" role="alert">
            No se pudo guardar el resultado; se reintentará
          </p>
        )}

        <button type="button" onClick={backHome} className="snes-button has-rose-color min-h-[44px]">
          Volver a Inicio
        </button>
      </div>
    )
  }

  if (phase === 'cancelled') {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-4 px-6">
        <p className="text-4xl" aria-hidden="true">🚫</p>
        <p className="text-white text-xs font-bold text-center">El combate se ha cancelado</p>
        <button type="button" onClick={backHome} className="snes-button has-ocean-color min-h-[44px]">
          Volver
        </button>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-6 px-6 py-6">
      <Spinner size={32} />
    </div>
  )
}
