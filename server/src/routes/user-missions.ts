import { Hono } from 'hono'
import { requireSelfOrAdmin } from '../lib/authz.ts'
import { checkAndComplete, listProgress } from '../lib/missions.ts'

export const userMissionsRoutes = new Hono()

userMissionsRoutes.get('/:id/missions', async (c) => {
  const userId = c.req.param('id')
  await requireSelfOrAdmin(c, userId)

  const progress = await listProgress(userId)
  return c.json(progress.map((entry) => ({
    mission: entry.mission,
    status: entry.status,
    current: entry.current,
    target: entry.target,
    completedAt: entry.completedAt ?? null,
  })))
})

userMissionsRoutes.post('/:id/missions/check', async (c) => {
  const userId = c.req.param('id')
  await requireSelfOrAdmin(c, userId)

  return c.json(await checkAndComplete(userId))
})
