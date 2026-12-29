import { ARCHETYPES } from './constants'
import { EVOLUTION_THRESHOLDS, getEvolutionStage } from './evolution'
import { computeLevel } from './level'
import { normalizeExpertiseByArchetype } from './metrics'
import { RANKING_META } from './rankings'
import { getMonsterAssets } from '../monster/generator'
import type { Archetype, MonsterAssets, MonsterParams } from '../monster/types'
import type { PlayerMetrics } from './metrics'
import type { Achievement } from './achievements'
import type { RankingCategory } from './rankings'

/** Tarjeta cuadrada 1080×1080 estilo prototipo anterior. */
export const SHARE_CARD_WIDTH = 1080
export const SHARE_CARD_HEIGHT = 1080
export const SHARE_CARD_LAYERS = [
  'aura',
  'body',
  'pattern',
  'eyes',
  'mouth',
  'accessory',
  'badge',
] as const

export const RANKING_LABELS = Object.fromEntries(
  RANKING_META.map(meta => [meta.category, meta.label]),
) as Record<RankingCategory, string>

/** Posición del usuario en una categoría de ranking. */
export interface ShareCardRanking {
  category: RankingCategory
  rank: number
}

export interface ShareCardUser {
  name: string
  archetype: Archetype
}

export interface ShareCardInput {
  user: ShareCardUser
  metrics: PlayerMetrics
  params: MonsterParams
  achievements: Achievement[]
  /** Combates ganados: input del cálculo del nivel. */
  wins?: number
  featuredAchievementId?: string
  rankings?: ShareCardRanking[]
  /** Objetos disponibles para nombrar la recompensa de un logro. */
  objects?: { id: string; name: string }[]
}

export interface ShareCardModel {
  kind: 'monster' | 'achievement'
  userName: string
  archetypeName: string
  /** Nombre propio determinista de la criatura, p. ej. `ByteDrake`. */
  monsterName: string
  /** Especie compuesta (`species` + `epithet`), p. ej. `Dragón Digital de R'lyeh`. */
  fullSpecies: string
  /** Etiqueta de evolución; `null` en el estadio Base (no se muestra nada). */
  evolutionLabel: string | null
  level: number
  expertise: number
  expertiseByArchetype: Record<Archetype, number>
  auraTech: number
  achievements: Achievement[]
  featured: Achievement | null
  /** Texto de la recompensa del logro destacado (p. ej. `+2 Aura Tech`). */
  featuredReward: string | null
  /** Las 3 mejores posiciones de ranking del usuario, de mejor a peor. */
  topRankings: ShareCardRanking[]
  assets: MonsterAssets
  shareText: string
  fileName: string
}

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function buildShareText(input: {
  userName: string
  monsterName: string
  level: number
  expertise: number
  auraTech: number
  achievementCount: number
  featured: Achievement | null
}): string {
  if (input.featured) {
    return `¡Desbloqueé "${input.featured.name}" en BilboStack 2027! ${input.featured.description} #BilboStack2027 #Inetum`
  }

  return `¡Esta es mi criatura ${input.monsterName} en BilboStack 2027! ⚡ ${input.expertise} Expertise · 🎖️ Nv. ${input.level} · ✨ ${input.auraTech} Aura Tech · ${input.achievementCount} logros. #BilboStack2027 #Inetum`
}

export function buildShareCardModel(input: ShareCardInput): ShareCardModel {
  const evolution = getEvolutionStage(input.metrics)
  const featured = input.featuredAchievementId
    ? input.achievements.find(achievement => achievement.id === input.featuredAchievementId) ?? null
    : null
  const featuredObject = featured?.objectId
    ? input.objects?.find(object => object.id === featured.objectId)
    : undefined
  const featuredReward = featured
    ? ['+2 Aura Tech', ...(featuredObject ? [featuredObject.name] : [])].join(' + ')
    : null
  const archetypeName = ARCHETYPES.find(archetype => archetype.key === input.user.archetype)?.name
    ?? input.user.archetype
  const evolutionLabel = EVOLUTION_THRESHOLDS.find(threshold => threshold.stage === evolution)?.label
    ?? 'Base'
  const topRankings = (input.rankings ?? [])
    .filter(ranking => ranking.rank > 0)
    .sort((left, right) => left.rank - right.rank)
    .slice(0, 3)
  const expertiseByArchetype = normalizeExpertiseByArchetype(input.metrics.expertiseByArchetype)
  const level = computeLevel({
    expertise: input.metrics.expertise,
    wins: input.wins ?? 0,
    achievements: input.achievements.length,
  })

  return {
    kind: featured ? 'achievement' : 'monster',
    userName: input.user.name,
    archetypeName,
    monsterName: input.params.monsterName,
    fullSpecies: input.params.fullSpecies,
    evolutionLabel: evolution === 0 ? null : evolutionLabel,
    level,
    expertise: input.metrics.expertise,
    expertiseByArchetype,
    auraTech: input.metrics.auraTech,
    achievements: input.achievements,
    featured,
    featuredReward,
    topRankings,
    assets: getMonsterAssets(input.params, input.user.archetype, evolution),
    shareText: buildShareText({
      userName: input.user.name,
      monsterName: input.params.monsterName,
      level,
      expertise: input.metrics.expertise,
      auraTech: input.metrics.auraTech,
      achievementCount: input.achievements.length,
      featured,
    }),
    fileName: featured
      ? `bilbostack-2027-logro-${slugify(featured.name) || featured.id}.png`
      : `bilbostack-2027-${slugify(input.user.name) || 'criatura'}.png`,
  }
}

export function buildShareLinks(url: string, text: string): { linkedin: string; twitter: string } {
  return {
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`,
    twitter: `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`,
  }
}

export function buildShareUrl(origin: string): string {
  return `${origin.replace(/\/+$/, '')}/dashboard`
}
