import { db } from '../db.ts'
import { notFound } from '../errors.ts'
import { asRecord, requireBoolean, requireInteger, requireOneOf, requireString } from './http.ts'

export const OBJECT_RARITIES = [
  'Inusual',
  'Singular',
  'Único',
  'Épico',
  'Legendario',
] as const

export const BENEFIT_TYPES = [
  'ExpertiseBoost',
  'AuraTechBoost',
  'Cosmetic',
  'Title',
  'Special',
] as const

export const OBJECT_SOURCES = ['achievement', 'qr', 'battle', 'mission'] as const

export type ObjectRarity = (typeof OBJECT_RARITIES)[number]
export type BenefitType = (typeof BENEFIT_TYPES)[number]
export type ObjectSource = (typeof OBJECT_SOURCES)[number]

export interface GameObject {
  id: string
  name: string
  description: string
  rarity: ObjectRarity
  benefit: string
  benefitType: BenefitType
  benefitValue: number
  iconUrl: string
  origin: string
  isActive: boolean
}

export interface ObjectDefinitionInput {
  name: string
  description: string
  rarity: ObjectRarity
  benefit: string
  benefitType: BenefitType
  benefitValue: number
  iconUrl: string
  origin: string
  isActive: boolean
}

export interface UserObject {
  objectId: string
  obtainedAt: string
  source: ObjectSource
}

interface ObjectRow {
  id: string
  name: string
  description: string
  rarity: string
  benefit: string
  benefit_type: string
  benefit_value: number
  icon_url: string
  origin: string
  is_active: boolean
}

interface OwnedRow {
  object_id: string
  obtained_at: Date | string
  source: string
}

export function toGameObject(row: ObjectRow): GameObject {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    rarity: row.rarity as ObjectRarity,
    benefit: row.benefit,
    benefitType: row.benefit_type as BenefitType,
    benefitValue: row.benefit_value,
    iconUrl: row.icon_url,
    origin: row.origin,
    isActive: row.is_active,
  }
}

/** DTO snake_case que espera App/src/data/api/dto.ts. */
export function toGameObjectDto(row: ObjectRow): Record<string, unknown> {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    rarity: row.rarity,
    benefit: row.benefit,
    benefit_type: row.benefit_type,
    benefit_value: row.benefit_value,
    icon_url: row.icon_url,
    origin: row.origin,
    is_active: row.is_active,
  }
}

export function parseObjectInput(body: unknown): ObjectDefinitionInput {
  const input = asRecord(body)
  return {
    name: requireString(input.name, 'name', { max: 100 }),
    description: requireString(input.description, 'description', { min: 0, max: 500 }),
    rarity: requireOneOf(input.rarity, 'Rareza', OBJECT_RARITIES),
    benefit: requireString(input.benefit, 'benefit', { min: 0, max: 200 }),
    benefitType: requireOneOf(input.benefit_type, 'Tipo de beneficio', BENEFIT_TYPES),
    benefitValue: requireInteger(input.benefit_value, 'benefit_value', { min: 0 }),
    iconUrl: requireString(input.icon_url, 'icon_url', { max: 500 }),
    origin: requireString(input.origin, 'origin', { min: 0, max: 200 }),
    isActive: requireBoolean(input.is_active, 'is_active'),
  }
}

export async function listDefinitions(includeInactive = false): Promise<GameObject[]> {
  const sql = db()
  const rows = await sql`
    SELECT id, name, description, rarity, benefit, benefit_type, benefit_value,
           icon_url, origin, is_active
    FROM object_definitions
    WHERE ${includeInactive}::boolean = true OR is_active = true
    ORDER BY id ASC
  ` as ObjectRow[]

  return rows.map(toGameObject)
}

export async function listDefinitionRows(
  includeInactive = false,
): Promise<Record<string, unknown>[]> {
  const sql = db()
  const rows = await sql`
    SELECT id, name, description, rarity, benefit, benefit_type, benefit_value,
           icon_url, origin, is_active
    FROM object_definitions
    WHERE ${includeInactive}::boolean = true OR is_active = true
    ORDER BY id ASC
  ` as ObjectRow[]

  return rows.map(toGameObjectDto)
}

export async function createDefinition(
  input: ObjectDefinitionInput,
): Promise<Record<string, unknown>> {
  const sql = db()
  const id = `object-${crypto.randomUUID()}`

  const rows = await sql`
    INSERT INTO object_definitions (
      id, name, description, rarity, benefit, benefit_type, benefit_value,
      icon_url, origin, is_active
    )
    VALUES (
      ${id}, ${input.name}, ${input.description}, ${input.rarity}, ${input.benefit},
      ${input.benefitType}, ${input.benefitValue}, ${input.iconUrl}, ${input.origin},
      ${input.isActive}
    )
    RETURNING id, name, description, rarity, benefit, benefit_type, benefit_value,
              icon_url, origin, is_active
  ` as ObjectRow[]

  return toGameObjectDto(rows[0])
}

export async function updateDefinition(
  id: string,
  input: ObjectDefinitionInput,
): Promise<Record<string, unknown>> {
  const sql = db()
  const rows = await sql`
    UPDATE object_definitions
    SET name = ${input.name},
        description = ${input.description},
        rarity = ${input.rarity},
        benefit = ${input.benefit},
        benefit_type = ${input.benefitType},
        benefit_value = ${input.benefitValue},
        icon_url = ${input.iconUrl},
        origin = ${input.origin},
        is_active = ${input.isActive},
        updated_at = now()
    WHERE id = ${id}
    RETURNING id, name, description, rarity, benefit, benefit_type, benefit_value,
              icon_url, origin, is_active
  ` as ObjectRow[]

  const row = rows[0]
  if (!row) throw notFound('Objeto no encontrado')
  return toGameObjectDto(row)
}

export async function deleteDefinition(id: string): Promise<void> {
  const sql = db()
  const rows = await sql`
    DELETE FROM object_definitions WHERE id = ${id} RETURNING id
  ` as { id: string }[]

  if (rows.length === 0) throw notFound('Objeto no encontrado')
}

export async function listOwned(userId: string): Promise<UserObject[]> {
  const sql = db()
  const rows = await sql`
    SELECT object_id, obtained_at, source
    FROM user_inventory
    WHERE user_id = ${userId}
    ORDER BY obtained_at ASC, object_id ASC
  ` as OwnedRow[]

  return rows.map((row) => ({
    objectId: row.object_id,
    obtainedAt: row.obtained_at instanceof Date
      ? row.obtained_at.toISOString()
      : new Date(row.obtained_at).toISOString(),
    source: row.source as ObjectSource,
  }))
}

export async function addOwned(
  userId: string,
  objectId: string,
  source: ObjectSource,
): Promise<boolean> {
  const sql = db()
  const object = await sql`SELECT 1 FROM object_definitions WHERE id = ${objectId}` as unknown[]
  if (object.length === 0) throw notFound('Objeto no encontrado')

  const rows = await sql`
    INSERT INTO user_inventory (user_id, object_id, source)
    VALUES (${userId}, ${objectId}, ${source})
    ON CONFLICT (user_id, object_id) DO NOTHING
    RETURNING object_id
  ` as { object_id: string }[]

  return rows.length > 0
}
