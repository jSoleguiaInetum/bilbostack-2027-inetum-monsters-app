import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { UserCardPage, appShouldUseSyncBattles } from './UserCardPage'
import { DataError } from '../data/errors'
import { emptyExpertiseByArchetype } from '../lib/metrics'

const mocks = vi.hoisted(() => {
  const isContact = vi.fn()
  const add = vi.fn()
  const hasFought = vi.fn()
  const list = vi.fn()
  const get = vi.fn()
  const listUnlocked = vi.fn()
  const listDefinitions = vi.fn()
  const getByCategory = vi.fn()
  const challenge = vi.fn()
  const getUserById = vi.fn()
  const addMetricsReward = vi.fn()

  const state = {
    flagEnabled: false,
    user: { id: 'me', email: 'ada@test.com', name: 'Ada', archetype: 'developer', role: 'participant' } as
      | { id: string; email: string; name: string; archetype: string; role: string }
      | null,
    targetUser: { id: 'u2', email: 'bea@test.com', name: 'Bea', archetype: 'ux', role: 'participant', createdAt: '2027-01-01T00:00:00.000Z' },
  }

  const repositories = {
    contacts: { isContact, add },
    battles: { hasFought, list },
    metrics: { get },
    achievements: { listUnlocked, listDefinitions },
    rankings: { getByCategory },
    syncBattles: { challenge },
    inventory: { listDefinitions: async () => [] },
    settings: {
      get: async () => ({
        pageSize: 20,
        shareImageText: '¡Esta es mi criatura en BilboStack 2027!',
        shareClipboardText: '¡Esta es mi criatura {monsterName} en BilboStack 2027!',
      }),
    },
  }

  return {
    isContact, add, hasFought, list, get, listUnlocked, listDefinitions, getByCategory, challenge, getUserById, addMetricsReward, state, repositories,
  }
})

vi.mock('../data/config', () => ({ DATA_MODE: 'api', API_BASE_URL: '' }))

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    user: mocks.state.user,
    getUserById: mocks.getUserById,
  }),
}))

vi.mock('../lib/MetricsProvider', () => ({
  useMetrics: () => ({ addMetricsReward: mocks.addMetricsReward }),
}))

vi.mock('../lib/FeatureFlagsProvider', () => ({
  useFeatureFlags: () => ({ isEnabled: () => mocks.state.flagEnabled }),
}))

vi.mock('../data/DataProvider', () => ({
  useRepositories: () => mocks.repositories,
}))

const personPayload = {
  type: 'person' as const,
  userId: 'u2',
  name: 'Bea',
  email: 'bea@test.com',
  archetype: 'ux',
}

function WaitingProbe() {
  const location = useLocation()
  const state = location.state as { expiresAt?: string; opponentName?: string } | null
  return <div>waiting-page {location.pathname} {state?.opponentName} {state?.expiresAt}</div>
}

function SyncProbe() {
  const location = useLocation()
  return <div>sync-page {location.pathname}</div>
}

function SimulatedProbe() {
  const location = useLocation()
  return <div>simulated-page {location.pathname}</div>
}

function renderPage(options: { withPayload?: boolean; fromContacts?: boolean } = {}) {
  const withPayload = options.withPayload ?? true
  const entry = options.fromContacts
    ? { pathname: '/user/u2', state: { fromContacts: true } }
    : withPayload
      ? { pathname: '/user/u2', state: { payload: personPayload } }
      : { pathname: '/user/u2' }
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/user/:id" element={<UserCardPage />} />
        <Route path="/battle/:id" element={<SimulatedProbe />} />
        <Route path="/battle/waiting/:roomId" element={<WaitingProbe />} />
        <Route path="/battle/sync/:roomId" element={<SyncProbe />} />
        <Route path="/" element={<div>home-page</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.state.flagEnabled = false
  mocks.state.user = { id: 'me', email: 'ada@test.com', name: 'Ada', archetype: 'developer', role: 'participant' }
  mocks.isContact.mockResolvedValue(false)
  mocks.add.mockResolvedValue(true)
  mocks.hasFought.mockResolvedValue(false)
  mocks.list.mockResolvedValue([])
  mocks.get.mockResolvedValue({
    expertise: 0, auraTech: 0, expertiseByArchetype: emptyExpertiseByArchetype(), history: [],
  })
  mocks.listUnlocked.mockResolvedValue([])
  mocks.listDefinitions.mockResolvedValue([])
  mocks.getByCategory.mockResolvedValue({ currentUser: null, entries: [] })
  mocks.getUserById.mockResolvedValue(mocks.state.targetUser)
  mocks.addMetricsReward.mockResolvedValue(undefined)
  mocks.challenge.mockResolvedValue({ roomId: 'room-1', status: 'pending', expiresAt: '2027-01-01T10:01:30.000Z' })
})

