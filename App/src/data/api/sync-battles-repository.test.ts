import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApiSyncBattlesRepository } from './sync-battles-repository'
import { HttpClient } from './http-client'
import { DataError } from '../errors'

vi.mock('../config', () => ({ API_BASE_URL: 'https://api.test', DATA_MODE: 'api' }))

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: '',
    json: async () => body,
    text: async () => (status === 204 ? '' : JSON.stringify(body)),
  } as Response
}

class FakeWebSocket {
  static OPEN = 1
  static CLOSED = 3
  static instances: FakeWebSocket[] = []
  url: string
  readyState = 0
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  sent: string[] = []
  closed = false

  constructor(url: string) {
    this.url = url
    FakeWebSocket.instances.push(this)
  }

  send(data: string) {
    this.sent.push(data)
  }

  close() {
    this.closed = true
    this.readyState = FakeWebSocket.CLOSED
  }

  open() {
    this.readyState = FakeWebSocket.OPEN
    this.onopen?.()
  }

  message(data: unknown) {
    this.onmessage?.({ data: typeof data === 'string' ? data : JSON.stringify(data) })
  }

  serverClose() {
    this.readyState = FakeWebSocket.CLOSED
    this.onclose?.()
  }

  clientCloseEvent() {
    this.readyState = FakeWebSocket.CLOSED
    this.onclose?.()
  }
}

const fetchMock = vi.fn()
let repo: ReturnType<typeof createApiSyncBattlesRepository>

beforeEach(() => {
  fetchMock.mockReset()
  FakeWebSocket.instances = []
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('WebSocket', FakeWebSocket)
  repo = createApiSyncBattlesRepository(new HttpClient('https://api.test'))
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('sync battles HTTP', () => {
  it('challenge hace POST con opponentId y credenciales', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ roomId: 'room-1', status: 'pending', expiresAt: '2027-01-01T10:01:30.000Z' }, 201))

    const result = await repo.challenge('opp-1')

    expect(result).toEqual({ roomId: 'room-1', status: 'pending', expiresAt: '2027-01-01T10:01:30.000Z' })
    expect(fetchMock).toHaveBeenCalledWith('https://api.test/battles/challenges', expect.objectContaining({
      method: 'POST',
      credentials: 'include',
      body: JSON.stringify({ opponentId: 'opp-1' }),
    }))
  })

  it('traduce códigos de servidor a DataError específicos', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ code: 'OPPONENT_BUSY', message: 'Ocupado' }, 409))
    await expect(repo.challenge('opp-1')).rejects.toMatchObject({ code: 'OPPONENT_BUSY', message: 'Ocupado' })

    fetchMock.mockResolvedValueOnce(jsonResponse({ code: 'ALREADY_FOUGHT', message: 'Ya' }, 409))
    await expect(repo.challenge('opp-1')).rejects.toMatchObject({ code: 'ALREADY_FOUGHT' })

    fetchMock.mockResolvedValueOnce(jsonResponse({ code: 'YOU_ARE_BUSY', message: 'Tú' }, 409))
    await expect(repo.challenge('opp-1')).rejects.toMatchObject({ code: 'YOU_ARE_BUSY' })

    fetchMock.mockResolvedValueOnce(jsonResponse({ code: 'ROOM_EXPIRED', message: 'Caducado' }, 410))
    await expect(repo.cancel('room-1')).rejects.toMatchObject({ code: 'ROOM_EXPIRED' })

    fetchMock.mockResolvedValueOnce(jsonResponse({ code: 'NOT_YOUR_CHALLENGE', message: 'No tuyo' }, 409))
    await expect(repo.accept('room-1')).rejects.toMatchObject({ code: 'NOT_YOUR_CHALLENGE' })
  })

  it('mantiene CONFLICT u otros errores sin código conocido', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ code: 'OTRO', message: 'Algo' }, 409))
    const error = await repo.decline('room-1').catch((caught) => caught)
    expect(error).toBeInstanceOf(DataError)
    expect((error as DataError).code).toBe('CONFLICT')
  })

  it('usa las rutas y métodos esperados en accept, decline, cancel, finalize y getChallenge', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ roomId: 'room-1' }))
    await expect(repo.accept('room-1')).resolves.toEqual({ roomId: 'room-1' })
    expect(fetchMock).toHaveBeenLastCalledWith('https://api.test/battles/challenges/room-1/accept', expect.objectContaining({ method: 'POST' }))

    fetchMock.mockResolvedValueOnce(jsonResponse(null, 204))
    await expect(repo.decline('room-1')).resolves.toBeUndefined()
    expect(fetchMock).toHaveBeenLastCalledWith('https://api.test/battles/challenges/room-1/decline', expect.objectContaining({ method: 'POST' }))

    fetchMock.mockResolvedValueOnce(jsonResponse(null, 204))
    await expect(repo.cancel('room-1')).resolves.toBeUndefined()
    expect(fetchMock).toHaveBeenLastCalledWith('https://api.test/battles/challenges/room-1/cancel', expect.objectContaining({ method: 'POST' }))

    fetchMock.mockResolvedValueOnce(jsonResponse(null, 204))
    await expect(repo.finalize('room-1')).resolves.toBeUndefined()
    expect(fetchMock).toHaveBeenLastCalledWith('https://api.test/battles/rooms/room-1/finalize', expect.objectContaining({ method: 'POST' }))

    const state = { roomId: 'room-1', status: 'pending', challengerId: 'a', opponentId: 'b', expiresAt: '2027-01-01T10:01:30.000Z' }
    fetchMock.mockResolvedValueOnce(jsonResponse(state))
    await expect(repo.getChallenge('room-1')).resolves.toEqual(state)
    expect(fetchMock).toHaveBeenLastCalledWith('https://api.test/battles/challenges/room-1', expect.objectContaining({ method: 'GET' }))
  })
})

