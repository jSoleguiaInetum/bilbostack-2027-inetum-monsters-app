import { Hono } from 'hono'
import type { Context } from 'hono'
import { db } from '../db.ts'
import { env } from '../env.ts'
import { conflict, notImplemented, tooManyRequests, unauthorized } from '../errors.ts'
import { toUserDto } from '../lib/dto.ts'
import { hashPassword, verifyPassword } from '../lib/password.ts'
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
  if (!row || !(await verifyPassword(input.password, row.password_hash))) {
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

authRoutes.post('/oauth/:provider', () => {
  throw notImplemented('El acceso con Google/LinkedIn todavía no está habilitado')
})
