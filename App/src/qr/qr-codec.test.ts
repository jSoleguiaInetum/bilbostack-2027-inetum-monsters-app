import { describe, expect, it } from 'vitest'
import type { QRPayload } from './types'
import { decodeQrContent, decodeQRPayload, encodeQRPayload } from './qr-codec'

function encodeEnvelope(envelope: Record<string, unknown>): string {
  const bytes = new TextEncoder().encode(JSON.stringify(envelope))
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

const person: QRPayload = {
  type: 'person',
  userId: 'user-1',
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  archetype: 'developer',
}

describe('qr codec v1', () => {
  it('codifica y decodifica un payload de persona', () => {
    const content = encodeQRPayload(person)

    expect(decodeQrContent(content)).toEqual({ payload: person, signed: false })
    expect(decodeQRPayload(content)).toEqual(person)
  })

  it('mantiene compatibilidad con caracteres UTF-8', () => {
    const talk: QRPayload = {
      type: 'talk',
      talkId: 'talk-01',
      title: 'Charla de Guardián',
      speaker: 'Ada',
    }
    const content = encodeQRPayload(talk)

    expect(decodeQrContent(content)).toEqual({ payload: talk, signed: false })
  })
})

describe('qr codec v2 (sobre firmado)', () => {
  it('extrae el payload y marca signed', () => {
    const content = encodeEnvelope({
      v: 2,
      iat: 1_733_000_000,
      payload: { type: 'npc', npcId: 'npc-01', name: 'Guardián' },
      sig: 'a'.repeat(64),
    })

    expect(decodeQrContent(content)).toEqual({
      payload: { type: 'npc', npcId: 'npc-01', name: 'Guardián' },
      signed: true,
    })
    expect(decodeQRPayload(content)).toEqual({ type: 'npc', npcId: 'npc-01', name: 'Guardián' })
  })

  it('rechaza un sobre v2 con payload inválido', () => {
    const content = encodeEnvelope({ v: 2, iat: 1, payload: { type: 'npc' }, sig: 'x' })

    expect(decodeQrContent(content)).toBeNull()
  })
})

describe('qr codec entradas inválidas', () => {
  it('devuelve null con basura', () => {
    expect(decodeQrContent('esto-no-es-base64!')).toBeNull()
    expect(decodeQrContent(btoa('no-json'))).toBeNull()
    expect(decodeQrContent(encodeQRPayload({ type: 'event', eventId: 'e', name: '' } as QRPayload))).toBeNull()
  })
})
