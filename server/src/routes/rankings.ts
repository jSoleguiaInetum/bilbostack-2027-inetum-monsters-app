import { Hono } from 'hono'
import { assertUuid } from '../lib/authz.ts'
import { compareLimit, requireOneOf } from '../lib/http.ts'
import { buildRanking, loadRankingCandidates, RANKING_CATEGORIES } from '../lib/rankings.ts'

export const rankingsRoutes = new Hono()

rankingsRoutes.get('/', async (c) => {
  const category = requireOneOf(c.req.query('category'), 'Categoría', RANKING_CATEGORIES)
  const limit = compareLimit(c.req.query('limit'), 20)
  const currentUserId = c.req.query('userId')

  if (currentUserId) assertUuid(currentUserId)

  const candidates = await loadRankingCandidates()
  return c.json(buildRanking(candidates, category, limit, currentUserId))
})
