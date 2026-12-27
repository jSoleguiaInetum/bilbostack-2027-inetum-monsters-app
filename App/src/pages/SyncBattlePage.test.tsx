import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { SyncBattlePage } from './SyncBattlePage'
import type {
  RoomFinalView,
  RoomHandlers,
  RoomQuestionView,
  RoomRoundResultView,
  RoomStateView,
} from '../data/ports'

const mocks = vi.hoisted(() => {
  const connectRoom = vi.fn()
  const finalize = vi.fn()
  const sendAnswer = vi.fn()
  const close = vi.fn()
  const refreshMetrics = vi.fn()
  const getUserById = vi.fn()
  const endRoom = vi.fn()
  const repositories = { syncBattles: { connectRoom, finalize } }
  const state = {
    handlers: null as RoomHandlers | null,
  }
  return {
    connectRoom, finalize, sendAnswer, close, refreshMetrics, getUserById, endRoom, repositories, state,
  }
})

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    user: { id: 'me', email: 'me@test.com', name: 'Ada', archetype: 'developer', role: 'participant' },
    getUserById: mocks.getUserById,
  }),
}))

vi.mock('../lib/MetricsProvider', () => ({
  useMetrics: () => ({ refreshMetrics: mocks.refreshMetrics }),
}))

vi.mock('../lib/SyncBattlesProvider', () => ({
  useSyncBattles: () => ({ endRoom: mocks.endRoom }),
}))

vi.mock('../data/DataProvider', () => ({
  useRepositories: () => mocks.repositories,
}))

function HomeProbe() {
  const location = useLocation()
  return <div>home-page {location.pathname}</div>
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/battle/sync/room-1']}>
      <Routes>
        <Route path="/battle/sync/:roomId" element={<SyncBattlePage />} />
        <Route path="/" element={<HomeProbe />} />
      </Routes>
    </MemoryRouter>,
  )
}

const question = (id = 'q1'): RoomQuestionView => ({
  id,
  text: `¿Pregunta ${id}?`,
  options: ['Opción A', 'Opción B', 'Opción C'],
  difficulty: 1,
  archetype: 'developer',
})

function roundResult(overrides: Partial<RoomRoundResultView> = {}): RoomRoundResultView {
  return {
    round: 0,
    your: { correct: true, optionIndex: 1, timeMs: 800 },
    opponent: { correct: false, timeMs: 2000 },
    winnerId: 'me',
    yourRoundWins: 1,
    opponentRoundWins: 0,
    serverNow: Date.now(),
    ...overrides,
  }
}

function finalView(outcome: 'win' | 'loss' | 'draw' = 'win'): RoomFinalView {
  return {
    winnerId: outcome === 'win' ? 'me' : outcome === 'loss' ? 'opp' : null,
    outcomeByPlayer: { me: outcome, opp: outcome === 'win' ? 'loss' : outcome === 'loss' ? 'win' : 'draw' },
    roundsForBattles: [{
      playerId: 'me',
      opponentId: 'opp',
      opponentName: 'Bea',
      opponentArchetype: 'ux',
      outcome,
      rounds: [{
        playerCorrect: true, playerTimeMs: 800, opponentCorrect: false, opponentTimeMs: 2000,
        winner: 'player', questionId: 'q1', questionArchetype: 'developer',
      }],
      playerTotalTimeMs: 800,
      playerRoundCount: 1,
      expertiseCredits: [{ archetype: 'developer', amount: 1 }],
      auraReward: outcome === 'win' ? 5 : outcome === 'loss' ? 1 : 3,
      contactOrigin: outcome === 'win' ? 'battle_win' : outcome === 'loss' ? 'battle_loss' : 'battle_draw',
    }],
  }
}

