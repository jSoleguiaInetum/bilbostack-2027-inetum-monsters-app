import { db, queryRows } from '../db.ts'
import { ARCHETYPES, type Archetype } from './validation.ts'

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
  | 'question_wrong'
  | 'mission_complete'

export const ACTION_TYPES: readonly ActionType[] = [
  'register',
  'contact_add',
  'contact_diverse',
  'battle_win',
  'battle_loss',
  'battle_draw',
  'talk_checkin',
  'achievement',
  'question_correct',
  'question_wrong',
  'mission_complete',
]

export const REWARDS: Record<ActionType, { expertise: number; auraTech: number }> = {
  register: { expertise: 1, auraTech: 1 },
  contact_add: { expertise: 0, auraTech: 2 },
  contact_diverse: { expertise: 0, auraTech: 3 },
  battle_win: { expertise: 5, auraTech: 3 },
  battle_loss: { expertise: 2, auraTech: 1 },
  battle_draw: { expertise: 3, auraTech: 2 },
  talk_checkin: { expertise: 0, auraTech: 5 },
  achievement: { expertise: 0, auraTech: 2 },
  question_correct: { expertise: 3, auraTech: 0 },
  question_wrong: { expertise: 1, auraTech: 0 },
  mission_complete: { expertise: 0, auraTech: 0 },
}

const RARITY_AURA_BONUS: Record<string, number> = {
  Inusual: 0,
  Singular: 1,
  'Único': 2,
  'Épico': 4,
  Legendario: 8,
}

const ARCHETYPE_COLUMNS: ReadonlyArray<readonly [Archetype, string]> = [
  ['developer', 'expertise_developer'],
  ['ux', 'expertise_ux'],
  ['devops', 'expertise_devops'],
  ['qa', 'expertise_qa'],
  ['product', 'expertise_product'],
  ['management', 'expertise_management'],
  ['ia', 'expertise_ia'],
  ['multiclass', 'expertise_multiclass'],
]

export interface MetricsEntry {
  action: string
  expertise: number
  archetype?: Archetype
  auraTech: number
  timestamp: string
}

export interface PlayerMetrics {
  /** Total derivado = suma de expertiseByArchetype. */
  expertise: number
  auraTech: number
  expertiseByArchetype: Record<Archetype, number>
  history: MetricsEntry[]
}

interface MetricsRow {
  expertise_developer: number
  expertise_ux: number
  expertise_devops: number
  expertise_qa: number
  expertise_product: number
  expertise_management: number
  expertise_ia: number
  expertise_multiclass: number
  aura_tech: number
}

interface HistoryRow {
  action: string
  expertise: number
  archetype: string | null
  aura_tech: number
  created_at: Date | string
}

export function isActionType(value: unknown): value is ActionType {
  return typeof value === 'string' && ACTION_TYPES.includes(value as ActionType)
}

export function isArchetype(value: unknown): value is Archetype {
  return typeof value === 'string' && ARCHETYPES.includes(value as Archetype)
}

export function emptyExpertiseByArchetype(): Record<Archetype, number> {
  return Object.fromEntries(ARCHETYPES.map(key => [key, 0])) as Record<Archetype, number>
}

export function totalExpertise(byArchetype: Record<Archetype, number>): number {
  return ARCHETYPES.reduce((sum, key) => sum + Math.max(0, Math.trunc(byArchetype[key] ?? 0)), 0)
}

