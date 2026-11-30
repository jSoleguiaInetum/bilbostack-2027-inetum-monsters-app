import { badRequest } from '../errors.ts'

export const ARCHETYPES = [
  'developer',
  'ux',
  'devops',
  'qa',
  'product',
  'management',
  'ia',
  'multiclass',
] as const

export type Archetype = (typeof ARCHETYPES)[number]

export interface RegisterInput {
  email: string
  password: string
  name: string
  archetype: Archetype
}

export interface LoginInput {
  email: string
  password: string
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

function asRecord(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw badRequest('Cuerpo de la petición inválido')
  }
  return body as Record<string, unknown>
}

function requireEmail(value: unknown): string {
  if (typeof value !== 'string' || !EMAIL_PATTERN.test(value.trim())) {
    throw badRequest('Email inválido')
  }
  return normalizeEmail(value)
}

export function validateRegister(body: unknown): RegisterInput {
  const input = asRecord(body)

  const email = requireEmail(input.email)

  if (typeof input.password !== 'string' || input.password.length < 6) {
    throw badRequest('La contraseña debe tener al menos 6 caracteres')
  }

  if (typeof input.name !== 'string' || input.name.trim().length < 2) {
    throw badRequest('El nombre debe tener al menos 2 caracteres')
  }

  const name = input.name.trim()
  if (name.length > 100) {
    throw badRequest('El nombre no puede superar 100 caracteres')
  }

  if (
    typeof input.archetype !== 'string' ||
    !ARCHETYPES.includes(input.archetype as Archetype)
  ) {
    throw badRequest('Arquetipo inválido')
  }

  return {
    email,
    password: input.password,
    name,
    archetype: input.archetype as Archetype,
  }
}

export function validateLogin(body: unknown): LoginInput {
  const input = asRecord(body)

  if (typeof input.password !== 'string' || input.password.length === 0) {
    throw badRequest('La contraseña es obligatoria')
  }

  return {
    email: requireEmail(input.email),
    password: input.password,
  }
}
