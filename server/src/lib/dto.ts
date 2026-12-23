import type { UserRow } from '../types.ts'

export interface UserDto {
  id: string
  email: string
  name: string
  archetype: string
  role: string
  createdAt: string
  level?: number
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

export function toUserDto(row: UserRow): UserDto {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    archetype: row.archetype,
    role: row.role,
    createdAt: toIsoString(row.created_at),
  }
}
