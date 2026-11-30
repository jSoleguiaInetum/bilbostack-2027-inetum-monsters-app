import { assertEquals } from '@std/assert'
import { createApp } from '../app.ts'
import { db } from '../db.ts'

const hasDatabase = Boolean(Deno.env.get('DATABASE_URL'))
const app = createApp()

async function register(body: unknown): Promise<Response> {
  return await app.request('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

Deno.test({
  name: 'auth: registro, sesión, logout, login y duplicados',
  ignore: !hasDatabase,
  async fn() {
    const email = `test-${crypto.randomUUID()}@example.com`

    try {
      const created = await register({
        email,
        password: 'secreto123',
        name: 'Test User',
        archetype: 'developer',
      })
      assertEquals(created.status, 201)

      const user = await created.json() as { email: string }
      assertEquals(user.email, email)

      const setCookie = created.headers.get('set-cookie')
      if (!setCookie) throw new Error('La respuesta no incluye cookie de sesión')
      const cookie = setCookie.split(';')[0]

      const session = await app.request('/auth/session', { headers: { cookie } })
      assertEquals(session.status, 200)

      const logout = await app.request('/auth/logout', {
        method: 'POST',
        headers: { cookie },
      })
      assertEquals(logout.status, 204)

      const afterLogout = await app.request('/auth/session', { headers: { cookie } })
      assertEquals(afterLogout.status, 401)

      const login = await app.request('/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: 'secreto123' }),
      })
      assertEquals(login.status, 200)
      assertEquals(Boolean(login.headers.get('set-cookie')), true)

      const wrongPassword = await app.request('/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: 'incorrecta' }),
      })
      assertEquals(wrongPassword.status, 401)

      const duplicate = await register({
        email,
        password: 'secreto123',
        name: 'Test User',
        archetype: 'developer',
      })
      assertEquals(duplicate.status, 409)
    } finally {
      await db()`DELETE FROM users WHERE email = ${email}`
    }
  },
})
