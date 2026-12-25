import { assert, assertEquals } from 'jsr:@std/assert'
import { QUESTIONS, selectBattleQuestions } from './questions.ts'

Deno.test('selectBattleQuestions: 2 preguntas propias + 1 de otro arquetipo (developer)', () => {
  const own = new Set(['developer'])
  for (let i = 0; i < 40; i++) {
    const { playerQuestions } = selectBattleQuestions('developer')
    assertEquals(playerQuestions.length, 3)
    const ownCount = playerQuestions.filter((q) => q.archetype === 'developer').length
    const otherCount = playerQuestions.filter((q) => typeof q.archetype === 'string' && !own.has(q.archetype) && q.archetype !== 'universal' && q.archetype !== 'crossover').length
    assertEquals(ownCount, 2)
    assertEquals(otherCount, 1)
  }
})

Deno.test('selectBattleQuestions: multiclass usa el banco universal como propias', () => {
  const { playerQuestions } = selectBattleQuestions('multiclass')
  assertEquals(playerQuestions.length, 3)
  const universalCount = playerQuestions.filter((q) => q.archetype === 'universal').length
  const otherCount = playerQuestions.filter((q) => q.archetype !== 'universal' && q.archetype !== 'crossover').length
  assertEquals(universalCount, 2)
  assertEquals(otherCount, 1)
})

Deno.test('selectBattleQuestions: preguntas no repetidas y existen en el banco', () => {
  const ids = new Set(QUESTIONS.map((q) => q.id))
  for (const archetype of ['developer', 'ux', 'devops', 'qa', 'product', 'management', 'ia', 'multiclass'] as const) {
    const { playerQuestions, opponentQuestions } = selectBattleQuestions(archetype, archetype)
    for (const q of [...playerQuestions, ...opponentQuestions]) {
      assert(ids.has(q.id))
    }
    const pIds = playerQuestions.map((q) => q.id)
    assertEquals(new Set(pIds).size, pIds.length)
  }
})
