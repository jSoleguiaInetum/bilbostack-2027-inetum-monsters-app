import { assert, assertEquals } from '@std/assert'
import { createApp } from '../app.ts'
import { db } from '../db.ts'

const hasDatabase = Boolean(Deno.env.get('DATABASE_URL'))
const app = createApp()

async function postJson(path: string, body: unknown, cookie?: string): Promise<Response> {
  const headers = new Headers({ 'Content-Type': 'application/json' })
  if (cookie) headers.set('Cookie', cookie)
  return await app.request(path, { method: 'POST', body: JSON.stringify(body), headers })
}

Deno.test({
  name: 'share: OG por usuario con imagen PNG y 404s',
  ignore: !hasDatabase,
  async fn() {
    const suffix = crypto.randomUUID()
    const email = `share-${suffix}@example.com`
    const sql = db()

    try {
      const created = await postJson('/auth/register', {
        email,
        password: 'secreto123',
        name: 'Usuario Share',
        archetype: 'developer',
      })
      assertEquals(created.status, 201)
      const { id } = await created.json() as { id: string }
      const cookie = created.headers.get('set-cookie')?.split(';')[0] ?? ''

      const metrics = await postJson(`/users/${id}/metrics`, { rarityName: 'Inusual' }, cookie)
      assertEquals(metrics.status, 200)

      const share = await app.request(`/share/${id}`)
      assertEquals(share.status, 200)
      assertEquals(share.headers.get('Content-Type')?.includes('text/html'), true)
      const html = await share.text()
      assert(html.includes('og:title'))
      assert(html.includes('Usuario Share'))
      assert(html.includes(`/share/${id}/image`))
      assert(html.includes('twitter:card'))

      const image = await app.request(`/share/${id}/image`)
      assertEquals(image.status, 200)
      assertEquals(image.headers.get('Content-Type'), 'image/png')
      assertEquals(image.headers.get('Cache-Control'), 'public, max-age=300')
      const png = new Uint8Array(await image.arrayBuffer())
      assert(png.length > 10_000, `PNG demasiado pequeño: ${png.length} bytes`)
      assertEquals(png[0], 0x89)
      assertEquals(png[1], 0x50)

      const unknown = await app.request('/share/00000000-0000-4000-8000-000000000000')
      assertEquals(unknown.status, 404)

      const notUuid = await app.request('/share/no-es-un-uuid')
      assertEquals(notUuid.status, 404)
    } finally {
      await sql`DELETE FROM users WHERE email = ${email}`
    }
  },
})
