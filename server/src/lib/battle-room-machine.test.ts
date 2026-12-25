import { assert, assertEquals } from 'jsr:@std/assert'
import {
  ABANDON_MS,
  REVEAL_MS,
  ROUND_MS,
  START_GRACE_MS,
  advance,
  applyAnswer,
  bothDisconnected,
  cancelRoom,
  closeRound,
  connectPlayer,
  disconnectPlayer,
  finishRoom,
  initRoom,
  startByGraceIfReady,
  type RoomQuestion,
  type RoomState,
} from './battle-room-machine.ts'

function q(id: string, archetype: RoomQuestion['archetype'], correctIndex = 0): RoomQuestion {
  return {
    id,
    archetype,
    difficulty: 1,
    text: `q-${id}`,
    options: ['A', 'B', 'C', 'D'],
    correctIndex,
  }
}

function baseState(): RoomState {
  return initRoom(
    'room-1',
    [
      { id: 'u1', name: 'Ana', archetype: 'developer' },
      { id: 'u2', name: 'Ben', archetype: 'ux' },
    ],
    [
      [q('d1', 'developer', 0), q('d2', 'developer', 1), q('qa1', 'qa', 2)],
      [q('ux1', 'ux', 0), q('ux2', 'ux', 1), q('do1', 'devops', 3)],
    ],
  )
}

Deno.test('connectPlayer: arranca ronda 1 cuando ambos conectan', () => {
  let s = baseState()
  s = connectPlayer(s, 'u1', 1000)
  assertEquals(s.status, 'waiting')
  s = connectPlayer(s, 'u2', 1200)
  assertEquals(s.status, 'question')
  assertEquals(s.roundIndex, 0)
  assertEquals(s.roundStartedAt, 1200)
  assertEquals(s.deadlineAt, 1200 + ROUND_MS)
})

Deno.test('startByGraceIfReady: arranca con un solo conectado', () => {
  let s = baseState()
  s = connectPlayer(s, 'u1', 1000)
  s = startByGraceIfReady(s, 1000 + START_GRACE_MS)
  assertEquals(s.status, 'question')
  assertEquals(s.roundIndex, 0)
})

Deno.test('applyAnswer: ignora ronda equivocada y doble respuesta', () => {
  let s = baseState()
  s = connectPlayer(s, 'u1', 0)
  s = connectPlayer(s, 'u2', 0)
  const before = s
  s = applyAnswer(s, 'u1', 1, 0, 500) // wrong round
  assertEquals(s, before)
  s = applyAnswer(s, 'u1', 0, 0, 500)
  const afterFirst = s
  s = applyAnswer(s, 'u1', 0, 1, 700) // duplicate
  assertEquals(s, afterFirst)
  assertEquals(s.answers[0]?.optionIndex, 0)
})

Deno.test('ambos responden: cierra ronda y revela ganador', () => {
  let s = baseState()
  s = connectPlayer(s, 'u1', 0)
  s = connectPlayer(s, 'u2', 0)
  s = applyAnswer(s, 'u1', 0, 0, 2000) // correct
  assertEquals(s.status, 'question')
  s = applyAnswer(s, 'u2', 0, 1, 3000) // wrong
  assertEquals(s.status, 'revealing')
  assertEquals(s.rounds.length, 1)
  assertEquals(s.rounds[0].winnerId, 'u1')
  assertEquals(s.rounds[0].byPlayer[0].timeMs, 2000)
  assertEquals(s.rounds[0].byPlayer[1].correct, false)
})

Deno.test('timeout de uno: closeRound marca timeout y gana el otro', () => {
  let s = baseState()
  s = connectPlayer(s, 'u1', 0)
  s = connectPlayer(s, 'u2', 0)
  s = applyAnswer(s, 'u1', 0, 0, 5000) // correct
  // u2 no responde, cerramos por deadline
  s = closeRound(s)
  assertEquals(s.status, 'revealing')
  assertEquals(s.rounds[0].winnerId, 'u1')
  assertEquals(s.rounds[0].byPlayer[1].optionIndex, null)
  assertEquals(s.rounds[0].byPlayer[1].timeMs, ROUND_MS)
  assertEquals(s.rounds[0].byPlayer[1].correct, false)
})

Deno.test('timeout de ambos: empate en la ronda', () => {
  let s = baseState()
  s = connectPlayer(s, 'u1', 0)
  s = connectPlayer(s, 'u2', 0)
  s = closeRound(s)
  assertEquals(s.rounds[0].winnerId, null)
  assertEquals(s.rounds[0].byPlayer[0].optionIndex, null)
  assertEquals(s.rounds[0].byPlayer[1].optionIndex, null)
})

Deno.test('ambos aciertan: gana el más rápido; mismo tiempo = empate', () => {
  let s = baseState()
  s = connectPlayer(s, 'u1', 0)
  s = connectPlayer(s, 'u2', 0)
  s = applyAnswer(s, 'u1', 0, 0, 4000) // correct, 4s
  s = applyAnswer(s, 'u2', 0, 0, 2000) // correct, 2s
  assertEquals(s.rounds[0].winnerId, 'u2')

  let t = baseState()
  t = connectPlayer(t, 'u1', 0)
  t = connectPlayer(t, 'u2', 0)
  t = applyAnswer(t, 'u1', 0, 0, 3000)
  t = applyAnswer(t, 'u2', 0, 0, 3000)
  assertEquals(t.rounds[0].winnerId, null)
})

