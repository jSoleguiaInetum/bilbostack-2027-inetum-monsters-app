/**
 * Smoke de dos WebSocket contra `wrangler dev` (o un Worker desplegado):
 * register → reto → aviso por buzón → aceptar → 3 rondas → finalización en Neon.
 *
 * Uso: deno run --allow-net --allow-env --allow-read --env-file=.env scripts/sync-smoke.ts [baseUrl]
 * Por defecto: http://127.0.0.1:8787 (requiere `npm run build` en App/ y `npx wrangler dev`).
 */
import { db } from '../src/db.ts'

const BASE_URL = (Deno.args[0] ?? Deno.env.get('SMOKE_BASE_URL') ?? 'http://127.0.0.1:8787').replace(/\/+$/, '')
const WS_BASE = BASE_URL.replace(/^http/, 'ws')
const suffix = crypto.randomUUID()
const emails = [`smoke-a-${suffix}@example.com`, `smoke-b-${suffix}@example.com`]

type WsEvent = Record<string, unknown> & { type?: string }

class WsClient {
  private readonly ws: WebSocket
  private readonly queue: WsEvent[] = []
  private readonly waiters: Array<{
    predicate: (event: WsEvent) => boolean
    resolve: (event: WsEvent) => void
    reject: (error: Error) => void
    timer: ReturnType<typeof setTimeout>
  }> = []

  constructor(path: string, cookie: string) {
    this.ws = new WebSocket(`${WS_BASE}${path}`, { headers: { Cookie: cookie } })
    this.ws.onmessage = (message) => {
      let event: WsEvent
      try {
        event = JSON.parse(String(message.data)) as WsEvent
      } catch {
        return
      }
      if (Deno.env.get('SMOKE_DEBUG')) console.log(`[${path}]`, JSON.stringify(event))
      const index = this.waiters.findIndex((waiter) => waiter.predicate(event))
      if (index >= 0) {
        const [waiter] = this.waiters.splice(index, 1)
        clearTimeout(waiter.timer)
        waiter.resolve(event)
      } else {
        this.queue.push(event)
      }
    }
    this.ws.onerror = () => {
      for (const waiter of this.waiters.splice(0)) {
        clearTimeout(waiter.timer)
        waiter.reject(new Error('Error de WebSocket'))
      }
    }
  }

  async open(): Promise<void> {
    if (this.ws.readyState === WebSocket.OPEN) return
    await new Promise<void>((resolve, reject) => {
      this.ws.onopen = () => resolve()
      this.ws.onerror = () => reject(new Error(`No se pudo abrir ${this.ws.url}`))
    })
  }

  waitFor(predicate: (event: WsEvent) => boolean, label: string, timeoutMs = 25_000): Promise<WsEvent> {
    const index = this.queue.findIndex(predicate)
    if (index >= 0) return Promise.resolve(this.queue.splice(index, 1)[0])
    return new Promise<WsEvent>((resolve, reject) => {
      const timer = setTimeout(() => {
        const pos = this.waiters.findIndex((w) => w.resolve === resolve)
        if (pos >= 0) this.waiters.splice(pos, 1)
        reject(new Error(`Timeout esperando ${label}`))
      }, timeoutMs)
      this.waiters.push({ predicate, resolve, reject, timer })
    })
  }

  send(payload: object): void {
    this.ws.send(JSON.stringify(payload))
  }

  close(): void {
    this.ws.close()
  }
}

async function post(path: string, body: unknown, cookie?: string): Promise<{ status: number; json: Record<string, unknown> }> {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (cookie) headers['Cookie'] = cookie
  const response = await fetch(`${BASE_URL}${path}`, { method: 'POST', headers, body: JSON.stringify(body) })
  const json = response.status === 204 ? {} : await response.json() as Record<string, unknown>
  return { status: response.status, json }
}

function assertStatus(result: { status: number; json: Record<string, unknown> }, expected: number, label: string): void {
  if (result.status !== expected) {
    throw new Error(`${label}: esperaba ${expected}, obtuvo ${result.status} ${JSON.stringify(result.json)}`)
  }
}

