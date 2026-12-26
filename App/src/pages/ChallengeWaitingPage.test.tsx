import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { ChallengeWaitingPage } from './ChallengeWaitingPage'
import type { InboxEvent } from '../lib/SyncBattlesProvider'

const mocks = vi.hoisted(() => {
  const getChallenge = vi.fn()
  const cancel = vi.fn()
  const unsubscribe = vi.fn()
  const repositories = { syncBattles: { getChallenge, cancel } }
  const state = {
    listener: null as ((event: InboxEvent) => void) | null,
  }
  const subscribe = vi.fn((listener: (event: InboxEvent) => void) => {
    state.listener = listener
    return unsubscribe
  })
  return { getChallenge, cancel, unsubscribe, repositories, state, subscribe }
})

vi.mock('../lib/SyncBattlesProvider', () => ({
  useSyncBattles: () => ({ subscribe: mocks.subscribe, clockOffset: 0 }),
}))

vi.mock('../data/DataProvider', () => ({
  useRepositories: () => mocks.repositories,
}))

function SyncProbe() {
  const location = useLocation()
  return <div>sync-page {location.pathname}</div>
}

function HomeProbe() {
  const location = useLocation()
  return <div>home-page {location.pathname}</div>
}

function renderPage(state?: Record<string, unknown>) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/battle/waiting/room-1', state }]}>
      <Routes>
        <Route path="/battle/waiting/:roomId" element={<ChallengeWaitingPage />} />
        <Route path="/battle/sync/:roomId" element={<SyncProbe />} />
        <Route path="/" element={<HomeProbe />} />
      </Routes>
    </MemoryRouter>,
  )
}

const baseState = () => ({
  opponentName: 'Bea',
  opponentEmail: 'bea@test.com',
  opponentArchetype: 'ux',
  expiresAt: new Date(Date.now() + 90_000).toISOString(),
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.state.listener = null
  mocks.getChallenge.mockReset()
  mocks.cancel.mockResolvedValue(undefined)
  mocks.getChallenge.mockResolvedValue({
    roomId: 'room-1', status: 'pending', challengerId: 'me', opponentId: 'u2',
    expiresAt: new Date(Date.now() + 90_000).toISOString(),
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('ChallengeWaitingPage', () => {
  it('muestra el nombre del retado, el texto de espera y la cuenta atrás', async () => {
    renderPage(baseState())

    expect(await screen.findByText('Bea')).toBeTruthy()
    expect(screen.getByText('Esperando a que Bea acepte…')).toBeTruthy()
    expect(screen.getByText(/^\d{2}:\d{2}$/)).toBeTruthy()
    expect(mocks.getChallenge).not.toHaveBeenCalled()
  })

  it('navega a la sala con room_started o active', async () => {
    renderPage(baseState())
    expect(await screen.findByText('Bea')).toBeTruthy()

    act(() => {
      mocks.state.listener!({ type: 'room_started', roomId: 'room-1' })
    })

    expect(await screen.findByText(/sync-page \/battle\/sync\/room-1/)).toBeTruthy()
  })

  it('navega a la sala con challenge_resolved accepted', async () => {
    renderPage(baseState())
    expect(await screen.findByText('Bea')).toBeTruthy()

    act(() => {
      mocks.state.listener!({ type: 'challenge_resolved', roomId: 'room-1', reason: 'accepted' })
    })

    expect(await screen.findByText(/sync-page \/battle\/sync\/room-1/)).toBeTruthy()
  })

  it('muestra rechazo cuando el reto se rechaza', async () => {
    renderPage(baseState())
    expect(await screen.findByText('Bea')).toBeTruthy()

    act(() => {
      mocks.state.listener!({ type: 'challenge_resolved', roomId: 'room-1', reason: 'declined' })
    })

    expect(await screen.findByText('Bea ha rechazado el combate')).toBeTruthy()
  })

  it('muestra Sin respuesta cuando el reto se cancela o expira', async () => {
    renderPage(baseState())
    expect(await screen.findByText('Bea')).toBeTruthy()

    act(() => {
      mocks.state.listener!({ type: 'challenge_resolved', roomId: 'room-1', reason: 'expired' })
    })

    expect(await screen.findByText('Sin respuesta')).toBeTruthy()
  })

  it('ignora eventos de otras salas', async () => {
    renderPage(baseState())
    expect(await screen.findByText('Bea')).toBeTruthy()

    act(() => {
      mocks.state.listener!({ type: 'room_started', roomId: 'otra-sala' })
    })

    expect(screen.queryByText(/sync-page/)).toBeNull()
    expect(screen.getByText('Esperando a que Bea acepte…')).toBeTruthy()
  })

  it('al agotarse la cuenta atrás pasa a Sin respuesta y cancela una sola vez', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2027-01-01T10:00:00.000Z'))
    renderPage({
      ...baseState(),
      expiresAt: '2027-01-01T10:00:02.000Z',
    })

    expect(screen.getByText('Esperando a que Bea acepte…')).toBeTruthy()

    await act(async () => {
      vi.advanceTimersByTime(2600)
    })

    expect(screen.getByText('Sin respuesta')).toBeTruthy()
    expect(mocks.cancel).toHaveBeenCalledTimes(1)
    expect(mocks.cancel).toHaveBeenCalledWith('room-1')

    await act(async () => {
      vi.advanceTimersByTime(2000)
    })
    expect(mocks.cancel).toHaveBeenCalledTimes(1)
  })

  it('el botón Cancelar reto llama a cancel y vuelve a Inicio', async () => {
    renderPage(baseState())

    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar reto' }))

    expect(mocks.cancel).toHaveBeenCalledWith('room-1')
    await waitFor(() => {
      expect(screen.getByText(/home-page \//)).toBeTruthy()
    })
  })

  it('sin expiresAt consulta getChallenge una vez y fija la cuenta atrás', async () => {
    const { expiresAt: _ignored, ...stateWithoutExpiry } = baseState()
    void _ignored
    renderPage(stateWithoutExpiry)

    await waitFor(() => {
      expect(mocks.getChallenge).toHaveBeenCalledTimes(1)
      expect(mocks.getChallenge).toHaveBeenCalledWith('room-1')
    })
    expect(await screen.findByText(/^\d{2}:\d{2}$/)).toBeTruthy()
  })

  it('sin expiresAt y con reto ya activo navega a la sala', async () => {
    mocks.getChallenge.mockResolvedValue({
      roomId: 'room-1', status: 'active', challengerId: 'me', opponentId: 'u2',
      expiresAt: new Date().toISOString(),
    })
    const { expiresAt: _ignored, ...stateWithoutExpiry } = baseState()
    void _ignored
    renderPage(stateWithoutExpiry)

    expect(await screen.findByText(/sync-page \/battle\/sync\/room-1/)).toBeTruthy()
  })
})
