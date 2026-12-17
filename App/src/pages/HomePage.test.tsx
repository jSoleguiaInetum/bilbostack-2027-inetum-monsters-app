import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { HomePage } from './HomePage'

const mocks = vi.hoisted(() => {
  const listContacts = vi.fn()
  const listDefinitions = vi.fn()
  const listOwned = vi.fn()

  return {
    listContacts,
    listDefinitions,
    listOwned,
    user: {
      id: 'user-1',
      email: 'test@example.com',
      name: 'Test',
      archetype: 'developer',
      role: 'participant',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    metrics: { expertise: 25, auraTech: 10, history: [] },
    flags: { isEnabled: (_key: string): boolean => false },
    repositories: {
      contacts: { list: listContacts },
      inventory: { listDefinitions, listOwned },
    },
  }
})

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ user: mocks.user }),
}))

vi.mock('../lib/MetricsProvider', () => ({
  useMetrics: () => ({ metrics: mocks.metrics }),
}))

vi.mock('../lib/FeatureFlagsProvider', () => ({
  useFeatureFlags: () => mocks.flags,
}))

vi.mock('../data/DataProvider', () => ({
  useRepositories: () => mocks.repositories,
}))

function renderHome() {
  return render(
    <MemoryRouter>
      <HomePage />
    </MemoryRouter>,
  )
}

describe('HomePage', () => {
  beforeEach(() => {
    mocks.listContacts.mockReset()
    mocks.listDefinitions.mockReset()
    mocks.listOwned.mockReset()
    mocks.flags = { isEnabled: () => false }
    mocks.listContacts.mockResolvedValue([])
    mocks.listDefinitions.mockResolvedValue([])
    mocks.listOwned.mockResolvedValue([])
  })

  afterEach(() => {
    cleanup()
  })

  it('shows the player header and the default panels when optional flags are off', () => {
    renderHome()

    expect(screen.getByRole('heading', { name: 'Test' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Mi QR/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Evolución/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Inventario/ })).toBeNull()
    expect(screen.getByRole('button', { name: /Historial/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Contactos/ })).toBeTruthy()
  })

  it('shows the inventory panel when the inventory flag is enabled', () => {
    mocks.flags = { isEnabled: (key: string) => key === 'inventory' }

    renderHome()

    expect(screen.getByRole('button', { name: /Inventario/ })).toBeTruthy()
  })

  it('opens the evolution panel in place', () => {
    renderHome()

    fireEvent.click(screen.getByRole('button', { name: /Evolución/ }))

    expect(screen.getByText('Progreso de evolución')).toBeTruthy()
  })

  it('shows the missions link inside contacts only when the flag is enabled', () => {
    mocks.flags = { isEnabled: (key: string) => key === 'missions' }

    renderHome()

    fireEvent.click(screen.getByRole('button', { name: /Contactos/ }))

    expect(screen.getByRole('link', { name: /Misiones/ }).getAttribute('href')).toBe('/missions')
  })
})