async function register(email: string, name: string, archetype: string): Promise<{ id: string; cookie: string }> {
  const response = await fetch(`${BASE_URL}/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'secreto123', name, archetype }),
  })
  if (response.status !== 201) throw new Error(`Register falló: ${response.status} ${await response.text()}`)
  const setCookie = response.headers.get('set-cookie')
  if (!setCookie) throw new Error('Register no devolvió cookie')
  return { id: (await response.json() as { id: string }).id, cookie: setCookie.split(';')[0] }
}

async function main(): Promise<void> {
  const sql = db()
  const flagRow = await sql`SELECT enabled FROM feature_flags WHERE key = 'syncBattles' LIMIT 1`
  const originalFlag = Boolean((flagRow[0] as { enabled?: boolean } | undefined)?.enabled)
  const sockets: WsClient[] = []

  try {
    await sql`UPDATE feature_flags SET enabled = true, updated_at = now() WHERE key = 'syncBattles'`

    const a = await register(emails[0], `Smoke A ${suffix}`, 'developer')
    const b = await register(emails[1], `Smoke B ${suffix}`, 'ux')
    console.log(`Usuarios: ${a.id} (A), ${b.id} (B)`)

    const inboxA = new WsClient('/battles/inbox/ws', a.cookie)
    const inboxB = new WsClient('/battles/inbox/ws', b.cookie)
    sockets.push(inboxA, inboxB)
    await Promise.all([inboxA.open(), inboxB.open()])
    await Promise.all([
      inboxA.waitFor((e) => e.type === 'pending', 'pending de A'),
      inboxB.waitFor((e) => e.type === 'pending', 'pending de B'),
    ])
    console.log('Buzones conectados')

    const challenge = await post('/battles/challenges', { opponentId: b.id }, a.cookie)
    assertStatus(challenge, 201, 'Crear reto')
    const roomId = challenge.json.roomId as string
    const offered = await inboxB.waitFor((e) => e.type === 'challenge' && e.roomId === roomId, 'aviso de reto')
    console.log(`Reto ${roomId} entregado por WS a B: ${JSON.stringify(offered.from)}`)

    const accepted = await post(`/battles/challenges/${roomId}/accept`, {}, b.cookie)
    assertStatus(accepted, 200, 'Aceptar reto')
    await inboxA.waitFor((e) => e.type === 'room_started' && e.roomId === roomId, 'room_started de A')
    console.log('Reto aceptado')

    const roomA = new WsClient(`/battles/rooms/${roomId}/ws`, a.cookie)
    const roomB = new WsClient(`/battles/rooms/${roomId}/ws`, b.cookie)
    sockets.push(roomA, roomB)
    await Promise.all([roomA.open(), roomB.open()])

    const currentRound = (event: WsEvent): unknown =>
      event.type === 'round_start' ? event.round : event.roundIndex

    for (let round = 0; round < 3; round++) {
      const startA = await roomA.waitFor(
        (e) => (e.type === 'round_start' || e.type === 'state') && currentRound(e) === round && (e.type === 'round_start' || e.status === 'question'),
        `ronda ${round} de A`,
      )
      const startB = await roomB.waitFor(
        (e) => (e.type === 'round_start' || e.type === 'state') && currentRound(e) === round && (e.type === 'round_start' || e.status === 'question'),
        `ronda ${round} de B`,
      )
      const questionA = startA.question as { options: string[] } | undefined
      const questionB = startB.question as { options: string[] } | undefined
      roomA.send({ type: 'answer', round, optionIndex: 0 })
      roomB.send({ type: 'answer', round, optionIndex: round === 0 ? 1 : 0 })
      const resultA = await roomA.waitFor((e) => e.type === 'round_result' && e.round === round, `resultado ${round} A`)
      const resultB = await roomB.waitFor((e) => e.type === 'round_result' && e.round === round, `resultado ${round} B`)
      console.log(
        `Ronda ${round + 1}: A(${questionA?.options.length} opc.) ${JSON.stringify(resultA.your)} | B(${questionB?.options.length} opc.) ${JSON.stringify(resultB.your)}`,
      )
    }

    const finalA = await roomA.waitFor((e) => e.type === 'battle_final' && e.finalized === true, 'battle_final A')
    await roomB.waitFor((e) => e.type === 'battle_final' && e.finalized === true, 'battle_final B')
    const final = finalA.final as { winnerId: string | null }
    console.log(`Final guardado: ganador=${final.winnerId ?? 'empate'}`)

    const roomRow = await sql`SELECT status, winner_id FROM battle_rooms WHERE id = ${roomId}`
    if ((roomRow[0] as { status: string }).status !== 'finished') throw new Error('La sala no quedó finished')
    const battles = await sql`SELECT COUNT(*)::int AS count FROM battles WHERE sync_room_id = ${roomId}`
    if ((battles[0] as { count: number }).count !== 2) throw new Error('No se crearon las 2 filas de battles')
    const contacts = await sql`SELECT COUNT(*)::int AS count FROM contacts WHERE user_id = ANY(${[
      a.id,
      b.id,
    ]}) AND contact_user_id = ANY(${[
      a.id,
      b.id,
    ]})`
    if ((contacts[0] as { count: number }).count !== 2) throw new Error('No se crearon los 2 contactos espejo')
    console.log('Smoke OK: sala finished, 2 battles, 2 contactos')
  } finally {
    for (const socket of sockets) socket.close()
    await sql`DELETE FROM users WHERE email = ANY(${emails})`
    await sql`UPDATE feature_flags SET enabled = ${originalFlag}, updated_at = now() WHERE key = 'syncBattles'`
  }
}

await main()
