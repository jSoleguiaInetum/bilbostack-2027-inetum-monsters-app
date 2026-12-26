import { DurableObject } from 'cloudflare:workers'
import type { DurableObjectState } from './cloudflare-workers-stub.ts'
import {
  ABANDON_MS,
  applyAnswer,
  advance,
  bothDisconnected,
  cancelRoom,
  closeRound,
  connectPlayer,
  disconnectPlayer,
  initRoom,
  REVEAL_MS,
  startByGraceIfReady,
  START_GRACE_MS,
  type RoomPlayer,
  type RoomQuestion,
  type RoomState,
} from '../lib/battle-room-machine.ts'
import { internalRoomSignature } from '../lib/internal-hmac.ts'
import {
  parseClientMessage,
  roundResultViewFor,
  roundStartViewFor,
  stateViewFor,
} from '../lib/sync-battles-ws.ts'

interface RoomBlob {
  state: RoomState
  waitingSince: number
  disconnectedSince: number | null
  finalizeAttempts: number
}

const BLOB_KEY = 'state'
const MAX_FINALIZE_ATTEMPTS = 5
const FINALIZE_BACKOFF_MS = [1_000, 4_000, 16_000, 32_000]

interface DoEnv {
  QR_SECRET?: string
  PUBLIC_APP_URL?: string
  [key: string]: unknown
}

/**
 * Sala de combate síncrono. Un único blob JSON en storage, WebSocket hibernable
 * y un solo alarm activo. Solo este DO escribe el resultado en Neon (vía HMAC).
 */
export class BattleRoom extends DurableObject<DoEnv> {
  private readonly secret: string
  private readonly publicAppUrl: string
  private finalizePromise: Promise<void> | null = null

  constructor(ctx: DurableObjectState, env: DoEnv) {
    super(ctx, env)
    // Los DO pueden despertar sin pasar por worker.ts: config desde el constructor.
    this.secret = typeof env.QR_SECRET === 'string' ? env.QR_SECRET : ''
    this.publicAppUrl = typeof env.PUBLIC_APP_URL === 'string'
      ? env.PUBLIC_APP_URL.replace(/\/+$/, '')
      : ''
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }

  private async load(): Promise<RoomBlob | null> {
    return await this.ctx.storage.get<RoomBlob>(BLOB_KEY) ?? null
  }

  private async save(blob: RoomBlob): Promise<void> {
    await this.ctx.storage.put(BLOB_KEY, blob)
  }

  private sendTo(ws: WebSocket, payload: object): void {
    try {
      ws.send(JSON.stringify({ ...payload, serverNow: Date.now() }))
    } catch {
      // Socket cerrado.
    }
  }

  private broadcast(blob: RoomBlob, payload: object): void {
    for (const ws of this.ctx.getWebSockets()) {
      this.sendTo(ws, payload)
    }
  }

  private broadcastState(blob: RoomBlob, now: number): void {
    for (const ws of this.ctx.getWebSockets()) {
      const userId = ws.deserializeAttachment<string>()
      if (!userId) continue
      this.sendTo(ws, stateViewFor(blob.state, userId, now))
    }
  }

  private broadcastRoundStart(blob: RoomBlob, now: number): void {
    for (const ws of this.ctx.getWebSockets()) {
      const userId = ws.deserializeAttachment<string>()
      if (!userId) continue
      const view = roundStartViewFor(blob.state, userId, now)
      if (view) this.sendTo(ws, view)
    }
  }

  private broadcastRoundResult(blob: RoomBlob, roundIndex: number, now: number): void {
    for (const ws of this.ctx.getWebSockets()) {
      const userId = ws.deserializeAttachment<string>()
      if (!userId) continue
      const view = roundResultViewFor(blob.state, userId, roundIndex, now)
      if (view) this.sendTo(ws, view)
    }
  }

  private async scheduleAlarm(blob: RoomBlob, now: number): Promise<void> {
    const state = blob.state
    if (state.status === 'cancelled' || (state.status === 'finished' && state.finalized)) {
      await this.ctx.storage.deleteAlarm()
      return
    }

    const candidates: number[] = []
    if (blob.disconnectedSince !== null) candidates.push(blob.disconnectedSince + ABANDON_MS)
    const abandonedBoth = bothDisconnected(state)
    if (state.status === 'waiting' && !abandonedBoth) {
      candidates.push(blob.waitingSince + START_GRACE_MS)
    }
    if (state.status === 'question' && !abandonedBoth && state.deadlineAt !== null) {
      candidates.push(state.deadlineAt)
    }
    if (state.status === 'revealing' && !abandonedBoth) candidates.push(now + REVEAL_MS)
    if (state.status === 'finished' && !state.finalized) {
      const backoff = FINALIZE_BACKOFF_MS[Math.min(blob.finalizeAttempts, FINALIZE_BACKOFF_MS.length - 1)]
      candidates.push(now + backoff)
    }

    const next = Math.min(...candidates)
    if (!Number.isFinite(next)) {
      await this.ctx.storage.deleteAlarm()
      return
    }
    await this.ctx.storage.setAlarm(Math.max(now, next))
  }

