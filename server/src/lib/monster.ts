/**
 * Generación determinista de la criatura en servidor: duplica la lógica de
 * `App/src/monster/generator.ts` y `App/src/lib/{constants,evolution}.ts`
 * para que el OG de cada usuario componga el mismo monstruo que el frontend
 * (mismo email → mismas capas). Cualquier cambio en el frontend debe
 * reflejarse aquí.
 */

export interface MonsterRarity {
  name: string
  color: string
  bgColor: string
}

export interface MonsterParams {
  bodyShape: number
  eyesType: number
  mouthType: number
  accessory: number
  pattern: number
  auraEffect: number
  rarity: MonsterRarity
  /** Nombre propio determinista, p. ej. `ByteDrake`. */
  monsterName: string
  /** Especie base determinista, p. ej. `Dragón Digital`. */
  species: string
  /** Epíteto determinista, p. ej. `de R'lyeh`. */
  epithet: string
  /** Especie compuesta (`species` + `epithet`). */
  fullSpecies: string
}

export interface MonsterAssetPaths {
  aura: string
  body: string
  pattern: string
  eyes: string
  mouth: string
  accessory: string
  badge: string
}

export const RARITIES = [
  { name: 'Inusual', threshold: 0.60, color: '#8BB9FE', bgColor: '#232D4B' },
  { name: 'Singular', threshold: 0.82, color: '#D76CFF', bgColor: '#2B1840' },
  { name: 'Único', threshold: 0.93, color: '#4DBF61', bgColor: '#1a3a1a' },
  { name: 'Épico', threshold: 0.98, color: '#F5F340', bgColor: '#3a2800' },
  { name: 'Legendario', threshold: 1.00, color: '#E20074', bgColor: '#3a0020' },
] as const

export const ASSET_COUNTS = {
  bodies: 16,
  eyes: 16,
  mouths: 16,
  accessories: 16,
  patterns: 16,
  auras: 16,
} as const

export const ARCHETYPE_NAMES: Record<string, string> = {
  developer: 'Developer',
  ux: 'UX / Design',
  devops: 'DevOps / Platform',
  qa: 'QA',
  product: 'Product',
  management: 'Management',
  ia: 'IA Engineer',
  multiclass: 'Multiclass',
}

export const EVOLUTION_THRESHOLDS = [
  { stage: 0, totalRequired: 0, label: 'Base' },
  { stage: 1, totalRequired: 20, label: 'Evolución I' },
  { stage: 2, totalRequired: 60, label: 'Evolución II' },
  { stage: 3, totalRequired: 120, label: 'Evolución III' },
] as const

/** Duplican `App/src/lib/constants.ts` (identidad textual del monstruo). */
export const MONSTER_PREFIXES = [
  'Byte', 'Octo', 'Pixel', 'Cyber', 'Nano', 'Cloud', 'Data', 'Hyper',
  'Logic', 'Quantum', 'Bit', 'Core', 'Net', 'Proto', 'Hexa', 'Astro',
] as const

export const MONSTER_SUFFIXES = [
  'Drake', 'Code', 'Wolf', 'Fox', 'Wyrm', 'Golem', 'Kraken', 'Bot',
  'Rex', 'Sprite', 'Lynx', 'Hydra', 'Phantom', 'Claw', 'Spark', 'Toad',
] as const

export const MONSTER_SPECIES = [
  'Dragón Digital', 'Cefalópodo Cuántico', 'Lobo Binario', 'Zorro Cibernético',
  'Golem de Datos', 'Kraken del Kernel', 'Rex Recursivo', 'Sprite de Píxeles',
  'Lince de Redes', 'Hidra Hex', 'Fantasma de la Nube', 'Garra de Código',
  'Chispa de Silicio', 'Sapo de Terminal', 'Wyrm de Algoritmos', 'Titán de RAM',
] as const

export const MONSTER_EPITHETS = [
  'con mal genio', 'con buen fondo', 'venerable', 'munchkin',
  'del infierno', 'de peluche', 'de carreras', 'de alquiler',
  'de élite', 'de sangre azul', 'del Jurásico', 'estrella de Bollywood',
  'del espacio exterior', 'de las profundidades', 'de los mitos',
  "de R'lyeh", 'de los siete mares', 'del mar Caribe',
  'de la alta sociedad', 'de ultratumba', 'de leyenda', 'de verdad',
] as const

function hexToInt(hex: string, start: number, length: number): number {
  return parseInt(hex.substring(start, start + length), 16)
}

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

function getRarity(hash: string): MonsterRarity {
  const score = hexToInt(hash, 24, 4) / 0xFFFF
  for (const rarity of RARITIES) {
    if (score <= rarity.threshold) {
      return { name: rarity.name, color: rarity.color, bgColor: rarity.bgColor }
    }
  }
  return { name: RARITIES[4].name, color: RARITIES[4].color, bgColor: RARITIES[4].bgColor }
}

export function extractParams(hash: string): MonsterParams {
  const prefix = MONSTER_PREFIXES[hexToInt(hash, 28, 4) % MONSTER_PREFIXES.length]
  const suffix = MONSTER_SUFFIXES[hexToInt(hash, 32, 4) % MONSTER_SUFFIXES.length]
  const species = MONSTER_SPECIES[hexToInt(hash, 36, 4) % MONSTER_SPECIES.length]
  const epithet = MONSTER_EPITHETS[hexToInt(hash, 40, 8) % MONSTER_EPITHETS.length]

  return {
    bodyShape: (hexToInt(hash, 0, 4) % ASSET_COUNTS.bodies) + 1,
    eyesType: (hexToInt(hash, 12, 2) % ASSET_COUNTS.eyes) + 1,
    mouthType: (hexToInt(hash, 14, 2) % ASSET_COUNTS.mouths) + 1,
    accessory: (hexToInt(hash, 16, 2) % ASSET_COUNTS.accessories) + 1,
    pattern: (hexToInt(hash, 18, 2) % ASSET_COUNTS.patterns) + 1,
    auraEffect: (hexToInt(hash, 20, 2) % ASSET_COUNTS.auras) + 1,
    rarity: getRarity(hash),
    monsterName: `${prefix}${suffix}`,
    species,
    epithet,
    fullSpecies: `${species} ${epithet}`,
  }
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function generateMonsterParams(email: string): Promise<MonsterParams> {
  return extractParams(await sha256Hex(email.trim().toLowerCase()))
}

export function getAssetPaths(
  params: MonsterParams,
  archetype: string,
  evolution: number,
): MonsterAssetPaths {
  const bodyNum = pad(params.bodyShape)
  const evoSuffix = evolution > 0 ? `-evo-${evolution}` : ''

  return {
    aura: `/monster-assets/aura-${pad(params.auraEffect)}.svg`,
    body: `/monster-assets/body-${bodyNum}${evoSuffix}.svg`,
    pattern: `/monster-assets/pattern-${pad(params.pattern)}.svg`,
    eyes: `/monster-assets/eyes-${pad(params.eyesType)}.svg`,
    mouth: `/monster-assets/mouth-${pad(params.mouthType)}.svg`,
    accessory: `/monster-assets/acc-${pad(params.accessory)}.svg`,
    badge: `/monster-assets/arch-${archetype}.svg`,
  }
}

export function getEvolutionStage(total: number): { stage: number; label: string } {
  let current: { stage: number; label: string } = EVOLUTION_THRESHOLDS[0]
  for (const threshold of EVOLUTION_THRESHOLDS) {
    if (total >= threshold.totalRequired) current = threshold
  }
  return { stage: current.stage, label: current.label }
}
