import { assertEquals } from 'jsr:@std/assert'
import { decideChallenge, type LiveRoomRow } from './sync-battles-decision.ts'

function room(partial: Partial<LiveRoomRow> & Pick<LiveRoomRow, 'id' | 'challenger_id' | 'opponent_id' | 'status'>): LiveRoomRow {
  return {
    expires_at: new Date().toISOString(),
    last_activity_at: new Date().toISOString(),
    ...partial,
  }
}

Deno.test('decideChallenge: crea cuando no hay conflicto ni combate previo', () => {
  const d = decideChallenge({
    challengerId: 'a',
    opponentId: 'b',
    pairAlreadyFought: false,
    existingRoomBetweenPair: null,
    opponentHasLiveRoom: false,
    challengerHasLiveRoomAsChallenger: false,
    challengerHasLiveRoomAsOpponent: false,
  })
  assertEquals(d, { kind: 'create' })
})

Deno.test('decideChallenge: devuelve sala existente misma dirección', () => {
  const d = decideChallenge({
    challengerId: 'a',
    opponentId: 'b',
    pairAlreadyFought: false,
    existingRoomBetweenPair: room({ id: 'r1', challenger_id: 'a', opponent_id: 'b', status: 'pending' }),
    opponentHasLiveRoom: true,
    challengerHasLiveRoomAsChallenger: true,
    challengerHasLiveRoomAsOpponent: false,
  })
  assertEquals(d, { kind: 'return-existing', roomId: 'r1', status: 'pending' })
})

Deno.test('decideChallenge: fusiona retos cruzados pendientes', () => {
  const d = decideChallenge({
    challengerId: 'a',
    opponentId: 'b',
    pairAlreadyFought: false,
    existingRoomBetweenPair: room({ id: 'r1', challenger_id: 'b', opponent_id: 'a', status: 'pending' }),
    opponentHasLiveRoom: true,
    challengerHasLiveRoomAsChallenger: false,
    challengerHasLiveRoomAsOpponent: true,
  })
  assertEquals(d, { kind: 'merge', roomId: 'r1' })
})

Deno.test('decideChallenge: oponente ocupado', () => {
  const d = decideChallenge({
    challengerId: 'a',
    opponentId: 'b',
    pairAlreadyFought: false,
    existingRoomBetweenPair: null,
    opponentHasLiveRoom: true,
    challengerHasLiveRoomAsChallenger: false,
    challengerHasLiveRoomAsOpponent: false,
  })
  assertEquals(d, { kind: 'busy', who: 'opponent' })
})

Deno.test('decideChallenge: retador ya es retado en otra sala', () => {
  const d = decideChallenge({
    challengerId: 'a',
    opponentId: 'b',
    pairAlreadyFought: false,
    existingRoomBetweenPair: null,
    opponentHasLiveRoom: false,
    challengerHasLiveRoomAsChallenger: false,
    challengerHasLiveRoomAsOpponent: true,
  })
  assertEquals(d, { kind: 'busy', who: 'self' })
})

Deno.test('decideChallenge: ya combatidos en esa dirección', () => {
  const d = decideChallenge({
    challengerId: 'a',
    opponentId: 'b',
    pairAlreadyFought: true,
    existingRoomBetweenPair: null,
    opponentHasLiveRoom: false,
    challengerHasLiveRoomAsChallenger: false,
    challengerHasLiveRoomAsOpponent: false,
  })
  assertEquals(d, { kind: 'already-fought' })
})
