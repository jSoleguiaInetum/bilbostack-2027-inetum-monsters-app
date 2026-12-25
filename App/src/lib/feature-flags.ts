import { RANKING_META } from './rankings'

export type GeneralFeatureFlagKey = 'inventory' | 'missions' | 'syncBattles'

export type EventFeatureFlagKey =
  | 'resultsMonsters'
  | 'resultsRankingsExpertise'
  | 'resultsRankingsExpertiseDeveloper'
  | 'resultsRankingsExpertiseUx'
  | 'resultsRankingsExpertiseDevops'
  | 'resultsRankingsExpertiseQa'
  | 'resultsRankingsExpertiseProduct'
  | 'resultsRankingsExpertiseManagement'
  | 'resultsRankingsExpertiseIa'
  | 'resultsRankingsExpertiseMulticlass'
  | 'resultsRankingsWins'
  | 'resultsRankingsAura'
  | 'resultsQr'

export type FeatureFlagKey = GeneralFeatureFlagKey | EventFeatureFlagKey

export type FeatureFlagGroup = 'general' | 'event'

export interface FeatureFlagDefinition {
  key: FeatureFlagKey
  name: string
  description: string
  defaultValue: boolean
  group: FeatureFlagGroup
}

export const FEATURE_FLAG_DEFINITIONS: readonly FeatureFlagDefinition[] = [
  {
    key: 'inventory',
    name: 'Inventario',
    description: 'Permite a los participantes ver los objetos que han obtenido.',
    defaultValue: false,
    group: 'general',
  },
  {
    key: 'missions',
    name: 'Misiones',
    description: 'Activa las misiones base y sus recompensas automáticas.',
    defaultValue: false,
    group: 'general',
  },
  {
    key: 'syncBattles',
    name: 'Combates síncronos',
    description: 'Permite retar a un participante escaneado y disputar el combate en tiempo real (un combate por par y dirección). Si se apaga, vuelve el combate simulado.',
    defaultValue: false,
    group: 'general',
  },
  {
    key: 'resultsMonsters',
    name: 'Pantalla de evento · carrusel de monstruos',
    description: 'Muestra el carrusel de monstruos de los participantes en /dashboard-public-results.',
    defaultValue: true,
    group: 'event',
  },
  ...RANKING_META.map(meta => ({
    key: meta.flag as EventFeatureFlagKey,
    name: `Pantalla de evento · ranking ${meta.label}`,
    description: `Muestra el panel «${meta.label}» en /dashboard-public-results.`,
    defaultValue: true,
    group: 'event' as const,
  })),
  {
    key: 'resultsQr',
    name: 'Pantalla de evento · QR',
    description: 'Muestra el QR de acceso a la aplicación en /dashboard-public-results.',
    defaultValue: true,
    group: 'event',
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

export function featureFlagDefinitionsFor(group: FeatureFlagGroup): FeatureFlagDefinition[] {
  return FEATURE_FLAG_DEFINITIONS.filter(definition => definition.group === group)
}
