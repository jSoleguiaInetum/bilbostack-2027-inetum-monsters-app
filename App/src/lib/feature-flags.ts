export type FeatureFlagKey = 'inventory' | 'missions' | 'resultsMonsters' | 'resultsRankings' | 'resultsQr'

export interface FeatureFlagDefinition {
  key: FeatureFlagKey
  name: string
  description: string
  defaultValue: boolean
}

export const FEATURE_FLAG_DEFINITIONS: readonly FeatureFlagDefinition[] = [
  {
    key: 'inventory',
    name: 'Inventario',
    description: 'Permite a los participantes ver los objetos que han obtenido.',
    defaultValue: false,
  },
  {
    key: 'missions',
    name: 'Misiones',
    description: 'Activa las misiones base y sus recompensas automáticas.',
    defaultValue: false,
  },
  {
    key: 'resultsMonsters',
    name: 'Pantalla de evento · carrusel',
    description: 'Muestra el carrusel de monstruos de los participantes en /dashboard-public-results.',
    defaultValue: true,
  },
  {
    key: 'resultsRankings',
    name: 'Pantalla de evento · rankings',
    description: 'Muestra los rankings en /dashboard-public-results.',
    defaultValue: true,
  },
  {
    key: 'resultsQr',
    name: 'Pantalla de evento · QR',
    description: 'Reserva el hueco del QR publicable en /dashboard-public-results.',
    defaultValue: true,
  },
]

export type FeatureFlagValues = Record<FeatureFlagKey, boolean>

export function defaultFeatureFlags(): FeatureFlagValues {
  const flags = {} as FeatureFlagValues
  for (const definition of FEATURE_FLAG_DEFINITIONS) {
    flags[definition.key] = definition.defaultValue
  }
  return flags
}

export function resolveFeatureFlags(
  overrides: Partial<Record<string, unknown>> | null | undefined,
): FeatureFlagValues {
  const flags = defaultFeatureFlags()
  if (!overrides) return flags

  for (const definition of FEATURE_FLAG_DEFINITIONS) {
    const value = overrides[definition.key]
    if (typeof value === 'boolean') flags[definition.key] = value
  }

  return flags
}
