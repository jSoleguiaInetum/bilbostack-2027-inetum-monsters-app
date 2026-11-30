import { Hono } from 'hono'
import { db } from '../db.ts'

interface TalkRow {
  talk_id: string
  title: string
  speaker: string
}

export const talksRoutes = new Hono()

talksRoutes.get('/', async (c) => {
  const sql = db()
  const rows = await sql`
    SELECT talk_id, title, speaker
    FROM talks
    ORDER BY sort_order ASC, talk_id ASC
  ` as TalkRow[]

  return c.json(rows.map((row) => ({
    talkId: row.talk_id,
    title: row.title,
    speaker: row.speaker,
  })))
})
