import { db } from '../db.ts'

export type RankingCategory = 'expertise' | 'aura' | 'contacts' | 'wins'

export const RANKING_CATEGORIES: readonly RankingCategory[] = [
  'expertise',
  'aura',
  'contacts',
  'wins',
]

export interface RankingCandidate {
  userId: string
  name: string
  email: string
  archetype: string
  expertise: number
  auraTech: number
  contactCount: number
  battleCount: number
  winCount: number
}

export interface RankingEntry {
  rank: number
  userId: string
  name: string
  email: string
  archetype: string
  score: number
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
  aura_tech: number
  contact_count: number
  battle_count: number
  win_count: number
}

export function isRankingCategory(value: unknown): value is RankingCategory {
  return typeof value === 'string' && RANKING_CATEGORIES.includes(value as RankingCategory)
}

export async function loadRankingCandidates(): Promise<RankingCandidate[]> {
  const sql = db()
  const rows = await sql`
    SELECT
      u.id AS user_id,
      u.name,
      u.email,
      u.archetype,
      COALESCE(m.expertise, 0)::int AS expertise,
      COALESCE(m.aura_tech, 0)::int AS aura_tech,
      (SELECT count(*) FROM contacts c WHERE c.user_id = u.id)::int AS contact_count,
      (SELECT count(*) FROM battles b WHERE b.user_id = u.id)::int AS battle_count,
      (
        SELECT count(*) FROM battles b
        WHERE b.user_id = u.id AND b.outcome = 'win'
      )::int AS win_count
    FROM users u
    LEFT JOIN user_metrics m ON m.user_id = u.id
  ` as CandidateRow[]

  return rows.map((row) => ({
    userId: row.user_id,
    name: row.name,
    email: row.email,
    archetype: row.archetype,
    expertise: row.expertise,
    auraTech: row.aura_tech,
    contactCount: row.contact_count,
    battleCount: row.battle_count,
    winCount: row.win_count,
  }))
}

export function scoreFor(category: RankingCategory, candidate: RankingCandidate): number {
  if (category === 'expertise') return candidate.expertise
  if (category === 'aura') return candidate.auraTech
  if (category === 'contacts') return candidate.contactCount
  return candidate.winCount
}

export function buildRanking(
  candidates: RankingCandidate[],
  category: RankingCategory,
  limit: number,
  currentUserId?: string,
): Ranking {
  const ordered = [...candidates].sort((left, right) => (
    scoreFor(category, right) - scoreFor(category, left) ||
    left.name.localeCompare(right.name, 'es') ||
    left.userId.localeCompare(right.userId)
  ))

  const ranked: RankingEntry[] = ordered.map((candidate, index) => ({
    rank: index + 1,
    userId: candidate.userId,
    name: candidate.name,
    email: candidate.email,
    archetype: candidate.archetype,
    score: scoreFor(category, candidate),
  }))

  return {
    category,
    entries: ranked.slice(0, Math.max(0, Math.floor(limit))),
    currentUser: currentUserId
      ? ranked.find((entry) => entry.userId === currentUserId) ?? null
      : null,
  }
}
