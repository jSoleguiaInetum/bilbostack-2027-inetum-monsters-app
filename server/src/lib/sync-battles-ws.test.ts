import { assert, assertEquals } from '@std/assert'
import { initRoom, type RoomQuestion, type RoomState } from './battle-room-machine.ts'
import {
  parseClientMessage,
  publicQuestion,
  roundResultViewFor,
  roundStartViewFor,
  stateViewFor,
} from './sync-battles-ws.ts'
import { internalRoomSignature, verifyInternalRoomSignature } from './internal-hmac.ts'

const players: [{ id: string; name: string; archetype: 'developer' }, { id: string; name: string; archetype: 'ux' }] = [
  { id: 'player-a', name: 'Ada', archetype: 'developer' },
  { id: 'player-b', name: 'Bea', archetype: 'ux' },
]

const questions: [RoomQuestion[], RoomQuestion[]] = [
  [{ id: 'q1', text: 'Pregunta A', options: ['a', 'b'], correctIndex: 1, archetype: 'developer', difficulty: 1 }],
  [{ id: 'q2', text: 'Pregunta B', options: ['x', 'y'], correctIndex: 0, archetype: 'ux', difficulty: 2 }],
]

Deno.test('publicQuestion y stateViewFor no exponen correctIndex', () => {
  const state = initRoom('room-1', players, questions)
  const view = stateViewFor(state, 'player-a', 1_700_000_000_000)
  assertEquals(view.status, 'waiting')
  assertEquals(view.you, { id: 'player-a', name: 'Ada' })
  assertEquals(view.opponent, { id: 'player-b', name: 'Bea', archetype: 'ux' })
  assertEquals(view.finalized, false)
  assertEquals(view.rounds, [])
  assertEquals('correctIndex' in publicQuestion(questions[0][0]), false)
})

Deno.test('roundStartViewFor usa las preguntas propias y el deadline', () => {
  const state = {
    ...initRoom('room-1', players, questions),
    status: 'question' as const,
    roundStartedAt: 1_000,
    deadlineAt: 11_000,
  }
  const a = roundStartViewFor(state, 'player-a', 1_000)
  const b = roundStartViewFor(state, 'player-b', 1_000)
  assertEquals(a?.question.id, 'q1')
  assertEquals(b?.question.id, 'q2')
  assertEquals(a?.deadlineAt, 11_000)
  assertEquals('correctIndex' in (a?.question ?? {}), false)
})

Deno.test('roundResultViewFor informa aciertos y marcador por jugador', () => {
  const state: RoomState = {
    ...initRoom('room-1', players, questions),
    rounds: [{
      winnerId: 'player-a',
      byPlayer: [
        { optionIndex: 1, correct: true, timeMs: 2_000 },
        { optionIndex: 1, correct: false, timeMs: 4_000 },
      ],
    }],
  }
  const a = roundResultViewFor(state, 'player-a', 0, 12_000)
  const b = roundResultViewFor(state, 'player-b', 0, 12_000)
  assertEquals(a?.yourRoundWins, 1)
  assertEquals(a?.opponentRoundWins, 0)
  assertEquals(a?.your.correct, true)
  assertEquals(a?.opponent.correct, false)
  assertEquals(b?.yourRoundWins, 0)
  assertEquals(b?.opponentRoundWins, 1)
})

Deno.test('parseClientMessage valida respuestas y ping', () => {
  assertEquals(parseClientMessage('ping'), { type: 'ping' })
  assertEquals(parseClientMessage('{"type":"answer","round":1,"optionIndex":2}'), {
    type: 'answer',
    round: 1,
    optionIndex: 2,
  })
  assertEquals(parseClientMessage('{"type":"answer","round":-1,"optionIndex":0}'), null)
  assertEquals(parseClientMessage('{"type":"answer","round":0,"optionIndex":"1"}'), null)
  assertEquals(parseClientMessage('no-json'), null)
})

Deno.test('firma interna HMAC es verificable y rechaza alteraciones', async () => {
  const secret = 'test-secret'
  const sig = await internalRoomSignature(secret, 'room-uuid')
  assert(await verifyInternalRoomSignature(sig, secret, 'room-uuid'))
  assert(!await verifyInternalRoomSignature(sig, secret, 'otra-room'))
  assert(!await verifyInternalRoomSignature(sig, 'otro-secret', 'room-uuid'))
  assert(!await verifyInternalRoomSignature(undefined, secret, 'room-uuid'))
})
