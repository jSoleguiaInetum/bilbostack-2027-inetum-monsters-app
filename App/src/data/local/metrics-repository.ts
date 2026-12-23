import type { Archetype } from '../../monster/types'
import {
  applyReward,
  createInitialMetrics,
  emptyMetrics,
  normalizeExpertiseByArchetype,
  normalizeMetrics,
  totalExpertise,
} from '../../lib/metrics'
import type { ActionType, PlayerMetrics } from '../types'
import type { MetricsRepository } from '../ports/metrics-repository'
import { readJson, STORAGE_KEYS, userKey, writeJson } from './storage'
import { localUserRepository } from './user-repository'

function metricsKey(userId: string): string {
  return userKey(STORAGE_KEYS.metrics, userId)
}

async function resolveUserArchetype(userId: string): Promise<Archetype> {
  const user = await localUserRepository.getUserById(userId)
  return user?.archetype ?? 'multiclass'
}

async function get(userId: string): Promise<PlayerMetrics> {
  return normalizeMetrics(readJson<unknown>(metricsKey(userId), emptyMetrics()))
}

async function initialize(
  userId: string,
  rarityName: string,
  userArchetype: Archetype,
): Promise<PlayerMetrics> {
  const existing = await get(userId)
  if (existing.history.length > 0) return existing

  const metrics = createInitialMetrics(rarityName, userArchetype)
  writeJson(metricsKey(userId), metrics)
  return metrics
}

export async function addCustomMetricsReward(
  userId: string,
  expertise: number,
  auraTech: number,
  userArchetype?: Archetype,
): Promise<PlayerMetrics> {
  const current = await get(userId)
  if (expertise === 0 && auraTech === 0) return current

  const expertiseByArchetype = normalizeExpertiseByArchetype(current.expertiseByArchetype)
  const targetArchetype = userArchetype ?? await resolveUserArchetype(userId)
  if (expertise > 0) expertiseByArchetype[targetArchetype] += expertise

  const updated: PlayerMetrics = {
    expertise: totalExpertise(expertiseByArchetype),
    auraTech: current.auraTech + auraTech,
    expertiseByArchetype,
    history: [
      ...current.history,
      {
        action: 'mission_complete',
        expertise,
        ...(expertise > 0 ? { archetype: targetArchetype } : {}),
        auraTech,
        timestamp: new Date().toISOString(),
      },
    ],
  }
  writeJson(metricsKey(userId), updated)
  return updated
}

async function addReward(
  userId: string,
  action: ActionType,
  contactArchetype?: Archetype,
  userArchetype?: Archetype,
  expertiseArchetype?: Archetype,
): Promise<PlayerMetrics> {
  const current = await get(userId)
  const targetArchetype = userArchetype ?? await resolveUserArchetype(userId)
  const updated = applyReward(current, action, contactArchetype, targetArchetype, expertiseArchetype)
  writeJson(metricsKey(userId), updated)
  return updated
}

export const localMetricsRepository: MetricsRepository = {
  get,
  initialize,
  addReward,
}
