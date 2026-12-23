import { assertEquals } from '@std/assert'
import { computeReward, emptyExpertiseByArchetype, totalExpertise } from './metrics.ts'

Deno.test('computeReward aplica la tabla base', () => {
  assertEquals(computeReward('register'), { expertise: 1, auraTech: 1 })
  assertEquals(computeReward('battle_win'), { expertise: 5, auraTech: 3 })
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
  assertEquals(computeReward('battle_win', 'ux', 'developer'), { expertise: 5, auraTech: 3 })
})

Deno.test('totalExpertise suma las 8 claves del desglose', () => {
  const byArchetype = emptyExpertiseByArchetype()
  assertEquals(totalExpertise(byArchetype), 0)
  byArchetype.developer = 5
  byArchetype.qa = 3
  assertEquals(totalExpertise(byArchetype), 8)
})
