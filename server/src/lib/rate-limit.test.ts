import { assertEquals } from '@std/assert'
import { clientIp, createRateLimiter } from './rate-limit.ts'

const WINDOW = 60_000

Deno.test('rate limiter permite hasta max peticiones por ventana', () => {
  const limiter = createRateLimiter()
  const config = { max: 3, windowMs: WINDOW }
  const now = Date.now()

  assertEquals(limiter.check('ip-1', config, now), { allowed: true, retryAfterSeconds: 0 })
  assertEquals(limiter.check('ip-1', config, now + 1_000), { allowed: true, retryAfterSeconds: 0 })
  assertEquals(limiter.check('ip-1', config, now + 2_000), { allowed: true, retryAfterSeconds: 0 })

  const blocked = limiter.check('ip-1', config, now + 3_000)
  assertEquals(blocked.allowed, false)
  assertEquals(blocked.retryAfterSeconds, 57)
})

Deno.test('rate limiter aísla por clave y libera al expirar la ventana', () => {
  const limiter = createRateLimiter()
  const config = { max: 1, windowMs: WINDOW }
  const now = Date.now()

  assertEquals(limiter.check('ip-1', config, now).allowed, true)
  assertEquals(limiter.check('ip-2', config, now).allowed, true)
  assertEquals(limiter.check('ip-1', config, now + 1_000).allowed, false)

  // La ventana desliza: el hit original caduca y la clave se libera.
  assertEquals(limiter.check('ip-1', config, now + WINDOW + 1).allowed, true)
})

Deno.test('rate limiter reset limpia una clave concreta o todo el estado', () => {
  const limiter = createRateLimiter()
  const config = { max: 1, windowMs: WINDOW }
  const now = Date.now()

  assertEquals(limiter.check('ip-1', config, now).allowed, true)
  limiter.reset('ip-1')
  assertEquals(limiter.check('ip-1', config, now).allowed, true)

  assertEquals(limiter.check('ip-2', config, now).allowed, true)
  limiter.reset()
  assertEquals(limiter.check('ip-2', config, now).allowed, true)
})

Deno.test('clientIp extrae el primer hop de x-forwarded-for', () => {
  const headers = new Headers({ 'x-forwarded-for': '198.51.100.7, 10.0.0.1' })
  assertEquals(clientIp(headers), '198.51.100.7')

  const cf = new Headers({ 'cf-connecting-ip': '203.0.113.5' })
  assertEquals(clientIp(cf), '203.0.113.5')

  assertEquals(clientIp(new Headers()), 'unknown')
})
