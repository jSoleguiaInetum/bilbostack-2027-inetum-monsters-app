import type { Archetype } from '../../monster/types'
import { DataError, type DataErrorCode } from '../errors'
import type {
  ChallengeInfo,
  ChallengeResolvedReason,
  ChallengeResult,
  ChallengeState,
  InboxHandlers,
  RoomConnection,
  RoomFinalView,
  RoomHandlers,
  RoomQuestionView,
  RoomRoundResultView,
  RoomStateView,
  RoomAnswerView,
  StateRoundView,
  SyncBattlesRepository,
} from '../ports'
import type { HttpClient } from './http-client'
import { buildWsUrl } from './ws-url'

const SYNC_ERROR_CODES: readonly DataErrorCode[] = [
  'OPPONENT_BUSY',
  'ALREADY_FOUGHT',
  'YOU_ARE_BUSY',
  'ROOM_EXPIRED',
  'NOT_YOUR_CHALLENGE',
]

function toSyncError(error: unknown): never {
  if (error instanceof DataError) {
    const serverCode = error.serverCode as DataErrorCode | undefined
    if (serverCode && SYNC_ERROR_CODES.includes(serverCode)) {
      throw new DataError(serverCode, error.message)
    }
    throw error
  }
  if (error instanceof Error) throw new DataError('UNKNOWN', error.message)
  throw new DataError('UNKNOWN', 'Error de datos desconocido')
}

type RawRecord = Record<string, unknown>

function asRecord(value: unknown): RawRecord | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as RawRecord : null
}

function mapQuestion(raw: unknown): RoomQuestionView {
  const q = asRecord(raw) ?? {}
  return {
    id: String(q.id ?? ''),
    text: String(q.text ?? ''),
    options: Array.isArray(q.options) ? q.options.map(String) : [],
    difficulty: Number(q.difficulty ?? 0),
    archetype: String(q.archetype ?? ''),
  }
}

function mapFinal(raw: unknown): RoomFinalView {
  const final = asRecord(raw) ?? {}
  return {
    winnerId: typeof final.winnerId === 'string' ? final.winnerId : null,
    outcomeByPlayer: (asRecord(final.outcomeByPlayer) ?? {}) as Record<string, 'win' | 'loss' | 'draw'>,
    roundsForBattles: Array.isArray(final.roundsForBattles)
      ? final.roundsForBattles as RoomFinalView['roundsForBattles']
      : [],
  }
}

function mapStateRound(raw: unknown, index: number): StateRoundView {
  const r = asRecord(raw) ?? {}
  return {
    round: Number(r.round ?? index),
    winnerId: typeof r.winnerId === 'string' ? r.winnerId : null,
    yourCorrect: Boolean(r.yourCorrect),
    yourTimeMs: Number(r.yourTimeMs ?? 0),
    opponentCorrect: Boolean(r.opponentCorrect),
    opponentTimeMs: Number(r.opponentTimeMs ?? 0),
  }
}

function mapState(raw: RawRecord): RoomStateView {
  const you = asRecord(raw.you) ?? {}
  const opponent = asRecord(raw.opponent) ?? {}
  const state: RoomStateView = {
    status: raw.status as RoomStateView['status'],
    roundIndex: Number(raw.roundIndex ?? 0),
    you: { id: String(you.id ?? ''), name: String(you.name ?? '') },
    opponent: {
      id: String(opponent.id ?? ''),
      name: String(opponent.name ?? ''),
      archetype: String(opponent.archetype ?? 'developer') as Archetype,
    },
    rounds: Array.isArray(raw.rounds)
      ? raw.rounds.map((item, index) => mapStateRound(item, index))
      : [],
    finalized: Boolean(raw.finalized),
    serverNow: Number(raw.serverNow ?? Date.now()),
  }
  if (raw.question) state.question = mapQuestion(raw.question)
  if (typeof raw.deadlineAt === 'number') state.deadlineAt = raw.deadlineAt
  if (raw.final) state.final = mapFinal(raw.final)
  return state
}

function mapChallengeInfo(raw: RawRecord): ChallengeInfo {
  const from = asRecord(raw.from) ?? {}
  return {
    roomId: String(raw.roomId ?? ''),
    from: {
      id: String(from.id ?? ''),
      name: String(from.name ?? ''),
      archetype: String(from.archetype ?? 'developer') as Archetype,
    },
    expiresAt: String(raw.expiresAt ?? ''),
  }
}

function mapAnswer(raw: unknown): RoomAnswerView {
  const a = asRecord(raw) ?? {}
  return {
    correct: Boolean(a.correct),
    optionIndex: typeof a.optionIndex === 'number' ? a.optionIndex : null,
    timeMs: Number(a.timeMs ?? 0),
  }
}

interface SocketCallbacks {
  onServerNow?: (serverNow: number) => void
  onOpen?: () => void
  onClose?: () => void
}

/**
 * Abre un WebSocket y despacha los mensajes JSON. No reconecta: la reconexión
 * la gestionan el provider del buzón y la página de la sala.
 */