function stateView(overrides: Partial<RoomStateView> = {}): RoomStateView {
  return {
    status: 'question',
    roundIndex: 0,
    you: { id: 'me', name: 'Ada' },
    opponent: { id: 'opp', name: 'Bea', archetype: 'ux' },
    rounds: [],
    question: question(),
    deadlineAt: Date.now() + 10_000,
    finalized: false,
    serverNow: Date.now(),
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.state.handlers = null
  mocks.connectRoom.mockImplementation((_roomId: string, handlers: RoomHandlers) => {
    mocks.state.handlers = handlers
    return { sendAnswer: mocks.sendAnswer, close: mocks.close }
  })
  mocks.finalize.mockResolvedValue(undefined)
  mocks.refreshMetrics.mockResolvedValue(undefined)
  mocks.getUserById.mockResolvedValue({
    id: 'opp', email: 'opp@test.com', name: 'Bea', archetype: 'ux', role: 'participant',
    createdAt: '2027-01-01T00:00:00.000Z',
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('SyncBattlePage', () => {
  it('(1) onRoundStart muestra la pregunta y enviar respuesta llama sendAnswer una vez', () => {
    renderPage()
    const handlers = mocks.state.handlers!

    act(() => {
      handlers.onRoundStart(0, question(), Date.now() + 10_000, Date.now())
    })

    expect(screen.getByText('Ronda 1/3 · Tu pregunta')).toBeTruthy()
    expect(screen.getByText('¿Pregunta q1?')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Opción B' }))

    expect(mocks.sendAnswer).toHaveBeenCalledTimes(1)
    expect(mocks.sendAnswer).toHaveBeenCalledWith(0, 1)
    expect((screen.getByRole('button', { name: 'Opción A' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Opción C' }))
    expect(mocks.sendAnswer).toHaveBeenCalledTimes(1)
  })

  it('(2) onRoundResult marca la opción elegida en verde o rojo y no marca si optionIndex es null', () => {
    const { container } = renderPage()
    const handlers = mocks.state.handlers!

    act(() => {
      handlers.onRoundStart(0, question(), Date.now() + 10_000, Date.now())
    })
    act(() => {
      handlers.onRoundResult(roundResult({
        your: { correct: true, optionIndex: 1, timeMs: 800 },
      }))
    })

    expect(screen.getByText('¡Ronda ganada!')).toBeTruthy()
    expect(container.querySelectorAll('.answer-correct')).toHaveLength(1)
    expect(container.querySelector('.answer-correct')?.textContent).toContain('Opción B')

    act(() => {
      handlers.onRoundStart(1, question('q2'), Date.now() + 10_000, Date.now())
    })
    act(() => {
      handlers.onRoundResult(roundResult({
        round: 1,
        your: { correct: false, optionIndex: 0, timeMs: 900 },
        winnerId: 'opp',
        yourRoundWins: 1,
        opponentRoundWins: 1,
      }))
    })
    expect(screen.getByText('Ronda perdida')).toBeTruthy()
    expect(container.querySelectorAll('.answer-wrong')).toHaveLength(1)
    expect(container.querySelector('.answer-wrong')?.textContent).toContain('Opción A')

    act(() => {
      handlers.onRoundStart(2, question('q3'), Date.now() + 10_000, Date.now())
    })
    act(() => {
      handlers.onRoundResult(roundResult({
        round: 2,
        your: { correct: true, optionIndex: null, timeMs: 10_000 },
        winnerId: null,
        yourRoundWins: 1,
        opponentRoundWins: 1,
      }))
    })
    expect(container.querySelectorAll('.answer-correct')).toHaveLength(0)
    expect(container.querySelectorAll('.answer-wrong')).toHaveLength(0)
  })

  it('(3) segundo onRoundStart avanza a la ronda 2', () => {
    renderPage()
    const handlers = mocks.state.handlers!

    act(() => {
      handlers.onRoundStart(0, question('q1'), Date.now() + 10_000, Date.now())
    })
    act(() => {
      handlers.onRoundStart(1, question('q2'), Date.now() + 10_000, Date.now())
    })

    expect(screen.getByText('Ronda 2/3 · Tu pregunta')).toBeTruthy()
    expect(screen.getByText('¿Pregunta q2?')).toBeTruthy()
  })

  it('(4) onFinal muestra resultado, empuja finalize una vez y refresca métricas al finalizarse', () => {
    renderPage()
    const handlers = mocks.state.handlers!
    const final = finalView('win')

    act(() => {
      handlers.onFinal(final, false)
    })

    expect(screen.getByText('¡VICTORIA!')).toBeTruthy()
    expect(screen.getByText('Guardando resultado…')).toBeTruthy()
    expect(mocks.finalize).toHaveBeenCalledTimes(1)
    expect(mocks.finalize).toHaveBeenCalledWith('room-1')
    expect(mocks.endRoom).toHaveBeenCalledWith('room-1')
    expect(mocks.refreshMetrics).not.toHaveBeenCalled()

    act(() => {
      handlers.onFinal(final, true)
    })
    expect(screen.queryByText('Guardando resultado…')).toBeNull()
    expect(mocks.refreshMetrics).toHaveBeenCalledTimes(1)

    act(() => {
      handlers.onFinal(final, true)
    })
    expect(mocks.refreshMetrics).toHaveBeenCalledTimes(1)
  })

  it('(5) onState en question restaura pregunta y tiempo restante con el reloj del servidor', () => {
    vi.useFakeTimers()
    const base = new Date('2027-01-01T10:00:00.000Z').getTime()
    vi.setSystemTime(base)
    renderPage()
    const handlers = mocks.state.handlers!

    act(() => {
      handlers.onState(stateView({
        status: 'question',
        question: question(),
        deadlineAt: base + 7000,
        serverNow: base,
        finalized: false,
      }))
    })

    expect(screen.getByText('Ronda 1/3 · Tu pregunta')).toBeTruthy()
    expect(screen.getByText('07')).toBeTruthy()

    act(() => {
      vi.advanceTimersByTime(2000)
    })
    expect(screen.getByText('05')).toBeTruthy()
  })

  it('(6) onState finished con final muestra el resultado y refresca métricas si está finalizado', () => {
    renderPage()
    const handlers = mocks.state.handlers!
    const final = finalView('loss')

    act(() => {
      handlers.onState(stateView({
        status: 'finished',
        final,
        finalized: true,
        question: undefined,
      }))
    })

    expect(screen.getByText('DERROTA')).toBeTruthy()
    expect(mocks.refreshMetrics).toHaveBeenCalledTimes(1)
    expect(mocks.finalize).not.toHaveBeenCalled()
    expect(mocks.endRoom).toHaveBeenCalledWith('room-1')
  })

  it('onState finished sin finalizar empuja finalize una sola vez', () => {
    renderPage()
    const handlers = mocks.state.handlers!
    const final = finalView('draw')

    act(() => {
      handlers.onState(stateView({
        status: 'finished',
        final,
        finalized: false,
        question: undefined,
      }))
    })

    expect(screen.getByText('EMPATE')).toBeTruthy()
    expect(mocks.finalize).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Guardando resultado…')).toBeTruthy()
  })

  it('(7) onState cancelled muestra el combate cancelado', () => {
    renderPage()
    const handlers = mocks.state.handlers!

    act(() => {
      handlers.onState(stateView({
        status: 'cancelled',
        question: undefined,
        deadlineAt: undefined,
      }))
    })

    expect(screen.getByText('El combate se ha cancelado')).toBeTruthy()
  })

  it('(8) onError FINALIZE_FAILED muestra el aviso de reintento', () => {
    renderPage()
    const handlers = mocks.state.handlers!

    act(() => {
      handlers.onFinal(finalView('win'), false)
    })
    act(() => {
      handlers.onError('FINALIZE_FAILED', 'No se pudo guardar')
    })

    expect(screen.getByRole('alert').textContent).toContain('No se pudo guardar el resultado')
  })

  it('(9) onClose del servidor reconecta con backoff y tras más de 3 cierres muestra error', () => {
    vi.useFakeTimers()
    renderPage()
    expect(mocks.connectRoom).toHaveBeenCalledTimes(1)

    act(() => {
      mocks.state.handlers!.onClose?.()
    })
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(mocks.connectRoom).toHaveBeenCalledTimes(2)

    act(() => {
      mocks.state.handlers!.onClose?.()
    })
    act(() => {
      vi.advanceTimersByTime(2000)
    })
    expect(mocks.connectRoom).toHaveBeenCalledTimes(3)

    act(() => {
      mocks.state.handlers!.onClose?.()
    })
    act(() => {
      vi.advanceTimersByTime(3000)
    })
    expect(mocks.connectRoom).toHaveBeenCalledTimes(4)

    act(() => {
      mocks.state.handlers!.onClose?.()
    })
    expect(screen.getByText('No se pudo conectar con el combate')).toBeTruthy()
  })

  it('(10) al desmontar cierra la conexión', () => {
    const { unmount } = renderPage()
    unmount()
    expect(mocks.close).toHaveBeenCalledTimes(1)
  })
})
