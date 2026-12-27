import { db, queryRows } from '../db.ts'
import { badRequest } from '../errors.ts'
import { emptyExpertiseByArchetype, isArchetype, type ActionType } from './metrics.ts'
import type { Archetype } from './validation.ts'
import type { FinalPlayerResult, RoomFinal, RoomPlayer, RoomQuestion } from './battle-room-machine.ts'
import { selectBattleQuestions } from './questions.ts'
import { initBattleRoomInDo, notifyChallenge, notifyResolved, notifyUser } from './sync-battles-runtime.ts'
import type { UserRow } from '../types.ts'
export { decideChallenge, type ChallengeDecision, type LiveRoomRow, type LiveRoomStatus } from './sync-battles-decision.ts'

const CHALLENGE_TTL_SECONDS = 90

export async function isSyncBattlesEnabled(): Promise<boolean> {
  const rows = await queryRows<{ enabled: boolean }>(db()`
    SELECT enabled FROM feature_flags WHERE key = 'syncBattles' LIMIT 1
  `)
  return rows[0]?.enabled === true
}

export interface RoomRow {
  id: string
  challenger_id: string
  opponent_id: string
  status: string
  created_at: Date | string
  expires_at: Date | string
  last_activity_at: Date | string
  started_at: Date | string | null
  finished_at: Date | string | null
  winner_id: string | null
}

export async function getRoomRow(roomId: string): Promise<RoomRow | null> {
  const rows = await queryRows<RoomRow>(db()`
    SELECT id, challenger_id, opponent_id, status, created_at, expires_at,
           last_activity_at, started_at, finished_at, winner_id
    FROM battle_rooms WHERE id = ${roomId} LIMIT 1
  `)
  return rows[0] ?? null
}

export async function createPendingRoom(
  challengerId: string,
  opponentId: string,
): Promise<RoomRow> {
  const rows = await queryRows<RoomRow>(db()`
    INSERT INTO battle_rooms (id, challenger_id, opponent_id, status, expires_at)
    VALUES (${crypto.randomUUID()}, ${challengerId}, ${opponentId}, 'pending',
            now() + (${CHALLENGE_TTL_SECONDS} * interval '1 second'))
    RETURNING id, challenger_id, opponent_id, status, created_at, expires_at,
              last_activity_at, started_at, finished_at, winner_id
  `)
  return rows[0]
}

/**
 * CAS atómico `pending → active` que además garantiza que el aceptador no esté
 * ya en otra sala activa (sin ventana entre SELECT y UPDATE).
 */
export async function acceptRoomAtomically(roomId: string, userId: string): Promise<boolean> {
  const rows = await queryRows<{ id: string }>(db()`
    UPDATE battle_rooms
    SET status = 'active', started_at = now(), last_activity_at = now()
    WHERE id = ${roomId} AND status = 'pending'
      AND NOT EXISTS (
        SELECT 1 FROM battle_rooms
        WHERE status = 'active' AND (challenger_id = ${userId} OR opponent_id = ${userId})
      )
    RETURNING id
  `)
  return rows.length > 0
}

/** Expira los retos pendientes entrantes de un usuario y devuelve los retadores. */
export async function expireIncomingPendingRooms(
  userId: string,
  exceptRoomId: string = '',
): Promise<string[]> {
  const rows = await queryRows<{ id: string; challenger_id: string }>(db()`
    UPDATE battle_rooms
    SET status = 'expired', last_activity_at = now(), finished_at = now()
    WHERE opponent_id = ${userId} AND status = 'pending' AND id <> ${exceptRoomId}
    RETURNING id, challenger_id
  `)
  return rows.map((row) => row.challenger_id)
}

/** Expira todos los retos pendientes de un usuario (enviados o recibidos). */
export async function expirePendingRoomsForUser(
  userId: string,
  exceptRoomId: string = '',
): Promise<Array<{ roomId: string; challengerId: string; opponentId: string }>> {
  const rows = await queryRows<{ id: string; challenger_id: string; opponent_id: string }>(db()`
    UPDATE battle_rooms
    SET status = 'expired', last_activity_at = now(), finished_at = now()
    WHERE status = 'pending' AND (challenger_id = ${userId} OR opponent_id = ${userId})
      AND id <> ${exceptRoomId}
    RETURNING id, challenger_id, opponent_id
  `)
  return rows.map((row) => ({
    roomId: row.id,
    challengerId: row.challenger_id,
    opponentId: row.opponent_id,
  }))
}

