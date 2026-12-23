/**
 * Nivel del participante (decisión 2026-12-23):
 * `1 + floor((expertise + 2·victorias + 3·logros) / 10)`.
 * Es un valor derivado: no se persiste en BD ni en localStorage.
 */
export const LEVEL_WEIGHTS = {
  expertise: 1,
  wins: 2,
  achievements: 3,
} as const

export const LEVEL_DIVISOR = 10

export interface LevelInput {
  expertise: number
  wins: number
  achievements: number
}

function nonNegativeInt(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0
}

export function computeLevel(input: LevelInput): number {
  const points = nonNegativeInt(input.expertise) * LEVEL_WEIGHTS.expertise
    + nonNegativeInt(input.wins) * LEVEL_WEIGHTS.wins
    + nonNegativeInt(input.achievements) * LEVEL_WEIGHTS.achievements
  return 1 + Math.floor(points / LEVEL_DIVISOR)
}
