import { db, queryRows } from '../db.ts'
import { badRequest } from '../errors.ts'
import { emptyExpertiseByArchetype, type ActionType } from './metrics.ts'
import type { Archetype } from './validation.ts'
import type { FinalPlayerResult, RoomFinal } from './battle-room-machine.ts'
export { decideChallenge, type ChallengeDecision, type LiveRoomRow, type LiveRoomStatus } from './sync-battles-decision.ts'

export async function expireStaleRooms(): Promise<void> {
  const sql = db()
  await sql`
    UPDATE battle_rooms
    SET status = 'expired', last_activity_at = now()
    WHERE status = 'pending' AND expires_at < now()
  `
  await sql`
    UPDATE battle_rooms
    SET status = 'cancelled', last_activity_at = now()
    WHERE status = 'active' AND last_activity_at < now() - interval '10 minutes'
  `
}

export async function getLiveRoomBetweenPair(
  userA: string,
  userB: string,
): Promise<import('./sync-battles-decision.ts').LiveRoomRow | null> {
  const rows = await queryRows<import('./sync-battles-decision.ts').LiveRoomRow>(db()`
    SELECT id, challenger_id, opponent_id, status, expires_at, last_activity_at
    FROM battle_rooms
    WHERE status IN ('pending', 'active')
      AND LEAST(challenger_id, opponent_id) = LEAST(${userA}::uuid, ${userB}::uuid)
      AND GREATEST(challenger_id, opponent_id) = GREATEST(${userA}::uuid, ${userB}::uuid)
    LIMIT 1
  `)
  return rows[0] ?? null
}

export async function hasLiveRoom(userId: string): Promise<boolean> {
  const rows = await queryRows<{ id: string }>(db()`
    SELECT id FROM battle_rooms
    WHERE status IN ('pending', 'active') AND (challenger_id = ${userId} OR opponent_id = ${userId})
    LIMIT 1
  `)
  return rows.length > 0
}

export async function hasLiveRoomAsChallenger(userId: string): Promise<import('./sync-battles-decision.ts').LiveRoomRow | null> {
  const rows = await queryRows<import('./sync-battles-decision.ts').LiveRoomRow>(db()`
    SELECT id, challenger_id, opponent_id, status, expires_at, last_activity_at
    FROM battle_rooms
    WHERE status IN ('pending', 'active') AND challenger_id = ${userId}
    LIMIT 1
  `)
  return rows[0] ?? null
}

export async function hasLiveRoomAsOpponent(userId: string): Promise<import('./sync-battles-decision.ts').LiveRoomRow | null> {
  const rows = await queryRows<import('./sync-battles-decision.ts').LiveRoomRow>(db()`
    SELECT id, challenger_id, opponent_id, status, expires_at, last_activity_at
    FROM battle_rooms
    WHERE status IN ('pending', 'active') AND opponent_id = ${userId}
    LIMIT 1
  `)
  return rows[0] ?? null
}

export async function pairAlreadyFought(userId: string, opponentId: string): Promise<boolean> {
  const rows = await queryRows<{ id: string }>(db()`
    SELECT id FROM battles WHERE user_id = ${userId} AND opponent_id = ${opponentId} LIMIT 1
  `)
  return rows.length > 0
}

function actionForOutcome(outcome: FinalPlayerResult['outcome']): ActionType {
  if (outcome === 'win') return 'battle_win'
  if (outcome === 'loss') return 'battle_loss'
  return 'battle_draw'
}

function clampTotal(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0
  return Math.round(value)
}

function expertiseDelta(credits: FinalPlayerResult['expertiseCredits']): Record<Archetype, number> {
  const delta = emptyExpertiseByArchetype()
  for (const credit of credits) {
    if (!credit || typeof credit.amount !== 'number') continue
    delta[credit.archetype] = (delta[credit.archetype] ?? 0) + Math.max(0, Math.trunc(credit.amount))
  }
  return delta
}

function metricsInsert(sql: ReturnType<typeof db>, userId: string, result: FinalPlayerResult) {
  const d = expertiseDelta(result.expertiseCredits)
  const aura = Math.max(0, Math.trunc(result.auraReward))
  return sql`
    INSERT INTO user_metrics (
      user_id,
      expertise_developer, expertise_ux, expertise_devops, expertise_qa,
      expertise_product, expertise_management, expertise_ia, expertise_multiclass,
      aura_tech
    ) VALUES (
      ${userId},
      ${d.developer}, ${d.ux}, ${d.devops}, ${d.qa},
      ${d.product}, ${d.management}, ${d.ia}, ${d.multiclass},
      ${aura}
    )
    ON CONFLICT (user_id) DO UPDATE SET
      expertise_developer = user_metrics.expertise_developer + EXCLUDED.expertise_developer,
      expertise_ux = user_metrics.expertise_ux + EXCLUDED.expertise_ux,
      expertise_devops = user_metrics.expertise_devops + EXCLUDED.expertise_devops,
      expertise_qa = user_metrics.expertise_qa + EXCLUDED.expertise_qa,
      expertise_product = user_metrics.expertise_product + EXCLUDED.expertise_product,
      expertise_management = user_metrics.expertise_management + EXCLUDED.expertise_management,
      expertise_ia = user_metrics.expertise_ia + EXCLUDED.expertise_ia,
      expertise_multiclass = user_metrics.expertise_multiclass + EXCLUDED.expertise_multiclass,
      aura_tech = user_metrics.aura_tech + EXCLUDED.aura_tech,
      updated_at = now()
  `
}

