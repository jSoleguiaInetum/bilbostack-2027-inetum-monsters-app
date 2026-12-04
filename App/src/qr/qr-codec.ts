import type { QRPayload, QrResolution } from './types'

function encodeBase64(value: string): string {
  const bytes = new TextEncoder().encode(value)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function decodeBase64(value: string): string {
  const binary = atob(value)
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

/**
 * Valida la forma de un payload decodificado, venga de un QR v1 plano o del
 * interior de un sobre v2 firmado.
 */
export function toQrPayload(value: unknown): QRPayload | null {
  if (!value || typeof value !== 'object') return null
  const decoded = value as Record<string, unknown>
  if (decoded.type === 'person' && decoded.userId && decoded.name) {
    return decoded as unknown as QRPayload
  }
  if (decoded.type === 'talk' && decoded.talkId && decoded.title) {
    return decoded as unknown as QRPayload
  }
  if (decoded.type === 'npc' && decoded.npcId && decoded.name) {
    return decoded as unknown as QRPayload
  }
  if (decoded.type === 'mission' && decoded.missionId && decoded.name) {
    return decoded as unknown as QRPayload
  }
  if (decoded.type === 'object' && decoded.objectId && decoded.name) {
    return decoded as unknown as QRPayload
  }
  if (decoded.type === 'event' && decoded.eventId && decoded.name) {
    return decoded as unknown as QRPayload
  }
  return null
}

function parseDecoded(data: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(decodeBase64(data))
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    return parsed as Record<string, unknown>
  } catch {
    return null
  }
}

/** Codifica un payload sin firmar (v1): base64 de JSON UTF-8. */
export function encodeQRPayload(payload: QRPayload): string {
  return encodeBase64(JSON.stringify(payload))
}

/**
 * Decodifica un contenido de QR en cualquier versión: v1 plano o v2 con sobre
 * firmado. La verificación real de la firma v2 la hace el server vía
 * `QrRepository.resolve`; aquí solo se detecta la versión.
 */
export function decodeQrContent(data: string): QrResolution | null {
  const decoded = parseDecoded(data)
  if (!decoded) return null

  if (decoded.v === 2) {
    const payload = toQrPayload(decoded.payload)
    return payload ? { payload, signed: true } : null
  }

  const payload = toQrPayload(decoded)
  return payload ? { payload, signed: false } : null
}

/** Compatibilidad: devuelve solo el payload, sea v1 o v2. */
export function decodeQRPayload(data: string): QRPayload | null {
  return decodeQrContent(data)?.payload ?? null
}
