export type LiveRoomStatus = 'pending' | 'active'
export interface LiveRoomRow {
  id: string
  challenger_id: string
  opponent_id: string
  status: LiveRoomStatus
  expires_at: Date | string
  last_activity_at: Date | string
}

export type ChallengeDecision =
  | { kind: 'create' }
  | { kind: 'return-existing'; roomId: string; status: LiveRoomStatus }
  | { kind: 'merge'; roomId: string }
  | { kind: 'busy'; who: 'opponent' | 'self' }
  | { kind: 'already-fought' }

export function decideChallenge(params: {
  challengerId: string
  opponentId: string
  pairAlreadyFought: boolean
  existingRoomBetweenPair: LiveRoomRow | null
  opponentHasLiveRoom: boolean
  challengerHasLiveRoomAsChallenger: boolean
  challengerHasLiveRoomAsOpponent: boolean
}): ChallengeDecision {
  const {
    challengerId,
    opponentId,
    pairAlreadyFought,
    existingRoomBetweenPair,
    opponentHasLiveRoom,
    challengerHasLiveRoomAsChallenger,
    challengerHasLiveRoomAsOpponent,
  } = params

  if (existingRoomBetweenPair) {
    if (existingRoomBetweenPair.challenger_id === challengerId && existingRoomBetweenPair.opponent_id === opponentId) {
      return { kind: 'return-existing', roomId: existingRoomBetweenPair.id, status: existingRoomBetweenPair.status }
    }
    if (
      existingRoomBetweenPair.challenger_id === opponentId &&
      existingRoomBetweenPair.opponent_id === challengerId &&
      existingRoomBetweenPair.status === 'pending'
    ) {
      return { kind: 'merge', roomId: existingRoomBetweenPair.id }
    }
    // Active/pending room in an unexpected reverse shape: treat as busy.
    return { kind: 'busy', who: 'opponent' }
  }

  if (challengerHasLiveRoomAsOpponent) return { kind: 'busy', who: 'self' }
  // challengerHasLiveRoomAsChallenger: caller may cancel it then proceed.
  if (opponentHasLiveRoom) return { kind: 'busy', who: 'opponent' }
  if (pairAlreadyFought) return { kind: 'already-fought' }
  return { kind: 'create' }
}
