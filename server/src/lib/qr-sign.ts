const encoder = new TextEncoder()
const decoder = new TextDecoder()

export const QR_VERSION = 2

export interface QrEnvelope {
  v: number
  iat?: number
  payload: Record<string, unknown>
  sig?: string
}

export type QrVerification =
  | { ok: true; payload: Record<string, unknown>; signed: boolean }
  | { ok: false; reason: 'format' | 'signature' }

function toBase64(text: string): string {
  let binary = ''
  for (const byte of encoder.encode(text)) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function fromBase64(value: string): string {
  const binary = atob(value)
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
  return decoder.decode(bytes)
}

/**
 * Serialización canónica con claves ordenadas recursivamente para que la firma
 * sea estable independientemente del orden en que el JSON atraviese la BD.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`
}

async function hmacHex(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(data))
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

function signedData(envelope: { v: number; iat: number; payload: unknown }): string {
  return canonicalJson({ v: envelope.v, iat: envelope.iat, payload: envelope.payload })
}

export interface SignedQrEnvelope {
  v: number
  iat: number
  payload: Record<string, unknown>
  sig: string
  [key: string]: unknown
}

/** Construye el sobre v2 firmado de un payload de QR. */
export async function signQrEnvelope(
  payload: Record<string, unknown>,
  secret: string,
): Promise<SignedQrEnvelope> {
  const iat = Math.floor(Date.now() / 1000)
  return {
    v: QR_VERSION,
    iat,
    payload,
    sig: await hmacHex(secret, signedData({ v: QR_VERSION, iat, payload })),
  }
}

/** Codifica un sobre como contenido escaneable (base64 de JSON UTF-8). */
export function encodeQrEnvelope(envelope: Record<string, unknown>): string {
  return toBase64(JSON.stringify(envelope))
}

/**
 * Decodifica un contenido de QR (v1 plano o v2 con sobre firmado) sin verificar
 * la firma. Devuelve null si el base64 o el JSON no son válidos.
 */
export function parseQrContent(content: string): QrEnvelope | null {
  try {
    const decoded: unknown = JSON.parse(fromBase64(content))
    if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded)) return null
    const record = decoded as Record<string, unknown>
    if (record.v === QR_VERSION) {
      if (!record.payload || typeof record.payload !== 'object' || Array.isArray(record.payload)) {
        return null
      }
      return record as unknown as QrEnvelope
    }
    return { v: 1, payload: record }
  } catch {
    return null
  }
}

export function isSignedEnvelope(envelope: QrEnvelope): boolean {
  return envelope.v === QR_VERSION && typeof envelope.sig === 'string'
}

/**
 * Reconstruye el contenido escaneable a partir de lo almacenado en la BD
 * (sobre v2 o payload v1 de filas creadas antes del firmado).
 */
export function toQrContent(stored: Record<string, unknown>): string {
  return toBase64(JSON.stringify(stored))
}

/** Extrae el payload visible de lo almacenado (sobre v2 o payload v1 legacy). */
export function storedQrPayload(stored: Record<string, unknown>): Record<string, unknown> {
  if (stored.v === QR_VERSION && stored.payload && typeof stored.payload === 'object' &&
    !Array.isArray(stored.payload)
  ) {
    return stored.payload as Record<string, unknown>
  }
  return stored
}

/**
 * Verifica un contenido de QR completo: formato y, si es v2, la firma HMAC.
 * Los QR v1 se aceptan sin firma (retrocompatibilidad de lectura).
 */
export async function verifyQrContent(content: string, secret: string): Promise<QrVerification> {
  const envelope = parseQrContent(content)
  if (!envelope) return { ok: false, reason: 'format' }

  if (!isSignedEnvelope(envelope)) return { ok: true, payload: envelope.payload, signed: false }

  const iat = typeof envelope.iat === 'number' ? envelope.iat : 0
  const expected = await hmacHex(secret, signedData({ v: QR_VERSION, iat, payload: envelope.payload }))
  if (!timingSafeEqual(expected, envelope.sig as string)) {
    return { ok: false, reason: 'signature' }
  }
  return { ok: true, payload: envelope.payload, signed: true }
}
