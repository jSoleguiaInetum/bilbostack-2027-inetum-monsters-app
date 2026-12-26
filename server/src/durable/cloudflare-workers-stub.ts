/** Stub de tipos para `cloudflare:workers` en `deno check`; wrangler resuelve el real. */
export abstract class DurableObject<Env = Record<string, unknown>> {
  protected ctx: DurableObjectState
  protected env: Env

  constructor(ctx: DurableObjectState, env: Env) {
    this.ctx = ctx
    this.env = env
  }
}

export interface DurableObjectState {
  storage: {
    get<T>(key: string): Promise<T | undefined>
    put(key: string, value: unknown): Promise<void>
    delete(key: string): Promise<boolean>
    setAlarm(time: number): Promise<void>
    getAlarm(): Promise<number | null>
    deleteAlarm(): Promise<boolean>
  }
  acceptWebSocket(ws: WebSocket, tags?: string[]): void
  getWebSockets(tag?: string): WebSocket[]
  setWebSocketAutoResponse(pair: WebSocketRequestResponsePair): void
}

declare global {
  class WebSocketRequestResponsePair {
    constructor(request: string, response: string)
  }

  interface WebSocket {
    serializeAttachment(value: unknown): void
    deserializeAttachment<T = unknown>(): T | null
  }

  class WebSocketPair {
    readonly 0: WebSocket
    readonly 1: WebSocket
    constructor()
  }

  interface ResponseInit {
    webSocket?: WebSocket
  }
}
