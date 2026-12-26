import type { RoomQuestion, RoomState } from './battle-room-machine.ts'

export interface RoomQuestionView {
  id: string
  text: string
  options: string[]
  difficulty: number
  archetype: string
}

export interface RoomAnswerView {
  correct: boolean
  optionIndex: number | null
  timeMs: number
}

export interface RoundResultView {
  type: 'round_result'
  round: number
  your: RoomAnswerView
  opponent: { correct: boolean; timeMs: number }
  winnerId: string | null
  yourRoundWins: number
  opponentRoundWins: number
  serverNow: number
}

export interface StateRoundView {
  round: number
  winnerId: string | null
  yourCorrect: boolean
  yourTimeMs: number
  opponentCorrect: boolean
  opponentTimeMs: number
}

export interface StateView {
  type: 'state'
  status: RoomState['status']
  roundIndex: number
  you: { id: string; name: string }
  opponent: { id: string; name: string; archetype: string }
  rounds: StateRoundView[]
  question?: RoomQuestionView
  deadlineAt?: number
  final?: RoomState['final']
  finalized: boolean
  serverNow: number
}

export interface RoundStartView {
  type: 'round_start'
  round: number
  question: RoomQuestionView
  deadlineAt: number
  serverNow: number
}

export type ClientMessage =
  | { type: 'answer'; round: number; optionIndex: number }
  | { type: 'ping' }

export function publicQuestion(question: RoomQuestion): RoomQuestionView {
  return {
    id: question.id,
    text: question.text,
    options: question.options,
    difficulty: question.difficulty,
    archetype: question.archetype,
  }
}

function playerIndex(state: RoomState, playerId: string): 0 | 1 {
  return state.players[0].id === playerId ? 0 : 1
}

/** Estado público para un jugador (sin `correctIndex` ni respuestas del rival). */
export function stateViewFor(state: RoomState, playerId: string, serverNow: number): StateView {
  const idx = playerIndex(state, playerId)
  const me = state.players[idx]
  const opponent = state.players[idx === 0 ? 1 : 0]
  const view: StateView = {
    type: 'state',
    status: state.status,
    roundIndex: state.roundIndex,
    you: { id: me.id, name: me.name },
    opponent: { id: opponent.id, name: opponent.name, archetype: opponent.archetype },
    rounds: state.rounds.map((round, index) => ({
      round: index,
      winnerId: round.winnerId,
      yourCorrect: round.byPlayer[idx].correct,
      yourTimeMs: round.byPlayer[idx].timeMs,
      opponentCorrect: round.byPlayer[idx === 0 ? 1 : 0].correct,
      opponentTimeMs: round.byPlayer[idx === 0 ? 1 : 0].timeMs,
    })),
    finalized: state.finalized,
    serverNow,
  }
  if (state.status === 'question') {
    const question = state.questions[idx][state.roundIndex]
    if (question) view.question = publicQuestion(question)
    if (state.deadlineAt !== null) view.deadlineAt = state.deadlineAt
  }
  if (state.final) view.final = state.final
  return view
}

export function roundStartViewFor(state: RoomState, playerId: string, serverNow: number): RoundStartView | null {
  if (state.status !== 'question' || state.deadlineAt === null) return null
  const idx = playerIndex(state, playerId)
  const question = state.questions[idx][state.roundIndex]
  if (!question) return null
  return {
    type: 'round_start',
    round: state.roundIndex,
    question: publicQuestion(question),
    deadlineAt: state.deadlineAt,
    serverNow,
  }
}

export function roundResultViewFor(
  state: RoomState,
  playerId: string,
  roundIndex: number,
  serverNow: number,
): RoundResultView | null {
  const round = state.rounds[roundIndex]
  if (!round) return null
  const idx = playerIndex(state, playerId)
  const mine = round.byPlayer[idx]
  const theirs = round.byPlayer[idx === 0 ? 1 : 0]
  let yourRoundWins = 0
  let opponentRoundWins = 0
  for (const r of state.rounds) {
    if (r.winnerId === playerId) yourRoundWins++
    else if (r.winnerId !== null) opponentRoundWins++
  }
  return {
    type: 'round_result',
    round: roundIndex,
    your: { correct: mine.correct, optionIndex: mine.optionIndex, timeMs: mine.timeMs },
    opponent: { correct: theirs.correct, timeMs: theirs.timeMs },
    winnerId: round.winnerId,
    yourRoundWins,
    opponentRoundWins,
    serverNow,
  }
}

export function parseClientMessage(message: string | ArrayBuffer): ClientMessage | null {
  let raw: string
  if (typeof message === 'string') raw = message
  else raw = new TextDecoder().decode(message)
  if (raw === 'ping') return { type: 'ping' }
  try {
    const data: unknown = JSON.parse(raw)
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null
    const record = data as Record<string, unknown>
    if (record.type === 'ping') return { type: 'ping' }
    if (
      record.type === 'answer' &&
      Number.isInteger(record.round) &&
      Number.isInteger(record.optionIndex) &&
      (record.round as number) >= 0 &&
      (record.optionIndex as number) >= 0
    ) {
      return { type: 'answer', round: record.round as number, optionIndex: record.optionIndex as number }
    }
    return null
  } catch {
    return null
  }
}
