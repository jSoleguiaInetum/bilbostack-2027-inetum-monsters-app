import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MetricsProvider, useMetrics } from './MetricsProvider'
import { FeatureFlagsProvider } from './FeatureFlagsProvider'
import { generateMonster } from '../monster/generator'

const mocks = vi.hoisted(() => ({
  isAdmin: vi.fn(),
  user: {
    id: 'user-1',
    email: 'participant@example.com',
    name: 'Participant',
    archetype: 'developer',
    role: 'participant',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  flags: { inventory: false, missions: true },
  metricsGet: vi.fn(),
  metricsInitialize: vi.fn(),
  metricsAddReward: vi.fn(),
  contactsList: vi.fn(),
  battlesList: vi.fn(),
  achievementsCheckAndUnlock: vi.fn(),
  achievementsListDefinitions: vi.fn(),
  missionsCheckAndComplete: vi.fn(),
  inventoryAdd: vi.fn(),
  featureFlagsList: vi.fn(),
  featureFlagsSet: vi.fn(),
}))

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ user: mocks.user, isAdmin: mocks.isAdmin() }),
}))

const repos = {
  metrics: {
    get: mocks.metricsGet,
    initialize: mocks.metricsInitialize,
    addReward: mocks.metricsAddReward,
  },
  contacts: { list: mocks.contactsList },
  battles: { list: mocks.battlesList },
  achievements: {
    checkAndUnlock: mocks.achievementsCheckAndUnlock,
    listDefinitions: mocks.achievementsListDefinitions,
  },
  missions: { checkAndComplete: mocks.missionsCheckAndComplete },
  inventory: { add: mocks.inventoryAdd, listOwned: vi.fn(), listDefinitions: vi.fn() },
  featureFlags: {
    list: mocks.featureFlagsList,
    set: mocks.featureFlagsSet,
  },
}

vi.mock('../data/DataProvider', () => ({
  useRepositories: () => repos,
}))

function wrapper({ children }: { children: ReactNode }) {
  return (
    <FeatureFlagsProvider>
      <MetricsProvider>{children}</MetricsProvider>
    </FeatureFlagsProvider>
  )
}

function Probe() {
  const { metrics, addMetricsReward } = useMetrics()
  return (
    <div>
      <span data-testid="metrics">{metrics.expertise}/{metrics.auraTech}</span>
      <button onClick={() => void addMetricsReward('contact_add')}>reward</button>
    </div>
  )
}

