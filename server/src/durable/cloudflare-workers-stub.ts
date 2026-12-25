export class DurableObject {}

export interface DurableObjectState {
  storage: {
    get<T>(key: string): Promise<T | undefined>
    put(key: string, value: unknown): Promise<void>
    delete(key: string): Promise<boolean>
    setAlarm(time: number): Promise<void>
    getAlarm(): Promise<number | null>
  }
  acceptWebSocket(ws: WebSocket, tags?: string[]): void
  getWebSockets(tag?: string): WebSocket[]
  setWebSocketAutoResponse(pair: unknown): void
}

export class WebSocketRequestResponsePair {
  constructor(_request: string, _response: string) {}
}
