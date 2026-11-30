import { db, queryRows } from '../db.ts'
import type { Archetype } from './validation.ts'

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

export interface MetricsEntry {
  action: string
  expertise: number
  auraTech: number
  timestamp: string
}

export interface PlayerMetrics {
  expertise: number
  auraTech: number
  history: MetricsEntry[]
}

interface MetricsRow {
  expertise: number
  aura_tech: number
}

interface HistoryRow {
  action: string
  expertise: number
  aura_tech: number
  created_at: Date | string
}

export function isActionType(value: unknown): value is ActionType {
  return typeof value === 'string' && ACTION_TYPES.includes(value as ActionType)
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

export async function getMetrics(userId: string): Promise<PlayerMetrics> {
  const sql = db()

  const [metricsRows, historyRows] = await Promise.all([
    queryRows<MetricsRow>(
      sql`SELECT expertise, aura_tech FROM user_metrics WHERE user_id = ${userId}`,
    ),
    queryRows<HistoryRow>(sql`
      SELECT action, expertise, aura_tech, created_at
      FROM metrics_history
      WHERE user_id = ${userId}
      ORDER BY created_at ASC, id ASC
    `),
  ])

  const metrics = metricsRows[0]
  return {
    expertise: metrics?.expertise ?? 0,
    auraTech: metrics?.aura_tech ?? 0,
    history: historyRows.map((entry) => ({
      action: entry.action,
      expertise: entry.expertise,
      auraTech: entry.aura_tech,
      timestamp: toIso(entry.created_at),
    })),
  }
}

async function upsertDelta(userId: string, expertise: number, auraTech: number): Promise<void> {
  const sql = db()
  await sql`
    INSERT INTO user_metrics (user_id, expertise, aura_tech)
    VALUES (${userId}, ${expertise}, ${auraTech})
    ON CONFLICT (user_id) DO UPDATE
    SET expertise = user_metrics.expertise + EXCLUDED.expertise,
        aura_tech = user_metrics.aura_tech + EXCLUDED.aura_tech,
        updated_at = now()
  `
}

async function insertHistory(
  userId: string,
  action: string,
  expertise: number,
  auraTech: number,
): Promise<void> {
  const sql = db()
  await sql`
    INSERT INTO metrics_history (user_id, action, expertise, aura_tech)
    VALUES (${userId}, ${action}, ${expertise}, ${auraTech})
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

  const sql = db()
  await sql.transaction([
    sql`
      INSERT INTO user_metrics (user_id, expertise, aura_tech)
      VALUES (${userId}, ${expertise}, ${auraTech})
      ON CONFLICT (user_id) DO NOTHING
    `,
    sql`
      INSERT INTO metrics_history (user_id, action, expertise, aura_tech)
      VALUES (${userId}, 'register', ${expertise}, ${auraTech})
    `,
  ])

  return getMetrics(userId)
}

export async function addReward(
  userId: string,
  action: ActionType,
  contactArchetype?: Archetype,
  userArchetype?: Archetype,
): Promise<PlayerMetrics> {
  const reward = computeReward(action, contactArchetype, userArchetype)
  const sql = db()

  await sql.transaction([
    sql`
      INSERT INTO user_metrics (user_id, expertise, aura_tech)
      VALUES (${userId}, ${reward.expertise}, ${reward.auraTech})
      ON CONFLICT (user_id) DO UPDATE
      SET expertise = user_metrics.expertise + EXCLUDED.expertise,
          aura_tech = user_metrics.aura_tech + EXCLUDED.aura_tech,
          updated_at = now()
    `,
    sql`
      INSERT INTO metrics_history (user_id, action, expertise, aura_tech)
      VALUES (${userId}, ${action}, ${reward.expertise}, ${reward.auraTech})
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

  await upsertDelta(userId, expertise, auraTech)
  await insertHistory(userId, 'mission_complete', expertise, auraTech)
  return getMetrics(userId)
}
