import { assert, assertEquals } from '@std/assert'
import { createApp } from '../app.ts'
import { db } from '../db.ts'
import { env } from '../env.ts'
import { internalRoomSignature } from '../lib/internal-hmac.ts'
import { setPlatformBindings } from '../lib/platform-env.ts'
import {
  advance,
  applyAnswer,
  closeRound,
  finishRoom,
  initRoom,
  startRound,
  type RoomFinal,
  type RoomPlayer,
  type RoomQuestion,
} from '../lib/battle-room-machine.ts'
import { finalizeRoom } from '../lib/sync-battles.ts'

if (!Deno.env.get('QR_SECRET')) Deno.env.set('QR_SECRET', 'test-secret-qr')

const hasDatabase = Boolean(Deno.env.get('DATABASE_URL'))
const app = createApp()

/** Durable Objects no existen en Deno: bindings de prueba que aceptan init/deliver. */
setPlatformBindings({
  BATTLE_ROOMS: {
    idFromName: (name: string) => ({ toString: () => name }),
    get: () => ({ fetch: async () => new Response(null, { status: 200 }) }),
  },
  USER_INBOX: {
    idFromName: (name: string) => ({ toString: () => name }),
    get: () => ({ fetch: async () => new Response(null, { status: 204 }) }),
  },
})

async function request(path: string, init: RequestInit = {}, cookie?: string): Promise<Response> {
  const headers = new Headers(init.headers)
  if (init.body !== undefined) headers.set('Content-Type', 'application/json')
  if (cookie) headers.set('Cookie', cookie)
  return await app.request(path, { ...init, headers })
}

async function postJson(path: string, body: unknown, cookie?: string): Promise<Response> {
  return await request(path, { method: 'POST', body: JSON.stringify(body) }, cookie)
}

async function json<T>(response: Response): Promise<T> {
  return await response.json() as T
}

function sessionCookie(response: Response): string {
  const header = response.headers.get('set-cookie')
  if (!header) throw new Error('La respuesta no incluye cookie de sesión')
  return header.split(';')[0]
}

async function createUser(email: string, name: string, archetype: string) {
  const response = await postJson('/auth/register', {
    email,
    password: 'secreto123',
    name,
    archetype,
  })
  assertEquals(response.status, 201)
  return { id: (await json<{ id: string }>(response)).id, cookie: sessionCookie(response) }
}

function buildFinal(players: [RoomPlayer, RoomPlayer]): RoomFinal {
  const questions: [RoomQuestion[], RoomQuestion[]] = [
    [0, 1, 2].map((n) => ({
      id: `q-a-${n}`, text: `A${n}`, options: ['0', '1'], correctIndex: 1,
      archetype: players[0].archetype, difficulty: 1,
    })),
    [0, 1, 2].map((n) => ({
      id: `q-b-${n}`, text: `B${n}`, options: ['0', '1'], correctIndex: 1,
      archetype: players[1].archetype, difficulty: 1,
    })),
  ]
  let state = startRound(initRoom('room', players, questions), 0, 1_000)
  for (let round = 0; round < 3; round++) {
    state = applyAnswer(state, players[0].id, round, 1, 1_000 + round * 100)
    state = applyAnswer(state, players[1].id, round, round === 0 ? 1 : 0, 1_100 + round * 100)
    if (round < 2) state = advance(closeRound(state), 20_000 + round * 100)
    else state = finishRoom(closeRound(state))
  }
  const final = state.final
  if (!final) throw new Error('No se pudo construir el final')
  return final
}

