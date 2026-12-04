import { assert, assertEquals } from '@std/assert'
import { createApp } from '../app.ts'
import { db } from '../db.ts'

const hasDatabase = Boolean(Deno.env.get('DATABASE_URL'))
const app = createApp()

function setEnv(name: string, value: string): string | undefined {
  const previous = Deno.env.get(name)
  Deno.env.set(name, value)
  return previous
}

function restoreEnv(name: string, previous: string | undefined): void {
  if (previous === undefined) Deno.env.delete(name)
  else Deno.env.set(name, previous)
}

async function post(
  path: string,
  body: unknown,
  ip: string,
): Promise<Response> {
  return await app.request(path, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', 'x-forwarded-for': ip },
  })
}

Deno.test({
  name: 'auth limits: rate limit de registro y login + limpieza de sesiones',
  ignore: !hasDatabase,
  async fn() {
    const suffix = crypto.randomUUID()
    // El valor de x-forwarded-for se usa verbatim como clave del limitador:
    // con el sufijo se garantiza aislamiento total del resto de los tests.
    const registerIp = `register-${suffix}`
    const loginIp = `login-${suffix}`
    const sql = db()
    const emails: string[] = []

    const prevRegister = setEnv('REGISTER_RATE_MAX', '3')
    const prevLogin = setEnv('LOGIN_RATE_MAX', '3')
    const prevCleanup = setEnv('SESSION_CLEANUP_MINUTES', '0')

    try {
      // Registro: 3 permitidos desde la misma IP, el 4º recibe 429.
      for (let i = 0; i < 3; i++) {
        const email = `limit-${i}-${suffix}@example.com`
        emails.push(email)
        const response = await post('/auth/register', {
          email,
          password: 'secreto123',
          name: `Usuario Limit ${i}`,
          archetype: 'developer',
        }, registerIp)
        assertEquals(response.status, 201)
      }

      const blocked = await post('/auth/register', {
        email: `limit-x-${suffix}@example.com`,
        password: 'secreto123',
        name: 'Usuario Limit X',
        archetype: 'developer',
      }, registerIp)
      assertEquals(blocked.status, 429)
      const limited = await blocked.json() as { message: string; code: string }
      assertEquals(limited.code, 'RATE_LIMIT')
      assert(limited.message.includes('Espera'))
      assert(Number(blocked.headers.get('Retry-After')) >= 1)

      // Otra IP no se ve afectada.
      const otherIp = await post('/auth/register', {
        email: `limit-other-${suffix}@example.com`,
        password: 'secreto123',
        name: 'Usuario Otra IP',
        archetype: 'developer',
      }, '203.0.113.99')
      assertEquals(otherIp.status, 201)
      emails.push(`limit-other-${suffix}@example.com`)

      // Login: 3 intentos desde la misma IP, el 4º recibe 429.
      const email = emails[0]
      for (let i = 0; i < 3; i++) {
        const response = await post('/auth/login', {
          email,
          password: 'secreto123',
        }, loginIp)
        assertEquals(response.status, 200)
      }

      const blockedLogin = await post('/auth/login', {
        email,
        password: 'secreto123',
      }, loginIp)
      assertEquals(blockedLogin.status, 429)
      assertEquals((await blockedLogin.json() as { code: string }).code, 'RATE_LIMIT')

      // Limpieza de sesiones: un login exitoso borra las expiradas y
      // respeta las vigentes.
      const cleanerEmail = `limit-clean-${suffix}@example.com`
      const cleaner = await post('/auth/register', {
        email: cleanerEmail,
        password: 'secreto123',
        name: 'Usuario Cleaner',
        archetype: 'developer',
      }, '203.0.113.100')
      assertEquals(cleaner.status, 201)
      emails.push(cleanerEmail)
      const cleanerId = (await cleaner.json() as { id: string }).id

      const expiredHash = `expired-hash-${suffix}`
      const validHash = `valid-hash-${suffix}`
      await sql`
        INSERT INTO sessions (token_hash, user_id, expires_at)
        VALUES (${expiredHash}, ${cleanerId}, now() - interval '1 day')
      `
      await sql`
        INSERT INTO sessions (token_hash, user_id, expires_at)
        VALUES (${validHash}, ${cleanerId}, now() + interval '1 day')
      `

      const relogin = await post('/auth/login', {
        email: cleanerEmail,
        password: 'secreto123',
      }, '203.0.113.101')
      assertEquals(relogin.status, 200)

      const expiredRows = await sql`
        SELECT count(*)::int AS count FROM sessions WHERE token_hash = ${'expired-hash-' + suffix}
      ` as { count: number }[]
      assertEquals(expiredRows[0].count, 0)

      const validRows = await sql`
        SELECT count(*)::int AS count FROM sessions WHERE token_hash = ${'valid-hash-' + suffix}
      ` as { count: number }[]
      assertEquals(validRows[0].count, 1)
    } finally {
      restoreEnv('REGISTER_RATE_MAX', prevRegister)
      restoreEnv('LOGIN_RATE_MAX', prevLogin)
      restoreEnv('SESSION_CLEANUP_MINUTES', prevCleanup)
      if (emails.length > 0) {
        await sql`DELETE FROM users WHERE email = ANY(${emails}::text[])`
      }
    }
  },
})
