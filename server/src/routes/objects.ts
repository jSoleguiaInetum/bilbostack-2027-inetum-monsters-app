import { Hono } from 'hono'
import { requireAdmin } from '../lib/authz.ts'
import { asRecord, readJson } from '../lib/http.ts'
import {
  createDefinition,
  deleteDefinition,
  listDefinitionRows,
  parseObjectInput,
  updateDefinition,
} from '../lib/inventory.ts'

export const objectRoutes = new Hono()

objectRoutes.get('/', async (c) => {
  const includeInactive = c.req.query('includeInactive') === 'true'
  return c.json(await listDefinitionRows(includeInactive))
})

objectRoutes.post('/', async (c) => {
  await requireAdmin(c)
  const input = parseObjectInput(asRecord(await readJson(c)))
  return c.json(await createDefinition(input), 201)
})

objectRoutes.patch('/:id', async (c) => {
  await requireAdmin(c)
  const input = parseObjectInput(asRecord(await readJson(c)))
  return c.json(await updateDefinition(c.req.param('id'), input))
})

objectRoutes.delete('/:id', async (c) => {
  await requireAdmin(c)
  await deleteDefinition(c.req.param('id'))
  return c.body(null, 204)
})