Deno.test({
  name: 'combate síncrono: retos, ocupado, fusión cruzada, HMAC y finalización idempotente',
  ignore: !hasDatabase,
  async fn() {
    const suffix = crypto.randomUUID()
    const sql = db()
    const emails = ['a', 'b', 'c'].map((tag) => `sync-${tag}-${suffix}@example.com`)
    let flagWasEnabled = false
    const flagRow = await sql`SELECT enabled FROM feature_flags WHERE key = 'syncBattles' LIMIT 1`
    flagWasEnabled = Boolean((flagRow[0] as { enabled?: boolean } | undefined)?.enabled)

    try {
      await sql`
        INSERT INTO feature_flags (key, enabled) VALUES ('syncBattles', true)
        ON CONFLICT (key) DO UPDATE SET enabled = true, updated_at = now()
      `

      const a = await createUser(emails[0], `Sync A ${suffix}`, 'developer')
      const b = await createUser(emails[1], `Sync B ${suffix}`, 'ux')
      const c = await createUser(emails[2], `Sync C ${suffix}`, 'qa')

      // 1. Crear reto pendiente (90 s) y rechazarlo.
      const created = await postJson('/battles/challenges', { opponentId: b.id }, a.cookie)
      assertEquals(created.status, 201)
      const first = await json<{ roomId: string; status: string; expiresAt: string }>(created)
      assertEquals(first.status, 'pending')
      const status = await request(`/battles/challenges/${first.roomId}`, {}, a.cookie)
      assertEquals(status.status, 200)
      assertEquals((await json<{ status: string }>(status)).status, 'pending')

      const declined = await postJson(`/battles/challenges/${first.roomId}/decline`, {}, b.cookie)
      assertEquals(declined.status, 204)
      const afterDecline = await sql`SELECT status FROM battle_rooms WHERE id = ${first.roomId}`
      assertEquals((afterDecline[0] as { status: string }).status, 'declined')

      // 2. Retado ocupado → mensaje exacto y código OPPONENT_BUSY.
      const second = await postJson('/battles/challenges', { opponentId: b.id }, a.cookie)
      assertEquals(second.status, 201)
      const busy = await postJson('/battles/challenges', { opponentId: b.id }, c.cookie)
      assertEquals(busy.status, 409)
      const busyBody = await json<{ code: string; message: string }>(busy)
      assertEquals(busyBody.code, 'OPPONENT_BUSY')
      assertEquals(busyBody.message, `No es posible retar a Sync B ${suffix}`)

      // 3. Retador con reto propio como retador: cancela el anterior y crea el nuevo.
      const replaced = await postJson('/battles/challenges', { opponentId: c.id }, a.cookie)
      assertEquals(replaced.status, 201)
      const oldRoom = await sql`SELECT status FROM battle_rooms WHERE id = ${(await json<{ roomId: string }>(second)).roomId}`
      assertEquals((oldRoom[0] as { status: string }).status, 'cancelled')

      // 4. Retos cruzados A↔B se fusionan en una sola sala activa
      // (antes C rechaza el reto de A para que A quede libre).
      const replacedId = (await json<{ roomId: string }>(replaced)).roomId
      assertEquals((await postJson(`/battles/challenges/${replacedId}/decline`, {}, c.cookie)).status, 204)
      const fromB = await postJson('/battles/challenges', { opponentId: a.id }, b.cookie)
      assertEquals(fromB.status, 201)
      const mergedRoomId = (await json<{ roomId: string }>(fromB)).roomId
      const merged = await postJson('/battles/challenges', { opponentId: b.id }, a.cookie)
      assertEquals(merged.status, 200)
      const mergedBody = await json<{ roomId: string; status: string }>(merged)
      assertEquals(mergedBody.roomId, mergedRoomId)
      assertEquals(mergedBody.status, 'active')
      const dbRoom = await sql`SELECT status FROM battle_rooms WHERE id = ${mergedRoomId}`
      assertEquals((dbRoom[0] as { status: string }).status, 'active')

      // 5. Endpoint interno exige HMAC; finalización idempotente no duplica filas.
      const final = buildFinal([
        { id: a.id, name: `Sync A ${suffix}`, archetype: 'developer' },
        { id: b.id, name: `Sync B ${suffix}`, archetype: 'ux' },
      ])
      const unauthorized = await postJson(`/internal/battles/rooms/${mergedRoomId}/finalize`, { final })
      assertEquals(unauthorized.status, 401)
      const signature = await internalRoomSignature(env.qrSecret, mergedRoomId)
      const endpoint = await request(
        `/internal/battles/rooms/${mergedRoomId}/finalize`,
        { method: 'POST', headers: { 'x-bs-internal': signature }, body: JSON.stringify({ final }) },
      )
      assertEquals(endpoint.status, 200)
      const firstResult = await json<{ ok: boolean; alreadyFinalized: boolean }>(endpoint)
      assertEquals(firstResult, { ok: true, alreadyFinalized: false })

      const repeat = await finalizeRoom(mergedRoomId, final)
      assertEquals(repeat, { ok: true, alreadyFinalized: true })
      const battles = await sql`SELECT COUNT(*)::int AS count FROM battles WHERE sync_room_id = ${mergedRoomId}`
      assertEquals((battles[0] as { count: number }).count, 2)
      const contacts = await sql`
        SELECT COUNT(*)::int AS count FROM contacts
        WHERE (user_id = ${a.id} AND contact_user_id = ${b.id})
           OR (user_id = ${b.id} AND contact_user_id = ${a.id})
      `
      assertEquals((contacts[0] as { count: number }).count, 2)
    } finally {
      await sql`DELETE FROM users WHERE email = ANY(${emails})`
      await sql`UPDATE feature_flags SET enabled = ${flagWasEnabled} WHERE key = 'syncBattles'`
    }
  },
})