function historyInsert(sql: ReturnType<typeof db>, userId: string, action: string, expertise: number, archetype: string | null, auraTech: number) {
  return sql`
    INSERT INTO metrics_history (user_id, action, expertise, archetype, aura_tech)
    VALUES (${userId}, ${action}, ${expertise}, ${archetype}, ${auraTech})
  `
}

function battleInsert(sql: ReturnType<typeof db>, roomId: string, result: FinalPlayerResult) {
  const roundsJson = JSON.stringify(result.rounds)
  return sql`
    INSERT INTO battles (
      id, user_id, opponent_id, opponent_name, opponent_archetype, outcome, rounds, fought_at,
      player_total_time_ms, player_round_count, sync_room_id
    )
    VALUES (
      ${crypto.randomUUID()}, ${result.playerId}, ${result.opponentId}, ${result.opponentName},
      ${result.opponentArchetype}, ${result.outcome}, ${roundsJson}::jsonb, now(),
      ${clampTotal(result.playerTotalTimeMs)}, ${Math.max(0, Math.trunc(result.playerRoundCount))},
      ${roomId}::uuid
    )
    ON CONFLICT (user_id, opponent_id) DO NOTHING
  `
}

function contactInsert(sql: ReturnType<typeof db>, userId: string, contactId: string, origin: string) {
  return sql`
    INSERT INTO contacts (user_id, contact_user_id, origin)
    VALUES (${userId}, ${contactId}, ${origin})
    ON CONFLICT (user_id, contact_user_id) DO NOTHING
  `
}

/**
 * Finalización idempotente en Neon (CAS + lote atómico). Seguro de reintentar:
 * - Paso A marca la sala finished (o detecta que ya lo está).
 * - Paso B usa ON CONFLICT DO NOTHING y upserts/deltas; no depende de addReward().
 */
export async function finalizeRoom(roomId: string, final: RoomFinal): Promise<{ ok: boolean; alreadyFinalized: boolean }> {
  if (!final || !Array.isArray(final.roundsForBattles) || final.roundsForBattles.length !== 2) {
    throw badRequest('Final de combate inválido')
  }
  const [r0, r1] = final.roundsForBattles
  if (r0.playerId === r1.playerId) throw badRequest('Final de combate inválido')

  const sql = db()

  const cas = await queryRows<{ id: string }>(sql`
    UPDATE battle_rooms
    SET status = 'finished', finished_at = now(), winner_id = ${final.winnerId}, last_activity_at = now()
    WHERE id = ${roomId} AND status = 'active'
    RETURNING id
  `)

  if (cas.length === 0) {
    // Either room doesn't exist / not active, or already finished. Check if battles already recorded.
    const existing = await queryRows<{ id: string }>(sql`
      SELECT id FROM battle_rooms WHERE id = ${roomId}
    `)
    if (existing.length === 0) return { ok: false, alreadyFinalized: false }
    const recorded = await queryRows<{ count: number }>(sql`
      SELECT COUNT(*)::int AS count FROM battles WHERE sync_room_id = ${roomId}
    `)
    if ((recorded[0]?.count ?? 0) >= 2) return { ok: true, alreadyFinalized: true }
    // finished but not fully recorded -> fall through to apply idempotent batch
  }

  const queries = [] as ReturnType<typeof sql>[]

  for (const result of [r0, r1]) {
    queries.push(battleInsert(sql, roomId, result))
    queries.push(contactInsert(sql, result.playerId, result.opponentId, result.contactOrigin))
    queries.push(metricsInsert(sql, result.playerId, result))

    for (const credit of result.expertiseCredits) {
      const amount = Math.max(0, Math.trunc(credit.amount))
      if (amount <= 0) continue
      queries.push(historyInsert(sql, result.playerId, 'question_correct', amount, credit.archetype, 0))
    }
    const battleAction = actionForOutcome(result.outcome)
    // battle_win/loss/draw no da expertise; el arquetipo en historial es null (igual que addReward).
    queries.push(historyInsert(sql, result.playerId, battleAction, 0, null, Math.max(0, Math.trunc(result.auraReward))))
  }

  await sql.transaction(queries)
  return { ok: true, alreadyFinalized: cas.length === 0 }
}

export async function cancelRoomInDb(roomId: string, status: 'cancelled' | 'expired' | 'declined'): Promise<void> {
  const sql = db()
  await sql`
    UPDATE battle_rooms
    SET status = ${status}, last_activity_at = now(), finished_at = now()
    WHERE id = ${roomId} AND status IN ('pending', 'active')
  `
}

export async function markRoomActive(roomId: string): Promise<boolean> {
  const rows = await queryRows<{ id: string }>(db()`
    UPDATE battle_rooms
    SET status = 'active', started_at = now(), last_activity_at = now()
    WHERE id = ${roomId} AND status = 'pending'
    RETURNING id
  `)
  return rows.length > 0
}

