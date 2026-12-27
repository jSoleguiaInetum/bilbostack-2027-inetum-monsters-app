import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { SyncBattlesProvider, useSyncBattles } from './SyncBattlesProvider'
import { DataError } from '../data/errors'
import type { ChallengeInfo, InboxHandlers } from '../data/ports'

const mocks = vi.hoisted(() => {
  const connectInbox = vi.fn()
  const close = vi.fn()
  const accept = vi.fn()
  const decline = vi.fn()
  const syncBattles = {
    connectInbox,
    accept,
    decline,
  }
  const state = {
    handlers: null as InboxHandlers | null,
    user: { id: 'me', name: 'Ada', email: 'ada@test.com', archetype: 'developer', role: 'participant' } as
      | { id: string; name: string; email: string; archetype: string; role: string }
      | null,
    flagEnabled: true,
    flagsLoading: false,
  }
  return { connectInbox, close, accept, decline, syncBattles, state }
})

vi.mock('../data/config', () => ({ DATA_MODE: 'api', API_BASE_URL: '' }))

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ user: mocks.state.user }),
}))

vi.mock('./FeatureFlagsProvider', () => ({
  useFeatureFlags: () => ({
    loading: mocks.state.flagsLoading,
    isEnabled: () => mocks.state.flagEnabled,
  }),
}))

vi.mock('../data/DataProvider', () => ({
  useRepositories: () => ({ syncBattles: mocks.syncBattles }),
}))

function Probe() {
  const location = useLocation()
  return <span data-testid="path">{location.pathname}</span>
}

function renderProvider() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <SyncBattlesProvider>
        <Probe />
      </SyncBattlesProvider>
    </MemoryRouter>,
  )
}

const future = () => new Date(Date.now() + 60_000).toISOString()

function challenge(roomId: string, name = 'Bea'): ChallengeInfo {
  return {
    roomId,
    from: { id: `from-${roomId}`, name, archetype: 'ux' },
    expiresAt: future(),
  }
}

