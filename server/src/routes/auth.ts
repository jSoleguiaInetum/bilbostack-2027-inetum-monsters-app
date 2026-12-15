import { Hono } from 'hono'
import type { Context } from 'hono'
import { db } from '../db.ts'
import { env } from '../env.ts'
import { badRequest, conflict, notImplemented, tooManyRequests, unauthorized } from '../errors.ts'
import { toUserDto } from '../lib/dto.ts'
import { hashPassword, verifyPassword } from '../lib/password.ts'
import {
  buildAuthorizeUrl,
  createOAuthState,
  exchangeCodeForProfile,
  getProviderConfig,
  isOAuthProvider,
  resolveCallbackUrl,
  sanitizeReturnTo,
  verifyOAuthState,
} from '../lib/oauth.ts'
import { clientIp, createRateLimiter, type RateLimitConfig } from '../lib/rate-limit.ts'
import {
  cleanupExpiredSessionsIfDue,
  createSession,
  destroySession,
  getSessionUser,
} from '../lib/session.ts'
import { validateLogin, validateRegister } from '../lib/validation.ts'
import type { UserRow, UserWithPasswordRow } from '../types.ts'

const USER_COLUMNS = 'id, email, name, archetype, role, created_at'

async function readJson(c: Context): Promise<unknown> {
  try {
    return await c.req.json()
  } catch {
    return null
  }
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' &&
    error !== null &&
    (error as { code?: string }).code === '23505'
}

function oauthErrorRedirect(c: Context, message: string): Response {
  const returnTo = sanitizeReturnTo(c.req.query('returnTo') ?? env.publicAppUrl)
  const url = new URL('/login', returnTo)
  url.searchParams.set('oauthError', message)
  return c.redirect(url.toString())
}

export const authRoutes = new Hono()

const registerLimiter = createRateLimiter()
const loginLimiter = createRateLimiter()

function enforceRate(
  c: Context,
  limiter: { check: (key: string, config: RateLimitConfig) => { allowed: boolean; retryAfterSeconds: number } },
  config: RateLimitConfig,
  action: string,
): void {
  const { allowed, retryAfterSeconds } = limiter.check(clientIp(c.req.raw.headers), config)
  if (!allowed) {
    c.header('Retry-After', String(retryAfterSeconds))
    throw tooManyRequests(
      `Demasiados ${action} desde esta conexión. Espera ${retryAfterSeconds} s e inténtalo de nuevo.`,
    )
  }
}

authRoutes.post('/register', async (c) => {
  enforceRate(c, registerLimiter, env.registrationRate, 'registros')
  const input = validateRegister(await readJson(c))
  const sql = db()
  const passwordHash = await hashPassword(input.password)

  let row: UserRow | undefined
  try {
    const rows = await sql`
      INSERT INTO users (email, name, archetype, role, password_hash)
      VALUES (
        ${input.email},
        ${input.name},
        ${input.archetype},
        CASE WHEN EXISTS (SELECT 1 FROM users) THEN 'participant' ELSE 'admin' END,
        ${passwordHash}
      )
      RETURNING ${sql.unsafe(USER_COLUMNS)}
    ` as UserRow[]
    row = rows[0]
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict('Email ya registrado')
    throw error
  }

  if (!row) throw new Error('No se pudo crear el usuario')

  await createSession(c, row.id)
  return c.json(toUserDto(row), 201)
})

authRoutes.post('/login', async (c) => {
  enforceRate(c, loginLimiter, env.loginRate, 'intentos de login')
  const input = validateLogin(await readJson(c))
  const sql = db()

  const rows = await sql`
    SELECT ${sql.unsafe(USER_COLUMNS)}, password_hash
    FROM users
    WHERE email = ${input.email}
  ` as UserWithPasswordRow[]

  const row = rows[0]
  if (!row || !row.password_hash || !(await verifyPassword(input.password, row.password_hash))) {
    throw unauthorized('Email o contraseña incorrectos')
  }

  await createSession(c, row.id)
  await cleanupExpiredSessionsIfDue()
  return c.json(toUserDto(row))
})

