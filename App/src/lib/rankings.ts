import { ARCHETYPES } from './constants'
import type { Archetype } from '../monster/types'
import type { FeatureFlagKey } from './feature-flags'

export type ArchetypeRankingCategory = `expertise_${Archetype}`

export type RankingCategory =
  | 'expertise'
  | ArchetypeRankingCategory
  | 'wins'
  | 'aura'

export const RANKING_CATEGORIES: readonly RankingCategory[] = [
  'expertise',
  ...ARCHETYPES.map(item => `expertise_${item.key}` as ArchetypeRankingCategory),
  'wins',
  'aura',
]

export interface RankingCategoryMeta {
  category: RankingCategory
  label: string
  shortLabel: string
  icon: string
  /** Flag de «Pantalla del evento» que controla este panel de ranking. */
  flag: FeatureFlagKey
}

const EXPERTISE_SHORT_LABELS: Record<Archetype, string> = {
  developer: 'Developer',
  ux: 'UX',
  devops: 'DevOps',
  qa: 'QA',
  product: 'Product',
  management: 'Management',
  ia: 'IA',
  multiclass: 'Multiclass',
}

export const RANKING_META: readonly RankingCategoryMeta[] = [
  {
    category: 'expertise',
    label: 'Expertise total',
    shortLabel: 'Total',
    icon: '⚡',
    flag: 'resultsRankingsExpertise',
  },
  ...ARCHETYPES.map(item => ({
    category: `expertise_${item.key}` as ArchetypeRankingCategory,
    label: `Expertise ${item.name}`,
    shortLabel: EXPERTISE_SHORT_LABELS[item.key],
    icon: item.icon,
    flag: `resultsRankingsExpertise${item.key.charAt(0).toUpperCase()}${item.key.slice(1)}` as FeatureFlagKey,
  })),
  {
    category: 'wins',
    label: 'Victorias',
    shortLabel: 'Victorias',
    icon: '⚔️',
    flag: 'resultsRankingsWins',
  },
  {
    category: 'aura',
    label: 'Aura Tech',
    shortLabel: 'Aura',
    icon: '✨',
    flag: 'resultsRankingsAura',
  },
]

export function rankingMetaFor(category: RankingCategory): RankingCategoryMeta {
  return RANKING_META.find(meta => meta.category === category) ?? RANKING_META[0]
}

export function expertiseCategoryFor(archetype: Archetype): ArchetypeRankingCategory {
  return `expertise_${archetype}`
}

export function archetypeForExpertiseCategory(category: RankingCategory): Archetype | null {
  if (!category.startsWith('expertise_')) return null
  const candidate = category.slice('expertise_'.length)
  return ARCHETYPES.find(item => item.key === candidate)?.key ?? null
}

export interface RankingEntry {
  rank: number
  userId: string
  name: string
  email: string
  archetype: Archetype
  score: number
  level: number
}

export interface Ranking {
  category: RankingCategory
  entries: RankingEntry[]
  currentUser: RankingEntry | null
}

export interface RankingOptions {
  limit?: number
  currentUserId?: string
}
