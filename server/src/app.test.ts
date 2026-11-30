import { assertEquals } from '@std/assert'
import { createApp } from './app.ts'

const app = createApp()

Deno.test('GET / devuelve la info de la API', async () => {
  const response = await app.request('/')

  assertEquals(response.status, 200)
  const body = await response.json() as { name: string; status: string }
  assertEquals(body.name, 'BilboStack 2027 API')
  assertEquals(body.status, 'ok')
})

Deno.test('una ruta desconocida devuelve 404 JSON', async () => {
  const response = await app.request('/no-existe')

  assertEquals(response.status, 404)
  const body = await response.json() as { message: string }
  assertEquals(body.message, 'Ruta no encontrada')
})

Deno.test('CORS refleja un origen permitido', async () => {
  const response = await app.request('/', {
    headers: { Origin: 'http://localhost:5173' },
  })

  assertEquals(response.headers.get('access-control-allow-origin'), 'http://localhost:5173')
  assertEquals(response.headers.get('access-control-allow-credentials'), 'true')
})

Deno.test('CORS no autoriza un origen desconocido', async () => {
  const response = await app.request('/', {
    headers: { Origin: 'https://evil.example.com' },
  })

  assertEquals(response.headers.get('access-control-allow-origin'), null)
})
