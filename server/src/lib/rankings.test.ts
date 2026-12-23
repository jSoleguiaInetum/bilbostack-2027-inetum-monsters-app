import { assertEquals } from '@std/assert'
import {
  buildRanking,
  compareRankingCandidates,
  scoreFor,
  type RankingCandidate,
} from './rankings.ts'
import { emptyExpertiseByArchetype } from './metrics.ts'

function candidate(overrides: Partial<RankingCandidate> = {}): RankingCandidate {
  return {
    userId: 'user-1',
    name: 'User One',
    email: 'one@example.com',
    archetype: 'developer',
    expertise: 0,
    expertiseByArchetype: emptyExpertiseByArchetype(),
    auraTech: 0,
    contactCount: 0,
    battleCount: 0,
    winCount: 0,
    achievementCount: 0,
    responseTimes: [],
    level: 1,
    ...overrides,
  }
}

Deno.test('scoreFor cubre total, arquetipos, victorias y aura', () => {
  const byArchetype = emptyExpertiseByArchetype()
  byArchetype.qa = 4
  const player = candidate({ expertise: 9, expertiseByArchetype: byArchetype, auraTech: 7, winCount: 2 })
  assertEquals(scoreFor('expertise', player), 9)
  assertEquals(scoreFor('expertise_qa', player), 4)
  assertEquals(scoreFor('expertise_ux', player), 0)
  assertEquals(scoreFor('wins', player), 2)
  assertEquals(scoreFor('aura', player), 7)
})

Deno.test('desempata por total, después media y después tiempos concretos', () => {
  const fast = candidate({ userId: 'fast', responseTimes: [1000, 2000, 3000] })
  const slow = candidate({ userId: 'slow', responseTimes: [2000, 2000, 2000, 2000, 2000, 2000] })
  const none = candidate({ userId: 'none', responseTimes: [] })

  // Mismo score: 6000 total y media 2000 → deciden los tiempos concretos (1000 < 2000).
  assertEquals(compareRankingCandidates(fast, slow, 'expertise') < 0, true)
  assertEquals(compareRankingCandidates(slow, fast, 'expertise') > 0, true)
  // Sin tiempos queda detrás.
  assertEquals(compareRankingCandidates(none, fast, 'expertise') > 0, true)
  assertEquals(compareRankingCandidates(fast, none, 'expertise') < 0, true)
})

Deno.test('buildRanking incluye nivel y ordena por la categoría pedida', () => {
  const a = candidate({
    userId: 'a',
    name: 'Ana',
    expertise: 5,
    expertiseByArchetype: { ...emptyExpertiseByArchetype(), qa: 5 },
    level: 2,
    responseTimes: [2000],
  })
  const b = candidate({
    userId: 'b',
    name: 'Beto',
    expertise: 5,
    expertiseByArchetype: { ...emptyExpertiseByArchetype(), qa: 5 },
    level: 1,
    responseTimes: [1000],
  })

  const ranking = buildRanking([a, b], 'expertise_qa', 10, 'a')

  assertEquals(ranking.entries.map((entry) => entry.userId), ['b', 'a'])
  assertEquals(ranking.entries.map((entry) => entry.level), [1, 2])
  assertEquals(ranking.currentUser?.rank, 2)
})
