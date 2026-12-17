import { db, queryRows } from '../db.ts'
import {
  buildRanking,
  loadRankingCandidates,
  RANKING_CATEGORIES,
  type RankingCandidate,
  type RankingCategory,
  type RankingEntry,
} from './rankings.ts'
import { generateMonsterParams, getEvolutionStage, type MonsterParams } from './monster.ts'

const EVOLUTION_THRESHOLDS = [0, 20, 60, 120]

interface HistoryRow {
  user_id: string
  expertise: number
  aura_tech: number
  created_at: Date | string
}

interface EvolutionAccumulator {
  stage: number
  evolvedAt: string
  totalPoints: number
}

export interface DashboardStats {
  totalUsers: number
  totalBattles: number
  totalContacts: number
  totalAchievements: number
}

export interface RecentEvolution {
  userId: string
  name: string
  archetype: string
  stage: number
  totalPoints: number
  evolvedAt: string
}

export interface PublicDashboard {
  stats: DashboardStats
  rankings: Record<RankingCategory, RankingEntry[]>
  recentEvolutions: RecentEvolution[]
}

export interface AdminDashboard {
  stats: DashboardStats & { averageExpertise: number; averageAuraTech: number }
}

/**
 * Participante de la pantalla pública de evento (`/dashboard/participants`):
 * monster params ya resueltos para no exponer el email del usuario.
 */
export interface EventParticipant {
  userId: string
  name: string
  archetype: string
  stage: number
  totalPoints: number
  monster: MonsterParams
}

function stageForTotal(total: number): number {
  let stage = 0
  for (let index = 0; index < EVOLUTION_THRESHOLDS.length; index++) {
    if (total >= EVOLUTION_THRESHOLDS[index]) stage = index
  }
  return stage
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function sum(
  candidates: RankingCandidate[],
  pick: (candidate: RankingCandidate) => number,
): number {
  return candidates.reduce((total, candidate) => total + pick(candidate), 0)
}

async function countAchievements(): Promise<number> {
  const sql = db()
  const rows = await sql`SELECT count(*)::int AS count FROM user_achievements` as {
    count: number
  }[]
  return rows[0]?.count ?? 0
}

export async function getPublicDashboard(
  rankingsLimit: number,
  evolutionsLimit: number,
): Promise<PublicDashboard> {
  const sql = db()
  const [candidates, history, totalAchievements] = await Promise.all([
    loadRankingCandidates(),
    queryRows<HistoryRow>(sql`
      SELECT user_id, expertise, aura_tech, created_at
      FROM metrics_history
      ORDER BY user_id ASC, created_at ASC, id ASC
    `),
    countAchievements(),
  ])

  const rankings = {} as Record<RankingCategory, RankingEntry[]>
  for (const category of RANKING_CATEGORIES) {
    rankings[category] = buildRanking(candidates, category, rankingsLimit).entries
  }

  const evolutions = new Map<string, EvolutionAccumulator>()
  const running = new Map<string, { expertise: number; auraTech: number }>()

  for (const entry of history) {
    const current = running.get(entry.user_id) ?? { expertise: 0, auraTech: 0 }
    current.expertise += entry.expertise
    current.auraTech += entry.aura_tech
    running.set(entry.user_id, current)

    const total = current.expertise + current.auraTech
    const nextStage = stageForTotal(total)
    const previous = evolutions.get(entry.user_id)

    if (nextStage > (previous?.stage ?? 0)) {
      evolutions.set(entry.user_id, {
        stage: nextStage,
        evolvedAt: toIso(entry.created_at),
        totalPoints: total,
      })
    }
  }

  const usersById = new Map(candidates.map((candidate) => [candidate.userId, candidate]))
  const recentEvolutions: RecentEvolution[] = []

  for (const [userId, evolution] of evolutions) {
    const user = usersById.get(userId)
    if (!user) continue
    recentEvolutions.push({
      userId,
      name: user.name,
      archetype: user.archetype,
      stage: evolution.stage,
      totalPoints: evolution.totalPoints,
      evolvedAt: evolution.evolvedAt,
    })
  }

  recentEvolutions.sort((left, right) => (
    right.evolvedAt.localeCompare(left.evolvedAt) ||
    left.userId.localeCompare(right.userId)
  ))

  return {
    stats: {
      totalUsers: candidates.length,
      totalBattles: sum(candidates, (candidate) => candidate.battleCount),
      totalContacts: sum(candidates, (candidate) => candidate.contactCount),
      totalAchievements,
    },
    rankings,
    recentEvolutions: recentEvolutions.slice(0, Math.max(0, Math.floor(evolutionsLimit))),
  }
}

export async function getAdminDashboard(): Promise<AdminDashboard> {
  const sql = db()
  const [statsRows, averageRows] = await Promise.all([
    queryRows<{
      total_users: number
      total_battles: number
      total_contacts: number
      total_achievements: number
    }>(sql`
      SELECT
        (SELECT count(*) FROM users)::int AS total_users,
        (SELECT count(*) FROM battles)::int AS total_battles,
        (SELECT count(*) FROM contacts)::int AS total_contacts,
        (SELECT count(*) FROM user_achievements)::int AS total_achievements
    `),
    queryRows<{ average_expertise: number; average_aura_tech: number }>(sql`
      SELECT
        COALESCE(sum(expertise), 0)::float / GREATEST((SELECT count(*) FROM users), 1)
          AS average_expertise,
        COALESCE(sum(aura_tech), 0)::float / GREATEST((SELECT count(*) FROM users), 1)
          AS average_aura_tech
      FROM user_metrics
    `),
  ])

  const stats = statsRows[0]
  const averages = averageRows[0]

  return {
    stats: {
      totalUsers: stats?.total_users ?? 0,
      totalBattles: stats?.total_battles ?? 0,
      totalContacts: stats?.total_contacts ?? 0,
      totalAchievements: stats?.total_achievements ?? 0,
      averageExpertise: Number(averages?.average_expertise ?? 0),
      averageAuraTech: Number(averages?.average_aura_tech ?? 0),
    },
  }
}

/**
 * Participantes de la pantalla pública de evento, ordenados por puntos
 * totales. Devuelve los parámetros del monstruo resueltos en servidor para
 * que el carrusel no necesite el email de nadie.
 */
export async function getEventParticipants(limit: number): Promise<EventParticipant[]> {
  const candidates = await loadRankingCandidates()
  const sorted = candidates
    .sort((left, right) => {
      const leftTotal = left.expertise + left.auraTech
      const rightTotal = right.expertise + right.auraTech
      return rightTotal - leftTotal || left.userId.localeCompare(right.userId)
    })
    .slice(0, Math.max(0, Math.floor(limit)))

  return Promise.all(sorted.map(async (candidate) => {
    const totalPoints = candidate.expertise + candidate.auraTech
    return {
      userId: candidate.userId,
      name: candidate.name,
      archetype: candidate.archetype,
      stage: getEvolutionStage(totalPoints).stage,
      totalPoints,
      monster: await generateMonsterParams(candidate.email),
    }
  }))
}
