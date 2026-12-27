import { Hono } from 'hono'
import { AppError, badRequest, notFound } from '../errors.ts'
import { assertUuid, isUuid } from '../lib/authz.ts'
import { asRecord, readJson, requireString } from '../lib/http.ts'
import { requireUser } from '../lib/session.ts'
import { verifyInternalRoomSignature } from '../lib/internal-hmac.ts'
import { env } from '../env.ts'
import {
  activateRoom,
  acceptRoomAtomically,
  cancelRoomInDb,
  createPendingRoom,
  decideChallenge,
  expireIncomingPendingRooms,
  expirePendingRoomsForUser,
  expireStaleRooms,
  finalizeRoom,
  getLiveRoomBetweenPair,
  getRoomRow,
  getUserById,
  hasLiveRoom,
  hasLiveRoomAsChallenger,
  hasLiveRoomAsOpponent,
  isSyncBattlesEnabled,
  markRoomActive,
  isoDate,
  notifyChallenge,
  notifyResolved,
  pairAlreadyFought,
} from '../lib/sync-battles.ts'
import { getRoomStub } from '../lib/sync-battles-runtime.ts'
import type { RoomFinal } from '../lib/battle-room-machine.ts'

function apiError(status: 404 | 409 | 410, code: string, message: string): AppError {
  return new AppError(status, message, code)
}

async function assertEnabled(): Promise<void> {
  if (!await isSyncBattlesEnabled()) {
    throw notFound('Combate síncrono no disponible')
  }
}

export const syncBattlesRoutes = new Hono()

syncBattlesRoutes.post('/challenges', async (c) => {
  const user = await requireUser(c)
  await assertEnabled()

  const body = asRecord(await readJson(c))
  const opponentId = assertUuid(requireString(body.opponentId, 'opponentId'), 'Oponente inválido')
  if (opponentId === user.id) throw apiError(409, 'VALIDATION', 'No puedes retarte a ti mismo')

  const opponent = await getUserById(opponentId)
  if (!opponent) throw notFound('Oponente no encontrado')

  await expireStaleRooms()

  const [existingRoom, opponentLive, myChallengerRoom, myOpponentRoom, fought] = await Promise.all([
    getLiveRoomBetweenPair(user.id, opponentId),
    hasLiveRoom(opponentId),
    hasLiveRoomAsChallenger(user.id),
    hasLiveRoomAsOpponent(user.id),
    pairAlreadyFought(user.id, opponentId),
  ])

  const decision = decideChallenge({
    challengerId: user.id,
    opponentId,
    pairAlreadyFought: fought,
    existingRoomBetweenPair: existingRoom,
    opponentHasLiveRoom: opponentLive,
    challengerHasLiveRoomAsChallenger: myChallengerRoom !== null,
    challengerHasLiveRoomAsOpponent: myOpponentRoom !== null,
  })

  if (decision.kind === 'return-existing') {
    return c.json({ roomId: decision.roomId, status: decision.status })
  }

  if (decision.kind === 'merge') {
    const activatedInDb = await markRoomActive(decision.roomId)
    if (!activatedInDb) throw apiError(409, 'ROOM_EXPIRED', 'El reto ya no está disponible')
    try {
      await activateRoom(decision.roomId, { notifyBoth: true })
    } catch (error) {
      await cancelRoomInDb(decision.roomId, 'cancelled')
      throw error
    }
    return c.json({ roomId: decision.roomId, status: 'active' })
  }

  if (decision.kind === 'busy') {
    if (decision.who === 'self') {
      throw apiError(409, 'YOU_ARE_BUSY', 'Resuelve tu reto o combate pendiente')
    }
    throw apiError(409, 'OPPONENT_BUSY', `No es posible retar a ${opponent.name}`)
  }

  if (decision.kind === 'already-fought') {
    throw apiError(409, 'ALREADY_FOUGHT', 'Ya has combatido con este oponente')
  }

  // El retador solo puede tener un reto pendiente propio como retador: cancelar el anterior.
  if (myChallengerRoom) {
    await cancelRoomInDb(myChallengerRoom.id, 'cancelled')
    await notifyResolved(myChallengerRoom.opponent_id, myChallengerRoom.id, 'cancelled')
  }

  let room
  try {
    room = await createPendingRoom(user.id, opponentId)
  } catch (error) {
    const code = (error as { code?: string })?.code
    if (code === '23505') {
      throw apiError(409, 'OPPONENT_BUSY', `No es posible retar a ${opponent.name}`)
    }
    throw error
  }

  const expiresAt = isoDate(room.expires_at)
  await notifyChallenge(opponentId, {
    roomId: room.id,
    from: { id: user.id, name: user.name, archetype: user.archetype },
    expiresAt,
  })

  return c.json({ roomId: room.id, status: 'pending', expiresAt }, 201)
})

syncBattlesRoutes.get('/challenges/:roomId', async (c) => {
  const user = await requireUser(c)
  await assertEnabled()
  const roomId = assertUuid(c.req.param('roomId'), 'Sala no encontrada')
  const room = await getRoomRow(roomId)
  if (!room || (room.challenger_id !== user.id && room.opponent_id !== user.id && user.role !== 'admin')) {
    throw notFound('Sala no encontrada')
  }
  return c.json({
    roomId: room.id,
    status: room.status,
    challengerId: room.challenger_id,
    opponentId: room.opponent_id,
    expiresAt: isoDate(room.expires_at),
  })
})

