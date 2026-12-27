import { getPlatformBinding } from './platform-env.ts'
import type { RoomPlayer, RoomQuestion } from './battle-room-machine.ts'

export interface DurableObjectStubLike {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>
}

export interface DurableObjectIdLike {
  toString(): string
}

export interface DurableObjectNamespaceLike {
  idFromName(name: string): DurableObjectIdLike
  get(id: DurableObjectIdLike): DurableObjectStubLike
}

export interface ChallengeInfo {
  roomId: string
  from: { id: string; name: string; archetype: string }
  expiresAt: string
}

export function getInboxNamespace(): DurableObjectNamespaceLike | null {
  return getPlatformBinding<DurableObjectNamespaceLike>('USER_INBOX') ?? null
}

export function getInboxStub(userId: string): DurableObjectStubLike | null {
  const ns = getInboxNamespace()
  return ns ? ns.get(ns.idFromName(userId)) : null
}

export function getRoomNamespace(): DurableObjectNamespaceLike | null {
  return getPlatformBinding<DurableObjectNamespaceLike>('BATTLE_ROOMS') ?? null
}

export function getRoomStub(roomId: string): DurableObjectStubLike | null {
  const ns = getRoomNamespace()
  return ns ? ns.get(ns.idFromName(roomId)) : null
}

/** Entrega un evento del buzón a todos los sockets conectados del usuario. */
export async function notifyUser(userId: string, event: Record<string, unknown>): Promise<void> {
  const stub = getInboxStub(userId)
  if (!stub) return
  try {
    await stub.fetch('https://inbox/deliver', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(event),
    })
  } catch (error) {
    console.error('No se pudo entregar evento de buzón', userId, error)
  }
}

export async function notifyChallenge(userId: string, info: ChallengeInfo): Promise<void> {
  await notifyUser(userId, { type: 'challenge', ...info })
}

export async function notifyResolved(
  userId: string,
  roomId: string,
  reason: 'accepted' | 'declined' | 'cancelled' | 'expired' | 'finished',
): Promise<void> {
  await notifyUser(userId, { type: 'challenge_resolved', roomId, reason })
}

/** Inicializa (o reconfirma) el blob de la sala en el Durable Object. */
export async function initBattleRoomInDo(
  roomId: string,
  players: [RoomPlayer, RoomPlayer],
  questions: [RoomQuestion[], RoomQuestion[]],
): Promise<void> {
  const stub = getRoomStub(roomId)
  if (!stub) {
    throw new Error('Binding BATTLE_ROOMS no disponible')
  }
  const response = await stub.fetch('https://room/init', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ roomId, players, questions }),
  })
  if (!response.ok) {
    throw new Error(`No se pudo inicializar la sala ${roomId}: ${response.status}`)
  }
}