describe('sync battles inbox WebSocket', () => {
  it('despacha eventos del buzón y serverNow', () => {
    const handlers = {
      onPending: vi.fn(),
      onActive: vi.fn(),
      onChallenge: vi.fn(),
      onResolved: vi.fn(),
      onRoomStarted: vi.fn(),
      onServerNow: vi.fn(),
      onOpen: vi.fn(),
      onClose: vi.fn(),
    }
    const close = repo.connectInbox(handlers)
    const ws = FakeWebSocket.instances[0]
    expect(ws.url).toBe('wss://api.test/battles/inbox/ws')

    ws.open()
    expect(handlers.onOpen).toHaveBeenCalledTimes(1)

    const info = { roomId: 'room-1', from: { id: 'u1', name: 'Ada', archetype: 'developer' }, expiresAt: '2027-01-01T10:01:30.000Z' }
    ws.message({ type: 'pending', challenges: [info], serverNow: 1000 })
    expect(handlers.onServerNow).toHaveBeenCalledWith(1000)
    expect(handlers.onPending).toHaveBeenCalledWith([info])

    ws.message({ type: 'challenge', ...info, serverNow: 1001 })
    expect(handlers.onChallenge).toHaveBeenCalledWith(info)

    ws.message({ type: 'active', roomId: 'room-2', serverNow: 1002 })
    expect(handlers.onActive).toHaveBeenCalledWith('room-2')

    ws.message({ type: 'challenge_resolved', roomId: 'room-1', reason: 'declined', serverNow: 1003 })
    expect(handlers.onResolved).toHaveBeenCalledWith('room-1', 'declined')

    ws.message({ type: 'room_started', roomId: 'room-2', serverNow: 1004 })
    expect(handlers.onRoomStarted).toHaveBeenCalledWith('room-2')

    ws.message('pong')
    ws.message('{"type":"desconocido"}')
    expect(handlers.onServerNow).toHaveBeenCalledTimes(5)

    close()
  })

  it('close del cliente no llama onClose; cierre del servidor sí una sola vez', () => {
    const onClose = vi.fn()
    const close = repo.connectInbox({
      onPending: vi.fn(), onActive: vi.fn(), onChallenge: vi.fn(), onResolved: vi.fn(), onRoomStarted: vi.fn(), onClose,
    })
    const ws = FakeWebSocket.instances[0]
    ws.open()
    close()
    expect(ws.closed).toBe(true)
    ws.clientCloseEvent()
    expect(onClose).not.toHaveBeenCalled()

    const onClose2 = vi.fn()
    repo.connectInbox({
      onPending: vi.fn(), onActive: vi.fn(), onChallenge: vi.fn(), onResolved: vi.fn(), onRoomStarted: vi.fn(), onClose: onClose2,
    })
    const ws2 = FakeWebSocket.instances[1]
    ws2.open()
    ws2.serverClose()
    ws2.serverClose()
    expect(onClose2).toHaveBeenCalledTimes(1)
  })
})

