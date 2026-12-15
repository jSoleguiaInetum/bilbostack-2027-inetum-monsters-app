/**
 * OAuth 2.0 (Authorization Code) para LinkedIn.
 *
 * Flujo:
 * 1) GET /auth/oauth/:provider/start  -> redirige al proveedor (con state firmado)
 * 2) GET /auth/oauth/:provider/callback -> intercambia code, lee perfil, crea sesión
 *
 * Los secretos se configuran por entorno; si faltan, el proveedor queda deshabilitado.
 */
import { badRequest, notImplemented, unauthorized } from '../errors.ts'
import { env } from '../env.ts'

export type OAuthProviderName = 'linkedin'

export interface OAuthProfile {
  provider: OAuthProviderName
  providerId: string
  email: string
  name: string
}

interface ProviderConfig {
  name: OAuthProviderName
  clientId: string
  clientSecret: string
  authorizeUrl: string
  tokenUrl: string
  userInfoUrl: string
  scopes: string
}

interface StatePayload {
  p: OAuthProviderName
  r: string
  n: string
  iat: number
}

const STATE_TTL_SECONDS = 10 * 60

function encoder() {
  return new TextEncoder()
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function fromBase64Url(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((value.length + 3) % 4)
  const binary = atob(padded)
  return Uint8Array.from(binary, (c) => c.charCodeAt(0))
}

async function hmac(data: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const sig = await crypto.subtle.sign('HMAC', key, encoder().encode(data))
  return toBase64Url(new Uint8Array(sig))
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

export function isOAuthProvider(value: string): value is OAuthProviderName {
  return value === 'linkedin'
}

export function getProviderConfig(provider: OAuthProviderName): ProviderConfig {
  const clientId = env.linkedinClientId
  const clientSecret = env.linkedinClientSecret
  if (!clientId || !clientSecret) {
    throw notImplemented('El acceso con LinkedIn no está configurado en el servidor')
  }
  return {
    name: 'linkedin',
    clientId,
    clientSecret,
    authorizeUrl: 'https://www.linkedin.com/oauth/v2/authorization',
    tokenUrl: 'https://www.linkedin.com/oauth/v2/accessToken',
    userInfoUrl: 'https://api.linkedin.com/v2/userinfo',
    scopes: 'openid profile email',
  }
}

export function sanitizeReturnTo(value: string | null | undefined): string {
  const fallback = env.publicAppUrl
  if (!value) return fallback
  try {
    const url = new URL(value)
    const allowed = new Set([env.publicAppUrl, ...env.allowedOrigins])
    const origin = url.origin
    if (allowed.has(origin)) return origin
  } catch {
    // ignorar
  }
  return fallback
}

export async function createOAuthState(provider: OAuthProviderName, returnTo: string): Promise<string> {
  const payload: StatePayload = {
    p: provider,
    r: sanitizeReturnTo(returnTo),
    n: crypto.randomUUID(),
    iat: Math.floor(Date.now() / 1000),
  }
  const data = toBase64Url(encoder().encode(JSON.stringify(payload)))
  const sig = await hmac(data, env.oauthStateSecret)
  return `${data}.${sig}`
}

export async function verifyOAuthState(
  state: string | undefined,
  provider: OAuthProviderName,
): Promise<StatePayload> {
  if (!state || !state.includes('.')) throw badRequest('Estado OAuth inválido')
  const [data, sig] = state.split('.', 2)
  const expected = await hmac(data, env.oauthStateSecret)
  if (!timingSafeEqual(sig, expected)) throw badRequest('Estado OAuth inválido')

  let payload: StatePayload
  try {
    payload = JSON.parse(new TextDecoder().decode(fromBase64Url(data))) as StatePayload
  } catch {
    throw badRequest('Estado OAuth inválido')
  }

  if (payload.p !== provider) throw badRequest('Estado OAuth inválido')
  const age = Math.floor(Date.now() / 1000) - payload.iat
  if (!Number.isFinite(age) || age < 0 || age > STATE_TTL_SECONDS) {
    throw badRequest('La sesión de OAuth ha caducado, inténtalo de nuevo')
  }
  payload.r = sanitizeReturnTo(payload.r)
  return payload
}

export function buildAuthorizeUrl(config: ProviderConfig, callbackUrl: string, state: string): string {
  const url = new URL(config.authorizeUrl)
  url.searchParams.set('client_id', config.clientId)
  url.searchParams.set('redirect_uri', callbackUrl)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', config.scopes)
  url.searchParams.set('state', state)
  return url.toString()
}

async function readJsonResponse(response: Response): Promise<Record<string, unknown>> {
  const text = await response.text()
  if (!text) return {}
  try {
    return JSON.parse(text) as Record<string, unknown>
  } catch {
    return {}
  }
}

export async function exchangeCodeForProfile(
  config: ProviderConfig,
  code: string,
  callbackUrl: string,
): Promise<OAuthProfile> {
  const tokenRes = await fetch(config.tokenUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: callbackUrl,
      client_id: config.clientId,
      client_secret: config.clientSecret,
    }),
  })

  const tokenBody = await readJsonResponse(tokenRes)
  if (!tokenRes.ok) {
    const msg = typeof tokenBody.error_description === 'string'
      ? tokenBody.error_description
      : typeof tokenBody.error === 'string'
      ? tokenBody.error
      : 'No se pudo completar el acceso con el proveedor'
    throw unauthorized(msg)
  }

  const accessToken = typeof tokenBody.access_token === 'string' ? tokenBody.access_token : null
  if (!accessToken) throw unauthorized('El proveedor no devolvió un token de acceso')

  const profileRes = await fetch(config.userInfoUrl, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
  })
  const profileBody = await readJsonResponse(profileRes)
  if (!profileRes.ok) {
    throw unauthorized('No se pudo leer el perfil del proveedor')
  }

  const emailRaw = typeof profileBody.email === 'string' ? profileBody.email.trim().toLowerCase() : ''
  const emailVerified = profileBody.email_verified
  if (!emailRaw || !emailRaw.includes('@')) {
    throw unauthorized('El proveedor no devolvió un email válido')
  }
  // LinkedIn OIDC envía email_verified. Si viene explícitamente false, rechazar.
  if (emailVerified === false || emailVerified === 'false') {
    throw unauthorized('El email del proveedor no está verificado')
  }

  const nameRaw = typeof profileBody.name === 'string' && profileBody.name.trim()
    ? profileBody.name.trim()
    : [profileBody.given_name, profileBody.family_name]
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .join(' ')
      .trim()

  const name = (nameRaw || emailRaw.split('@')[0] || 'Usuario').slice(0, 100)
  const providerId = typeof profileBody.sub === 'string' && profileBody.sub
    ? profileBody.sub
    : typeof profileBody.id === 'string'
    ? profileBody.id
    : emailRaw

  return { provider: config.name, providerId, email: emailRaw, name }
}

export function resolveCallbackUrl(requestUrl: string, provider: OAuthProviderName): string {
  const url = new URL(requestUrl)
  url.pathname = `/auth/oauth/${provider}/callback`
  url.search = ''
  url.hash = ''
  return url.toString()
}
