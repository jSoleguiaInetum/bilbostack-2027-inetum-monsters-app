import type { Archetype } from '../monster/types'
import { emptyExpertiseByArchetype, type MetricsEntry, type PlayerMetrics } from './metrics'

/** Helper exclusivo de tests: construye métricas con todo el expertise en un arquetipo. */
export function metricFixture(
  expertise: number,
  auraTech: number,
  history: MetricsEntry[] = [],
  archetype: Archetype = 'developer',
): PlayerMetrics {
  const expertiseByArchetype = emptyExpertiseByArchetype()
  expertiseByArchetype[archetype] = expertise
  return { expertise, auraTech, expertiseByArchetype, history }
}