afterEach(() => {
  cleanup()
})

describe('UserCardPage combat rule', () => {
  it('appShouldUseSyncBattles solo activa en modo api con flag', () => {
    expect(appShouldUseSyncBattles('api', true)).toBe(true)
    expect(appShouldUseSyncBattles('api', false)).toBe(false)
    expect(appShouldUseSyncBattles('local', true)).toBe(false)
  })

  it('(1) escaneado no contacto con flag apagado muestra Combatir y navega al combate simulado', async () => {
    renderPage()
    const combat = await screen.findByRole('button', { name: /Combatir/ })
    fireEvent.click(combat)

    expect(await screen.findByText(/simulated-page \/battle\/u2/)).toBeTruthy()
    expect(mocks.challenge).not.toHaveBeenCalled()
  })

  it('(2) flag activo en api: reto pendiente navega a la espera con state', async () => {
    mocks.state.flagEnabled = true
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /Combatir/ }))

    const waiting = await screen.findByText(/waiting-page \/battle\/waiting\/room-1/)
    expect(waiting.textContent).toContain('Bea')
    expect(waiting.textContent).toContain('2027-01-01T10:01:30.000Z')
    expect(mocks.challenge).toHaveBeenCalledWith('u2')
  })

  it('(3) reto con status active navega directo a la sala síncrona', async () => {
    mocks.state.flagEnabled = true
    mocks.challenge.mockResolvedValue({ roomId: 'room-1', status: 'active' })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /Combatir/ }))

    expect(await screen.findByText(/sync-page \/battle\/sync\/room-1/)).toBeTruthy()
  })

  it('(4) OPPONENT_BUSY muestra el mensaje y no navega', async () => {
    mocks.state.flagEnabled = true
    mocks.challenge.mockRejectedValue(new DataError('OPPONENT_BUSY', 'No es posible'))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /Combatir/ }))

    expect((await screen.findByRole('alert')).textContent).toBe('No es posible retar a Bea')
    expect(screen.queryByText(/waiting-page|sync-page/)).toBeNull()
  })

  it('(5) ALREADY_FOUGHT muestra su mensaje', async () => {
    mocks.state.flagEnabled = true
    mocks.challenge.mockRejectedValue(new DataError('ALREADY_FOUGHT', 'Ya'))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /Combatir/ }))

    expect((await screen.findByRole('alert')).textContent).toBe('Ya has combatido con Bea')
  })

  it('(6) contacto escaneado no muestra Combatir ni Añadir contacto', async () => {
    mocks.isContact.mockResolvedValue(true)
    renderPage()

    expect(await screen.findByText('✅ Ya es tu contacto')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Combatir/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Añadir contacto/ })).toBeNull()
  })

  it('(7) acceso por URL sin payload no muestra Combatir y sí Añadir contacto', async () => {
    renderPage({ withPayload: false })

    expect(await screen.findByRole('button', { name: /Añadir contacto/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Combatir/ })).toBeNull()
  })

  it('(8) tras añadir contacto desaparece Combatir', async () => {
    renderPage()
    expect(await screen.findByRole('button', { name: /Combatir/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Añadir contacto/ }))

    expect(await screen.findByText('✅ Ya es tu contacto')).toBeTruthy()
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Combatir/ })).toBeNull()
    })
  })

  it('(9) ya combatido escaneado no muestra Combatir', async () => {
    mocks.hasFought.mockResolvedValue(true)
    renderPage()

    expect(await screen.findByRole('button', { name: /Añadir contacto/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Combatir/ })).toBeNull()
  })

  it('(10) la ficha del contacto se asemeja a la de usuario: cabecera, monstruo y Expertise', async () => {
    mocks.get.mockResolvedValue({
      expertise: 35,
      auraTech: 26,
      expertiseByArchetype: { ...emptyExpertiseByArchetype(), developer: 12, ux: 23 },
      history: [],
    })
    renderPage({ withPayload: false })

    expect(await screen.findByRole('heading', { name: 'Bea' })).toBeTruthy()
    expect(screen.getByText('Contacto')).toBeTruthy()
    expect(screen.queryByText(/Evo \d\/3/)).toBeNull()

    const monster = await screen.findByRole('region', { name: 'Monstruo' })
    for (const label of ['EVO 0', 'EVO 1', 'EVO 2', 'EVO 3']) {
      expect(monster.textContent).toContain(label)
    }
    await waitFor(() => expect(monster.textContent).toContain('Nv. 4'))

    const expertise = screen.getByRole('region', { name: 'Expertise' })
    expect(expertise.textContent).toContain('Expertise')
    expect(expertise.textContent).toContain('Aura Tech')
    expect(expertise.textContent).toContain('Expertise por arquetipo')
    expect(screen.getByLabelText('Expertise UX / Design').textContent).toContain('23')
  })

  it('(11) al entrar desde Contactos muestra la tarjeta con contacto, monstruo y puntuación (sin Expertise por arquetipo)', async () => {
    mocks.isContact.mockResolvedValue(true)
    renderPage({ fromContacts: true })

    const contactPanel = await screen.findByRole('region', { name: 'Contacto' })
    expect(contactPanel.textContent).toContain('Bea')
    expect(contactPanel.textContent).toContain('UX / Design')
    expect(contactPanel.textContent).not.toContain('Contactasteis pacíficamente')
    expect(screen.getByRole('heading', { name: 'Bea' })).toBeTruthy()

    const monster = screen.getByRole('region', { name: 'Monstruo' })
    await waitFor(() => expect(monster.textContent).not.toContain('…'))
    expect(monster.textContent).toContain('Nv. 1')
    expect(monster.textContent).toContain('🤝')
    expect(monster.textContent).toContain('Contactasteis pacíficamente')
    expect(monster.querySelector('.pixel-badge')?.textContent).toContain('Nv. 1')
    const scoreBoxes = Array.from(monster.querySelectorAll('div.grid > div'))
    expect(scoreBoxes.map(box => box.querySelector('p')?.textContent)).toEqual(['Expertise', 'Aura Tech'])
    expect(screen.queryByText('Nivel', { selector: 'p' })).toBeNull()

    expect(screen.queryByRole('region', { name: 'Expertise' })).toBeNull()
    expect(screen.queryByText('Expertise por arquetipo')).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Descargar PNG' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Copiar link/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Compartir/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Ver tarjeta/ })).toBeNull()
  })

  it('(13) tras ganar el combate muestra la frase de victoria con su icono', async () => {
    mocks.isContact.mockResolvedValue(true)
    mocks.list.mockImplementation((userId: string) =>
      Promise.resolve(userId === 'me'
        ? [{ id: 'b1', opponentId: 'u2', opponentName: 'Bea', opponentArchetype: 'ux', rounds: [], outcome: 'win', timestamp: '2027-01-01T10:00:00.000Z' }]
        : [])
    )
    renderPage({ fromContacts: true })

    const monster = await screen.findByRole('region', { name: 'Monstruo' })
    await waitFor(() => expect(monster.textContent).toContain('⚔️👑'))
    expect(monster.textContent).toContain('Le venciste limpiamente en combate singular (o eso quieres que crean)')
  })

  it('(14) tras perder o empatar el combate muestra la otra frase con su icono', async () => {
    mocks.isContact.mockResolvedValue(true)
    mocks.list.mockImplementation((userId: string) =>
      Promise.resolve(userId === 'me'
        ? [{ id: 'b1', opponentId: 'u2', opponentName: 'Bea', opponentArchetype: 'ux', rounds: [], outcome: 'draw', timestamp: '2027-01-01T10:00:00.000Z' }]
        : [])
    )
    renderPage({ fromContacts: true })

    const monster = await screen.findByRole('region', { name: 'Monstruo' })
    await waitFor(() => expect(monster.textContent).toContain('⚔️🤗'))
    expect(monster.textContent).toContain('Aprendiste otra forma de no ganar un combate')
  })

  it('(12) al escanear un QR se mantiene la ficha con monstruo, Expertise y acciones', async () => {
    renderPage()

    expect(await screen.findByRole('region', { name: 'Monstruo' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Expertise' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Añadir contacto/ })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Tarjeta' })).toBeTruthy()
  })
})
