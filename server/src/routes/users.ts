import { Hono } from 'hono'
import { db } from '../db.ts'
import { notFound } from '../errors.ts'
import { assertUuid, requireAdmin } from '../lib/authz.ts'
import { toUserDto } from '../lib/dto.ts'
import { asRecord, readJson, requireOneOf } from '../lib/http.ts'
import type { UserRow } from '../types.ts'

const USER_ROLES = ['participant', 'admin'] as const

export const userRoutes = new Hono()

userRoutes.get('/', async (c) => {
  await requireAdmin(c)

  const sql = db()
  const rows = await sql`
    SELECT id, email, name, archetype, role, created_at
    FROM users
    ORDER BY created_at ASC, id ASC
  ` as UserRow[]

  return c.json(rows.map(toUserDto))
})

userRoutes.patch('/:id/role', async (c) => {
  await requireAdmin(c)

  const id = assertUuid(c.req.param('id'), 'Usuario no encontrado')
  const body = asRecord(await readJson(c))
  const role = requireOneOf(body.role, 'Rol', USER_ROLES)

  const sql = db()
  const rows = await sql`
    UPDATE users
    SET role = ${role}, updated_at = now()
    WHERE id = ${id}
    RETURNING id, email, name, archetype, role, created_at
  ` as UserRow[]

  const row = rows[0]
  if (!row) throw notFound('Usuario no encontrado')
  return c.json(toUserDto(row))
})

userRoutes.get('/:id', async (c) => {
  const id = assertUuid(c.req.param('id'), 'Usuario no encontrado')

  const sql = db()
  const rows = await sql`
    SELECT id, email, name, archetype, role, created_at
    FROM users
    WHERE id = ${id}
  ` as UserRow[]

  const row = rows[0]
  if (!row) throw notFound('Usuario no encontrado')
  return c.json(toUserDto(row))
})
