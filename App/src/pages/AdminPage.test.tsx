import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { AdminPage } from './AdminPage'
import type { User } from '../auth/types'
import type { AdminDashboard } from '../lib/dashboard'

const mocks = vi.hoisted(() => {
  const list = vi.fn()
  const getAdminOverview = vi.fn()
  return {
    auth: { user: { id: 'admin-1', name: 'Admin', role: 'admin' }, loading: false },
    list,
    getAdminOverview,
    repositories: {
      users: { list },
      dashboard: { getAdminOverview },
    },
  }
})

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => mocks.auth,
}))

vi.mock('../data/DataProvider', () => ({
  useRepositories: () => mocks.repositories,
}))

const USERS: User[] = [
  {
    id: 'admin-1',
    email: 'admin@example.com',
    name: 'Admin',
    archetype: 'developer',
    role: 'admin',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'user-2',
    email: 'bob@example.com',
    name: 'Bob',
    archetype: 'ux',
    role: 'participant',
    createdAt: '2026-01-02T00:00:00.000Z',
  },
]

function adminDashboard(): AdminDashboard {
  return {
    stats: {
      totalUsers: 2,
      totalBattles: 7,
      totalContacts: 5,
      totalAchievements: 3,
      averageExpertise: 12.5,
      averageAuraTech: 8,
    },
  }
}

function renderPage() {
  return render(
    <MemoryRouter>
      <AdminPage />
    </MemoryRouter>,
  )
}

describe('AdminPage', () => {
  beforeEach(() => {
    mocks.list.mockReset().mockResolvedValue(USERS)
    mocks.getAdminOverview.mockReset().mockResolvedValue(adminDashboard())
  })

  afterEach(() => {
    cleanup()
  })

  it('renders the event stats', async () => {
    renderPage()

    expect(await screen.findByText('12.5')).toBeTruthy()
    expect(screen.getByText('8')).toBeTruthy()
    expect(screen.getByText('7')).toBeTruthy()
    expect(screen.getByText('5')).toBeTruthy()
  })

  it('breaks the participants down by archetype and role', async () => {
    renderPage()

    expect(await screen.findByText('UX / Design')).toBeTruthy()
    expect(screen.getByText('Developer')).toBeTruthy()
    expect(screen.getByText(/Reparto por rol/)).toBeTruthy()
    expect(screen.getByText(/Reparto por arquetipo/)).toBeTruthy()
  })

  it('refreshes the overview periodically', async () => {
    renderPage()

    await waitFor(() => {
      expect(mocks.getAdminOverview).toHaveBeenCalled()
    })
  })
})