describe('MetricsProvider missions integration', () => {
  beforeEach(() => {
    mocks.isAdmin.mockReturnValue(false)
    mocks.flags.missions = true
    mocks.metricsGet.mockReset()
    mocks.metricsInitialize.mockReset()
    mocks.metricsAddReward.mockReset()
    mocks.contactsList.mockReset()
    mocks.battlesList.mockReset()
    mocks.achievementsCheckAndUnlock.mockReset()
    mocks.achievementsListDefinitions.mockReset()
    mocks.missionsCheckAndComplete.mockReset()
    mocks.inventoryAdd.mockReset()
    mocks.featureFlagsList.mockReset()
    mocks.featureFlagsSet.mockReset()

    // Ya inicializado (historial no vacío) para no disparar initialize en mount.
    mocks.metricsGet.mockResolvedValue({ expertise: 1, auraTech: 1, history: [{ action: 'register', expertise: 1, auraTech: 1, timestamp: '2026-01-01T00:00:00.000Z' }] })
    mocks.metricsInitialize.mockImplementation(async (_userId: string, rarityName: string) => {
      const aura = rarityName === 'Legendario' ? 9 : 1
      return { expertise: 1, auraTech: aura, history: [{ action: 'register', expertise: 1, auraTech: aura, timestamp: '2026-01-01T00:00:00.000Z' }] }
    })
    mocks.metricsAddReward.mockResolvedValue({ expertise: 1, auraTech: 3, history: [] })
    mocks.contactsList.mockResolvedValue([])
    mocks.battlesList.mockResolvedValue([])
    mocks.achievementsCheckAndUnlock.mockResolvedValue([])
    mocks.achievementsListDefinitions.mockResolvedValue([])
    mocks.missionsCheckAndComplete.mockResolvedValue({
      completed: [],
      metrics: { expertise: 1, auraTech: 3, history: [] },
      grantedObjectIds: [],
    })
    mocks.featureFlagsList.mockResolvedValue(mocks.flags)
    mocks.featureFlagsSet.mockResolvedValue(mocks.flags)
  })

  afterEach(() => {
    cleanup()
  })

  it('does not check missions when the flag is off', async () => {
    mocks.flags.missions = false
    render(<Probe />, { wrapper })

    await waitFor(() => {
      expect(screen.getByTestId('metrics').textContent).toBe('1/1')
    })
    fireEvent.click(screen.getByRole('button', { name: 'reward' }))

    await vi.waitFor(() => {
      expect(mocks.metricsAddReward).toHaveBeenCalled()
    })
    expect(mocks.missionsCheckAndComplete).not.toHaveBeenCalled()
  })

  it('checks missions after a reward when the flag is on', async () => {
    render(<Probe />, { wrapper })

    await waitFor(() => {
      expect(screen.getByTestId('metrics').textContent).toBe('1/1')
    })
    fireEvent.click(screen.getByRole('button', { name: 'reward' }))

    await vi.waitFor(() => {
      expect(mocks.missionsCheckAndComplete).toHaveBeenCalledWith('user-1')
    })
  })

  it('initializes metrics from monster rarity when history is empty', async () => {
    mocks.metricsGet.mockResolvedValueOnce({ expertise: 0, auraTech: 0, history: [] })
    const { params } = await generateMonster(mocks.user.email)
    const aura = 1 + ({ Inusual: 0, Singular: 1, 'Único': 2, 'Épico': 4, Legendario: 8 } as Record<string, number>)[params.rarity.name]

    render(<Probe />, { wrapper })

    await waitFor(() => {
      expect(screen.getByTestId('metrics').textContent).toBe(`1/${aura}`)
    })
    expect(mocks.metricsInitialize).toHaveBeenCalledWith('user-1', params.rarity.name)
  })

  it('awards +2 aura for each unlocked achievement', async () => {
    mocks.metricsAddReward
      .mockResolvedValueOnce({ expertise: 0, auraTech: 0, history: [] })
      .mockResolvedValueOnce({ expertise: 0, auraTech: 2, history: [] })
      .mockResolvedValueOnce({ expertise: 0, auraTech: 4, history: [] })
    mocks.achievementsCheckAndUnlock
      .mockResolvedValueOnce([
        { id: 'a-1', name: 'A1', description: '', icon: 'x', unlockedAt: '2026-01-01T00:00:00Z' },
        { id: 'a-2', name: 'A2', description: '', icon: 'x', unlockedAt: '2026-01-01T00:00:00Z' },
      ])
      .mockResolvedValueOnce([])
    mocks.missionsCheckAndComplete.mockResolvedValue({
      completed: [],
      metrics: { expertise: 0, auraTech: 4, history: [] },
      grantedObjectIds: [],
    })

    render(<Probe />, { wrapper })

    await waitFor(() => {
      expect(screen.getByTestId('metrics').textContent).toBe('1/1')
    })
    fireEvent.click(screen.getByRole('button', { name: 'reward' }))

    await vi.waitFor(() => {
      expect(screen.getByTestId('metrics').textContent).toBe('0/4')
    })
    expect(mocks.metricsAddReward).toHaveBeenNthCalledWith(
      1,
      'user-1',
      'contact_add',
      undefined,
      'developer',
    )
    expect(mocks.metricsAddReward).toHaveBeenNthCalledWith(
      2,
      'user-1',
      'achievement',
      undefined,
      'developer',
    )
    expect(mocks.metricsAddReward).toHaveBeenNthCalledWith(
      3,
      'user-1',
      'achievement',
      undefined,
      'developer',
    )
  })
})
