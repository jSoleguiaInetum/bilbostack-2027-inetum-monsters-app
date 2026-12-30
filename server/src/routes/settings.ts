import { Hono } from 'hono'
import { db } from '../db.ts'
import { requireAdmin } from '../lib/authz.ts'
import { asRecord, readJson, requireInteger, requireString } from '../lib/http.ts'

export const DEFAULT_PAGE_SIZE = 20
export const MIN_PAGE_SIZE = 1
export const MAX_PAGE_SIZE = 100

export const DEFAULT_SHARE_IMAGE_TEXT = '¡Esta es mi criatura en BilboStack 2027!'
export const DEFAULT_SHARE_CLIPBOARD_TEXT =
  '¡Esta es mi criatura {monsterName} en BilboStack 2027! ⚡ {expertise} Expertise · 🎖️ Nv. {level} · ✨ {auraTech} Aura Tech · {achievementCount} logros. #BilboStack2027 #Inetum'
export const MAX_SHARE_IMAGE_TEXT_LENGTH = 80
export const MAX_SHARE_CLIPBOARD_TEXT_LENGTH = 280

interface AppSettings {
  pageSize: number
  shareImageText: string
  shareClipboardText: string
}

function normalizePageSize(raw: string | undefined): number {
  if (raw === undefined) return DEFAULT_PAGE_SIZE
  const parsed = Number(raw)
  if (!Number.isFinite(parsed)) return DEFAULT_PAGE_SIZE
  return Math.min(MAX_PAGE_SIZE, Math.max(MIN_PAGE_SIZE, Math.floor(parsed)))
}

function normalizeShareText(raw: string | undefined, fallback: string, maxLength: number): string {
  if (raw === undefined) return fallback
  const trimmed = raw.trim()
  if (!trimmed) return fallback
  return trimmed.slice(0, maxLength)
}

async function readSettings(): Promise<AppSettings> {
  const sql = db()
  const rows = await sql`
    SELECT key, value FROM app_settings
    WHERE key IN ('pageSize', 'shareImageText', 'shareClipboardText')
  ` as { key: string; value: string }[]
  const byKey = new Map(rows.map((row) => [row.key, row.value]))

  return {
    pageSize: normalizePageSize(byKey.get('pageSize')),
    shareImageText: normalizeShareText(
      byKey.get('shareImageText'),
      DEFAULT_SHARE_IMAGE_TEXT,
      MAX_SHARE_IMAGE_TEXT_LENGTH,
    ),
    shareClipboardText: normalizeShareText(
      byKey.get('shareClipboardText'),
      DEFAULT_SHARE_CLIPBOARD_TEXT,
      MAX_SHARE_CLIPBOARD_TEXT_LENGTH,
    ),
  }
}

async function upsertSetting(key: string, value: string): Promise<void> {
  const sql = db()
  await sql`
    INSERT INTO app_settings (key, value)
    VALUES (${key}, ${value})
    ON CONFLICT (key) DO UPDATE
    SET value = EXCLUDED.value, updated_at = now()
  `
}

export const settingsRoutes = new Hono()

settingsRoutes.get('/', async (c) => {
  return c.json(await readSettings())
})

settingsRoutes.patch('/', async (c) => {
  await requireAdmin(c)

  const body = asRecord(await readJson(c))

  if (body.pageSize !== undefined) {
    const pageSize = requireInteger(body.pageSize, 'pageSize', {
      min: MIN_PAGE_SIZE,
      max: MAX_PAGE_SIZE,
    })
    await upsertSetting('pageSize', String(pageSize))
  }
  if (body.shareImageText !== undefined) {
    const shareImageText = requireString(body.shareImageText, 'shareImageText', {
      min: 1,
      max: MAX_SHARE_IMAGE_TEXT_LENGTH,
    })
    await upsertSetting('shareImageText', shareImageText)
  }
  if (body.shareClipboardText !== undefined) {
    const shareClipboardText = requireString(body.shareClipboardText, 'shareClipboardText', {
      min: 1,
      max: MAX_SHARE_CLIPBOARD_TEXT_LENGTH,
    })
    await upsertSetting('shareClipboardText', shareClipboardText)
  }

  return c.json(await readSettings())
})
