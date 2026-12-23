import type { RankingsRepository } from '../ports/rankings-repository'
import type {
  Ranking,
  RankingCategory,
  RankingEntry,
  RankingOptions,
} from '../../lib/rankings'
import { archetypeForExpertiseCategory } from '../../lib/rankings'
import { computeLevel } from '../../lib/level'
import type { Archetype } from '../../monster/types'
import type { PlayerMetrics } from '../../lib/metrics'
import type { BattleResult } from '../../lib/battle'
import { localAchievementsRepository } from './achievements-repository'
import { localBattlesRepository } from './battles-repository'
import { localMetricsRepository } from './metrics-repository'
import { localUserRepository } from './user-repository'

const DEFAULT_LIMIT = 20

interface RankingCandidate {
  userId: string
  name: string
  email: string
  archetype: Archetype
  score: number
  level: number
  responseTimes: number[]
}

function scoreFor(
  category: RankingCategory,
  metrics: PlayerMetrics,
  wins: number,
): number {
  if (category === 'expertise') return metrics.expertise
  if (category === 'aura') return metrics.auraTech
  if (category === 'wins') return wins
  const archetype = archetypeForExpertiseCategory(category)
  return archetype ? (metrics.expertiseByArchetype[archetype] ?? 0) : 0
}

/** Tiempos de respuesta del jugador en orden cronológico (todas las batallas). */
function collectResponseTimes(battles: BattleResult[]): number[] {
  const times: number[] = []
  for (const battle of battles) {
    for (const round of battle.rounds) {
      if (Number.isFinite(round.playerTimeMs) && round.playerTimeMs >= 0) {
        times.push(round.playerTimeMs)
      }
    }
  }
  return times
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
export function compareRankingCandidates(left: RankingCandidate, right: RankingCandidate): number {
  if (left.score !== right.score) return right.score - left.score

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

async function getByCategory(
  category: RankingCategory,
  options: RankingOptions = {},
): Promise<Ranking> {
  const users = await localUserRepository.list()

  const candidates: RankingCandidate[] = await Promise.all(users.map(async (user) => {
    const [metrics, battles, achievements] = await Promise.all([
      localMetricsRepository.get(user.id),
      localBattlesRepository.list(user.id),
      localAchievementsRepository.listUnlocked(user.id).catch(() => []),
    ])
    const wins = battles.filter(battle => battle.outcome === 'win').length

    return {
      userId: user.id,
      name: user.name,
      email: user.email,
      archetype: user.archetype,
      score: scoreFor(category, metrics, wins),
      level: computeLevel({
        expertise: metrics.expertise,
        wins,
        achievements: achievements.length,
      }),
      responseTimes: collectResponseTimes(battles),
    }
  }))

  candidates.sort(compareRankingCandidates)

  const ranked: RankingEntry[] = candidates.map((candidate, index) => ({
    userId: candidate.userId,
    name: candidate.name,
    email: candidate.email,
    archetype: candidate.archetype,
    score: candidate.score,
    level: candidate.level,
    rank: index + 1,
  }))
  const limit = Math.max(0, Math.floor(options.limit ?? DEFAULT_LIMIT))
  const currentUser = options.currentUserId
    ? ranked.find(entry => entry.userId === options.currentUserId) ?? null
    : null

  return {
    category,
    entries: ranked.slice(0, limit),
    currentUser,
  }
}

export const localRankingsRepository: RankingsRepository = {
  getByCategory,
}
