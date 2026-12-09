import { assert, assertEquals } from '@std/assert'
import { hashPassword, verifyPassword } from './password.ts'

/** El formato embebe las iteraciones: deben quedar dentro del tope de Workers. */
function storedIterations(hash: string): number {
  return Number(hash.split('$')[1])
}

Deno.test('hashPassword genera un hash verificable', async () => {
  const hash = await hashPassword('secreto-123')

  assert(hash.startsWith('pbkdf2-sha256$'))
  assertEquals(await verifyPassword('secreto-123', hash), true)
  assertEquals(await verifyPassword('otra-contraseña', hash), false)
})

Deno.test('las iteraciones respetan el tope de Cloudflare Workers (100k)', async () => {
  const hash = await hashPassword('secreto-123')

  assert(storedIterations(hash) > 0)
  assert(storedIterations(hash) <= 100_000, `Iteraciones: ${storedIterations(hash)}`)
})

Deno.test('cada hash usa una sal distinta', async () => {
  const first = await hashPassword('misma-contraseña')
  const second = await hashPassword('misma-contraseña')

  assert(first !== second)
  assertEquals(await verifyPassword('misma-contraseña', first), true)
  assertEquals(await verifyPassword('misma-contraseña', second), true)
})

Deno.test('verifyPassword rechaza hashes malformados', async () => {
  assertEquals(await verifyPassword('x', ''), false)
  assertEquals(await verifyPassword('x', 'md5$1$abc$def'), false)
  assertEquals(await verifyPassword('x', 'pbkdf2-sha256$abc$abc$def'), false)
  assertEquals(await verifyPassword('x', 'pbkdf2-sha256$1000'), false)
})
