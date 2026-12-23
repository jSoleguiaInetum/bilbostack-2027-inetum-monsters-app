import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { PublicResultsPage } from './PublicResultsPage'
import { RANKING_CATEGORIES } from '../lib/rankings'
import type { EventParticipant, PublicDashboard } from '../lib/dashboard'
import type { FeatureFlagKey } from '../lib/feature-flags'

const DEFAULT_ENABLED: FeatureFlagKey[] = [
  'resultsMonsters',
  'resultsRankingsExpertise',
  'resultsRankingsExpertiseDeveloper',
  'resultsRankingsExpertiseUx',
  'resultsRankingsExpertiseDevops',
  'resultsRankingsExpertiseQa',
  'resultsRankingsExpertiseProduct',
  'resultsRankingsExpertiseManagement',
  'resultsRankingsExpertiseIa',
  'resultsRankingsExpertiseMulticlass',
  'resultsRankingsWins',
  'resultsRankingsAura',
  'resultsQr',
]

const mocks = vi.hoisted(() => {
  const getEventParticipants = vi.fn()
  const getOverview = vi.fn()
  return {
    getEventParticipants,
    getOverview,
    enabled: new Set<FeatureFlagKey>(),
    repositories: {
      dashboard: { getEventParticipants, getOverview },
    },
  }
})

vi.mock('../data/DataProvider', () => ({
  useRepositories: () => mocks.repositories,
}))

vi.mock('../lib/FeatureFlagsProvider', () => ({
  useFeatureFlags: () => ({
    flags: {},
    loading: false,
    error: false,
    isEnabled: (key: FeatureFlagKey) => mocks.enabled.has(key),
    setFlag: vi.fn(),
    refresh: () => undefined,
  }),
}))

const PARTICIPANT: EventParticipant = {
  userId: 'user-1',
  name: 'Ada E2E',
  archetype: 'developer',
  stage: 1,
  totalPoints: 34,
  monster: {
    bodyShape: 1,
    eyesType: 2,
    mouthType: 3,
    accessory: 4,
    pattern: 5,
    auraEffect: 6,
    rarity: { name: 'Inusual', color: '#8BB9FE', bgColor: '#232D4B' },
    monsterName: 'ByteDrake',
    species: 'Dragón Digital',
    epithet: 'con mal genio',
    fullSpecies: 'Dragón Digital con mal genio',
  },
}

const EMPTY_RANKINGS = Object.fromEntries(
  RANKING_CATEGORIES.map(category => [category, []]),
) as unknown as PublicDashboard['rankings']

const OVERVIEW: PublicDashboard = {
  stats: {
    totalUsers: 8,
    totalBattles: 2,
    totalContacts: 3,
    totalAchievements: 3,
  },
  rankings: EMPTY_RANKINGS,
  recentEvolutions: [],
}

function renderPage() {
  return render(
    <MemoryRouter>
      <PublicResultsPage />
    </MemoryRouter>,
  )
}

describe('PublicResultsPage', () => {
  beforeEach(() => {
    mocks.getEventParticipants.mockReset().mockResolvedValue([PARTICIPANT])
    mocks.getOverview.mockReset().mockResolvedValue(OVERVIEW)
    mocks.enabled = new Set<FeatureFlagKey>(DEFAULT_ENABLED)
  })

  afterEach(() => {
    cleanup()
  })

  it('renders the carousel, the 11 ranking panels and the event QR by default', async () => {
    renderPage()

    expect(await screen.findByRole('heading', { name: 'Pantalla del evento' })).toBeTruthy()
    expect(await screen.findByText('ByteDrake')).toBeTruthy()
    expect(screen.getByText(/Ada E2E/)).toBeTruthy()
    expect(screen.getByText('📊 Rankings')).toBeTruthy()
    expect(screen.getByText('🔳 QR del evento')).toBeTruthy()
    expect(screen.getByRole('heading', { name: /Expertise total/i })).toBeTruthy()
    expect(screen.getByRole('heading', { name: /Expertise UX \/ Design/i })).toBeTruthy()
    expect(screen.getByRole('heading', { name: /Victorias/i })).toBeTruthy()
    expect(screen.getByRole('heading', { name: /Aura Tech/i })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: /Contactos/i })).toBeNull()
    expect(await screen.findByRole('img', { name: 'QR del evento' })).toBeTruthy()
  })

  it('hides every section when its flag is off', async () => {
    mocks.enabled = new Set<FeatureFlagKey>()

    renderPage()

    await waitFor(() => {
      expect(mocks.getEventParticipants).not.toHaveBeenCalled()
    })
    expect(mocks.getOverview).not.toHaveBeenCalled()

    expect(screen.queryByText('📊 Rankings')).toBeNull()
    expect(screen.queryByText('🔳 QR del evento')).toBeNull()
    expect(screen.queryByText('👾 Monstruos de los participantes')).toBeNull()
  })

  it('only loads what the visible sections need and respects individual panel flags', async () => {
    mocks.enabled = new Set<FeatureFlagKey>(['resultsRankingsAura'])

    renderPage()

    await waitFor(() => {
      expect(mocks.getOverview).toHaveBeenCalled()
    })
    expect(mocks.getEventParticipants).not.toHaveBeenCalled()
    expect(screen.queryByText('🔳 QR del evento')).toBeNull()
    expect(screen.getByRole('heading', { name: /Aura Tech/i })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: /Expertise total/i })).toBeNull()
  })
})
