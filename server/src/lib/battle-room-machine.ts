import type { Archetype } from './validation.ts'

export type BattleOutcome = 'win' | 'loss' | 'draw'

export interface RoomPlayer {
  id: string
  name: string
  archetype: Archetype
}

export interface RoomQuestion {
  id: string
  archetype: Archetype | 'universal' | 'crossover'
  difficulty: number
  text: string
  options: string[]
  correctIndex: number
}

export interface RoomAnswer {
  optionIndex: number | null
  correct: boolean
  timeMs: number
}

export interface RoomRound {
  winnerId: string | null
  byPlayer: [RoomAnswer, RoomAnswer]
}

export interface FinalRoundEntry {
  playerCorrect: boolean
  playerTimeMs: number
  opponentCorrect: boolean
  opponentTimeMs: number
  winner: 'player' | 'opponent' | 'draw'
  questionId: string
  questionArchetype: string
}

export interface FinalPlayerResult {
  playerId: string
  opponentId: string
  opponentName: string
  opponentArchetype: Archetype
  outcome: BattleOutcome
  rounds: FinalRoundEntry[]
  playerTotalTimeMs: number
  playerRoundCount: number
  expertiseCredits: Array<{ archetype: Archetype; amount: number }>
  auraReward: number
  contactOrigin: 'battle_win' | 'battle_loss' | 'battle_draw'
}

export interface RoomFinal {
  winnerId: string | null
  outcomeByPlayer: Record<string, BattleOutcome>
  roundsForBattles: [FinalPlayerResult, FinalPlayerResult]
}

export interface RoomState {
  roomId: string
  status: 'waiting' | 'question' | 'revealing' | 'finished' | 'cancelled'
  players: [RoomPlayer, RoomPlayer] // [challenger, opponent]
  questions: [RoomQuestion[], RoomQuestion[]] // per player (3 each)
  roundIndex: number
  roundStartedAt: number | null
  deadlineAt: number | null
  answers: [RoomAnswer | null, RoomAnswer | null]
  connected: [boolean, boolean]
  rounds: RoomRound[]
  final: RoomFinal | null
  finalized: boolean
}

export const ROUND_MS = 10_000
export const REVEAL_MS = 1_500
export const START_GRACE_MS = 5_000
export const ABANDON_MS = 60_000
export const STALE_ROOM_MS = 10 * 60_000

function clampTimeMs(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0
  return Math.min(ROUND_MS, Math.round(value))
}

function playerIndex(state: RoomState, playerId: string): 0 | 1 | -1 {
  if (state.players[0].id === playerId) return 0
  if (state.players[1].id === playerId) return 1
  return -1
}

export function initRoom(
  roomId: string,
  players: [RoomPlayer, RoomPlayer],
  questions: [RoomQuestion[], RoomQuestion[]],
): RoomState {
  return {
    roomId,
    status: 'waiting',
    players,
    questions,
    roundIndex: 0,
    roundStartedAt: null,
    deadlineAt: null,
    answers: [null, null],
    connected: [false, false],
    rounds: [],
    final: null,
    finalized: false,
  }
}

export function connectPlayer(state: RoomState, playerId: string, now: number): RoomState {
  const idx = playerIndex(state, playerId)
  if (idx === -1) return state
  const next: RoomState = {
    ...state,
    connected: idx === 0 ? [true, state.connected[1]] : [state.connected[0], true],
  }
  if (next.status === 'waiting' && next.connected[0] && next.connected[1]) {
    return startRound(next, 0, now)
  }
  return next
}

export function startByGraceIfReady(state: RoomState, now: number): RoomState {
  if (state.status !== 'waiting') return state
  if (!state.connected[0] && !state.connected[1]) return state
  // At least one connected and grace elapsed: start anyway.
  return startRound(state, 0, now)
}

export function startRound(state: RoomState, roundIndex: number, now: number): RoomState {
  if (state.status === 'finished' || state.status === 'cancelled') return state
  return {
    ...state,
    status: 'question',
    roundIndex,
    roundStartedAt: now,
    deadlineAt: now + ROUND_MS,
    answers: [null, null],
  }
}

export function applyAnswer(
  state: RoomState,
  playerId: string,
  round: number,
  optionIndex: number,
  now: number,
): RoomState {
  if (state.status !== 'question') return state
  if (round !== state.roundIndex) return state
  const idx = playerIndex(state, playerId)
  if (idx === -1) return state
  if (state.answers[idx]) return state
  const question = state.questions[idx][round]
  if (!question) return state
  if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= question.options.length) return state
  const startedAt = state.roundStartedAt ?? now
  const answer: RoomAnswer = {
    optionIndex,
    correct: optionIndex === question.correctIndex,
    timeMs: clampTimeMs(now - startedAt),
  }
  const answers: [RoomAnswer | null, RoomAnswer | null] = idx === 0
    ? [answer, state.answers[1]]
    : [state.answers[0], answer]
  const next: RoomState = { ...state, answers }
  if (answers[0] && answers[1]) return closeRound(next)
  return next
}

