import { describe, expect, it } from 'vitest'
import {
  applyReward,
  createInitialMetrics,
  emptyMetrics,
  normalizeMetrics,
} from './metrics'
import { metricFixture } from './metrics-test-helpers'

describe('metrics', () => {
  it('creates initial metrics with the rarity aura bonus and credits the user archetype', () => {
    const metrics = createInitialMetrics('Épico', 'ux')

    expect(metrics.expertise).toBe(1)
    expect(metrics.auraTech).toBe(5)
    expect(metrics.expertiseByArchetype.ux).toBe(1)
    expect(metrics.expertiseByArchetype.developer).toBe(0)
    expect(metrics.history).toHaveLength(1)
    expect(metrics.history[0]).toMatchObject({ action: 'register', expertise: 1, archetype: 'ux' })
  })

  it('returns empty metrics when there is no history', () => {
    expect(emptyMetrics()).toEqual({
      expertise: 0,
      auraTech: 0,
      expertiseByArchetype: {
        developer: 0, ux: 0, devops: 0, qa: 0,
        product: 0, management: 0, ia: 0, multiclass: 0,
      },
      history: [],
    })
  })

  it('adds the diverse contact bonus when archetypes differ', () => {
    const initial = metricFixture(1, 5)

    const updated = applyReward(initial, 'contact_add', 'ux', 'developer')

    expect(updated.expertise).toBe(1)
    expect(updated.auraTech).toBe(10)
    expect(updated.expertiseByArchetype.developer).toBe(1)
    expect(updated.history).toHaveLength(1)
    expect(updated.history[0]).toMatchObject({ action: 'contact_add', expertise: 0, auraTech: 5 })
    expect(updated.history[0].archetype).toBeUndefined()
  })

  it('credits question expertise to the question archetype and derives the total', () => {
    const initial = emptyMetrics()

    const updated = applyReward(initial, 'question_correct', undefined, 'devops', 'ux')

    expect(updated.expertise).toBe(1)
    expect(updated.expertiseByArchetype.ux).toBe(1)
    expect(updated.expertiseByArchetype.devops).toBe(0)
    expect(updated.history[0]).toMatchObject({ action: 'question_correct', expertise: 1, archetype: 'ux' })
  })

  it('battle rewards only add aura tech (P1)', () => {
    const initial = emptyMetrics()

    const updated = applyReward(initial, 'battle_win', undefined, 'devops')

    expect(updated.expertise).toBe(0)
    expect(updated.auraTech).toBe(5)
    expect(updated.history[0]).toMatchObject({ action: 'battle_win', expertise: 0, auraTech: 5 })
  })

  it('does not mutate the original metrics', () => {
    const initial = metricFixture(1, 1)

    applyReward(initial, 'question_correct', undefined, 'developer', 'ux')

    expect(initial.expertise).toBe(1)
    expect(initial.expertiseByArchetype.developer).toBe(1)
    expect(initial.expertiseByArchetype.ux).toBe(0)
    expect(initial.history).toHaveLength(0)
  })

  it('resets expertise on legacy persisted metrics without inventing archetype data', () => {
    const legacy = { expertise: 42, auraTech: 7, history: [{ action: 'battle_win', expertise: 5, auraTech: 3, timestamp: '2026-01-01T00:00:00.000Z' }] }

    const normalized = normalizeMetrics(legacy)

    expect(normalized.expertise).toBe(0)
    expect(normalized.auraTech).toBe(7)
    expect(Object.values(normalized.expertiseByArchetype)).toEqual([0, 0, 0, 0, 0, 0, 0, 0])
    expect(normalized.history).toHaveLength(1)
    expect(normalized.history[0].archetype).toBeUndefined()
  })

  it('recomputes the total, fills missing archetypes and ignores unknown keys', () => {
    const normalized = normalizeMetrics({
      expertise: 999,
      auraTech: 4,
      expertiseByArchetype: { qa: 3, ia: -2, unknown: 10 },
      history: [],
    })

    expect(normalized.expertise).toBe(3)
    expect(normalized.expertiseByArchetype.qa).toBe(3)
    expect(normalized.expertiseByArchetype.ia).toBe(0)
    expect(normalized.expertiseByArchetype.developer).toBe(0)
    expect('unknown' in normalized.expertiseByArchetype).toBe(false)
  })
})
