import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { RankingsPage, RANKINGS_REFRESH_MS } from './RankingsPage'
import { RANKING_META } from '../lib/rankings'
import type { Ranking } from '../lib/rankings'

const mocks = vi.hoisted(() => {
  const getByCategory = vi.fn()
  return {
    getByCategory,
    repositories: { rankings: { getByCategory } },
    user: {
      id: 'alice',
      email: 'alice@example.com',
      name: 'Alice',
      archetype: 'developer',
      role: 'participant',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  }
})

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ user: mocks.user }),
}))

vi.mock('../data/DataProvider', () => ({
  useRepositories: () => mocks.repositories,
}))

function ranking(overrides: Partial<Ranking> = {}): Ranking {
  return {
    category: 'expertise',
    entries: [
      { rank: 1, userId: 'bob', name: 'Bob', email: 'bob@example.com', archetype: 'ux', score: 16, level: 2 },
      { rank: 2, userId: 'carla', name: 'Carla', email: 'carla@example.com', archetype: 'qa', score: 6, level: 1 },
    ],
    currentUser: { rank: 3, userId: 'alice', name: 'Alice', email: 'alice@example.com', archetype: 'developer', score: 5, level: 3 },
    ...overrides,
  }
}

describe('RankingsPage', () => {
  beforeEach(() => {
    mocks.getByCategory.mockReset()
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('muestra las 11 categorías, la categoría total por defecto y la posición propia', async () => {
    mocks.getByCategory.mockResolvedValueOnce(ranking())

    render(<RankingsPage />)

    expect(await screen.findByText('Bob')).toBeTruthy()
    expect(screen.getByRole('tab', { name: /Total/i }).getAttribute('aria-selected')).toBe('true')
    for (const meta of RANKING_META) {
      expect(screen.getByRole('tab', { name: meta.shortLabel })).toBeTruthy()
    }
    expect(screen.queryByRole('tab', { name: /Contactos/i })).toBeNull()
    expect(screen.getByText((content) => content.includes('Nv. 2'))).toBeTruthy()
    expect(screen.getByText('TU POSICIÓN')).toBeTruthy()
    expect(screen.getByText('Carla')).toBeTruthy()

    expect(mocks.getByCategory).toHaveBeenCalledWith('expertise', {
      limit: 20,
      currentUserId: 'alice',
    })
  })

  it('carga la categoría seleccionada (ranking por arquetipo)', async () => {
    mocks.getByCategory
      .mockResolvedValueOnce(ranking())
      .mockResolvedValueOnce(ranking({
        category: 'expertise_ux',
        entries: [{ rank: 1, userId: 'alice', name: 'Alice', email: 'alice@example.com', archetype: 'developer', score: 11, level: 3 }],
        currentUser: { rank: 1, userId: 'alice', name: 'Alice', email: 'alice@example.com', archetype: 'developer', score: 11, level: 3 },
      }))

    render(<RankingsPage />)
    await screen.findByText('Bob')

    fireEvent.click(screen.getByRole('tab', { name: 'UX' }))

    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'UX' }).getAttribute('aria-selected')).toBe('true')
    })
    expect(await screen.findByText('(Tú)')).toBeTruthy()
    expect(mocks.getByCategory).toHaveBeenLastCalledWith('expertise_ux', {
      limit: 20,
      currentUserId: 'alice',
    })
  })

  it('refreshes the ranking every minute', async () => {
    vi.useFakeTimers()
    mocks.getByCategory.mockResolvedValue(ranking())

    render(<RankingsPage />)

    await act(async () => {
      await Promise.resolve()
    })
    expect(mocks.getByCategory).toHaveBeenCalledTimes(1)

    await act(async () => {
      vi.advanceTimersByTime(RANKINGS_REFRESH_MS)
      await Promise.resolve()
    })

    expect(mocks.getByCategory).toHaveBeenCalledTimes(2)
  })

  it('shows an error and allows retrying', async () => {
    mocks.getByCategory
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(ranking())

    render(<RankingsPage />)

    expect(await screen.findByText('No se pudieron cargar los rankings')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Reintentar/i }))

    expect(await screen.findByText('Bob')).toBeTruthy()
  })
})
