import type { Archetype } from '../../monster/types'
import type { ActionType, PlayerMetrics } from '../types'

export interface MetricsRepository {
  get(userId: string): Promise<PlayerMetrics>
  initialize(userId: string, rarityName: string, userArchetype: Archetype): Promise<PlayerMetrics>
  addReward(
    userId: string,
    action: ActionType,
    contactArchetype?: Archetype,
    userArchetype?: Archetype,
    /** Arquetipo destino del expertise (p. ej. el de la pregunta acertada). */
    expertiseArchetype?: Archetype,
  ): Promise<PlayerMetrics>
}
