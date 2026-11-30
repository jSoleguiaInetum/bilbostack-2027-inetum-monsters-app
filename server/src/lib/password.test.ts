import { assert, assertEquals } from '@std/assert'
import { hashPassword, verifyPassword } from './password.ts'

Deno.test('hashPassword genera un hash verificable', async () => {
  const hash = await hashPassword('secreto-123')

  assert(hash.startsWith('pbkdf2-sha256$'))
  assertEquals(await verifyPassword('secreto-123', hash), true)
  assertEquals(await verifyPassword('otra-contraseña', hash), false)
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
