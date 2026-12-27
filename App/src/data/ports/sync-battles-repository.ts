import type { Archetype } from '../../monster/types'

export interface ChallengeInfo {
  roomId: string
  from: { id: string; name: string; archetype: Archetype }
  expiresAt: string
}

export type ChallengeResolvedReason = 'accepted' | 'declined' | 'cancelled' | 'expired' | 'finished'

export type ChallengeStatus = 'pending' | 'active' | 'finished' | 'declined' | 'expired' | 'cancelled'

export interface ChallengeResult {
  roomId: string
  status: 'pending' | 'active'
  expiresAt?: string
}

export interface ChallengeState {
  roomId: string
  status: ChallengeStatus
  challengerId: string
  opponentId: string
  expiresAt: string
}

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

export interface RoomRoundResultView {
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

export interface RoomFinalPlayerResultView {
  playerId: string
  opponentId: string
  opponentName: string
  opponentArchetype: Archetype
  outcome: 'win' | 'loss' | 'draw'
  rounds: Array<{
    playerCorrect: boolean
    playerTimeMs: number
    opponentCorrect: boolean
    opponentTimeMs: number
    winner: 'player' | 'opponent' | 'draw'
    questionId: string
    questionArchetype: string
  }>
  playerTotalTimeMs: number
  playerRoundCount: number
  expertiseCredits: Array<{ archetype: Archetype; amount: number }>
  auraReward: number
  contactOrigin: 'battle_win' | 'battle_loss' | 'battle_draw'
}

export interface RoomFinalView {
  winnerId: string | null
  outcomeByPlayer: Record<string, 'win' | 'loss' | 'draw'>
  roundsForBattles: RoomFinalPlayerResultView[]
}

export interface RoomStateView {
  status: 'waiting' | 'question' | 'revealing' | 'finished' | 'cancelled'
  roundIndex: number
  you: { id: string; name: string }
  opponent: { id: string; name: string; archetype: Archetype }
  rounds: StateRoundView[]
  question?: RoomQuestionView
  deadlineAt?: number
  final?: RoomFinalView
  finalized: boolean
  serverNow: number
}

export interface InboxHandlers {
  onPending(challenges: ChallengeInfo[]): void
  onActive(roomId: string): void
  onChallenge(info: ChallengeInfo): void
  onResolved(roomId: string, reason: ChallengeResolvedReason): void
  onRoomStarted(roomId: string): void
  onServerNow?(serverNow: number): void
  onOpen?(): void
  onClose?(): void
}

export interface RoomHandlers {
  onState(state: RoomStateView): void
  onRoundStart(round: number, question: RoomQuestionView, deadlineAt: number, serverNow: number): void
  onAnswerAck(round: number): void
  onRoundResult(result: RoomRoundResultView): void
  onFinal(final: RoomFinalView, finalized: boolean): void
  onError(code: string, message: string): void
  onServerNow?(serverNow: number): void
  onOpen?(): void
  onClose?(): void
}

export interface RoomConnection {
  sendAnswer(round: number, optionIndex: number): void
  close(): void
}

export interface SyncBattlesRepository {
  challenge(opponentId: string): Promise<ChallengeResult>
  getChallenge(roomId: string): Promise<ChallengeState>
  accept(roomId: string): Promise<{ roomId: string }>
  decline(roomId: string): Promise<void>
  cancel(roomId: string): Promise<void>
  finalize(roomId: string): Promise<void>
  connectInbox(handlers: InboxHandlers): () => void
  connectRoom(roomId: string, handlers: RoomHandlers): RoomConnection
}
