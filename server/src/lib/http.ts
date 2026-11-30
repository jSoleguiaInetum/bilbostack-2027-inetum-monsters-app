import type { Context } from 'hono'
import { badRequest } from '../errors.ts'

export async function readJson(c: Context): Promise<unknown> {
  try {
    return await c.req.json()
  } catch {
    return null
  }
}

export function asRecord(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw badRequest('Cuerpo de la petición inválido')
  }
  return body as Record<string, unknown>
}

export function requireString(
  value: unknown,
  field: string,
  options: { min?: number; max?: number } = {},
): string {
  if (typeof value !== 'string') throw badRequest(`${field} es obligatorio`)
  const trimmed = value.trim()
  const min = options.min ?? 1
  if (trimmed.length < min) throw badRequest(`${field} es demasiado corto`)
  if (options.max !== undefined && trimmed.length > options.max) {
    throw badRequest(`${field} es demasiado largo`)
  }
  return trimmed
}

export function optionalString(
  value: unknown,
  field: string,
  options: { min?: number; max?: number } = {},
): string | undefined {
  if (value === undefined || value === null || value === '') return undefined
  return requireString(value, field, options)
}

export function requireBoolean(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') throw badRequest(`${field} debe ser booleano`)
  return value
}

export function requireInteger(
  value: unknown,
  field: string,
  options: { min?: number; max?: number } = {},
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw badRequest(`${field} debe ser numérico`)
  }
  const rounded = Math.floor(value)
  if (options.min !== undefined && rounded < options.min) {
    throw badRequest(`${field} es demasiado bajo`)
  }
  if (options.max !== undefined && rounded > options.max) {
    throw badRequest(`${field} es demasiado alto`)
  }
  return rounded
}

export function requireArray(value: unknown, field: string): unknown[] {
  if (!Array.isArray(value)) throw badRequest(`${field} debe ser una lista`)
  return value
}

export function requireOneOf<T extends string>(
  value: unknown,
  field: string,
  allowed: readonly T[],
): T {
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw badRequest(`${field} inválido`)
  }
  return value as T
}

export function isoOrNow(value: unknown): string {
  if (typeof value === 'string') {
    const date = new Date(value)
    if (!Number.isNaN(date.getTime())) return date.toISOString()
  }
  return new Date().toISOString()
}

export function compareLimit(value: string | undefined, fallback: number): number {
  if (!value) return fallback
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.max(0, Math.floor(parsed))
}
