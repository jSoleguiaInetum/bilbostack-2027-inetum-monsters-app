import { Hono } from 'hono'
import { badRequest } from '../errors.ts'
import { requireSelfOrAdmin } from '../lib/authz.ts'
import { asRecord, readJson } from '../lib/http.ts'
import { addReward, getMetrics, initializeMetrics, isActionType, isArchetype } from '../lib/metrics.ts'
import type { Archetype } from '../lib/validation.ts'

export const metricsRoutes = new Hono()

metricsRoutes.get('/:id/metrics', async (c) => {
  const userId = c.req.param('id')
  await requireSelfOrAdmin(c, userId)
  return c.json(await getMetrics(userId))
})

metricsRoutes.post('/:id/metrics', async (c) => {
  const userId = c.req.param('id')
  await requireSelfOrAdmin(c, userId)

  const body = asRecord(await readJson(c))
  const rarityName = typeof body.rarityName === 'string' ? body.rarityName : 'Inusual'

  return c.json(await initializeMetrics(userId, rarityName))
})

metricsRoutes.post('/:id/metrics/rewards', async (c) => {
  const userId = c.req.param('id')
  await requireSelfOrAdmin(c, userId)

  const body = asRecord(await readJson(c))
  if (!isActionType(body.action)) throw badRequest('Acción de recompensa inválida')

  const contactArchetype = typeof body.contactArchetype === 'string'
    ? body.contactArchetype as Archetype
    : undefined
  const userArchetype = typeof body.userArchetype === 'string'
    ? body.userArchetype as Archetype
    : undefined
  // P0: nadie lo envía; se deja preparado para el P1 de combates (arquetipo de la pregunta).
  const expertiseArchetype = isArchetype(body.expertiseArchetype)
    ? body.expertiseArchetype
    : undefined

  return c.json(await addReward(
    userId,
    body.action,
    contactArchetype,
    userArchetype,
    expertiseArchetype,
  ))
})
