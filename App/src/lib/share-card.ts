import { ARCHETYPES } from './constants'
import { EVOLUTION_THRESHOLDS, getEvolutionStage } from './evolution'
import { computeLevel } from './level'
import { normalizeExpertiseByArchetype } from './metrics'
import { RANKING_META } from './rankings'
import {
  DEFAULT_SHARE_CLIPBOARD_TEXT,
  DEFAULT_SHARE_IMAGE_TEXT,
  MAX_SHARE_CLIPBOARD_TEXT_LENGTH,
  MAX_SHARE_IMAGE_TEXT_LENGTH,
  normalizeShareText,
} from './settings'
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
  /** Texto que se pinta arriba del todo en la imagen (configurable en admin). */
  shareImageText?: string
  /** Plantilla del texto que se copia al portapapeles (configurable en admin). */
  shareClipboardText?: string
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
  /** Texto pintado arriba del todo en la imagen. */
  imageText: string
  /** Texto que se copia al portapapeles (y se pasa a Web Share). */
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

export interface ShareClipboardValues {
  userName: string
  monsterName: string
  level: number
  expertise: number
  auraTech: number
  achievementCount: number
}

/** Sustituye los marcadores `{...}` de la plantilla del portapapeles. */
export function formatShareClipboardText(template: string, values: ShareClipboardValues): string {
  const replacements: Record<string, string> = {
    userName: values.userName,
    monsterName: values.monsterName,
    level: String(values.level),
    expertise: String(values.expertise),
    auraTech: String(values.auraTech),
    achievementCount: String(values.achievementCount),
  }
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in replacements ? replacements[key] : match
  )
}

export function buildShareText(input: {
  userName: string
  monsterName: string
  level: number
  expertise: number
  auraTech: number
  achievementCount: number
  featured: Achievement | null
  clipboardTemplate?: string
}): string {
  if (input.featured) {
    // Los logros mantienen su texto propio.
    return `¡Desbloqueé "${input.featured.name}" en BilboStack 2027! ${input.featured.description} #BilboStack2027 #Inetum`
  }

  const template = normalizeShareText(
    input.clipboardTemplate,
    DEFAULT_SHARE_CLIPBOARD_TEXT,
    MAX_SHARE_CLIPBOARD_TEXT_LENGTH,
  )
  return formatShareClipboardText(template, input)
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
    imageText: normalizeShareText(
      input.shareImageText,
      DEFAULT_SHARE_IMAGE_TEXT,
      MAX_SHARE_IMAGE_TEXT_LENGTH,
    ),
    shareText: buildShareText({
      userName: input.user.name,
      monsterName: input.params.monsterName,
      level,
      expertise: input.metrics.expertise,
      auraTech: input.metrics.auraTech,
      achievementCount: input.achievements.length,
      featured,
      clipboardTemplate: input.shareClipboardText,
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
