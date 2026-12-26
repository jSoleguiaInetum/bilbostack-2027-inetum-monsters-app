const encoder = new TextEncoder()

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/** Firma HMAC-SHA256 compartida entre el Worker y los Durable Objects. */
export async function internalRoomSignature(secret: string, roomId: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(`battle-room:${roomId}`))
  return toHex(signature)
}

export async function verifyInternalRoomSignature(
  header: string | undefined,
  secret: string,
  roomId: string,
): Promise<boolean> {
  if (!header || !secret) return false
  const expected = await internalRoomSignature(secret, roomId)
  return constantTimeEqual(header, expected)
}
