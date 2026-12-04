import { assert, assertEquals } from '@std/assert'
import {
  canonicalJson,
  encodeQrEnvelope,
  isSignedEnvelope,
  parseQrContent,
  signQrEnvelope,
  verifyQrContent,
} from './qr-sign.ts'

const SECRET = 'test-secret-qr'

async function signedContent(payload: Record<string, unknown>): Promise<string> {
  return encodeQrEnvelope(await signQrEnvelope(payload, SECRET))
}

Deno.test('canonicalJson ordena las claves de forma estable', () => {
  assertEquals(
    canonicalJson({ b: 1, a: { d: [3, 2], c: null } }),
    '{"a":{"c":null,"d":[3,2]},"b":1}',
  )
})

Deno.test('signQrEnvelope genera un sobre v2 verificable', async () => {
  const content = await signedContent({ type: 'talk', talkId: 'talk-01', title: 'Charla' })

  const envelope = parseQrContent(content)
  assert(envelope !== null)
  assert(isSignedEnvelope(envelope))
  assertEquals(envelope.payload, { type: 'talk', talkId: 'talk-01', title: 'Charla' })

  const verification = await verifyQrContent(content, SECRET)
  assertEquals(verification, {
    ok: true,
    signed: true,
    payload: { type: 'talk', talkId: 'talk-01', title: 'Charla' },
  })
})

Deno.test('verifyQrContent firma un contenido v2 manipulado', async () => {
  const content = await signedContent({ type: 'object', objectId: 'object-01', name: 'Llave' })
  const envelope = parseQrContent(content)
  assert(envelope !== null)

  envelope.payload.name = 'Objeto falsificado'
  const tampered = btoa(JSON.stringify(envelope))

  assertEquals(await verifyQrContent(tampered, SECRET), { ok: false, reason: 'signature' })
  assertEquals(await verifyQrContent(tampered, 'otro-secreto'), { ok: false, reason: 'signature' })
})

Deno.test('verifyQrContent acepta contenido v1 sin firma (retrocompatible)', async () => {
  const legacy = encodeQrEnvelope({ type: 'npc', npcId: 'npc-01', name: 'Guardián' })

  const envelope = parseQrContent(legacy)
  assert(envelope !== null)
  assertEquals(isSignedEnvelope(envelope), false)

  assertEquals(await verifyQrContent(legacy, SECRET), {
    ok: true,
    signed: false,
    payload: { type: 'npc', npcId: 'npc-01', name: 'Guardián' },
  })
})

Deno.test('parseQrContent rechaza base64 o JSON inválidos', () => {
  assertEquals(parseQrContent('esto-no-es-base64-válido!'), null)
  assertEquals(parseQrContent(btoa('no-json')), null)
  assertEquals(parseQrContent(btoa('[1,2,3]')), null)
  assertEquals(parseQrContent(btoa(JSON.stringify({ v: 2, payload: 'plano' }))), null)
})
