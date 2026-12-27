import { createApp } from './src/app.ts'
import { BattleRoom } from './src/durable/battle-room.ts'
import { UserInbox } from './src/durable/user-inbox.ts'
import { isUuid } from './src/lib/authz.ts'
import { setPlatformAssets, setPlatformBindings } from './src/lib/platform-env.ts'
import { getSessionTokenFromCookieHeader, getUserFromToken } from './src/lib/session.ts'
import {
  getActiveRoomForUser,
  getRoomForParticipant,
  isSyncBattlesEnabled,
  isoDate,
  listInboxChallenges,
} from './src/lib/sync-battles.ts'
import { getInboxNamespace, getRoomStub, notifyUser } from './src/lib/sync-battles-runtime.ts'

/**
 * Entrypoint de Cloudflare Workers: un solo Worker sirve la API (Hono), los
 * WebSockets de los Durable Objects y el SPA (assets estáticos del binding ASSETS).
 * Al vivir frontend y API en el mismo dominio `*.workers.dev`, la cookie de
 * sesión es same-site (Lax) y funciona en iOS/Safari sin comprar dominio.
 */

const app = createApp()

/** Prefijos de la API REST (todo lo demás es SPA o asset estático). */
const API_PREFIXES = [
  '/auth',
  '/users',
  '/qr',
  '/share',
  '/admin',
  '/talks',
  '/rankings',
  '/dashboard',
  '/feature-flags',
  '/settings',
  '/objects',
  '/achievements',
  '/battles',
  '/internal',
  '/health',
]

interface AssetsBinding {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>
}

interface WorkerEnv {
  ASSETS: AssetsBinding
  [key: string]: unknown
}

function isApiRequest(pathname: string, request: Request): boolean {
  for (const prefix of API_PREFIXES) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
      // `/rankings` es también una página del frontend: la navegación del
      // navegador (Accept: text/html) sirve el SPA; el resto, la API.
      if (prefix === '/rankings' && pathname === prefix) {
        return !(request.headers.get('accept') ?? '').includes('text/html')
      }
      return true
    }
  }
  return false
}

/** Reenvía el upgrade al DO con la identidad validada en el Worker (cabecera interna). */
function forwardUpgrade(request: Request, stub: { fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> }, userId: string): Promise<Response> {
  const headers = new Headers(request.headers)
  headers.set('x-bs-user', userId)
  return stub.fetch(new Request(request, { headers }))
}

async function handleWebSocketUpgrade(request: Request): Promise<Response> {
  const { pathname } = new URL(request.url)
  const isInbox = pathname === '/battles/inbox/ws'
  const roomMatch = /^\/battles\/rooms\/([^/]+)\/ws$/.exec(pathname)
  if (!isInbox && !roomMatch) return new Response('WebSocket no soportado', { status: 400 })

  if (!await isSyncBattlesEnabled()) {
    return new Response('Combate síncrono no disponible', { status: 404 })
  }

  const user = await getUserFromToken(getSessionTokenFromCookieHeader(request.headers.get('cookie')))
  if (!user) return new Response('No autenticado', { status: 401 })

  if (isInbox) {
    const ns = getInboxNamespace()
    if (!ns) return new Response('Buzón no disponible', { status: 503 })
    const stub = ns.get(ns.idFromName(user.id))
    const response = await forwardUpgrade(request, stub, user.id)
    if (response.status !== 101) return response

    const active = await getActiveRoomForUser(user.id)
    if (active) {
      await notifyUser(user.id, { type: 'active', roomId: active.id })
    } else {
      const challenges = await listInboxChallenges(user.id)
      await notifyUser(user.id, {
        type: 'pending',
        challenges: challenges.map((row) => ({
          roomId: row.room_id,
          from: {
            id: row.challenger_id,
            name: row.challenger_name,
            archetype: row.challenger_archetype,
          },
          expiresAt: isoDate(row.expires_at),
        })),
      })
    }
    return response
  }

  const roomId = roomMatch![1]
  if (!isUuid(roomId)) return new Response('Sala no encontrada', { status: 404 })
  // Se permite entrar a salas terminadas/canceladas para poder ver el resultado
  // al recargar o re-entrar; el DO envía el estado final correspondiente.
  const room = await getRoomForParticipant(roomId, user.id)
  if (!room) return new Response('Sala no encontrada', { status: 404 })
  const stub = getRoomStub(roomId)
  if (!stub) return new Response('Sala no disponible', { status: 503 })
  return await forwardUpgrade(request, stub, user.id)
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    setPlatformBindings(env)
    setPlatformAssets(env.ASSETS)

    const { pathname } = new URL(request.url)
    if ((request.headers.get('upgrade') ?? '').toLowerCase() === 'websocket') {
      return await handleWebSocketUpgrade(request)
    }
    if (isApiRequest(pathname, request)) {
      return app.fetch(request)
    }

    const asset = await env.ASSETS.fetch(request)
    if (asset.status !== 404) return asset

    // SPA: cualquier otra ruta de cliente responde con el index.html.
    return env.ASSETS.fetch(new URL('/index.html', request.url))
  },
}

export { BattleRoom, UserInbox }
