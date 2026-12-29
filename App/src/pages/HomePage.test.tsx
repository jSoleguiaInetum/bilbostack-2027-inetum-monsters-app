import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { HomePage } from './HomePage'
import { emptyExpertiseByArchetype, type PlayerMetrics } from '../lib/metrics'

const mocks = vi.hoisted(() => {
  const listBattles = vi.fn()
  const listUnlocked = vi.fn()

  return {
    listBattles,
    listUnlocked,
    user: {
      id: 'user-1',
      email: 'test@example.com',
      name: 'Test',
      archetype: 'developer',
      role: 'participant',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    metrics: {
      expertise: 25,
      auraTech: 10,
      expertiseByArchetype: {
        developer: 0, ux: 0, devops: 0, qa: 0,
        product: 0, management: 0, ia: 0, multiclass: 0,
      },
      history: [],
    } as PlayerMetrics,
    repositories: {
      battles: { list: listBattles },
      achievements: { listUnlocked },
    },
  }
})

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ user: mocks.user, signOut: vi.fn() }),
}))

vi.mock('../lib/MetricsProvider', () => ({
  useMetrics: () => ({ metrics: mocks.metrics }),
}))

vi.mock('../data/DataProvider', () => ({
  useRepositories: () => mocks.repositories,
}))

vi.mock('../components/ShareCardModal', () => ({
  ShareCardModal: ({ open }: { open: boolean }) => (open ? <p>Tarjeta abierta</p> : null),
}))

function renderHome() {
  return render(
    <MemoryRouter>
      <HomePage />
    </MemoryRouter>,
  )
}

function metricsWith(overrides: Partial<PlayerMetrics> = {}): PlayerMetrics {
  const expertiseByArchetype = emptyExpertiseByArchetype()
  expertiseByArchetype.developer = 25
  return {
    expertise: 25,
    auraTech: 10,
    expertiseByArchetype,
    history: [],
    ...overrides,
  }
}

describe('HomePage', () => {
  beforeEach(() => {
    mocks.listBattles.mockReset()
    mocks.listUnlocked.mockReset()
    mocks.metrics = metricsWith()
    mocks.listBattles.mockResolvedValue([])
    mocks.listUnlocked.mockResolvedValue([])
  })

  afterEach(() => {
    cleanup()
  })

  it('muestra los tres contenedores: Monstruo, Expertise y Accesos', () => {
    renderHome()

    expect(screen.getByRole('heading', { name: 'Test' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Monstruo' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Expertise' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Accesos' })).toBeTruthy()
    expect(screen.queryByText(/Tipo:/)).toBeNull()
  })

  it('muestra EVO 0–3, el progreso sin «Siguiente» y el nivel sin duplicar la evo', () => {
    renderHome()

    const monster = screen.getByRole('region', { name: 'Monstruo' })
    for (const label of ['EVO 0', 'EVO 1', 'EVO 2', 'EVO 3']) {
      expect(within(monster).getByText(label)).toBeTruthy()
    }
    // Con 35 puntos la evolución actual es la 1: EVO 0 completada, EVO 1 en rosa y EVO 2/3 en gris.
    const stateOf = (label: string) => within(monster).getByText(label).parentElement?.getAttribute('data-state')
    expect(stateOf('EVO 0')).toBe('completed')
    expect(stateOf('EVO 1')).toBe('current')
    expect(stateOf('EVO 2')).toBe('pending')
    expect(stateOf('EVO 3')).toBe('pending')
    const currentCircle = within(monster).getByText('EVO 1').parentElement?.querySelector('div')
    const nextCircle = within(monster).getByText('EVO 2').parentElement?.querySelector('div')
    expect(currentCircle?.getAttribute('style')).toContain('rgb(226, 0, 116)')
    expect(nextCircle?.getAttribute('style')).not.toContain('226, 0, 116')
    expect(within(monster).queryByText(/Evo \d\/3/)).toBeNull()
    expect(within(monster).queryByText(/Siguiente:/)).toBeNull()
    expect(within(monster).getByText('(35/60)')).toBeTruthy()
    expect(within(monster).getByRole('progressbar', { name: 'Progreso hacia Evolución II' })).toBeTruthy()
  })

  it('muestra el expertise total y los 8 arquetipos', () => {
    renderHome()

    const expertise = screen.getByRole('region', { name: 'Expertise' })
    expect(within(expertise).getByText('Expertise', { selector: 'p' })).toBeTruthy()
    expect(within(expertise).queryByText('Expertise total')).toBeNull()
    const developer = within(expertise).getByLabelText('Expertise Developer')
    expect(developer.textContent).toContain('25')
    expect(developer.closest('ul')?.className).toContain('flex-col')
    expect(within(expertise).queryByText('Nivel')).toBeNull()
    const ux = within(expertise).getByLabelText('Expertise UX / Design')
    expect(ux.textContent).toContain('0')
    expect(within(expertise).getByLabelText('Expertise UX / Design')).toBeTruthy()
    expect(within(expertise).getByLabelText('Expertise DevOps / Platform')).toBeTruthy()
    expect(within(expertise).getByLabelText('Expertise QA')).toBeTruthy()
    expect(within(expertise).getByLabelText('Expertise Product')).toBeTruthy()
    expect(within(expertise).getByLabelText('Expertise Management')).toBeTruthy()
    expect(within(expertise).getByLabelText('Expertise IA Engineer')).toBeTruthy()
    expect(within(expertise).getByLabelText('Expertise Multiclass')).toBeTruthy()
  })

  it('calcula el nivel con expertise, victorias y logros', async () => {
    mocks.metrics = metricsWith({ expertise: 25 })
    mocks.listBattles.mockResolvedValue([
      { id: 'b1', opponentId: 'u2', opponentName: 'B', opponentArchetype: 'ux', rounds: [], outcome: 'win', timestamp: '2026-01-01T00:00:00.000Z' },
      { id: 'b2', opponentId: 'u3', opponentName: 'C', opponentArchetype: 'qa', rounds: [], outcome: 'win', timestamp: '2026-01-01T00:00:00.000Z' },
      { id: 'b3', opponentId: 'u4', opponentName: 'D', opponentArchetype: 'ia', rounds: [], outcome: 'loss', timestamp: '2026-01-01T00:00:00.000Z' },
    ])
    mocks.listUnlocked.mockResolvedValue([{ id: 'a1' }, { id: 'a2' }, { id: 'a3' }])

    renderHome()

    // 1 + floor((25 + 2*2 + 3*3) / 10) = 1 + floor(38/10) = 4
    expect(await screen.findAllByText('Nv. 4')).toHaveLength(1)
  })

  it('muestra el botón Contactos en Accesos', async () => {
    renderHome()

    const accesses = screen.getByRole('region', { name: 'Accesos' })
    const link = await within(accesses).findByRole('link', { name: 'Contactos' })
    expect(link.getAttribute('href')).toBe('/contacts')
    expect(within(accesses).queryByRole('link', { name: 'Logros' })).toBeNull()
  })

  it('abre «Mi tarjeta» desde Accesos', () => {
    renderHome()

    fireEvent.click(screen.getByRole('button', { name: /Mi tarjeta/ }))

    expect(screen.getByText('Tarjeta abierta')).toBeTruthy()
  })
})
