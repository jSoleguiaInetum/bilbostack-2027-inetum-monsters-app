import { Hono } from 'hono'
import { badRequest } from '../errors.ts'
import { requireSelfOrAdmin } from '../lib/authz.ts'
import {
  checkAndUnlock,
  listUnlocked,
  parseUnlockedEntry,
  replaceUnlocked,
} from '../lib/achievements.ts'
import { readJson, requireArray } from '../lib/http.ts'

export const userAchievementsRoutes = new Hono()

userAchievementsRoutes.get('/:id/achievements', async (c) => {
  const userId = c.req.param('id')
  await requireSelfOrAdmin(c, userId)
  return c.json(await listUnlocked(userId))
})

userAchievementsRoutes.put('/:id/achievements', async (c) => {
  const userId = c.req.param('id')
  await requireSelfOrAdmin(c, userId)

  const body = await readJson(c)
  if (!Array.isArray(body)) throw badRequest('Se esperaba una lista de logros')
  const entries = requireArray(body, 'achievements').map(parseUnlockedEntry)

  await replaceUnlocked(userId, entries)
  return c.body(null, 204)
})

userAchievementsRoutes.post('/:id/achievements/check', async (c) => {
  const userId = c.req.param('id')
  await requireSelfOrAdmin(c, userId)

  // El contexto se recalcula en servidor; se ignora el cuerpo de la petición.
  return c.json(await checkAndUnlock(userId))
})
