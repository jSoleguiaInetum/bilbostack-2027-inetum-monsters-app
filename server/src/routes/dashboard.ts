import { Hono } from 'hono'
import { compareLimit } from '../lib/http.ts'
import { requireAdmin } from '../lib/authz.ts'
import { getAdminDashboard, getEventParticipants, getPublicDashboard } from '../lib/dashboard.ts'

export const dashboardRoutes = new Hono()

dashboardRoutes.get('/public', async (c) => {
  const rankingsLimit = compareLimit(c.req.query('rankingsLimit'), 5)
  const evolutionsLimit = compareLimit(c.req.query('evolutionsLimit'), 10)
  return c.json(await getPublicDashboard(rankingsLimit, evolutionsLimit))
})

/** Pantalla pública de evento: monstruos de los participantes (sin emails). */
dashboardRoutes.get('/participants', async (c) => {
  const limit = Math.min(compareLimit(c.req.query('limit'), 60), 200)
  return c.json(await getEventParticipants(limit))
})

dashboardRoutes.get('/admin', async (c) => {
  await requireAdmin(c)
  return c.json(await getAdminDashboard())
})