authRoutes.get('/session', async (c) => {
  const user = await getSessionUser(c)
  if (!user) throw unauthorized()
  return c.json(toUserDto(user))
})

authRoutes.post('/logout', async (c) => {
  await destroySession(c)
  return c.body(null, 204)
})

/** Inicia el flujo OAuth redirigiendo al proveedor. */
authRoutes.get('/oauth/:provider/start', async (c) => {
  const providerParam = c.req.param('provider')
  if (!isOAuthProvider(providerParam)) return oauthErrorRedirect(c, 'Proveedor OAuth no soportado')

  try {
    enforceRate(c, loginLimiter, env.loginRate, 'intentos de login')
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Demasiados intentos'
    return oauthErrorRedirect(c, message)
  }

  try {
    const config = getProviderConfig(providerParam)
    const returnTo = sanitizeReturnTo(c.req.query('returnTo') ?? env.publicAppUrl)
    const state = await createOAuthState(providerParam, returnTo)
    const callbackUrl = resolveCallbackUrl(c.req.url, providerParam)
    return c.redirect(buildAuthorizeUrl(config, callbackUrl, state))
  } catch (err) {
    const message = err instanceof Error ? err.message : 'No se pudo iniciar el acceso'
    return oauthErrorRedirect(c, message)
  }
})

/** Callback de OAuth: crea/encuentra usuario, abre sesión y redirige al frontend. */
authRoutes.get('/oauth/:provider/callback', async (c) => {
  const providerParam = c.req.param('provider')
  if (!isOAuthProvider(providerParam)) return oauthErrorRedirect(c, 'Proveedor OAuth no soportado')

  const error = c.req.query('error')
  if (error) {
    const desc = c.req.query('error_description') ?? 'Acceso cancelado'
    return oauthErrorRedirect(c, desc)
  }

  try {
    enforceRate(c, loginLimiter, env.loginRate, 'intentos de login')
    const code = c.req.query('code')
    if (!code) throw badRequest('Falta el código de autorización')

    const state = await verifyOAuthState(c.req.query('state'), providerParam)
    const config = getProviderConfig(providerParam)
    const callbackUrl = resolveCallbackUrl(c.req.url, providerParam)
    const profile = await exchangeCodeForProfile(config, code, callbackUrl)

    const sql = db()
    // Busca por email (vincula cuenta existente) o crea una nueva.
    const existing = await sql`
      SELECT ${sql.unsafe(USER_COLUMNS)} FROM users WHERE email = ${profile.email}
    ` as UserRow[]

    let row = existing[0]
    if (!row) {
      try {
        const inserted = await sql`
          INSERT INTO users (email, name, archetype, role, password_hash)
          VALUES (
            ${profile.email},
            ${profile.name},
            ${'multiclass'},
            CASE WHEN EXISTS (SELECT 1 FROM users) THEN 'participant' ELSE 'admin' END,
            ${null}
          )
          RETURNING ${sql.unsafe(USER_COLUMNS)}
        ` as UserRow[]
        row = inserted[0]
      } catch (err) {
        if (isUniqueViolation(err)) {
          const retry = await sql`
            SELECT ${sql.unsafe(USER_COLUMNS)} FROM users WHERE email = ${profile.email}
          ` as UserRow[]
          row = retry[0]
        } else {
          throw err
        }
      }
    }

    if (!row) throw new Error('No se pudo crear el usuario OAuth')

    await createSession(c, row.id)
    await cleanupExpiredSessionsIfDue()
    return c.redirect(state.r)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'No se pudo completar el acceso'
    return oauthErrorRedirect(c, message)
  }
})

// Compatibilidad con el contrato anterior (POST). El flujo real usa redirect.
authRoutes.post('/oauth/:provider', (c) => {
  const providerParam = c.req.param('provider')
  if (!isOAuthProvider(providerParam)) throw notImplemented('Proveedor OAuth no soportado')
  getProviderConfig(providerParam) // lanza 501 si no está configurado
  throw notImplemented('Usa GET /auth/oauth/:provider/start para iniciar el acceso con OAuth')
})
