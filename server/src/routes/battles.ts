import { Hono } from 'hono'
import { db } from '../db.ts'
import { badRequest, conflict, notFound } from '../errors.ts'
import { assertUuid, requireSelfOrAdmin } from '../lib/authz.ts'
import {
  asRecord,
  isoOrNow,
  readJson,
  requireArray,
  requireOneOf,
  requireString,
} from '../lib/http.ts'
import { ARCHETYPES } from '../lib/validation.ts'

const OUTCOMES = ['win', 'loss', 'draw'] as const

interface BattleRow {
  id: string
  opponent_id: string
  opponent_name: string
  opponent_archetype: string
  rounds: unknown
  outcome: string
  fought_at: Date | string
}

export const battlesRoutes = new Hono()

battlesRoutes.get('/:id/battles', async (c) => {
  const userId = c.req.param('id')
  await requireSelfOrAdmin(c, userId)

  const sql = db()
  const rows = await sql`
    SELECT id, opponent_id, opponent_name, opponent_archetype, rounds, outcome, fought_at
    FROM battles
    WHERE user_id = ${userId}
    ORDER BY fought_at ASC, id ASC
  ` as BattleRow[]

  return c.json(rows.map((row) => ({
    id: row.id,
    opponentId: row.opponent_id,
    opponentName: row.opponent_name,
    opponentArchetype: row.opponent_archetype,
    rounds: row.rounds,
    outcome: row.outcome,
    timestamp: row.fought_at instanceof Date
      ? row.fought_at.toISOString()
      : new Date(row.fought_at).toISOString(),
  })))
})

battlesRoutes.post('/:id/battles', async (c) => {
  const userId = c.req.param('id')
  await requireSelfOrAdmin(c, userId)

  const body = asRecord(await readJson(c))
  const id = requireString(body.id, 'id')
  assertUuid(id, 'Combate inválido')

  const opponentId = requireString(body.opponentId, 'opponentId')
  assertUuid(opponentId, 'Oponente inválido')
  if (opponentId === userId) throw badRequest('No puedes combatir contigo mismo')

  const opponentName = requireString(body.opponentName, 'opponentName', { max: 100 })
  const opponentArchetype = requireOneOf(body.opponentArchetype, 'Arquetipo', ARCHETYPES)
  const outcome = requireOneOf(body.outcome, 'Resultado', OUTCOMES)
  const rounds = requireArray(body.rounds, 'rounds')
  const foughtAt = isoOrNow(body.timestamp)

  const sql = db()
  const opponent = await sql`SELECT 1 FROM users WHERE id = ${opponentId}` as unknown[]
  if (opponent.length === 0) throw notFound('Oponente no encontrado')

  const inserted = await sql`
    INSERT INTO battles (
      id, user_id, opponent_id, opponent_name, opponent_archetype, outcome, rounds, fought_at
    )
    VALUES (
      ${id}, ${userId}, ${opponentId}, ${opponentName}, ${opponentArchetype}, ${outcome},
      ${JSON.stringify(rounds)}::jsonb, ${foughtAt}
    )
    ON CONFLICT (user_id, opponent_id) DO NOTHING
    RETURNING id
  ` as { id: string }[]

  if (inserted.length === 0) throw conflict('Ya has combatido con este oponente')

  return c.body(null, 204)
})