export function computeReward(
  action: ActionType,
  contactArchetype?: Archetype,
  userArchetype?: Archetype,
): { expertise: number; auraTech: number } {
  const reward = { ...REWARDS[action] }

  if (
    action === 'contact_add' &&
    contactArchetype &&
    userArchetype &&
    contactArchetype !== userArchetype
  ) {
    const diverse = REWARDS.contact_diverse
    reward.expertise += diverse.expertise
    reward.auraTech += diverse.auraTech
  }

  return reward
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function rowToExpertiseByArchetype(row: MetricsRow | undefined): Record<Archetype, number> {
  const byArchetype = emptyExpertiseByArchetype()
  if (!row) return byArchetype
  for (const [key, column] of ARCHETYPE_COLUMNS) {
    byArchetype[key] = Math.max(0, Math.trunc((row[column as keyof MetricsRow] as number) ?? 0))
  }
  return byArchetype
}

/** Fuente autoritativa del arquetipo del usuario (nunca se fía del body del cliente). */
async function resolveUserArchetype(userId: string): Promise<Archetype> {
  const rows = await queryRows<{ archetype: string }>(
    db()`SELECT archetype FROM users WHERE id = ${userId}`,
  )
  return isArchetype(rows[0]?.archetype) ? rows[0].archetype : 'multiclass'
}

export async function getMetrics(userId: string): Promise<PlayerMetrics> {
  const sql = db()

  const [metricsRows, historyRows] = await Promise.all([
    queryRows<MetricsRow>(sql`
      SELECT expertise_developer, expertise_ux, expertise_devops, expertise_qa,
             expertise_product, expertise_management, expertise_ia, expertise_multiclass,
             aura_tech
      FROM user_metrics WHERE user_id = ${userId}
    `),
    queryRows<HistoryRow>(sql`
      SELECT action, expertise, archetype, aura_tech, created_at
      FROM metrics_history
      WHERE user_id = ${userId}
      ORDER BY created_at ASC, id ASC
    `),
  ])

  const expertiseByArchetype = rowToExpertiseByArchetype(metricsRows[0])
  return {
    expertise: totalExpertise(expertiseByArchetype),
    auraTech: metricsRows[0]?.aura_tech ?? 0,
    expertiseByArchetype,
    history: historyRows.map((entry) => ({
      action: entry.action,
      expertise: entry.expertise,
      ...(entry.archetype && isArchetype(entry.archetype) ? { archetype: entry.archetype } : {}),
      auraTech: entry.aura_tech,
      timestamp: toIso(entry.created_at),
    })),
  }
}

async function upsertDelta(
  userId: string,
  expertiseByArchetype: Record<Archetype, number>,
  auraTech: number,
): Promise<void> {
  const sql = db()
  await sql`
    INSERT INTO user_metrics (
      user_id,
      expertise_developer, expertise_ux, expertise_devops, expertise_qa,
      expertise_product, expertise_management, expertise_ia, expertise_multiclass,
      aura_tech
    ) VALUES (
      ${userId},
      ${expertiseByArchetype.developer ?? 0},
      ${expertiseByArchetype.ux ?? 0},
      ${expertiseByArchetype.devops ?? 0},
      ${expertiseByArchetype.qa ?? 0},
      ${expertiseByArchetype.product ?? 0},
      ${expertiseByArchetype.management ?? 0},
      ${expertiseByArchetype.ia ?? 0},
      ${expertiseByArchetype.multiclass ?? 0},
      ${auraTech}
    )
    ON CONFLICT (user_id) DO UPDATE SET
      expertise_developer = user_metrics.expertise_developer + EXCLUDED.expertise_developer,
      expertise_ux = user_metrics.expertise_ux + EXCLUDED.expertise_ux,
      expertise_devops = user_metrics.expertise_devops + EXCLUDED.expertise_devops,
      expertise_qa = user_metrics.expertise_qa + EXCLUDED.expertise_qa,
      expertise_product = user_metrics.expertise_product + EXCLUDED.expertise_product,
      expertise_management = user_metrics.expertise_management + EXCLUDED.expertise_management,
      expertise_ia = user_metrics.expertise_ia + EXCLUDED.expertise_ia,
      expertise_multiclass = user_metrics.expertise_multiclass + EXCLUDED.expertise_multiclass,
      aura_tech = user_metrics.aura_tech + EXCLUDED.aura_tech,
      updated_at = now()
  `
}

async function insertHistory(
  userId: string,
  action: string,
  expertise: number,
  archetype: Archetype | undefined,
  auraTech: number,
): Promise<void> {
  const sql = db()
  await sql`
    INSERT INTO metrics_history (user_id, action, expertise, archetype, aura_tech)
    VALUES (${userId}, ${action}, ${expertise}, ${archetype ?? null}, ${auraTech})
  `
}

export async function initializeMetrics(
  userId: string,
  rarityName: string,
): Promise<PlayerMetrics> {
  const existing = await getMetrics(userId)
  if (existing.history.length > 0) return existing

  const auraBonus = RARITY_AURA_BONUS[rarityName] ?? 0
  const expertise = 1
  const auraTech = 1 + auraBonus
  const archetype = await resolveUserArchetype(userId)
  const expertiseByArchetype = emptyExpertiseByArchetype()
  expertiseByArchetype[archetype] = expertise

  const sql = db()
  await sql.transaction([
    sql`
      INSERT INTO user_metrics (
        user_id,
        expertise_developer, expertise_ux, expertise_devops, expertise_qa,
        expertise_product, expertise_management, expertise_ia, expertise_multiclass,
        aura_tech
      ) VALUES (
        ${userId},
        ${expertiseByArchetype.developer}, ${expertiseByArchetype.ux},
        ${expertiseByArchetype.devops}, ${expertiseByArchetype.qa},
        ${expertiseByArchetype.product}, ${expertiseByArchetype.management},
        ${expertiseByArchetype.ia}, ${expertiseByArchetype.multiclass},
        ${auraTech}
      )
      ON CONFLICT (user_id) DO NOTHING
    `,
    sql`
      INSERT INTO metrics_history (user_id, action, expertise, archetype, aura_tech)
      VALUES (${userId}, 'register', ${expertise}, ${archetype}, ${auraTech})
    `,
  ])

  return getMetrics(userId)
}

export async function addReward(
  userId: string,
  action: ActionType,
  contactArchetype?: Archetype,
  userArchetype?: Archetype,
  /** Override preparado para P1 (p. ej. acreditar al arquetipo de la pregunta). */
  expertiseArchetype?: Archetype,
): Promise<PlayerMetrics> {
  const reward = computeReward(action, contactArchetype, userArchetype)
  const targetArchetype: Archetype = isArchetype(expertiseArchetype)
    ? expertiseArchetype
    : await resolveUserArchetype(userId)
  const expertiseByArchetype = emptyExpertiseByArchetype()
  if (reward.expertise > 0) expertiseByArchetype[targetArchetype] = reward.expertise

  const sql = db()
  await sql.transaction([
    sql`
      INSERT INTO user_metrics (
        user_id,
        expertise_developer, expertise_ux, expertise_devops, expertise_qa,
        expertise_product, expertise_management, expertise_ia, expertise_multiclass,
        aura_tech
      ) VALUES (
        ${userId},
        ${expertiseByArchetype.developer}, ${expertiseByArchetype.ux},
        ${expertiseByArchetype.devops}, ${expertiseByArchetype.qa},
        ${expertiseByArchetype.product}, ${expertiseByArchetype.management},
        ${expertiseByArchetype.ia}, ${expertiseByArchetype.multiclass},
        ${reward.auraTech}
      )
      ON CONFLICT (user_id) DO UPDATE SET
        expertise_developer = user_metrics.expertise_developer + EXCLUDED.expertise_developer,
        expertise_ux = user_metrics.expertise_ux + EXCLUDED.expertise_ux,
        expertise_devops = user_metrics.expertise_devops + EXCLUDED.expertise_devops,
        expertise_qa = user_metrics.expertise_qa + EXCLUDED.expertise_qa,
        expertise_product = user_metrics.expertise_product + EXCLUDED.expertise_product,
        expertise_management = user_metrics.expertise_management + EXCLUDED.expertise_management,
        expertise_ia = user_metrics.expertise_ia + EXCLUDED.expertise_ia,
        expertise_multiclass = user_metrics.expertise_multiclass + EXCLUDED.expertise_multiclass,
        aura_tech = user_metrics.aura_tech + EXCLUDED.aura_tech,
        updated_at = now()
    `,
    sql`
      INSERT INTO metrics_history (user_id, action, expertise, archetype, aura_tech)
      VALUES (${userId}, ${action}, ${reward.expertise}, ${reward.expertise > 0 ? targetArchetype : null}, ${reward.auraTech})
    `,
  ])

  return getMetrics(userId)
}

export async function addCustomReward(
  userId: string,
  expertise: number,
  auraTech: number,
): Promise<PlayerMetrics> {
  if (expertise === 0 && auraTech === 0) return getMetrics(userId)

  const targetArchetype = expertise > 0 ? await resolveUserArchetype(userId) : undefined
  const expertiseByArchetype = emptyExpertiseByArchetype()
  if (targetArchetype) expertiseByArchetype[targetArchetype] = expertise

  await upsertDelta(userId, expertiseByArchetype, auraTech)
  await insertHistory(userId, 'mission_complete', expertise, targetArchetype, auraTech)
  return getMetrics(userId)
}
