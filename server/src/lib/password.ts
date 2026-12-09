const ALGORITHM = 'PBKDF2'
const DIGEST = 'SHA-256'
// Tope de Cloudflare Workers: WebCrypto falla con más de 100 000 iteraciones.
// Es el estándar histórico de PBKDF2-SHA256 y sigue siendo razonable para
// contraseñas de un evento de un día.
const ITERATIONS = 100_000
const KEY_BYTES = 32
const SALT_BYTES = 16
const SCHEME = 'pbkdf2-sha256'

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    ALGORITHM,
    false,
    ['deriveBits'],
  )
  const bits = await crypto.subtle.deriveBits(
    { name: ALGORITHM, salt: salt as BufferSource, iterations, hash: DIGEST },
    key,
    KEY_BYTES * 8,
  )
  return new Uint8Array(bits)
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let index = 0; index < a.length; index++) {
    diff |= a[index] ^ b[index]
  }
  return diff === 0
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES))
  const hash = await derive(password, salt, ITERATIONS)
  return `${SCHEME}$${ITERATIONS}$${toBase64(salt)}$${toBase64(hash)}`
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, iterationsRaw, saltRaw, hashRaw] = stored.split('$')
  if (scheme !== SCHEME || !iterationsRaw || !saltRaw || !hashRaw) return false

  const iterations = Number(iterationsRaw)
  if (!Number.isInteger(iterations) || iterations <= 0) return false

  // Un hash generado en Deno con más iteraciones (p. ej. los 210 000 de antes
  // del tope de Workers) no es derivable en Workers: se rechaza el login en
  // vez de tumbarlo con una excepción no controlada.
  let actual: Uint8Array
  try {
    actual = await derive(password, fromBase64(saltRaw), iterations)
  } catch {
    return false
  }
  return timingSafeEqual(actual, fromBase64(hashRaw))
}
