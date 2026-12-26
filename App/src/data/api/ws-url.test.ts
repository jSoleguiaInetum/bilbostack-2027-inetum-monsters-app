import { describe, expect, it } from 'vitest'
import { buildWsUrl } from './ws-url'

describe('buildWsUrl', () => {
  it('deriva wss desde una URL https', () => {
    expect(buildWsUrl('/battles/inbox/ws', 'https://x.test')).toBe('wss://x.test/battles/inbox/ws')
  })

  it('deriva ws desde una URL http y quita la barra final', () => {
    expect(buildWsUrl('/battles/inbox/ws', 'http://127.0.0.1:8787/')).toBe('ws://127.0.0.1:8787/battles/inbox/ws')
  })

  it('usa el origen actual si no hay baseUrl', () => {
    expect(buildWsUrl('/battles/inbox/ws', '', { protocol: 'https:', host: 'app.test' }))
      .toBe('wss://app.test/battles/inbox/ws')
    expect(buildWsUrl('/battles/inbox/ws', '', { protocol: 'http:', host: 'localhost:5173' }))
      .toBe('ws://localhost:5173/battles/inbox/ws')
  })
})
