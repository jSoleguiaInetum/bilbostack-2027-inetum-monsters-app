import { Hono } from 'hono'
import { db } from '../db.ts'
import { requireAdmin } from '../lib/authz.ts'
import { asRecord, readJson, requireInteger } from '../lib/http.ts'

export const DEFAULT_PAGE_SIZE = 20
export const MIN_PAGE_SIZE = 1
export const MAX_PAGE_SIZE = 100

interface AppSettings {
  pageSize: number
}

function normalizePageSize(raw: string | undefined): number {
  if (raw === undefined) return DEFAULT_PAGE_SIZE
  const parsed = Number(raw)
  if (!Number.isFinite(parsed)) return DEFAULT_PAGE_SIZE
  return Math.min(MAX_PAGE_SIZE, Math.max(MIN_PAGE_SIZE, Math.floor(parsed)))
}

async function readSettings(): Promise<AppSettings> {
  const sql = db()
  const rows = await sql`
    SELECT value FROM app_settings WHERE key = 'pageSize'
  ` as { value: string }[]

  return { pageSize: normalizePageSize(rows[0]?.value) }
}

export const settingsRoutes = new Hono()

settingsRoutes.get('/', async (c) => {
  return c.json(await readSettings())
})

settingsRoutes.patch('/', async (c) => {
  await requireAdmin(c)

  const body = asRecord(await readJson(c))
  const pageSize = requireInteger(body.pageSize, 'pageSize', {
    min: MIN_PAGE_SIZE,
    max: MAX_PAGE_SIZE,
  })

  const sql = db()
  await sql`
    INSERT INTO app_settings (key, value)
    VALUES ('pageSize', ${String(pageSize)})
    ON CONFLICT (key) DO UPDATE
    SET value = EXCLUDED.value, updated_at = now()
  `

  return c.json(await readSettings())
})
