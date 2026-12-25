import { Hono } from 'hono'
import { db } from '../db.ts'
import { requireAdmin } from '../lib/authz.ts'
import { asRecord, readJson, requireBoolean, requireOneOf } from '../lib/http.ts'

export const FEATURE_FLAG_KEYS = [
  'inventory',
  'missions',
  'syncBattles',
  'resultsMonsters',
  'resultsRankingsExpertise',
  'resultsRankingsExpertiseDeveloper',
  'resultsRankingsExpertiseUx',
  'resultsRankingsExpertiseDevops',
  'resultsRankingsExpertiseQa',
  'resultsRankingsExpertiseProduct',
  'resultsRankingsExpertiseManagement',
  'resultsRankingsExpertiseIa',
  'resultsRankingsExpertiseMulticlass',
  'resultsRankingsWins',
  'resultsRankingsAura',
  'resultsQr',
] as const
export type FeatureFlagKey = (typeof FEATURE_FLAG_KEYS)[number]

const DEFAULTS: Record<FeatureFlagKey, boolean> = {
  inventory: false,
  missions: false,
  syncBattles: false,
  resultsMonsters: true,
  resultsRankingsExpertise: true,
  resultsRankingsExpertiseDeveloper: true,
  resultsRankingsExpertiseUx: true,
  resultsRankingsExpertiseDevops: true,
  resultsRankingsExpertiseQa: true,
  resultsRankingsExpertiseProduct: true,
  resultsRankingsExpertiseManagement: true,
  resultsRankingsExpertiseIa: true,
  resultsRankingsExpertiseMulticlass: true,
  resultsRankingsWins: true,
  resultsRankingsAura: true,
  resultsQr: true,
}

async function readFlags(): Promise<Record<FeatureFlagKey, boolean>> {
  const sql = db()
  const rows = await sql`SELECT key, enabled FROM feature_flags` as {
    key: string
    enabled: boolean
  }[]

  const flags = { ...DEFAULTS }
  for (const row of rows) {
    if (FEATURE_FLAG_KEYS.includes(row.key as FeatureFlagKey)) {
      flags[row.key as FeatureFlagKey] = row.enabled
    }
  }
  return flags
}

export const featureFlagsRoutes = new Hono()

featureFlagsRoutes.get('/', async (c) => {
  return c.json(await readFlags())
})

featureFlagsRoutes.patch('/:key', async (c) => {
  await requireAdmin(c)

  const key = requireOneOf(c.req.param('key'), 'Feature flag', FEATURE_FLAG_KEYS)
  const body = asRecord(await readJson(c))
  const enabled = requireBoolean(body.enabled, 'enabled')

  const sql = db()
  await sql`
    INSERT INTO feature_flags (key, enabled)
    VALUES (${key}, ${enabled})
    ON CONFLICT (key) DO UPDATE
    SET enabled = EXCLUDED.enabled, updated_at = now()
  `

  return c.json(await readFlags())
})
