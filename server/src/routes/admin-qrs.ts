import { Hono } from 'hono'
import { db } from '../db.ts'
import { env } from '../env.ts'
import { notFound } from '../errors.ts'
import { requireAdmin } from '../lib/authz.ts'
import { asRecord, optionalString, readJson, requireOneOf, requireString } from '../lib/http.ts'
import { signQrEnvelope, storedQrPayload, toQrContent } from '../lib/qr-sign.ts'

export const ADMIN_QR_TYPES = ['talk', 'npc', 'mission', 'object', 'event'] as const
export type AdminQrType = (typeof ADMIN_QR_TYPES)[number]

interface QrRow {
  id: string
  type: string
  label: string
  payload: unknown
  created_at: Date | string
}

function buildPayload(input: {
  type: AdminQrType
  referenceId: string
  label: string
  description?: string
  speaker?: string
}): Record<string, unknown> {
  const base = {
    ...(input.description ? { description: input.description } : {}),
  }

  switch (input.type) {
    case 'talk':
      return {
        type: 'talk',
        talkId: input.referenceId,
        title: input.label,
        speaker: input.speaker ?? 'Ponente',
      }
    case 'npc':
      return { type: 'npc', npcId: input.referenceId, name: input.label, ...base }
    case 'mission':
      return { type: 'mission', missionId: input.referenceId, name: input.label, ...base }
    case 'object':
      return { type: 'object', objectId: input.referenceId, name: input.label, ...base }
    case 'event':
      return { type: 'event', eventId: input.referenceId, name: input.label, ...base }
  }
}

function toQrDto(row: QrRow): Record<string, unknown> {
  const stored = row.payload as Record<string, unknown>
  return {
    id: row.id,
    type: row.type,
    label: row.label,
    payload: storedQrPayload(stored),
    content: toQrContent(stored),
    createdAt: row.created_at instanceof Date
      ? row.created_at.toISOString()
      : new Date(row.created_at).toISOString(),
  }
}

export const adminQrRoutes = new Hono()

adminQrRoutes.get('/qrs', async (c) => {
  await requireAdmin(c)

  const sql = db()
  const rows = await sql`
    SELECT id, type, label, payload, created_at
    FROM admin_qrs
    ORDER BY created_at DESC, id DESC
  ` as QrRow[]

  return c.json(rows.map(toQrDto))
})

adminQrRoutes.post('/qrs', async (c) => {
  await requireAdmin(c)

  const body = asRecord(await readJson(c))
  const type = requireOneOf(body.type, 'Tipo de QR', ADMIN_QR_TYPES)
  const label = requireString(body.label, 'label', { max: 200 })
  const referenceId = requireString(body.referenceId, 'referenceId', { max: 200 })
  const description = optionalString(body.description, 'description', { max: 500 })
  const speaker = optionalString(body.speaker, 'speaker', { max: 200 })

  const payload = buildPayload({ type, referenceId, label, description, speaker })
  const envelope = await signQrEnvelope(payload, env.qrSecret)
  const id = `qr-${crypto.randomUUID()}`

  const sql = db()
  const rows = await sql`
    INSERT INTO admin_qrs (id, type, label, payload)
    VALUES (${id}, ${type}, ${label}, ${JSON.stringify(envelope)}::jsonb)
    RETURNING id, type, label, payload, created_at
  ` as QrRow[]

  return c.json(toQrDto(rows[0]), 201)
})

adminQrRoutes.delete('/qrs/:id', async (c) => {
  await requireAdmin(c)

  const sql = db()
  const rows = await sql`
    DELETE FROM admin_qrs WHERE id = ${c.req.param('id')} RETURNING id
  ` as { id: string }[]

  if (rows.length === 0) throw notFound('QR no encontrado')
  return c.body(null, 204)
})
