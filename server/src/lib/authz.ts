import type { Context } from 'hono'
import { notFound, unauthorized } from '../errors.ts'
import type { UserRow } from '../types.ts'
import { requireUser } from './session.ts'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value)
}

export function assertUuid(value: string, message = 'Recurso no encontrado'): string {
  if (!UUID_PATTERN.test(value)) throw notFound(message)
  return value
}

export async function requireSelfOrAdmin(c: Context, userId: string): Promise<UserRow> {
  assertUuid(userId, 'Usuario no encontrado')
  const user = await requireUser(c)
  if (user.id !== userId && user.role !== 'admin') {
    throw unauthorized('No puedes acceder a los datos de otro usuario')
  }
  return user
}

export async function requireAdmin(c: Context): Promise<UserRow> {
  const user = await requireUser(c)
  if (user.role !== 'admin') {
    throw unauthorized('Se requiere rol de administrador')
  }
  return user
}
