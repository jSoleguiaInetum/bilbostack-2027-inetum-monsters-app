import { Hono } from 'hono'
import { conflict } from '../errors.ts'
import { requireSelfOrAdmin } from '../lib/authz.ts'
import { asRecord, readJson, requireOneOf, requireString } from '../lib/http.ts'
import { addOwned, listOwned, OBJECT_SOURCES } from '../lib/inventory.ts'

export const userInventoryRoutes = new Hono()

userInventoryRoutes.get('/:id/inventory', async (c) => {
  const userId = c.req.param('id')
  await requireSelfOrAdmin(c, userId)

  const owned = await listOwned(userId)
  return c.json(owned.map((object) => ({
    object_id: object.objectId,
    obtained_at: object.obtainedAt,
    source: object.source,
  })))
})

userInventoryRoutes.post('/:id/inventory', async (c) => {
  const userId = c.req.param('id')
  await requireSelfOrAdmin(c, userId)

  const body = asRecord(await readJson(c))
  const objectId = requireString(body.objectId, 'objectId', { max: 100 })
  const source = requireOneOf(body.source, 'Origen del objeto', OBJECT_SOURCES)

  const added = await addOwned(userId, objectId, source)
  if (!added) throw conflict('Ya tienes este objeto')

  return c.body(null, 204)
})