Deno.test('advance: pasa a siguiente ronda y termina en la 3', () => {
  let s = baseState()
  s = connectPlayer(s, 'u1', 0)
  s = connectPlayer(s, 'u2', 0)
  // round 0
  s = applyAnswer(s, 'u1', 0, 0, 1000)
  s = applyAnswer(s, 'u2', 0, 1, 1000)
  assertEquals(s.status, 'revealing')
  s = advance(s, 1000 + REVEAL_MS)
  assertEquals(s.status, 'question')
  assertEquals(s.roundIndex, 1)
  // round 1
  s = applyAnswer(s, 'u1', 1, 1, 2000)
  s = applyAnswer(s, 'u2', 1, 3, 2000)
  s = advance(s, 4000)
  assertEquals(s.roundIndex, 2)
  // round 2
  s = applyAnswer(s, 'u1', 2, 2, 5000)
  s = applyAnswer(s, 'u2', 2, 0, 5000)
  s = advance(s, 7000)
  assertEquals(s.status, 'finished')
  assert(s.final !== null)
})

Deno.test('finishRoom: calcula win/loss, aura, expertiseCredits y formato de rounds', () => {
  let s = baseState()
  s = connectPlayer(s, 'u1', 0)
  s = connectPlayer(s, 'u2', 0)
  // u1 wins round 0 (correct) and round 2 (correct), u2 wins round 1
  s = applyAnswer(s, 'u1', 0, 0, 1000); s = applyAnswer(s, 'u2', 0, 1, 1000); s = advance(s, 2000)
  s = applyAnswer(s, 'u1', 1, 0, 3000); s = applyAnswer(s, 'u2', 1, 1, 3000); s = advance(s, 4000) // u2 correct
  s = applyAnswer(s, 'u1', 2, 2, 5000); s = applyAnswer(s, 'u2', 2, 0, 5000); s = advance(s, 6000) // u1 correct
  assertEquals(s.status, 'finished')
  const final = s.final!
  assertEquals(final.winnerId, 'u1')
  assertEquals(final.outcomeByPlayer['u1'], 'win')
  assertEquals(final.outcomeByPlayer['u2'], 'loss')

  const r1 = final.roundsForBattles[0]
  const r2 = final.roundsForBattles[1]
  assertEquals(r1.outcome, 'win')
  assertEquals(r1.auraReward, 5)
  assertEquals(r1.contactOrigin, 'battle_win')
  assertEquals(r1.opponentId, 'u2')
  assertEquals(r1.rounds.length, 3)
  // u1 got round 0 (developer q) and round 2 (qa q) correct
  assertEquals(r1.expertiseCredits, [
    { archetype: 'developer', amount: 1 },
    { archetype: 'qa', amount: 1 },
  ])
  assertEquals(r1.playerTotalTimeMs, 3000)
  assertEquals(r1.playerRoundCount, 3)

  assertEquals(r2.outcome, 'loss')
  assertEquals(r2.auraReward, 1)
  assertEquals(r2.contactOrigin, 'battle_loss')
  // u2 got round 1 correct (ux)
  assertEquals(r2.expertiseCredits, [{ archetype: 'ux', amount: 1 }])

  // round format matches battles.ts contract
  assertEquals(r1.rounds[0], {
    playerCorrect: true,
    playerTimeMs: 1000,
    opponentCorrect: false,
    opponentTimeMs: 1000,
    winner: 'player',
    questionId: 'd1',
    questionArchetype: 'developer',
  })
})

Deno.test('finishRoom empate: aura 3 y sin ganador', () => {
  let s = baseState()
  s = connectPlayer(s, 'u1', 0)
  s = connectPlayer(s, 'u2', 0)
  // all wrong/timeouts -> 0-0 draw
  s = closeRound(s); s = advance(s, 1000)
  s = closeRound(s); s = advance(s, 2000)
  s = closeRound(s); s = advance(s, 3000)
  assertEquals(s.status, 'finished')
  const final = s.final!
  assertEquals(final.winnerId, null)
  assertEquals(final.roundsForBattles[0].outcome, 'draw')
  assertEquals(final.roundsForBattles[0].auraReward, 3)
  assertEquals(final.roundsForBattles[0].expertiseCredits.length, 0)
})

Deno.test('cancelRoom / disconnect helpers', () => {
  let s = baseState()
  s = connectPlayer(s, 'u1', 0)
  s = disconnectPlayer(s, 'u1')
  assertEquals(bothDisconnected(s), true)
  s = connectPlayer(s, 'u2', 0)
  assertEquals(bothDisconnected(s), false)
  s = cancelRoom(s)
  assertEquals(s.status, 'cancelled')
  assertEquals(s.final, null)
  // finished room is not cancelled
  let done = baseState()
  done = finishRoom(done)
  const still = cancelRoom(done)
  assertEquals(still.status, 'finished')
})

Deno.test('reconstrucción: el estado serializado conserva progreso', () => {
  let s = baseState()
  s = connectPlayer(s, 'u1', 0)
  s = connectPlayer(s, 'u2', 0)
  s = applyAnswer(s, 'u1', 0, 0, 1000)
  const blob = JSON.stringify(s)
  const restored = JSON.parse(blob) as RoomState
  const next = applyAnswer(restored, 'u2', 0, 1, 1500)
  assertEquals(next.status, 'revealing')
  assertEquals(next.rounds[0].winnerId, 'u1')
})

Deno.test('startByGraceIfReady: no arranca si nadie conectó', () => {
  const s = baseState()
  const next = startByGraceIfReady(s, 10000)
  assertEquals(next.status, 'waiting')
})