  async fetch(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url)

    if (pathname === '/init' && request.method === 'POST') {
      let body: { roomId?: string; players?: [RoomPlayer, RoomPlayer]; questions?: [RoomQuestion[], RoomQuestion[]] }
      try {
        body = await request.json()
      } catch {
        return new Response('JSON inválido', { status: 400 })
      }
      if (!body.roomId || !body.players || !body.questions) {
        return new Response('Faltan datos de sala', { status: 400 })
      }
      const existing = await this.load()
      if (existing) {
        if (existing.state.roomId !== body.roomId) return new Response('Sala incorrecta', { status: 409 })
        return new Response(null, { status: 200 })
      }
      const now = Date.now()
      const blob: RoomBlob = {
        state: initRoom(body.roomId, body.players, body.questions),
        waitingSince: now,
        disconnectedSince: now,
        finalizeAttempts: 0,
      }
      await this.save(blob)
      await this.scheduleAlarm(blob, now)
      return new Response(null, { status: 200 })
    }

    if (pathname.endsWith('/ws') && request.headers.get('upgrade')?.toLowerCase() === 'websocket') {
      const userId = request.headers.get('x-bs-user')
      const blob = await this.load()
      if (!blob) return new Response('Sala no encontrada', { status: 404 })
      if (!userId || !blob.state.players.some((player) => player.id === userId)) {
        return new Response('No autorizado', { status: 403 })
      }

      const pair = new WebSocketPair()
      pair[1].serializeAttachment(userId)
      this.ctx.acceptWebSocket(pair[1])

      const now = Date.now()
      const wasWaiting = blob.state.status === 'waiting'
      blob.state = connectPlayer(blob.state, userId, now)
      blob.disconnectedSince = null
      await this.save(blob)
      this.sendTo(pair[0], stateViewFor(blob.state, userId, now))
      if (wasWaiting && blob.state.status === 'question') {
        this.broadcastRoundStart(blob, now)
      }
      await this.scheduleAlarm(blob, now)
      return new Response(null, { status: 101, webSocket: pair[0] })
    }

    if (pathname === '/retry-finalize' && request.method === 'POST') {
      const blob = await this.load()
      if (blob?.state.final && !blob.state.finalized) {
        await this.kickFinalize(blob)
      }
      return new Response(null, { status: 204 })
    }

    if (pathname === '/cancel' && request.method === 'POST') {
      const blob = await this.load()
      if (blob && blob.state.status !== 'finished' && blob.state.status !== 'cancelled') {
        blob.state = cancelRoom(blob.state)
        await this.save(blob)
        await this.cancelInDb()
        this.broadcastState(blob, Date.now())
      }
      await this.ctx.storage.deleteAlarm()
      return new Response(null, { status: 204 })
    }

