import { describe, expect, it } from 'vitest'
import {
  buildShareCardModel,
  buildShareLinks,
  buildShareUrl,
} from './share-card'

import type { Achievement } from './achievements'
import type { PlayerMetrics } from './metrics'
import { metricFixture } from './metrics-test-helpers'
import type { MonsterParams } from '../monster/types'

const user = {
  name: 'Ana Pérez',
  email: 'ana@example.com',
  archetype: 'developer' as const,
}

const params: MonsterParams = {
  bodyShape: 1,
  eyesType: 2,
  mouthType: 3,
  accessory: 4,
  pattern: 5,
  auraEffect: 6,
  rarity: { name: 'Épico', color: '#F5F340', bgColor: '#3a2800' },
  monsterName: 'ByteDrake',
  species: 'Dragón Digital',
  epithet: "de R'lyeh",
  fullSpecies: "Dragón Digital de R'lyeh",
}

const metrics: PlayerMetrics = metricFixture(12, 8)

const achievement: Achievement = {
  id: 'first-contact',
  name: 'Primer contacto',
  description: 'Añade a tu primer contacto',
  icon: '🤝',
  hidden: false,
  condition: () => true,
}

describe('share card', () => {
  it('builds the monster card model', () => {
    const model = buildShareCardModel({
      user,
      metrics,
      params,
      achievements: [achievement],
    })

    expect(model.kind).toBe('monster')
    expect(model.featured).toBeNull()
    expect(model.userName).toBe('Ana Pérez')
    expect(model.expertise).toBe(12)
    expect(model.auraTech).toBe(8)
    expect(model.achievements).toHaveLength(1)
    expect(model.fileName).toBe('bilbostack-2027-ana-perez.png')
    expect(model.assets.body).toBe('/monster-assets/body-01-evo-1.svg')
    expect(model.shareText).toContain('12 Expertise')
    expect(model.shareText).toContain('Nv. 2')
    expect(model.shareText).toContain('1 logros')
    expect(model.shareText).not.toContain('ana@example.com')
    expect(model.level).toBe(2)
    expect(model.expertiseByArchetype.developer).toBe(12)
  })

  it('includes wins and achievements in the level', () => {
    const model = buildShareCardModel({
      user,
      metrics,
      params,
      achievements: [achievement],
      wins: 3,
    })

    // 1 + floor((12 + 2*3 + 3*1) / 10) = 1 + floor(21/10) = 3
    expect(model.level).toBe(3)
  })

  it('builds an achievement card when one is featured', () => {
    const model = buildShareCardModel({
      user,
      metrics,
      params,
      achievements: [achievement],
      featuredAchievementId: 'first-contact',
    })

    expect(model.kind).toBe('achievement')
    expect(model.featured?.id).toBe('first-contact')
    expect(model.fileName).toBe('bilbostack-2027-logro-primer-contacto.png')
    expect(model.shareText).toContain('Primer contacto')
    expect(model.shareText).toContain('Añade a tu primer contacto')
  })

  it('uses the evolved monster asset and evolution label', () => {
    const model = buildShareCardModel({
      user,
      metrics: metricFixture(40, 20),
      params,
      achievements: [],
    })

    expect(model.evolutionLabel).toBe('Evolución II')
    expect(model.assets.body).toBe('/monster-assets/body-01-evo-2.svg')
  })

  it('hides the evolution label in the base stage', () => {
    const model = buildShareCardModel({
      user,
      metrics: metricFixture(5, 5),
      params,
      achievements: [],
    })

    expect(model.evolutionLabel).toBeNull()
  })

  it('keeps the three best ranking positions ordered by rank', () => {
    const model = buildShareCardModel({
      user,
      metrics,
      params,
      achievements: [],
      rankings: [
        { category: 'aura', rank: 12 },
        { category: 'expertise', rank: 3 },
        { category: 'expertise_ux', rank: 7 },
        { category: 'wins', rank: 0 },
      ],
    })

    expect(model.topRankings).toEqual([
      { category: 'expertise', rank: 3 },
      { category: 'expertise_ux', rank: 7 },
      { category: 'aura', rank: 12 },
    ])
  })

  it('accepts no ranking positions', () => {
    const model = buildShareCardModel({ user, metrics, params, achievements: [] })

    expect(model.topRankings).toEqual([])
  })

  it('builds encoded social share links', () => {
    const links = buildShareLinks('https://app.test/dashboard', 'Hola mundo #BilboStack')

    expect(links.linkedin).toBe(
      'https://www.linkedin.com/sharing/share-offsite/?url=https%3A%2F%2Fapp.test%2Fdashboard',
    )
    expect(links.twitter).toBe(
      'https://twitter.com/intent/tweet?text=Hola%20mundo%20%23BilboStack&url=https%3A%2F%2Fapp.test%2Fdashboard',
    )
  })

  it('uses the short image text at the top and the full clipboard text', () => {
    const monsterModel = buildShareCardModel({ user, metrics, params, achievements: [] })
    const featured: Achievement = {
      id: 'first-contact',
      name: 'Primer contacto',
      description: 'Añade a tu primer contacto',
      icon: '🤝',
      hidden: false,
      condition: () => true,
    }
    const achievementModel = buildShareCardModel({
      user,
      metrics,
      params,
      achievements: [featured],
      featuredAchievementId: 'first-contact',
    })

    // La imagen lleva solo la frase, sin hashtags.
    expect(monsterModel.imageText).toBe('¡Esta es mi criatura en BilboStack 2027!')
    expect(achievementModel.imageText).toBe('¡Esta es mi criatura en BilboStack 2027!')
    expect(monsterModel.imageText).not.toContain('#')

    // El portapapeles mantiene el texto completo con estadísticas y hashtags.
    expect(monsterModel.shareText).toContain(monsterModel.monsterName)
    expect(monsterModel.shareText).toContain('Expertise')
    expect(monsterModel.shareText).toContain('#BilboStack2027 #Inetum')
    // Los logros conservan su propio texto.
    expect(achievementModel.shareText).toContain('Primer contacto')
    expect(achievementModel.shareText).toContain('#BilboStack2027 #Inetum')
  })

  it('applies custom admin texts and clipboard template placeholders', () => {
    const model = buildShareCardModel({
      user,
      metrics,
      params,
      achievements: [],
      shareImageText: 'Mi frase de imagen',
      shareClipboardText: '{userName} con {monsterName} · Nv. {level} · {expertise}/{auraTech} · {achievementCount}',
    })

    expect(model.imageText).toBe('Mi frase de imagen')
    expect(model.shareText).toBe(
      `Ana Pérez con ${model.monsterName} · Nv. ${model.level} · ${model.expertise}/${model.auraTech} · 0`,
    )
  })

  it('normalizes the share URL', () => {
    expect(buildShareUrl('https://app.test/')).toBe('https://app.test/dashboard')
    expect(buildShareUrl('https://app.test')).toBe('https://app.test/dashboard')
  })
})
