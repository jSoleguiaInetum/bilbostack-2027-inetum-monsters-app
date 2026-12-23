import { db, queryRows } from '../db.ts'
import { ARCHETYPES, type Archetype } from './validation.ts'
import { computeLevel } from './level.ts'

export type ArchetypeRankingCategory = `expertise_${Archetype}`

export type RankingCategory =
  | 'expertise'
  | ArchetypeRankingCategory
  | 'wins'
  | 'aura'

export const RANKING_CATEGORIES: readonly RankingCategory[] = [
  'expertise',
  ...ARCHETYPES.map((archetype) => `expertise_${archetype}` as ArchetypeRankingCategory),
  'wins',
  'aura',
]

export interface RankingCandidate {
  userId: string
  name: string
  email: string
  archetype: string
  expertise: number
  expertiseByArchetype: Record<Archetype, number>
  auraTech: number
  contactCount: number
  battleCount: number
  winCount: number
  achievementCount: number
  /** Tiempos de respuesta del jugador en orden cronológico (todas las batallas). */
  responseTimes: number[]
  level: number
}

export interface RankingEntry {
  rank: number
  userId: string
  name: string
  email: string
  archetype: string
  score: number
  level: number
}

export interface Ranking {
  category: RankingCategory
  entries: RankingEntry[]
  currentUser: RankingEntry | null
}

interface CandidateRow {
  user_id: string
  name: string
  email: string
  archetype: string
  expertise: number
  expertise_developer: number
  expertise_ux: number
  expertise_devops: number
  expertise_qa: number
  expertise_product: number
  expertise_management: number
  expertise_ia: number
  expertise_multiclass: number
  aura_tech: number
  contact_count: number
  battle_count: number
  win_count: number
  achievement_count: number
}

interface ResponseTimeRow {
  user_id: string
  player_time_ms: number
}

export function isRankingCategory(value: unknown): value is RankingCategory {
  return typeof value === 'string' && RANKING_CATEGORIES.includes(value as RankingCategory)
}

export function archetypeForExpertiseCategory(category: RankingCategory): Archetype | null {
  if (!category.startsWith('expertise_')) return null
  const candidate = category.slice('expertise_'.length)
  return ARCHETYPES.includes(candidate as Archetype) ? candidate as Archetype : null
}

function toExpertiseByArchetype(row: CandidateRow): Record<Archetype, number> {
  const byArchetype = {} as Record<Archetype, number>
  for (const archetype of ARCHETYPES) {
    const column = `expertise_${archetype}` as keyof CandidateRow
    const value = row[column]
    byArchetype[archetype] = typeof value === 'number' ? Math.max(0, Math.trunc(value)) : 0
  }
  return byArchetype
}

export async function loadRankingCandidates(): Promise<RankingCandidate[]> {
  const sql = db()
  const [rows, timeRows] = await Promise.all([
    queryRows<CandidateRow>(sql`
      SELECT
        u.id AS user_id,
        u.name,
        u.email,
        u.archetype,
        COALESCE(m.expertise, 0)::int AS expertise,
        COALESCE(m.expertise_developer, 0)::int AS expertise_developer,
        COALESCE(m.expertise_ux, 0)::int AS expertise_ux,
        COALESCE(m.expertise_devops, 0)::int AS expertise_devops,
        COALESCE(m.expertise_qa, 0)::int AS expertise_qa,
        COALESCE(m.expertise_product, 0)::int AS expertise_product,
        COALESCE(m.expertise_management, 0)::int AS expertise_management,
        COALESCE(m.expertise_ia, 0)::int AS expertise_ia,
        COALESCE(m.expertise_multiclass, 0)::int AS expertise_multiclass,
        COALESCE(m.aura_tech, 0)::int AS aura_tech,
        (SELECT count(*) FROM contacts c WHERE c.user_id = u.id)::int AS contact_count,
        (SELECT count(*) FROM battles b WHERE b.user_id = u.id)::int AS battle_count,
        (
          SELECT count(*) FROM battles b
          WHERE b.user_id = u.id AND b.outcome = 'win'
        )::int AS win_count,
        (
          SELECT count(*) FROM user_achievements ua WHERE ua.user_id = u.id
        )::int AS achievement_count
      FROM users u
      LEFT JOIN user_metrics m ON m.user_id = u.id
    `),
    queryRows<ResponseTimeRow>(sql`
      SELECT b.user_id, (t.round->>'playerTimeMs')::float AS player_time_ms
      FROM battles b
      CROSS JOIN LATERAL jsonb_array_elements(b.rounds) WITH ORDINALITY AS t(round, ord)
      WHERE jsonb_typeof(t.round) = 'object'
        AND (t.round->>'playerTimeMs') ~ '^[0-9]+(\\.[0-9]+)?$'
      ORDER BY b.user_id ASC, b.fought_at ASC, b.id ASC, t.ord ASC
    `),
  ])

  const timesByUser = new Map<string, number[]>()
  for (const row of timeRows) {
    const value = Number(row.player_time_ms)
    if (!Number.isFinite(value) || value < 0) continue
    const list = timesByUser.get(row.user_id) ?? []
    list.push(value)
    timesByUser.set(row.user_id, list)
  }

  return rows.map((row) => {
    const expertiseByArchetype = toExpertiseByArchetype(row)
    return {
      userId: row.user_id,
      name: row.name,
      email: row.email,
      archetype: row.archetype,
      expertise: row.expertise,
      expertiseByArchetype,
      auraTech: row.aura_tech,
      contactCount: row.contact_count,
      battleCount: row.battle_count,
      winCount: row.win_count,
      achievementCount: row.achievement_count,
      responseTimes: timesByUser.get(row.user_id) ?? [],
      level: computeLevel({
        expertise: row.expertise,
        wins: row.win_count,
        achievements: row.achievement_count,
      }),
    }
  })
}

