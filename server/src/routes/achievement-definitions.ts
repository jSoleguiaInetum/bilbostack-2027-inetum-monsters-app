import { Hono } from 'hono'
import { requireAdmin } from '../lib/authz.ts'
import {
  createDefinition,
  deleteDefinition,
  listDefinitions,
  parseDefinitionInput,
  updateDefinition,
} from '../lib/achievements.ts'
import { asRecord, readJson } from '../lib/http.ts'

export const achievementDefinitionRoutes = new Hono()

achievementDefinitionRoutes.get('/definitions', async (c) => {
  const includeInactive = c.req.query('includeInactive') === 'true'
  return c.json(await listDefinitions(includeInactive))
})

achievementDefinitionRoutes.post('/definitions', async (c) => {
  await requireAdmin(c)
  const input = parseDefinitionInput(asRecord(await readJson(c)))
  return c.json(await createDefinition(input), 201)
})

achievementDefinitionRoutes.patch('/definitions/:id', async (c) => {
  await requireAdmin(c)
  const input = parseDefinitionInput(asRecord(await readJson(c)))
  return c.json(await updateDefinition(c.req.param('id'), input))
})

achievementDefinitionRoutes.delete('/definitions/:id', async (c) => {
  await requireAdmin(c)
  await deleteDefinition(c.req.param('id'))
  return c.body(null, 204)
})
