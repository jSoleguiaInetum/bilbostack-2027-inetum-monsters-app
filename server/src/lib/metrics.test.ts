import { assertEquals } from '@std/assert'
import { computeReward, emptyExpertiseByArchetype, totalExpertise } from './metrics.ts'
import { computeLevel } from './level.ts'

Deno.test('computeReward aplica la tabla base P1', () => {
  assertEquals(computeReward('register'), { expertise: 1, auraTech: 1 })
  assertEquals(computeReward('battle_win'), { expertise: 0, auraTech: 5 })
  assertEquals(computeReward('battle_draw'), { expertise: 0, auraTech: 3 })
  assertEquals(computeReward('battle_loss'), { expertise: 0, auraTech: 1 })
  assertEquals(computeReward('question_correct'), { expertise: 1, auraTech: 0 })
  assertEquals(computeReward('talk_checkin'), { expertise: 0, auraTech: 5 })
  assertEquals(computeReward('mission_complete'), { expertise: 0, auraTech: 0 })
})

Deno.test('computeReward suma el bonus de arquetipo distinto', () => {
  assertEquals(computeReward('contact_add', 'ux', 'developer'), { expertise: 0, auraTech: 5 })
  assertEquals(computeReward('contact_add', 'developer', 'developer'), {
    expertise: 0,
    auraTech: 2,
  })
})

Deno.test('computeReward solo aplica el bonus a contact_add', () => {
  assertEquals(computeReward('battle_win', 'ux', 'developer'), { expertise: 0, auraTech: 5 })
})

Deno.test('totalExpertise suma las 8 claves del desglose', () => {
  const byArchetype = emptyExpertiseByArchetype()
  assertEquals(totalExpertise(byArchetype), 0)
  byArchetype.developer = 5
  byArchetype.qa = 3
  assertEquals(totalExpertise(byArchetype), 8)
})

Deno.test('computeLevel aplica la fórmula acordada', () => {
  assertEquals(computeLevel({ expertise: 0, wins: 0, achievements: 0 }), 1)
  assertEquals(computeLevel({ expertise: 15, wins: 6, achievements: 8 }), 6)
  assertEquals(computeLevel({ expertise: 25, wins: 2, achievements: 3 }), 4)
  assertEquals(computeLevel({ expertise: -5, wins: -1, achievements: -1 }), 1)
})