    return new Response('No encontrado', { status: 404 })
  }

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): void {
    void this.handleMessage(ws, message)
  }

  private async handleMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const parsed = parseClientMessage(message)
    if (!parsed) return
    if (parsed.type === 'ping') {
      this.sendTo(ws, { type: 'pong' })
      return
    }

    const userId = ws.deserializeAttachment<string>()
    const blob = await this.load()
    if (!userId || !blob) return

    const now = Date.now()
    const state = blob.state

    if (state.status !== 'question' || parsed.round !== state.roundIndex) {
      this.sendTo(ws, { type: 'error', code: 'INVALID_ANSWER', message: 'Respuesta fuera de ronda' })
      return
    }
    if (state.deadlineAt !== null && now > state.deadlineAt) {
      blob.state = closeRound(state)
      await this.save(blob)
      this.broadcastRoundResult(blob, state.roundIndex, now)
      await this.scheduleAlarm(blob, now)
      return
    }

    const next = applyAnswer(state, userId, parsed.round, parsed.optionIndex, now)
    if (next === state) {
      this.sendTo(ws, { type: 'error', code: 'INVALID_ANSWER', message: 'Respuesta no válida' })
      return
    }

    blob.state = next
    await this.save(blob)
    this.sendTo(ws, { type: 'answer_ack', round: parsed.round })
    if (next.status === 'revealing') {
      this.broadcastRoundResult(blob, state.roundIndex, now)
    }
    await this.scheduleAlarm(blob, now)
  }

  webSocketClose(ws: WebSocket): void {
    void this.handleDisconnect(ws)
  }

  webSocketError(ws: WebSocket): void {
    void this.handleDisconnect(ws)
  }

  private async handleDisconnect(ws: WebSocket): Promise<void> {
    const userId = ws.deserializeAttachment<string>()
    const blob = await this.load()
    if (!userId || !blob || blob.state.status === 'finished' || blob.state.status === 'cancelled') return
    // Otra pestaña del mismo jugador sigue conectada: no marcar abandono.
    if (this.ctx.getWebSockets().some((other) => other.deserializeAttachment<string>() === userId)) {
      return
    }

    blob.state = disconnectPlayer(blob.state, userId)
    if (bothDisconnected(blob.state) && blob.disconnectedSince === null) {
      blob.disconnectedSince = Date.now()
    }
    await this.save(blob)
    await this.scheduleAlarm(blob, Date.now())
  }

  async alarm(): Promise<void> {
    const blob = await this.load()
    if (!blob) return
    const now = Date.now()
    const state = blob.state

    if (state.status === 'cancelled') return
    if (state.status === 'finished') {
      if (!state.finalized) await this.kickFinalize(blob)
      return
    }

    if (blob.disconnectedSince !== null && now - blob.disconnectedSince > ABANDON_MS) {
      blob.state = cancelRoom(state)
      await this.save(blob)
      await this.cancelInDb()
      this.broadcastState(blob, now)
      await this.ctx.storage.deleteAlarm()
      return
    }

    if (state.status === 'waiting') {
      if (!bothDisconnected(state) && now >= blob.waitingSince + START_GRACE_MS) {
        blob.state = startByGraceIfReady(state, now)
        await this.save(blob)
        if (blob.state.status === 'question') {
          this.broadcastState(blob, now)
          this.broadcastRoundStart(blob, now)
        }
      }
      await this.scheduleAlarm(blob, now)
      return
    }

    if (bothDisconnected(state)) {
      // Sin nadie conectado no cerramos rondas ni repartimos recompensas:
      // el alarm de abandono mutuo cancelará la sala a los 60 s.
      await this.scheduleAlarm(blob, now)
      return
    }

    if (state.status === 'question') {
      if (state.deadlineAt !== null && now >= state.deadlineAt) {
        blob.state = closeRound(state)
        await this.save(blob)
        this.broadcastRoundResult(blob, state.roundIndex, now)
      }
      await this.scheduleAlarm(blob, now)
      return
    }

    if (state.status === 'revealing') {
      blob.state = advance(state, now)
      await this.save(blob)
      if (blob.state.status === 'question') {
        this.broadcastState(blob, now)
        this.broadcastRoundStart(blob, now)
        await this.scheduleAlarm(blob, now)
      } else if (blob.state.status === 'finished') {
        this.broadcastState(blob, now)
        this.broadcast(blob, {
          type: 'battle_final',
          final: blob.state.final,
          finalized: false,
        })
        await this.kickFinalize(blob)
      }
    }
  }

  private kickFinalize(blob: RoomBlob): Promise<void> {
    this.finalizePromise ??= this.runFinalize(blob).finally(() => {
      this.finalizePromise = null
    })
    return this.finalizePromise
  }

  private async internalPost(path: string, body?: unknown): Promise<Response | null> {
    const roomId = (await this.load())?.state.roomId
    if (!roomId || !this.secret || !this.publicAppUrl) return null
    const signature = await internalRoomSignature(this.secret, roomId)
    try {
      return await fetch(`${this.publicAppUrl}/internal/battles/rooms/${roomId}/${path}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-bs-internal': signature,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    } catch (error) {
      console.error(`Error al llamar a /internal/battles/rooms/${roomId}/${path}`, error)
      return null
    }
  }

  private async runFinalize(initialBlob: RoomBlob): Promise<void> {
    const final = initialBlob.state.final
    if (!final) return
    const response = await this.internalPost('finalize', { final })

    const blob = await this.load()
    if (!blob) return

    if (response?.ok) {
      blob.state.finalized = true
      await this.save(blob)
      this.broadcastState(blob, Date.now())
      this.broadcast(blob, { type: 'battle_final', final: blob.state.final, finalized: true })
      await this.ctx.storage.deleteAlarm()
      return
    }

    blob.finalizeAttempts++
    await this.save(blob)
    if (blob.finalizeAttempts >= MAX_FINALIZE_ATTEMPTS) {
      this.broadcast(blob, {
        type: 'error',
        code: 'FINALIZE_FAILED',
        message: 'No se pudo guardar el resultado del combate',
      })
      await this.ctx.storage.deleteAlarm()
      return
    }
    await this.scheduleAlarm(blob, Date.now())
  }

  private async cancelInDb(): Promise<void> {
    await this.internalPost('cancel')
  }
}
