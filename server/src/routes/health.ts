import { Hono } from 'hono'
import { db } from '../db.ts'

export const healthRoutes = new Hono()

healthRoutes.get('/health', async (c) => {
  try {
    await db()`SELECT 1`
    return c.json({ status: 'ok', service: 'bilbostack-api' })
  } catch (error) {
    console.error('Health check falló', error)
    return c.json({ status: 'error' }, 503)
  }
})
