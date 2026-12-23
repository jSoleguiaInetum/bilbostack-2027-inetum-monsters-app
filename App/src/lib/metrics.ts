import { ARCHETYPES } from './constants'
import type { Archetype } from '../monster/types'

export interface MetricsEntry {
  action: ActionType
  expertise: number
  /** Arquetipo al que se acreditó el delta de expertise (ausente si expertise === 0). */
  archetype?: Archetype
  auraTech: number
  timestamp: string
}

export interface PlayerMetrics {
  /** Total derivado = suma de expertiseByArchetype. Se recalcula siempre al leer/escribir. */
  expertise: number
  auraTech: number
  expertiseByArchetype: Record<Archetype, number>
  history: MetricsEntry[]
}

export type ActionType =
  | 'register'
  | 'contact_add'
  | 'contact_diverse'
  | 'battle_win'
  | 'battle_loss'
  | 'battle_draw'
  | 'talk_checkin'
  | 'achievement'
  | 'question_correct'
  | 'mission_complete'

export const REWARDS: Record<ActionType, { expertise: number; auraTech: number }> = {
  register:          { expertise: 1, auraTech: 1 },
  contact_add:       { expertise: 0, auraTech: 2 },
  contact_diverse:   { expertise: 0, auraTech: 3 },
  battle_win:        { expertise: 0, auraTech: 5 },
  battle_loss:       { expertise: 0, auraTech: 1 },
  battle_draw:       { expertise: 0, auraTech: 3 },
  talk_checkin:      { expertise: 0, auraTech: 5 },
  achievement:       { expertise: 0, auraTech: 2 },
  question_correct:  { expertise: 1, auraTech: 0 },
  mission_complete:  { expertise: 0, auraTech: 0 },
}

const RARITY_AURA_BONUS: Record<string, number> = {
  Inusual:     0,
  Singular:    1,
  'Único':     2,
  'Épico':     4,
  Legendario:  8,
}

function isArchetype(value: unknown): value is Archetype {
  return typeof value === 'string' && ARCHETYPES.some(item => item.key === value)
}

function asNonNegativeInt(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0
}

export function emptyExpertiseByArchetype(): Record<Archetype, number> {
  return Object.fromEntries(ARCHETYPES.map(item => [item.key, 0])) as Record<Archetype, number>
}

export function totalExpertise(byArchetype: Record<Archetype, number>): number {
  return ARCHETYPES.reduce((sum, item) => sum + asNonNegativeInt(byArchetype[item.key]), 0)
}

/** Normaliza el desglose: rellena las 8 claves, descarta desconocidas y clampa negativos. */
export function normalizeExpertiseByArchetype(raw: unknown): Record<Archetype, number> {
  const source = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  return Object.fromEntries(
    ARCHETYPES.map(item => [item.key, asNonNegativeInt(source[item.key])]),
  ) as Record<Archetype, number>
}

/**
 * Normaliza métricas persistidas o recibidas de la API.
 * Un registro con shape antiguo (sin expertiseByArchetype) conserva auraTech e
 * history, pero reinicia el expertise a 0: no se inventa a qué arquetipo corresponde.
 */
export function normalizeMetrics(raw: unknown): PlayerMetrics {
  const source = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const expertiseByArchetype = normalizeExpertiseByArchetype(source.expertiseByArchetype)
  const rawHistory = Array.isArray(source.history) ? source.history : []
  const history: MetricsEntry[] = rawHistory.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return []
    const item = entry as Record<string, unknown>
    const expertise = asNonNegativeInt(item.expertise)
    const archetype = isArchetype(item.archetype) ? item.archetype : undefined
    return [{
      action: (typeof item.action === 'string' ? item.action : 'mission_complete') as ActionType,
      expertise,
      ...(expertise > 0 && archetype ? { archetype } : {}),
      auraTech: asNonNegativeInt(item.auraTech),
      timestamp: typeof item.timestamp === 'string' ? item.timestamp : new Date().toISOString(),
    }]
  })

  return {
    expertise: totalExpertise(expertiseByArchetype),
    auraTech: asNonNegativeInt(source.auraTech),
    expertiseByArchetype,
    history,
  }
}

export function emptyMetrics(): PlayerMetrics {
  return {
    expertise: 0,
    auraTech: 0,
    expertiseByArchetype: emptyExpertiseByArchetype(),
    history: [],
  }
}

export function createInitialMetrics(
  rarityName: string,
  userArchetype: Archetype = 'multiclass',
): PlayerMetrics {
  const auraBonus = RARITY_AURA_BONUS[rarityName] ?? 0
  const expertiseByArchetype = emptyExpertiseByArchetype()
  expertiseByArchetype[userArchetype] += REWARDS.register.expertise
  return {
    expertise: REWARDS.register.expertise,
    auraTech: REWARDS.register.auraTech + auraBonus,
    expertiseByArchetype,
    history: [{
      action: 'register',
      expertise: REWARDS.register.expertise,
      archetype: userArchetype,
      auraTech: REWARDS.register.auraTech + auraBonus,
      timestamp: new Date().toISOString(),
    }],
  }
}

export function applyReward(
  metrics: PlayerMetrics,
  action: ActionType,
  contactArchetype?: Archetype,
  userArchetype?: Archetype,
  /** Arquetipo destino del expertise (p. ej. el de la pregunta acertada). */
  expertiseArchetype?: Archetype,
): PlayerMetrics {
  let reward = { ...REWARDS[action] }

  if (action === 'contact_add' && contactArchetype && userArchetype && contactArchetype !== userArchetype) {
    const diverseReward = REWARDS.contact_diverse
    reward = {
      expertise: reward.expertise + diverseReward.expertise,
      auraTech: reward.auraTech + diverseReward.auraTech,
    }
  }

  const expertiseByArchetype = normalizeExpertiseByArchetype(metrics.expertiseByArchetype)
  const targetArchetype: Archetype = isArchetype(expertiseArchetype)
    ? expertiseArchetype
    : isArchetype(userArchetype)
      ? userArchetype
      : 'multiclass'
  if (reward.expertise > 0) {
    expertiseByArchetype[targetArchetype] += reward.expertise
  }

  return {
    expertise: totalExpertise(expertiseByArchetype),
    auraTech: metrics.auraTech + reward.auraTech,
    expertiseByArchetype,
    history: [
      ...metrics.history,
      {
        action,
        expertise: reward.expertise,
        ...(reward.expertise > 0 ? { archetype: targetArchetype } : {}),
        auraTech: reward.auraTech,
        timestamp: new Date().toISOString(),
      },
    ],
  }
}
