import { DurableObject } from 'cloudflare:workers'
import type { DurableObjectState } from './cloudflare-workers-stub.ts'

/**
 * Buzón stateless de un usuario: recibe eventos del Worker por binding interno
 * y los difunde a todos sus sockets (vigilante + pestañas). Con hibernación,
 * los pings con auto-respuesta no despiertan el DO.
 */
export class UserInbox extends DurableObject {
  constructor(ctx: DurableObjectState, env: Record<string, unknown>) {
    super(ctx, env)
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }

  async fetch(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url)

    if (pathname === '/deliver' && request.method === 'POST') {
      let event: Record<string, unknown>
      try {
        event = await request.json() as Record<string, unknown>
      } catch {
        return new Response('JSON inválido', { status: 400 })
      }
      const payload = JSON.stringify({ ...event, serverNow: Date.now() })
      for (const ws of this.ctx.getWebSockets()) {
        try {
          ws.send(payload)
        } catch {
          // Socket a punto de cerrarse; la hibernación lo limpia.
        }
      }
      return new Response(null, { status: 204 })
    }

    if (pathname.endsWith('/ws') && request.headers.get('upgrade')?.toLowerCase() === 'websocket') {
      // El Worker ya validó la sesión antes del upgrade; defensa en profundidad.
      if (!request.headers.get('x-bs-user')) return new Response('No autenticado', { status: 401 })
      const pair = new WebSocketPair()
      this.ctx.acceptWebSocket(pair[1])
      return new Response(null, { status: 101, webSocket: pair[0] })
    }

    return new Response('No encontrado', { status: 404 })
  }

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): void {
    if (typeof message === 'string') {
      try {
        const data = JSON.parse(message) as { type?: unknown }
        if (data.type === 'ping') ws.send(JSON.stringify({ type: 'pong', serverNow: Date.now() }))
      } catch {
        // Ignorar mensajes no reconocidos.
      }
    }
  }
}