function timeoutAnswer(): RoomAnswer {
  return { optionIndex: null, correct: false, timeMs: ROUND_MS }
}

function roundWinner(a0: RoomAnswer, a1: RoomAnswer, players: [RoomPlayer, RoomPlayer]): string | null {
  if (a0.correct && !a1.correct) return players[0].id
  if (!a0.correct && a1.correct) return players[1].id
  if (a0.correct && a1.correct) {
    if (a0.timeMs < a1.timeMs) return players[0].id
    if (a1.timeMs < a0.timeMs) return players[1].id
    return null
  }
  return null
}

export function closeRound(state: RoomState): RoomState {
  if (state.status !== 'question') return state
  const a0 = state.answers[0] ?? timeoutAnswer()
  const a1 = state.answers[1] ?? timeoutAnswer()
  const winnerId = roundWinner(a0, a1, state.players)
  const round: RoomRound = { winnerId, byPlayer: [a0, a1] }
  return {
    ...state,
    status: 'revealing',
    answers: [a0, a1],
    rounds: [...state.rounds, round],
  }
}

export function advance(state: RoomState, now: number): RoomState {
  if (state.status !== 'revealing') return state
  const nextRound = state.roundIndex + 1
  if (nextRound < 3) return startRound(state, nextRound, now)
  return finishRoom(state)
}

function outcomeFor(wins: number, losses: number): BattleOutcome {
  if (wins > losses) return 'win'
  if (losses > wins) return 'loss'
  return 'draw'
}

function auraFor(outcome: BattleOutcome): number {
  if (outcome === 'win') return 5
  if (outcome === 'draw') return 3
  return 1
}

function creditArchetype(question: RoomQuestion, player: RoomPlayer): Archetype {
  if (question.archetype === 'universal' || question.archetype === 'crossover') return player.archetype
  return question.archetype
}

function buildFinal(state: RoomState): RoomFinal {
  let p0 = 0
  let p1 = 0
  for (const round of state.rounds) {
    if (round.winnerId === state.players[0].id) p0++
    else if (round.winnerId === state.players[1].id) p1++
  }
  const o0 = outcomeFor(p0, p1)
  const o1 = outcomeFor(p1, p0)
  const winnerId = o0 === 'win' ? state.players[0].id : o1 === 'win' ? state.players[1].id : null

  const make = (idx: 0 | 1): FinalPlayerResult => {
    const opp: 0 | 1 = idx === 0 ? 1 : 0
    const player = state.players[idx]
    const opponent = state.players[opp]
    const rounds: FinalRoundEntry[] = state.rounds.map((round, roundIndex) => {
      const mine = round.byPlayer[idx]
      const theirs = round.byPlayer[opp]
      const winner = round.winnerId === player.id ? 'player' : round.winnerId === opponent.id ? 'opponent' : 'draw'
      const question = state.questions[idx][roundIndex]
      return {
        playerCorrect: mine.correct,
        playerTimeMs: mine.timeMs,
        opponentCorrect: theirs.correct,
        opponentTimeMs: theirs.timeMs,
        winner,
        questionId: question?.id ?? `round-${roundIndex + 1}`,
        questionArchetype: question?.archetype ?? player.archetype,
      }
    })
    const expertiseCredits = rounds.flatMap((round, roundIndex) => {
      if (!round.playerCorrect) return []
      const question = state.questions[idx][roundIndex]
      if (!question) return []
      return [{ archetype: creditArchetype(question, player), amount: 1 }]
    })
    const outcome = idx === 0 ? o0 : o1
    return {
      playerId: player.id,
      opponentId: opponent.id,
      opponentName: opponent.name,
      opponentArchetype: opponent.archetype,
      outcome,
      rounds,
      playerTotalTimeMs: rounds.reduce((sum, round) => sum + round.playerTimeMs, 0),
      playerRoundCount: rounds.length,
      expertiseCredits,
      auraReward: auraFor(outcome),
      contactOrigin: outcome === 'win' ? 'battle_win' : outcome === 'loss' ? 'battle_loss' : 'battle_draw',
    }
  }

  return {
    winnerId,
    outcomeByPlayer: {
      [state.players[0].id]: o0,
      [state.players[1].id]: o1,
    },
    roundsForBattles: [make(0), make(1)],
  }
}

export function finishRoom(state: RoomState): RoomState {
  if (state.status === 'finished' || state.status === 'cancelled') return state
  return {
    ...state,
    status: 'finished',
    final: buildFinal(state),
  }
}

export function cancelRoom(state: RoomState): RoomState {
  if (state.status === 'finished') return state
  return { ...state, status: 'cancelled', final: null }
}

export function disconnectPlayer(state: RoomState, playerId: string): RoomState {
  const idx = playerIndex(state, playerId)
  if (idx === -1) return state
  return {
    ...state,
    connected: idx === 0 ? [false, state.connected[1]] : [state.connected[0], false],
  }
}

export function bothDisconnected(state: RoomState): boolean {
  return !state.connected[0] && !state.connected[1]
}