describe('sync battles room WebSocket', () => {
  it('mapea state, round_start, answer_ack, round_result, battle_final y error', () => {
    const handlers = {
      onState: vi.fn(),
      onRoundStart: vi.fn(),
      onAnswerAck: vi.fn(),
      onRoundResult: vi.fn(),
      onFinal: vi.fn(),
      onError: vi.fn(),
      onServerNow: vi.fn(),
      onOpen: vi.fn(),
      onClose: vi.fn(),
    }
    const conn = repo.connectRoom('room-1', handlers)
    const ws = FakeWebSocket.instances[0]
    expect(ws.url).toBe('wss://api.test/battles/rooms/room-1/ws')
    ws.open()

    ws.message({
      type: 'state', status: 'question', roundIndex: 0,
      you: { id: 'me', name: 'Ada' },
      opponent: { id: 'opp', name: 'Bea', archetype: 'ux' },
      rounds: [],
      question: { id: 'q1', text: '¿?', options: ['a', 'b'], difficulty: 1, archetype: 'developer' },
      deadlineAt: 5000, finalized: false, serverNow: 1000,
    })
    expect(handlers.onServerNow).toHaveBeenCalledWith(1000)
    expect(handlers.onState).toHaveBeenCalledWith(expect.objectContaining({
      status: 'question', roundIndex: 0, finalized: false,
      opponent: { id: 'opp', name: 'Bea', archetype: 'ux' },
      question: { id: 'q1', text: '¿?', options: ['a', 'b'], difficulty: 1, archetype: 'developer' },
      deadlineAt: 5000,
    }))

    ws.message({
      type: 'round_start', round: 0,
      question: { id: 'q1', text: '¿?', options: ['a', 'b'], difficulty: 1, archetype: 'developer' },
      deadlineAt: 11000, serverNow: 1000,
    })
    expect(handlers.onRoundStart).toHaveBeenCalledWith(0, expect.objectContaining({ id: 'q1' }), 11000, 1000)

    ws.message({ type: 'answer_ack', round: 0, serverNow: 1200 })
    expect(handlers.onAnswerAck).toHaveBeenCalledWith(0)

    ws.message({
      type: 'round_result', round: 0,
      your: { correct: true, optionIndex: 1, timeMs: 800 },
      opponent: { correct: false, timeMs: 2000 },
      winnerId: 'me', yourRoundWins: 1, opponentRoundWins: 0, serverNow: 2000,
    })
    expect(handlers.onRoundResult).toHaveBeenCalledWith({
      round: 0,
      your: { correct: true, optionIndex: 1, timeMs: 800 },
      opponent: { correct: false, timeMs: 2000 },
      winnerId: 'me', yourRoundWins: 1, opponentRoundWins: 0, serverNow: 2000,
    })

    const final = { winnerId: 'me', outcomeByPlayer: { me: 'win', opp: 'loss' }, roundsForBattles: [] }
    ws.message({ type: 'battle_final', final, finalized: false, serverNow: 3000 })
    expect(handlers.onFinal).toHaveBeenCalledWith(final, false)

    ws.message({ type: 'battle_final', final, finalized: true, serverNow: 4000 })
    expect(handlers.onFinal).toHaveBeenLastCalledWith(final, true)

    ws.message({ type: 'error', code: 'FINALIZE_FAILED', message: 'Fallo', serverNow: 5000 })
    expect(handlers.onError).toHaveBeenCalledWith('FINALIZE_FAILED', 'Fallo')

    handlers.onServerNow.mockClear()
    ws.message('pong')
    expect(handlers.onServerNow).not.toHaveBeenCalled()
    conn.close()
  })

  it('sendAnswer envía solo con el socket abierto', () => {
    const conn = repo.connectRoom('room-1', {
      onState: vi.fn(), onRoundStart: vi.fn(), onAnswerAck: vi.fn(), onRoundResult: vi.fn(), onFinal: vi.fn(), onError: vi.fn(),
    })
    const ws = FakeWebSocket.instances[0]
    conn.sendAnswer(0, 2)
    expect(ws.sent).toEqual([])
    ws.open()
    conn.sendAnswer(1, 2)
    expect(ws.sent).toEqual([JSON.stringify({ type: 'answer', round: 1, optionIndex: 2 })])
    conn.close()
  })
})
