import { Hono } from 'hono'
import { db } from '../db.ts'
import { conflict } from '../errors.ts'
import { requireSelfOrAdmin } from '../lib/authz.ts'
import { asRecord, readJson, requireString } from '../lib/http.ts'

interface CheckInRow {
  talk_id: string
  title: string
  speaker: string
  checked_in_at: Date | string
}

export const checkinsRoutes = new Hono()

checkinsRoutes.get('/:id/checkins', async (c) => {
  const userId = c.req.param('id')
  await requireSelfOrAdmin(c, userId)

  const sql = db()
  const rows = await sql`
    SELECT talk_id, title, speaker, checked_in_at
    FROM checkins
    WHERE user_id = ${userId}
    ORDER BY checked_in_at ASC, id ASC
  ` as CheckInRow[]

  return c.json(rows.map((row) => ({
    talkId: row.talk_id,
    title: row.title,
    speaker: row.speaker,
    checkedInAt: row.checked_in_at instanceof Date
      ? row.checked_in_at.toISOString()
      : new Date(row.checked_in_at).toISOString(),
  })))
})

checkinsRoutes.post('/:id/checkins', async (c) => {
  const userId = c.req.param('id')
  await requireSelfOrAdmin(c, userId)

  const body = asRecord(await readJson(c))
  const talkId = requireString(body.talkId, 'talkId', { max: 200 })
  const title = requireString(body.title, 'title', { max: 300 })
  const speaker = requireString(body.speaker, 'speaker', { max: 300 })

  const sql = db()
  const inserted = await sql`
    INSERT INTO checkins (user_id, talk_id, title, speaker)
    VALUES (${userId}, ${talkId}, ${title}, ${speaker})
    ON CONFLICT (user_id, talk_id) DO NOTHING
    RETURNING id
  ` as { id: string }[]

  if (inserted.length === 0) throw conflict('Ya hiciste check-in en esta charla')

  return c.body(null, 204)
})
