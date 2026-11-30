import { db, queryRows } from '../db.ts'
import { notFound } from '../errors.ts'
import {
  asRecord,
  isoOrNow,
  optionalString,
  requireBoolean,
  requireInteger,
  requireOneOf,
  requireString,
} from './http.ts'
import { getMetrics, type PlayerMetrics } from './metrics.ts'

export const CONDITION_TYPES = [
  'contacts',
  'battles',
  'battle_wins',
  'archetypes',
  'expertise',
  'aura',
  'total',
] as const

export type ConditionType = (typeof CONDITION_TYPES)[number]

export interface AchievementDefinition {
  id: string
  name: string
  description: string
  icon: string
  hidden: boolean
  objectId?: string
  isActive: boolean
  conditionType?: ConditionType
  conditionTarget?: number
}

export interface AchievementDefinitionInput {
  name: string
  description: string
  icon: string
  hidden: boolean
  objectId?: string
  isActive: boolean
  conditionType: ConditionType
  conditionTarget: number
}

export interface UnlockedAchievement {
  id: string
  unlockedAt: string
  objectId?: string
}

export interface AchievementContext {
  metrics: PlayerMetrics
  contactCount: number
  battleCount: number
  battleWins: number
  uniqueArchetypesContacted: number
}

interface DefinitionRow {
  id: string
  name: string
  description: string
  icon: string
  hidden: boolean
  object_id: string | null
  is_active: boolean
  condition_type: string | null
  condition_target: number | null
}

interface UnlockedRow {
  achievement_id: string
  unlocked_at: Date | string
  object_id: string | null
}

function toDefinition(row: DefinitionRow): AchievementDefinition {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    icon: row.icon,
    hidden: row.hidden,
    objectId: row.object_id ?? undefined,
    isActive: row.is_active,
    conditionType: row.condition_type ? (row.condition_type as ConditionType) : undefined,
    conditionTarget: row.condition_target ?? undefined,
  }
}

function toUnlocked(row: UnlockedRow): UnlockedAchievement {
  return {
    id: row.achievement_id,
    unlockedAt: row.unlocked_at instanceof Date
      ? row.unlocked_at.toISOString()
      : new Date(row.unlocked_at).toISOString(),
    objectId: row.object_id ?? undefined,
  }
}

export function parseDefinitionInput(body: unknown): AchievementDefinitionInput {
  const input = asRecord(body)
  return {
    name: requireString(input.name, 'name', { max: 100 }),
    description: requireString(input.description, 'description', { min: 0, max: 500 }),
    icon: requireString(input.icon, 'icon', { max: 16 }),
    hidden: requireBoolean(input.hidden, 'hidden'),
    objectId: optionalString(input.objectId, 'objectId', { max: 100 }),
    isActive: requireBoolean(input.isActive, 'isActive'),
    conditionType: requireOneOf(input.conditionType, 'Tipo de condición', CONDITION_TYPES),
    conditionTarget: requireInteger(input.conditionTarget, 'conditionTarget', { min: 1 }),
  }
}

export async function listDefinitions(includeInactive = false): Promise<AchievementDefinition[]> {
  const sql = db()
  const rows = await sql`
    SELECT id, name, description, icon, hidden, object_id, is_active,
           condition_type, condition_target
    FROM achievement_definitions
    WHERE ${includeInactive}::boolean = true OR is_active = true
    ORDER BY created_at ASC, id ASC
  ` as DefinitionRow[]

  return rows.map(toDefinition)
}

export async function createDefinition(
  input: AchievementDefinitionInput,
): Promise<AchievementDefinition> {
  const sql = db()
  const id = `achievement-${crypto.randomUUID()}`

  const rows = await sql`
    INSERT INTO achievement_definitions (
      id, name, description, icon, hidden, object_id, is_active,
      condition_type, condition_target
    )
    VALUES (
      ${id}, ${input.name}, ${input.description}, ${input.icon}, ${input.hidden},
      ${input.objectId ?? null}, ${input.isActive}, ${input.conditionType},
      ${input.conditionTarget}
    )
    RETURNING id, name, description, icon, hidden, object_id, is_active,
              condition_type, condition_target
  ` as DefinitionRow[]

  return toDefinition(rows[0])
}

export async function updateDefinition(
  id: string,
  input: AchievementDefinitionInput,
): Promise<AchievementDefinition> {
  const sql = db()
  const rows = await sql`
    UPDATE achievement_definitions
    SET name = ${input.name},
        description = ${input.description},
        icon = ${input.icon},
        hidden = ${input.hidden},
        object_id = ${input.objectId ?? null},
        is_active = ${input.isActive},
        condition_type = ${input.conditionType},
        condition_target = ${input.conditionTarget},
        updated_at = now()
    WHERE id = ${id}
    RETURNING id, name, description, icon, hidden, object_id, is_active,
              condition_type, condition_target
  ` as DefinitionRow[]

  const row = rows[0]
  if (!row) throw notFound('Logro no encontrado')
  return toDefinition(row)
}

