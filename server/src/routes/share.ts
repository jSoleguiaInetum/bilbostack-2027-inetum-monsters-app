import { Hono } from 'hono'
import { db } from '../db.ts'
import { env } from '../env.ts'
import { notFound } from '../errors.ts'
import { assertUuid } from '../lib/authz.ts'
import { getMetrics } from '../lib/metrics.ts'
import {
  ARCHETYPE_NAMES,
  generateMonsterParams,
  getAssetPaths,
  getEvolutionStage,
} from '../lib/monster.ts'
import { buildOgSvg, renderOgPng, type OgRankingPosition } from '../lib/og-image.ts'
import {
  buildRanking,
  loadRankingCandidates,
  RANKING_CATEGORIES,
} from '../lib/rankings.ts'

interface ShareUserRow {
  id: string
  email: string
  name: string
  archetype: string
}

export const shareRoutes = new Hono()

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

async function loadShareUser(userId: string): Promise<ShareUserRow> {
  const sql = db()
  const rows = await sql`
    SELECT id, email, name, archetype
    FROM users
    WHERE id = ${userId}
  ` as ShareUserRow[]
  if (rows.length === 0) throw notFound('Usuario no encontrado')
  return rows[0]
}

async function loadRankingPositions(userId: string): Promise<OgRankingPosition[]> {
  const candidates = await loadRankingCandidates()
  return RANKING_CATEGORIES
    .map((category) => ({
      category,
      rank: buildRanking(candidates, category, 0, userId).currentUser?.rank,
    }))
    .filter((position): position is OgRankingPosition => position.rank !== undefined)
    .sort((left, right) => left.rank - right.rank)
    .slice(0, 3)
}

function shareHtml(user: ShareUserRow, origin: string, data: {
  archetypeName: string
  expertise: number
  auraTech: number
}): string {
  const profileUrl = `${env.publicAppUrl}/user/${user.id}`
  const imageUrl = `${origin}/share/${user.id}/image`
  const title = `${user.name} en BilboStack 2027`
  const description =
    `Criatura ${data.archetypeName} con ${data.expertise} Expertise y ${data.auraTech} Aura Tech. ` +
    '¡Crea la tuya en BilboStack 2027!'

  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:image" content="${escapeHtml(imageUrl)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:type" content="profile">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escapeHtml(title)}">
<meta name="twitter:description" content="${escapeHtml(description)}">
<meta name="twitter:image" content="${escapeHtml(imageUrl)}">
<meta http-equiv="refresh" content="0; url=${escapeHtml(profileUrl)}">
</head>
<body>
<p>Redirigiendo a <a href="${escapeHtml(profileUrl)}">${escapeHtml(title)}</a>…</p>
</body>
</html>`
}

shareRoutes.get('/:userId', async (c) => {
  const userId = assertUuid(c.req.param('userId'), 'Usuario no encontrado')
  const user = await loadShareUser(userId)
  const metrics = await getMetrics(userId)
  const origin = new URL(c.req.url).origin

  return c.html(shareHtml(user, origin, {
    archetypeName: ARCHETYPE_NAMES[user.archetype] ?? user.archetype,
    expertise: metrics.expertise,
    auraTech: metrics.auraTech,
  }))
})

shareRoutes.get('/:userId/image', async (c) => {
  const userId = assertUuid(c.req.param('userId'), 'Usuario no encontrado')
  const user = await loadShareUser(userId)
  const metrics = await getMetrics(userId)
  const rankings = await loadRankingPositions(userId)

  const params = await generateMonsterParams(user.email)
  const evolution = getEvolutionStage(metrics.expertise + metrics.auraTech)
  const svg = await buildOgSvg({
    userName: user.name,
    archetypeName: ARCHETYPE_NAMES[user.archetype] ?? user.archetype,
    rarity: params.rarity,
    evolutionLabel: evolution.stage === 0 ? null : evolution.label,
    expertise: metrics.expertise,
    auraTech: metrics.auraTech,
    rankings,
    assets: getAssetPaths(params, user.archetype, evolution.stage),
  })
  const png = await renderOgPng(svg)

  return new Response(png, {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=300',
    },
  })
})