export function scoreFor(category: RankingCategory, candidate: RankingCandidate): number {
  if (category === 'expertise') return candidate.expertise
  if (category === 'aura') return candidate.auraTech
  if (category === 'wins') return candidate.winCount
  const archetype = archetypeForExpertiseCategory(category)
  return archetype ? candidate.expertiseByArchetype[archetype] ?? 0 : 0
}

function totalTime(times: number[]): number {
  return times.reduce((sum, time) => sum + time, 0)
}

function compareTimes(left: number[], right: number[]): number {
  const leftTotal = totalTime(left)
  const rightTotal = totalTime(right)
  if (leftTotal !== rightTotal) return leftTotal - rightTotal

  const leftMean = left.length > 0 ? leftTotal / left.length : 0
  const rightMean = right.length > 0 ? rightTotal / right.length : 0
  if (leftMean !== rightMean) return leftMean - rightMean

  const shared = Math.min(left.length, right.length)
  for (let index = 0; index < shared; index++) {
    if (left[index] !== right[index]) return left[index] - right[index]
  }
  return left.length - right.length
}

/**
 * Desempate multinivel (decisión 2026-12-23): puntuación desc, tiempo total
 * asc, tiempo medio asc, tiempos concretos asc, nombre y userId. Quien no
 * tiene tiempos de respuesta queda detrás de quien sí los tiene.
 */
export function compareRankingCandidates(
  left: RankingCandidate,
  right: RankingCandidate,
  category: RankingCategory,
): number {
  const scoreOrder = scoreFor(category, right) - scoreFor(category, left)
  if (scoreOrder !== 0) return scoreOrder

  const leftHasTimes = left.responseTimes.length > 0
  const rightHasTimes = right.responseTimes.length > 0
  if (leftHasTimes !== rightHasTimes) return leftHasTimes ? -1 : 1
  if (leftHasTimes && rightHasTimes) {
    const timeOrder = compareTimes(left.responseTimes, right.responseTimes)
    if (timeOrder !== 0) return timeOrder
  }

  return left.name.localeCompare(right.name, 'es')
    || left.userId.localeCompare(right.userId)
}

export function buildRanking(
  candidates: RankingCandidate[],
  category: RankingCategory,
  limit: number,
  currentUserId?: string,
): Ranking {
  const ordered = [...candidates].sort((left, right) =>
    compareRankingCandidates(left, right, category)
  )

  const ranked: RankingEntry[] = ordered.map((candidate, index) => ({
    rank: index + 1,
    userId: candidate.userId,
    name: candidate.name,
    email: candidate.email,
    archetype: candidate.archetype,
    score: scoreFor(category, candidate),
    level: candidate.level,
  }))

  return {
    category,
    entries: ranked.slice(0, Math.max(0, Math.floor(limit))),
    currentUser: currentUserId
      ? ranked.find((entry) => entry.userId === currentUserId) ?? null
      : null,
  }
}
