import { assertEquals } from '@std/assert'
import {
  type AchievementContext,
  type AchievementDefinition,
  matches,
  progressValue,
} from './achievements.ts'
import { emptyExpertiseByArchetype } from './metrics.ts'

const context: AchievementContext = {
  metrics: {
    expertise: 10,
    auraTech: 15,
    expertiseByArchetype: { ...emptyExpertiseByArchetype(), developer: 10 },
    history: [],
  },
  contactCount: 4,
  battleCount: 3,
  battleWins: 2,
  uniqueArchetypesContacted: 3,
}

Deno.test('progressValue mapea cada condición', () => {
  assertEquals(progressValue('contacts', context), 4)
  assertEquals(progressValue('battles', context), 3)
  assertEquals(progressValue('battle_wins', context), 2)
  assertEquals(progressValue('archetypes', context), 3)
  assertEquals(progressValue('expertise', context), 10)
  assertEquals(progressValue('aura', context), 15)
  assertEquals(progressValue('total', context), 25)
})

Deno.test('matches compara contra el objetivo', () => {
  const definition: AchievementDefinition = {
    id: 'test',
    name: 'Test',
    description: '',
    icon: '🧪',
    hidden: false,
    isActive: true,
    conditionType: 'total',
    conditionTarget: 20,
  }

  assertEquals(matches(definition, context), true)
  assertEquals(matches({ ...definition, conditionTarget: 30 }, context), false)
})

Deno.test('matches ignora definiciones sin condición', () => {
  const definition: AchievementDefinition = {
    id: 'test',
    name: 'Test',
    description: '',
    icon: '🧪',
    hidden: false,
    isActive: true,
  }

  assertEquals(matches(definition, context), false)
})