beforeEach(() => {
  mocks.connectInbox.mockReset()
  mocks.close.mockReset()
  mocks.accept.mockReset()
  mocks.decline.mockReset()
  mocks.accept.mockResolvedValue({ roomId: 'room-1' })
  mocks.decline.mockResolvedValue(undefined)
  mocks.state.handlers = null
  mocks.state.user = { id: 'me', name: 'Ada', email: 'ada@test.com', archetype: 'developer', role: 'participant' }
  mocks.state.flagEnabled = true
  mocks.state.flagsLoading = false
  mocks.connectInbox.mockImplementation((handlers: InboxHandlers) => {
    mocks.state.handlers = handlers
    return mocks.close
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('SyncBattlesProvider', () => {
  it('conecta el buzón y muestra el modal al recibir un reto', () => {
    renderProvider()

    expect(mocks.connectInbox).toHaveBeenCalledTimes(1)
    act(() => {
      mocks.state.handlers!.onChallenge(challenge('room-1', 'Bea'))
    })

    expect(screen.getByRole('dialog', { name: 'Reto de combate' })).toBeTruthy()
    expect(screen.getByText('Bea te reta a un combate')).toBeTruthy()
  })

  it('muestra los retos en cola y al rechazar pasa al siguiente', () => {
    renderProvider()
    act(() => {
      mocks.state.handlers!.onPending([challenge('room-1', 'Bea'), challenge('room-2', 'Cris')])
    })

    expect(screen.getByText('Bea te reta a un combate')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Rechazar' }))

    expect(mocks.decline).toHaveBeenCalledWith('room-1')
    expect(screen.getByText('Cris te reta a un combate')).toBeTruthy()
  })

  it('onResolved quita el modal', () => {
    renderProvider()
    act(() => {
      mocks.state.handlers!.onChallenge(challenge('room-1'))
    })
    expect(screen.getByRole('dialog')).toBeTruthy()

    act(() => {
      mocks.state.handlers!.onResolved('room-1', 'declined')
    })

    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('aceptar llama al repositorio y navega a la sala', async () => {
    mocks.accept.mockResolvedValue({ roomId: 'room-1' })
    renderProvider()
    act(() => {
      mocks.state.handlers!.onChallenge(challenge('room-1'))
    })

    fireEvent.click(screen.getByRole('button', { name: 'Aceptar' }))

    expect(mocks.accept).toHaveBeenCalledWith('room-1')
    await waitFor(() => {
      expect(screen.getByTestId('path').textContent).toBe('/battle/sync/room-1')
    })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('muestra error inline si falla la aceptación', async () => {
    mocks.accept.mockRejectedValue(new DataError('UNKNOWN', 'fallo'))
    renderProvider()
    act(() => {
      mocks.state.handlers!.onChallenge(challenge('room-1'))
    })

    fireEvent.click(screen.getByRole('button', { name: 'Aceptar' }))

    expect(await screen.findByText('No se pudo aceptar el reto')).toBeTruthy()
    expect((screen.getByTestId('path')).textContent).toBe('/')
  })

  it('retira el reto caducado si el servidor responde ROOM_EXPIRED', async () => {
    mocks.accept.mockRejectedValue(new DataError('ROOM_EXPIRED', 'caducado'))
    renderProvider()
    act(() => {
      mocks.state.handlers!.onChallenge(challenge('room-1'))
    })

    fireEvent.click(screen.getByRole('button', { name: 'Aceptar' }))

    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('muestra el banner de sala activa y Entrar navega', () => {
    renderProvider()
    act(() => {
      mocks.state.handlers!.onActive('room-9')
    })

    expect(screen.getByText('¡Combate iniciado!')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))

    expect((screen.getByTestId('path')).textContent).toBe('/battle/sync/room-9')
    expect(screen.queryByText('¡Combate iniciado!')).toBeNull()
  })

  it('onRoomStarted también muestra el banner', () => {
    renderProvider()
    act(() => {
      mocks.state.handlers!.onRoomStarted('room-5')
    })
    expect(screen.getByText('¡Combate iniciado!')).toBeTruthy()
  })

  it('el aviso de sala terminada (finished) retira el banner', () => {
    renderProvider()
    act(() => {
      mocks.state.handlers!.onRoomStarted('room-5')
    })
    expect(screen.getByText('¡Combate iniciado!')).toBeTruthy()

    act(() => {
      mocks.state.handlers!.onResolved('room-5', 'finished')
    })

    expect(screen.queryByText('¡Combate iniciado!')).toBeNull()
  })

  it('endRoom retira el banner de esa sala sin tocar otras', () => {
    const context: { endRoom: (roomId: string) => void } = { endRoom: () => {} }
    function EndProbe() {
      Object.assign(context, useSyncBattles())
      return null
    }
    render(
      <MemoryRouter initialEntries={['/']}>
        <SyncBattlesProvider>
          <EndProbe />
        </SyncBattlesProvider>
      </MemoryRouter>,
    )
    act(() => {
      mocks.state.handlers!.onActive('room-5')
    })
    expect(screen.getByText('¡Combate iniciado!')).toBeTruthy()

    act(() => {
      context.endRoom('room-otra')
    })
    expect(screen.getByText('¡Combate iniciado!')).toBeTruthy()

    act(() => {
      context.endRoom('room-5')
    })
    expect(screen.queryByText('¡Combate iniciado!')).toBeNull()
  })

  it('reconecta tras cierre del servidor con backoff', () => {
    vi.useFakeTimers()
    renderProvider()
    expect(mocks.connectInbox).toHaveBeenCalledTimes(1)

    act(() => {
      mocks.state.handlers!.onClose?.()
    })
    act(() => {
      vi.advanceTimersByTime(1000)
    })

    expect(mocks.connectInbox).toHaveBeenCalledTimes(2)
  })

  it('cierra el socket al desmontar', () => {
    const { unmount } = renderProvider()
    unmount()
    expect(mocks.close).toHaveBeenCalledTimes(1)
  })

  it('con el flag apagado no conecta', () => {
    mocks.state.flagEnabled = false
    renderProvider()
    expect(mocks.connectInbox).not.toHaveBeenCalled()
  })

  it('sin usuario no conecta', () => {
    mocks.state.user = null
    renderProvider()
    expect(mocks.connectInbox).not.toHaveBeenCalled()
  })
})
