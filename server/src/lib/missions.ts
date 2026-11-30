import { db, queryRows } from '../db.ts'
import { addOwned } from './inventory.ts'
import { addCustomReward, getMetrics, type PlayerMetrics } from './metrics.ts'

export const MISSION_TYPES = ['base', 'contextual', 'qr'] as const
export const OBJECTIVE_TYPES = [
  'contacts',
  'battles',
  'battle_wins',
  'talks',
  'archetypes',
  'achievements',
  'expertise',
  'aura',
] as const

export type MissionType = (typeof MISSION_TYPES)[number]
export type ObjectiveType = (typeof OBJECTIVE_TYPES)[number]

export interface MissionDefinition {
  id: string
  name: string
  description: string
  type: MissionType
  objective: { type: ObjectiveType; target: number }
  reward: { expertise: number; auraTech: number; objectId?: string }
  isActive: boolean
}

export interface MissionProgress {
  mission: MissionDefinition
  status: 'active' | 'completed'
  current: number
  target: number
  completedAt?: string
}

export interface MissionCheckResult {
  completed: MissionDefinition[]
  metrics: PlayerMetrics
  grantedObjectIds: string[]
}

export interface MissionContext {
  metrics: PlayerMetrics
  contactCount: number
  battleCount: number
  battleWins: number
  talkCount: number
  uniqueArchetypesContacted: number
  achievementCount: number
}

interface MissionRow {
  id: string
  name: string
  description: string
  type: string
  objective_type: string
  objective_target: number
  reward_expertise: number
  reward_aura_tech: number
  reward_object_id: string | null
  is_active: boolean
}

interface CompletionRow {
  mission_id: string
  completed_at: Date | string
}

export function toMission(row: MissionRow): MissionDefinition {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    type: row.type as MissionType,
    objective: {
      type: row.objective_type as ObjectiveType,
      target: row.objective_target,
    },
    reward: {
      expertise: row.reward_expertise,
      auraTech: row.reward_aura_tech,
      objectId: row.reward_object_id ?? undefined,
    },
    isActive: row.is_active,
  }
}

export async function listDefinitions(): Promise<MissionDefinition[]> {
  const sql = db()
  const rows = await sql`
    SELECT id, name, description, type, objective_type, objective_target,
           reward_expertise, reward_aura_tech, reward_object_id, is_active
    FROM mission_definitions
    ORDER BY created_at ASC, id ASC
  ` as MissionRow[]

  return rows.map(toMission)
}

async function listCompletions(userId: string): Promise<Map<string, string>> {
  const sql = db()
  const rows = await sql`
    SELECT mission_id, completed_at
    FROM user_missions
    WHERE user_id = ${userId} AND status = 'completed'
  ` as CompletionRow[]

  return new Map(rows.map((row) => [
    row.mission_id,
    row.completed_at instanceof Date
      ? row.completed_at.toISOString()
      : new Date(row.completed_at).toISOString(),
  ]))
}

export async function loadContext(userId: string): Promise<MissionContext> {
  const sql = db()

  const [metrics, rows] = await Promise.all([
    getMetrics(userId),
    queryRows<{
      contact_count: number
      battle_count: number
      battle_wins: number
      talk_count: number
      archetypes: number
      achievement_count: number
    }>(sql`
      SELECT
        (SELECT count(*) FROM contacts WHERE user_id = ${userId})::int AS contact_count,
        (SELECT count(*) FROM battles WHERE user_id = ${userId})::int AS battle_count,
        (
          SELECT count(*) FROM battles
          WHERE user_id = ${userId} AND outcome = 'win'
        )::int AS battle_wins,
        (SELECT count(*) FROM checkins WHERE user_id = ${userId})::int AS talk_count,
        (
          SELECT count(DISTINCT u.archetype)
          FROM contacts c
          JOIN users u ON u.id = c.contact_user_id
          WHERE c.user_id = ${userId}
        )::int AS archetypes,
        (
          SELECT count(*) FROM user_achievements WHERE user_id = ${userId}
        )::int AS achievement_count
    `),
  ])

  const counts = rows[0]
  return {
    metrics,
    contactCount: counts?.contact_count ?? 0,
    battleCount: counts?.battle_count ?? 0,
    battleWins: counts?.battle_wins ?? 0,
    talkCount: counts?.talk_count ?? 0,
    uniqueArchetypesContacted: counts?.archetypes ?? 0,
    achievementCount: counts?.achievement_count ?? 0,
  }
}

export function progressValue(objective: ObjectiveType, context: MissionContext): number {
  switch (objective) {
    case 'contacts':
      return context.contactCount
    case 'battles':
      return context.battleCount
    case 'battle_wins':
      return context.battleWins
    case 'talks':
      return context.talkCount
    case 'archetypes':
      return context.uniqueArchetypesContacted
    case 'achievements':
      return context.achievementCount
    case 'expertise':
      return context.metrics.expertise
    case 'aura':
      return context.metrics.auraTech
  }
}

export async function listProgress(userId: string): Promise<MissionProgress[]> {
  const [definitions, completions, context] = await Promise.all([
    listDefinitions(),
    listCompletions(userId),
    loadContext(userId),
  ])

  return definitions
    .filter((mission) => mission.isActive || completions.has(mission.id))
    .map((mission) => {
      const completedAt = completions.get(mission.id)
      return {
        mission,
        status: completedAt ? 'completed' : 'active',
        current: progressValue(mission.objective.type, context),
        target: mission.objective.target,
        completedAt,
      }
    })
}

export async function checkAndComplete(userId: string): Promise<MissionCheckResult> {
  const sql = db()
  const [definitions, completions, context] = await Promise.all([
    listDefinitions(),
    listCompletions(userId),
    loadContext(userId),
  ])

  const pending = definitions.filter((mission) => (
    mission.isActive &&
    !completions.has(mission.id) &&
    progressValue(mission.objective.type, context) >= mission.objective.target
  ))

  if (pending.length === 0) {
    return { completed: [], metrics: context.metrics, grantedObjectIds: [] }
  }

  const queries = pending.map((mission) =>
    sql`
    INSERT INTO user_missions (user_id, mission_id, status, progress, completed_at)
    VALUES (${userId}, ${mission.id}, 'completed', ${mission.objective.target}, now())
    ON CONFLICT (user_id, mission_id) DO NOTHING
    RETURNING mission_id
  `
  )

  const results = await sql.transaction(queries) as { mission_id: string }[][]
  const inserted = new Set(results.flat().map((row) => row.mission_id))
  const completed = pending.filter((mission) => inserted.has(mission.id))

  if (completed.length === 0) {
    return { completed: [], metrics: context.metrics, grantedObjectIds: [] }
  }

  const expertise = completed.reduce((total, mission) => total + mission.reward.expertise, 0)
  const auraTech = completed.reduce((total, mission) => total + mission.reward.auraTech, 0)
  const metrics = await addCustomReward(userId, expertise, auraTech)

  const grantedObjectIds: string[] = []
  for (const mission of completed) {
    if (!mission.reward.objectId) continue
    const granted = await addOwned(userId, mission.reward.objectId, 'mission')
    if (granted) grantedObjectIds.push(mission.reward.objectId)
  }

  return { completed, metrics, grantedObjectIds }
}