export interface InboxChallengeRow {
  room_id: string
  challenger_id: string
  challenger_name: string
  challenger_archetype: string
  expires_at: Date | string
}

export async function listInboxChallenges(userId: string): Promise<InboxChallengeRow[]> {
  return await queryRows<InboxChallengeRow>(db()`
    SELECT r.id AS room_id, u.id AS challenger_id, u.name AS challenger_name,
           u.archetype AS challenger_archetype, r.expires_at
    FROM battle_rooms r
    JOIN users u ON u.id = r.challenger_id
    WHERE r.opponent_id = ${userId} AND r.status = 'pending'
    ORDER BY r.created_at ASC
  `)
}

export async function getActiveRoomForUser(userId: string): Promise<RoomRow | null> {
  const rows = await queryRows<RoomRow>(db()`
    SELECT id, challenger_id, opponent_id, status, created_at, expires_at,
           last_activity_at, started_at, finished_at, winner_id
    FROM battle_rooms
    WHERE status = 'active' AND (challenger_id = ${userId} OR opponent_id = ${userId})
    LIMIT 1
  `)
  return rows[0] ?? null
}

/**
 * Sala a la que un participante puede conectarse por WS. Incluye `finished` y
 * `cancelled` para que re-entrar (o recargar) muestre el resultado/estado final
 * en vez de un error de conexión. Las salas `pending` no tienen blob en el DO.
 */
export async function getRoomForParticipant(roomId: string, userId: string): Promise<RoomRow | null> {
  const rows = await queryRows<RoomRow>(db()`
    SELECT id, challenger_id, opponent_id, status, created_at, expires_at,
           last_activity_at, started_at, finished_at, winner_id
    FROM battle_rooms
    WHERE id = ${roomId}
      AND (challenger_id = ${userId} OR opponent_id = ${userId})
      AND status IN ('active', 'finished', 'cancelled')
    LIMIT 1
  `)
  return rows[0] ?? null
}

/**
 * Activa una sala: selecciona las preguntas P1 por jugador, inicializa el DO
 * y avisa a los participantes por sus buzones.
 */
export async function activateRoom(
  roomId: string,
  options: { notifyBoth?: boolean } = {},
): Promise<void> {
  const rows = await queryRows<{
    room_id: string
    challenger_id: string
    challenger_name: string
    challenger_archetype: string
    opponent_id: string
    opponent_name: string
    opponent_archetype: string
  }>(db()`
    SELECT r.id AS room_id,
           u1.id AS challenger_id, u1.name AS challenger_name, u1.archetype AS challenger_archetype,
           u2.id AS opponent_id, u2.name AS opponent_name, u2.archetype AS opponent_archetype
    FROM battle_rooms r
    JOIN users u1 ON u1.id = r.challenger_id
    JOIN users u2 ON u2.id = r.opponent_id
    WHERE r.id = ${roomId} LIMIT 1
  `)
  const row = rows[0]
  if (!row) throw badRequest('Sala de combate no encontrada')
  if (!isArchetype(row.challenger_archetype) || !isArchetype(row.opponent_archetype)) {
    throw badRequest('Arquetipo de participante inválido')
  }

  const challenger: RoomPlayer = {
    id: row.challenger_id,
    name: row.challenger_name,
    archetype: row.challenger_archetype,
  }
  const opponent: RoomPlayer = {
    id: row.opponent_id,
    name: row.opponent_name,
    archetype: row.opponent_archetype,
  }
  const selected = selectBattleQuestions(challenger.archetype, opponent.archetype, [])
  const questions: [RoomQuestion[], RoomQuestion[]] = [
    selected.playerQuestions,
    selected.opponentQuestions,
  ]

  await initBattleRoomInDo(roomId, [challenger, opponent], questions)

  await notifyUser(challenger.id, { type: 'room_started', roomId })
  await notifyResolved(opponent.id, roomId, 'accepted')
  if (options.notifyBoth) {
    await notifyUser(opponent.id, { type: 'room_started', roomId })
    await notifyResolved(challenger.id, roomId, 'accepted')
  }
}

export async function getUserById(userId: string): Promise<UserRow | null> {
  const rows = await queryRows<UserRow>(db()`
    SELECT id, email, name, archetype, role, created_at FROM users WHERE id = ${userId} LIMIT 1
  `)
  return rows[0] ?? null
}

export function isoDate(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

export { notifyChallenge, notifyResolved, notifyUser }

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

