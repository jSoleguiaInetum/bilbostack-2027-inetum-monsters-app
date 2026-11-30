import { Hono } from 'hono'
import { db } from '../db.ts'
import { badRequest, conflict, notFound } from '../errors.ts'
import { assertUuid, requireSelfOrAdmin } from '../lib/authz.ts'
import { asRecord, readJson, requireOneOf, requireString } from '../lib/http.ts'

export const CONTACT_ORIGINS = ['contact', 'battle_win', 'battle_loss', 'battle_draw'] as const
export type ContactOrigin = (typeof CONTACT_ORIGINS)[number]

interface ContactRow {
  user_id: string
  name: string
  email: string
  archetype: string
  connected_at: Date | string
  origin: string | null
}

export const contactsRoutes = new Hono()

contactsRoutes.get('/:id/contacts', async (c) => {
  const userId = c.req.param('id')
  await requireSelfOrAdmin(c, userId)

  const sql = db()
  const rows = await sql`
    SELECT u.id AS user_id, u.name, u.email, u.archetype, c.connected_at, c.origin
    FROM contacts c
    JOIN users u ON u.id = c.contact_user_id
    WHERE c.user_id = ${userId}
    ORDER BY c.connected_at ASC
  ` as ContactRow[]

  return c.json(rows.map((row) => ({
    userId: row.user_id,
    name: row.name,
    email: row.email,
    archetype: row.archetype,
    connectedAt: row.connected_at instanceof Date
      ? row.connected_at.toISOString()
      : new Date(row.connected_at).toISOString(),
    origin: row.origin ?? undefined,
  })))
})

contactsRoutes.post('/:id/contacts', async (c) => {
  const userId = c.req.param('id')
  await requireSelfOrAdmin(c, userId)

  const body = asRecord(await readJson(c))
  const targetUserId = requireString(body.userId, 'userId')
  assertUuid(targetUserId, 'Usuario no encontrado')

  if (targetUserId === userId) throw badRequest('No puedes añadirte a ti mismo')

  const origin = body.origin === undefined
    ? 'contact'
    : requireOneOf(body.origin, 'Origen del contacto', CONTACT_ORIGINS)

  const sql = db()
  const target = await sql`SELECT 1 FROM users WHERE id = ${targetUserId}` as unknown[]
  if (target.length === 0) throw notFound('Usuario no encontrado')

  const inserted = await sql`
    INSERT INTO contacts (user_id, contact_user_id, origin)
    VALUES (${userId}, ${targetUserId}, ${origin})
    ON CONFLICT (user_id, contact_user_id) DO NOTHING
    RETURNING id
  ` as { id: string }[]

  if (inserted.length === 0) throw conflict('Ya tienes a este contacto')

  return c.body(null, 204)
})
