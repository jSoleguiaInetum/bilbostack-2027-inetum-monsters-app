import type { Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { db } from '../db.ts'
import { env } from '../env.ts'
import { unauthorized } from '../errors.ts'
import type { UserRow } from '../types.ts'

export const SESSION_COOKIE = 'bs_session'

const USER_COLUMNS = 'u.id, u.email, u.name, u.archetype, u.role, u.created_at'

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function createSession(c: Context, userId: string): Promise<void> {
  const sql = db()
  const token = randomToken()
  const tokenHash = await sha256Hex(token)
  const ttl = env.sessionTtlSeconds

  await sql`
    INSERT INTO sessions (token_hash, user_id, expires_at)
    VALUES (${tokenHash}, ${userId}, now() + (${ttl} * interval '1 second'))
  `

  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: env.cookieSameSite,
    path: '/',
    maxAge: ttl,
  })
}

export async function destroySession(c: Context): Promise<void> {
  const token = getCookie(c, SESSION_COOKIE)
  if (token) {
    const sql = db()
    await sql`DELETE FROM sessions WHERE token_hash = ${await sha256Hex(token)}`
  }
  deleteCookie(c, SESSION_COOKIE, { path: '/' })
}

/** Extrae el token de sesión de una cabecera Cookie (para el upgrade WS del Worker). */
export function getSessionTokenFromCookieHeader(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null
  for (const part of cookieHeader.split(';')) {
    const index = part.indexOf('=')
    if (index === -1) continue
    if (part.slice(0, index).trim() !== SESSION_COOKIE) continue
    try {
      return decodeURIComponent(part.slice(index + 1).trim())
    } catch {
      return part.slice(index + 1).trim()
    }
  }
  return null
}

/** Valida un token de sesión contra Neon; reutilizado por Hono y por el Worker. */
export async function getUserFromToken(token: string | null | undefined): Promise<UserRow | null> {
  if (!token) return null

  const sql = db()
  const rows = await sql`
    SELECT ${sql.unsafe(USER_COLUMNS)}
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ${await sha256Hex(token)}
      AND s.expires_at > now()
  ` as UserRow[]

  return rows[0] ?? null
}

export async function getSessionUser(c: Context): Promise<UserRow | null> {
  return await getUserFromToken(getCookie(c, SESSION_COOKIE))
}

export async function requireUser(c: Context): Promise<UserRow> {
  const user = await getSessionUser(c)
  if (!user) throw unauthorized()
  return user
}

let lastCleanupAt = 0

/** Borra las sesiones expiradas (índice `idx_sessions_expires`). */
export async function deleteExpiredSessions(): Promise<number> {
  const sql = db()
  const rows = await sql`
    DELETE FROM sessions WHERE expires_at < now() RETURNING token_hash
  ` as { token_hash: string }[]
  return rows.length
}

/**
 * Limpieza oportunista: cada `SESSION_CLEANUP_MINUTES` (default 60), un login
 * exitoso dispara el DELETE. Sin cron: el propio tráfico mantiene la tabla
 * acotada; en Deno Deploy el estado es por isolate y se resetea al reciclar.
 */
export async function cleanupExpiredSessionsIfDue(): Promise<void> {
  const now = Date.now()
  if (now - lastCleanupAt < env.sessionCleanupIntervalMs) return
  lastCleanupAt = now
  try {
    await deleteExpiredSessions()
  } catch {
    // La limpieza es best-effort: no debe tumbar un login.
  }
}