function openSocket(
  path: string,
  callbacks: SocketCallbacks,
  dispatch: (data: RawRecord) => void,
): { socket: WebSocket; close: () => void } {
  const socket = new WebSocket(buildWsUrl(path))
  let closedByClient = false
  let closeNotified = false
  let pingTimer: ReturnType<typeof setInterval> | undefined

  const stopPing = () => {
    if (pingTimer !== undefined) {
      clearInterval(pingTimer)
      pingTimer = undefined
    }
  }

  socket.onopen = () => {
    callbacks.onOpen?.()
    pingTimer = setInterval(() => {
      if (socket.readyState === WebSocket.OPEN) socket.send('ping')
    }, 25_000)
  }

  socket.onmessage = (event: MessageEvent) => {
    let parsed: unknown
    try {
      parsed = JSON.parse(String(event.data))
    } catch {
      return
    }
    const data = asRecord(parsed)
    if (!data) return
    if (typeof data.serverNow === 'number') callbacks.onServerNow?.(data.serverNow)
    dispatch(data)
  }

  socket.onerror = () => {
    // El navegador dispara onclose a continuación.
  }

  socket.onclose = () => {
    stopPing()
    if (closedByClient || closeNotified) return
    closeNotified = true
    callbacks.onClose?.()
  }

  const close = () => {
    closedByClient = true
    stopPing()
    try {
      socket.close()
    } catch {
      // Socket ya cerrado.
    }
  }

  return { socket, close }
}

export function createApiSyncBattlesRepository(client: HttpClient): SyncBattlesRepository {
  async function challenge(opponentId: string): Promise<ChallengeResult> {
    try {
      return await client.request<ChallengeResult>('/battles/challenges', {
        method: 'POST',
        body: { opponentId },
      })
    } catch (error) {
      return toSyncError(error)
    }
  }

  async function getChallenge(roomId: string): Promise<ChallengeState> {
    try {
      return await client.request<ChallengeState>(
        `/battles/challenges/${encodeURIComponent(roomId)}`,
      )
    } catch (error) {
      return toSyncError(error)
    }
  }

  async function accept(roomId: string): Promise<{ roomId: string }> {
    try {
      return await client.request<{ roomId: string }>(
        `/battles/challenges/${encodeURIComponent(roomId)}/accept`,
        { method: 'POST' },
      )
    } catch (error) {
      return toSyncError(error)
    }
  }

  async function decline(roomId: string): Promise<void> {
    try {
      await client.request<void>(
        `/battles/challenges/${encodeURIComponent(roomId)}/decline`,
        { method: 'POST' },
      )
    } catch (error) {
      return toSyncError(error)
    }
  }

  async function cancel(roomId: string): Promise<void> {
    try {
      await client.request<void>(
        `/battles/challenges/${encodeURIComponent(roomId)}/cancel`,
        { method: 'POST' },
      )
    } catch (error) {
      return toSyncError(error)
    }
  }

  async function finalize(roomId: string): Promise<void> {
    try {
      await client.request<void>(
        `/battles/rooms/${encodeURIComponent(roomId)}/finalize`,
        { method: 'POST' },
      )
    } catch (error) {
      return toSyncError(error)
    }
  }

  function connectInbox(handlers: InboxHandlers): () => void {
    const { close } = openSocket('/battles/inbox/ws', handlers, (data) => {
      switch (data.type) {
        case 'pending':
          handlers.onPending(
            Array.isArray(data.challenges)
              ? data.challenges.map((item) => mapChallengeInfo(asRecord(item) ?? {}))
              : [],
          )
          break
        case 'active':
          if (typeof data.roomId === 'string') handlers.onActive(data.roomId)
          break
        case 'challenge':
          handlers.onChallenge(mapChallengeInfo(data))
          break
        case 'challenge_resolved':
          if (typeof data.roomId === 'string') {
            handlers.onResolved(
              data.roomId,
              String(data.reason ?? 'expired') as ChallengeResolvedReason,
            )
          }
          break
        case 'room_started':
          if (typeof data.roomId === 'string') handlers.onRoomStarted(data.roomId)
          break
        default:
          break
      }
    })
    return close
  }

  function connectRoom(roomId: string, handlers: RoomHandlers): RoomConnection {
    const { socket, close } = openSocket(
      `/battles/rooms/${encodeURIComponent(roomId)}/ws`,
      handlers,
      (data) => {
        const serverNow = typeof data.serverNow === 'number' ? data.serverNow : Date.now()
        switch (data.type) {
          case 'state':
            handlers.onState(mapState(data))
            break
          case 'round_start':
            handlers.onRoundStart(
              Number(data.round ?? 0),
              mapQuestion(data.question),
              Number(data.deadlineAt ?? 0),
              serverNow,
            )
            break
          case 'answer_ack':
            handlers.onAnswerAck(Number(data.round ?? 0))
            break
          case 'round_result': {
            const opponent = asRecord(data.opponent) ?? {}
            const result: RoomRoundResultView = {
              round: Number(data.round ?? 0),
              your: mapAnswer(data.your),
              opponent: {
                correct: Boolean(opponent.correct),
                timeMs: Number(opponent.timeMs ?? 0),
              },
              winnerId: typeof data.winnerId === 'string' ? data.winnerId : null,
              yourRoundWins: Number(data.yourRoundWins ?? 0),
              opponentRoundWins: Number(data.opponentRoundWins ?? 0),
              serverNow,
            }
            handlers.onRoundResult(result)
            break
          }
          case 'battle_final':
            handlers.onFinal(mapFinal(data.final), Boolean(data.finalized))
            break
          case 'error':
            handlers.onError(
              typeof data.code === 'string' ? data.code : 'UNKNOWN',
              typeof data.message === 'string' ? data.message : 'Error',
            )
            break
          default:
            break
        }
      },
    )

    return {
      sendAnswer(round: number, optionIndex: number) {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: 'answer', round, optionIndex }))
        }
      },
      close,
    }
  }

  return {
    challenge,
    getChallenge,
    accept,
    decline,
    cancel,
    finalize,
    connectInbox,
    connectRoom,
  }
}
