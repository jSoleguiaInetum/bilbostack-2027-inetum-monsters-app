import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { HomePage } from './HomePage'
import type { MetricsEntry } from '../lib/metrics'

const mocks = vi.hoisted(() => {
  const listContacts = vi.fn()
  const listDefinitions = vi.fn()
  const listOwned = vi.fn()
  const getSettings = vi.fn()

  return {
    listContacts,
    listDefinitions,
    listOwned,
    getSettings,
    user: {
      id: 'user-1',
      email: 'test@example.com',
      name: 'Test',
      archetype: 'developer',
      role: 'participant',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    metrics: { expertise: 25, auraTech: 10, history: [] as MetricsEntry[] },
    flags: { isEnabled: (_key: string): boolean => false },
    repositories: {
      contacts: { list: listContacts },
      inventory: { listDefinitions, listOwned },
      settings: { get: getSettings },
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
    mocks.getSettings.mockReset()
    mocks.flags = { isEnabled: () => false }
    mocks.metrics = { expertise: 25, auraTech: 10, history: [] }
    mocks.listContacts.mockResolvedValue([])
    mocks.listDefinitions.mockResolvedValue([])
    mocks.listOwned.mockResolvedValue([])
    mocks.getSettings.mockResolvedValue({ pageSize: 20 })
  })

  afterEach(() => {
    cleanup()
  })

  it('shows the player header and the default panels when optional flags are off', () => {
    renderHome()

    expect(screen.getByRole('heading', { name: 'Test' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Mi QR' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Escanear' })).toBeTruthy()
    const panels = screen.getByRole('region', { name: 'Paneles de la criatura' })
    expect(within(panels).getByRole('button', { name: /Tarjeta/ })).toBeTruthy()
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

  it('muestra un solo Nacimiento en el historial (sin fila sintética duplicada)', () => {
    mocks.metrics = {
      expertise: 25,
      auraTech: 10,
      history: [
        { action: 'register', expertise: 0, auraTech: 0, timestamp: '2026-01-01T10:15:00.000Z' },
      ],
    }

    renderHome()

    fireEvent.click(screen.getByRole('button', { name: /Historial/ }))

    expect(screen.getAllByText('Nacimiento')).toHaveLength(1)
  })

  it('enlaza el nombre de cada contacto de la Home con su ficha', async () => {
    mocks.listContacts.mockResolvedValue([
      {
        userId: 'user-2',
        name: 'Grace',
        email: 'grace@example.com',
        archetype: 'ux',
        connectedAt: '2026-01-01T10:15:00.000Z',
        origin: 'contact',
      },
    ])

    renderHome()

    fireEvent.click(screen.getByRole('button', { name: /Contactos/ }))
    const link = await screen.findByRole('link', { name: 'Grace' })

    expect(link.getAttribute('href')).toBe('/user/user-2')
  })

  it('pagina el historial de 20 en 20 elementos', async () => {
    mocks.metrics = {
      expertise: 25,
      auraTech: 10,
      history: Array.from({ length: 25 }, (_, index) => ({
        action: 'contact_add',
        expertise: 0,
        auraTech: 2,
        timestamp: `2026-01-01T10:${String(index).padStart(2, '0')}:00.000Z`,
      })),
    }

    renderHome()
    fireEvent.click(screen.getByRole('button', { name: /Historial/ }))

    const panel = document.getElementById('panel-history') as HTMLElement
    expect(screen.getByText('25 eventos')).toBeTruthy()
    expect(panel.querySelectorAll('ol li')).toHaveLength(20)

    fireEvent.click(within(panel).getByRole('button', { name: 'Página siguiente' }))

    expect(panel.querySelectorAll('ol li')).toHaveLength(5)
    expect(within(panel).getByText('Página 2 de 2')).toBeTruthy()
  })
})