export async function deleteDefinition(id: string): Promise<void> {
  const sql = db()
  const rows = await sql`
    DELETE FROM achievement_definitions WHERE id = ${id} RETURNING id
  ` as { id: string }[]

  if (rows.length === 0) throw notFound('Logro no encontrado')
}

export async function listUnlocked(userId: string): Promise<UnlockedAchievement[]> {
  const sql = db()
  const rows = await sql`
    SELECT achievement_id, unlocked_at, object_id
    FROM user_achievements
    WHERE user_id = ${userId}
    ORDER BY unlocked_at ASC, achievement_id ASC
  ` as UnlockedRow[]

  return rows.map(toUnlocked)
}

export async function loadContext(userId: string): Promise<AchievementContext> {
  const sql = db()

  const [metrics, rows] = await Promise.all([
    getMetrics(userId),
    queryRows<{
      contact_count: number
      battle_count: number
      battle_wins: number
      archetypes: number
    }>(sql`
      SELECT
        (SELECT count(*) FROM contacts WHERE user_id = ${userId})::int AS contact_count,
        (SELECT count(*) FROM battles WHERE user_id = ${userId})::int AS battle_count,
        (
          SELECT count(*) FROM battles
          WHERE user_id = ${userId} AND outcome = 'win'
        )::int AS battle_wins,
        (
          SELECT count(DISTINCT u.archetype)
          FROM contacts c
          JOIN users u ON u.id = c.contact_user_id
          WHERE c.user_id = ${userId}
        )::int AS archetypes
    `),
  ])

  const counts = rows[0]
  return {
    metrics,
    contactCount: counts?.contact_count ?? 0,
    battleCount: counts?.battle_count ?? 0,
    battleWins: counts?.battle_wins ?? 0,
    uniqueArchetypesContacted: counts?.archetypes ?? 0,
  }
}

export function progressValue(type: ConditionType, context: AchievementContext): number {
  switch (type) {
    case 'contacts':
      return context.contactCount
    case 'battles':
      return context.battleCount
    case 'battle_wins':
      return context.battleWins
    case 'archetypes':
      return context.uniqueArchetypesContacted
    case 'expertise':
      return context.metrics.expertise
    case 'aura':
      return context.metrics.auraTech
    case 'total':
      return context.metrics.expertise + context.metrics.auraTech
  }
}

export function matches(
  definition: AchievementDefinition,
  context: AchievementContext,
): boolean {
  if (!definition.conditionType) return false
  return progressValue(definition.conditionType, context) >= (definition.conditionTarget ?? 0)
}

export async function replaceUnlocked(
  userId: string,
  entries: UnlockedAchievement[],
): Promise<void> {
  const sql = db()
  const queries = [sql`DELETE FROM user_achievements WHERE user_id = ${userId}`]

  for (const entry of entries) {
    queries.push(sql`
      INSERT INTO user_achievements (user_id, achievement_id, unlocked_at, object_id)
      VALUES (${userId}, ${entry.id}, ${entry.unlockedAt}, ${entry.objectId ?? null})
      ON CONFLICT (user_id, achievement_id) DO NOTHING
    `)
  }

  await sql.transaction(queries)
}

export function parseUnlockedEntry(value: unknown): UnlockedAchievement {
  const entry = asRecord(value)
  return {
    id: requireString(entry.id, 'id', { max: 100 }),
    unlockedAt: isoOrNow(entry.unlockedAt),
    objectId: optionalString(entry.objectId, 'objectId', { max: 100 }),
  }
}

export async function checkAndUnlock(userId: string): Promise<UnlockedAchievement[]> {
  const sql = db()
  const [definitions, unlocked, context] = await Promise.all([
    listDefinitions(false),
    listUnlocked(userId),
    loadContext(userId),
  ])

  const unlockedIds = new Set(unlocked.map((achievement) => achievement.id))
  const newlyUnlocked = definitions.filter((definition) => (
    definition.isActive &&
    !unlockedIds.has(definition.id) &&
    matches(definition, context)
  ))

  if (newlyUnlocked.length === 0) return []

  const queries = newlyUnlocked.map((definition) =>
    sql`
    INSERT INTO user_achievements (user_id, achievement_id, object_id)
    VALUES (${userId}, ${definition.id}, ${definition.objectId ?? null})
    ON CONFLICT (user_id, achievement_id) DO NOTHING
    RETURNING achievement_id, unlocked_at, object_id
  `
  )

  const results = await sql.transaction(queries) as UnlockedRow[][]
  return results.flat().map(toUnlocked)
}