syncBattlesRoutes.post('/challenges/:roomId/accept', async (c) => {
  const user = await requireUser(c)
  await assertEnabled()
  const roomId = assertUuid(c.req.param('roomId'), 'Sala no encontrada')
  await expireStaleRooms()

  const room = await getRoomRow(roomId)
  if (!room) throw notFound('Sala no encontrada')
  if (room.opponent_id !== user.id) {
    throw apiError(409, 'NOT_YOUR_CHALLENGE', 'Este reto no es para ti')
  }
  if (room.status === 'active') return c.json({ roomId })
  if (room.status !== 'pending') throw apiError(410, 'ROOM_EXPIRED', 'El reto ya no está disponible')
  if (new Date(room.expires_at).getTime() < Date.now()) {
    await cancelRoomInDb(roomId, 'expired')
    await notifyResolved(room.challenger_id, roomId, 'expired')
    throw apiError(410, 'ROOM_EXPIRED', 'El reto ha expirado')
  }

  const accepted = await acceptRoomAtomically(roomId, user.id)
  if (!accepted) {
    // Otra sala activa del aceptador, o el reto cambió de estado en paralelo.
    const expiredRooms = await expirePendingRoomsForUser(user.id, roomId)
    for (const expired of expiredRooms) {
      if (expired.challengerId !== user.id) {
        await notifyResolved(expired.challengerId, expired.roomId, 'expired')
      }
      if (expired.opponentId !== user.id) {
        await notifyResolved(expired.opponentId, expired.roomId, 'expired')
      }
    }
    throw apiError(409, 'OPPONENT_BUSY', 'Ya tienes un combate o reto activo')
  }

  try {
    await activateRoom(roomId)
  } catch (error) {
    await cancelRoomInDb(roomId, 'cancelled')
    throw error
  }
  await expirePendingRoomsForUser(user.id, roomId)
  return c.json({ roomId })
})

syncBattlesRoutes.post('/challenges/:roomId/decline', async (c) => {
  const user = await requireUser(c)
  await assertEnabled()
  const roomId = assertUuid(c.req.param('roomId'), 'Sala no encontrada')
  const room = await getRoomRow(roomId)
  if (!room || room.opponent_id !== user.id || room.status !== 'pending') {
    throw notFound('Reto no encontrado')
  }
  await cancelRoomInDb(roomId, 'declined')
  await notifyResolved(room.challenger_id, roomId, 'declined')
  return c.body(null, 204)
})

syncBattlesRoutes.post('/challenges/:roomId/cancel', async (c) => {
  const user = await requireUser(c)
  await assertEnabled()
  const roomId = assertUuid(c.req.param('roomId'), 'Sala no encontrada')
  const room = await getRoomRow(roomId)
  if (!room || room.challenger_id !== user.id || room.status !== 'pending') {
    throw notFound('Reto no encontrado')
  }
  const expired = new Date(room.expires_at).getTime() < Date.now()
  await cancelRoomInDb(roomId, expired ? 'expired' : 'cancelled')
  await notifyResolved(room.opponent_id, roomId, expired ? 'expired' : 'cancelled')
  if (expired) throw apiError(410, 'ROOM_EXPIRED', 'El reto ha expirado')
  return c.body(null, 204)
})

syncBattlesRoutes.post('/rooms/:roomId/finalize', async (c) => {
  const user = await requireUser(c)
  await assertEnabled()
  const roomId = assertUuid(c.req.param('roomId'), 'Sala no encontrada')
  const room = await getRoomRow(roomId)
  if (!room || (room.challenger_id !== user.id && room.opponent_id !== user.id)) {
    throw notFound('Sala no encontrada')
  }
  const stub = getRoomStub(roomId)
  if (stub) {
    try {
      await stub.fetch('https://room/retry-finalize', { method: 'POST' })
    } catch (error) {
      console.error('No se pudo empujar la finalización de la sala', roomId, error)
    }
  }
  return c.body(null, 204)
})

/** Endpoints internos: solo el Durable Object (HMAC con QR_SECRET) puede escribir. */
export const syncBattlesInternalRoutes = new Hono()

async function assertInternalSignature(c: import('hono').Context, roomId: string): Promise<void> {
  const valid = await verifyInternalRoomSignature(
    c.req.header('x-bs-internal'),
    env.qrSecret,
    roomId,
  )
  if (!valid) throw new AppError(401, 'Firma interna inválida', 'UNAUTHORIZED')
}

syncBattlesInternalRoutes.post('/rooms/:roomId/finalize', async (c) => {
  const roomId = c.req.param('roomId')
  if (!isUuid(roomId)) throw notFound('Sala no encontrada')
  await assertInternalSignature(c, roomId)

  const body = asRecord(await readJson(c))
  const final = body.final as RoomFinal | undefined
  if (!final) throw badRequest('Final de combate obligatorio')
  const result = await finalizeRoom(roomId, final)
  // Avisar a ambos participantes la primera vez que la sala queda terminada:
  // el cliente usa el aviso para retirar el banner de "sala activa".
  if (result.ok && !result.alreadyFinalized) {
    const room = await getRoomRow(roomId)
    if (room) {
      await notifyResolved(room.challenger_id, roomId, 'finished')
      await notifyResolved(room.opponent_id, roomId, 'finished')
    }
  }
  return c.json(result)
})

syncBattlesInternalRoutes.post('/rooms/:roomId/cancel', async (c) => {
  const roomId = c.req.param('roomId')
  if (!isUuid(roomId)) throw notFound('Sala no encontrada')
  await assertInternalSignature(c, roomId)

  const room = await getRoomRow(roomId)
  await cancelRoomInDb(roomId, 'cancelled')
  // Solo avisar si la sala estaba viva: las cancelaciones de retos pending ya
  // notifican desde las rutas públicas.
  if (room && (room.status === 'pending' || room.status === 'active')) {
    await notifyResolved(room.challenger_id, roomId, 'cancelled')
    await notifyResolved(room.opponent_id, roomId, 'cancelled')
  }
  return c.body(null, 204)
})
