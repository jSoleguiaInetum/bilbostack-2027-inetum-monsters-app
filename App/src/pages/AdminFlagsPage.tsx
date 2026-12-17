import { useState } from 'react'
import { useFeatureFlags } from '../lib/FeatureFlagsProvider'
import { FEATURE_FLAG_DEFINITIONS } from '../lib/feature-flags'
import type { FeatureFlagKey } from '../lib/feature-flags'

/**
 * Página de feature flags del panel: activa o desactiva funciones sin
 * desplegar. El estado vive en `FeatureFlagsProvider`, que lo persiste según
 * el modo de datos activo.
 */
export function AdminFlagsPage() {
  const {
    flags: featureFlagValues,
    loading: flagsLoading,
    error: flagsError,
    setFlag,
  } = useFeatureFlags()

  const [updatingFlag, setUpdatingFlag] = useState<FeatureFlagKey | null>(null)
  const [flagUpdateError, setFlagUpdateError] = useState<string | null>(null)

  async function toggleFlag(key: FeatureFlagKey, enabled: boolean) {
    setUpdatingFlag(key)
    setFlagUpdateError(null)

    try {
      await setFlag(key, enabled)
    } catch {
      setFlagUpdateError('No se pudo actualizar el feature flag. Inténtalo de nuevo.')
    } finally {
      setUpdatingFlag(null)
    }
  }

  return (
    <>
      <section aria-label="Feature flags" className="rounded-lg border border-primary bg-surface">
        <header className="border-b border-primary px-4 py-3">
          <h2 className="text-[11px] font-bold text-accent">🚩 Feature flags</h2>
          <p className="mt-1 text-[9px] text-gray-500">
            Funciones que se pueden activar sin desplegar. En el MVP inicial el inventario
            permanece deshabilitado.
          </p>
        </header>

        {(flagsError || flagUpdateError) && (
          <p className="border-b border-primary px-4 py-2 text-[9px] text-secondary">
            {flagUpdateError
              ?? 'No se pudieron cargar los feature flags. Se usan los valores por defecto.'}
          </p>
        )}

        <ul className="divide-y divide-primary">
          {FEATURE_FLAG_DEFINITIONS.map(definition => {
            const enabled = featureFlagValues[definition.key]
            const isUpdating = updatingFlag === definition.key

            return (
              <li
                key={definition.key}
                className="flex flex-col gap-3 px-4 py-3 md:flex-row md:items-center"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-bold text-white">{definition.name}</p>
                  <p className="text-[8px] text-gray-500">{definition.description}</p>
                </div>
                <span
                  className={[
                    'w-fit rounded-full border px-2 py-1 text-[8px] font-bold',
                    enabled
                      ? 'border-secondary text-secondary'
                      : 'border-primary text-gray-500',
                  ].join(' ')}
                >
                  {enabled ? 'Habilitado' : 'Deshabilitado'}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  aria-label={`${definition.name}: ${enabled ? 'habilitado' : 'deshabilitado'}`}
                  onClick={() => void toggleFlag(definition.key, !enabled)}
                  disabled={flagsLoading || isUpdating}
                  className={[
                    'snes-button text-[8px]',
                    enabled ? 'has-phantom-color' : 'has-nature-color',
                    flagsLoading ? 'opacity-50' : '',
                  ].join(' ')}
                >
                  {isUpdating ? 'Guardando...' : enabled ? 'Deshabilitar' : 'Habilitar'}
                </button>
              </li>
            )
          })}
        </ul>
      </section>

      <p className="mt-6 rounded-lg border border-primary bg-surface px-4 py-3 text-[9px] text-gray-500">
        Un flag deshabilitado oculta la funcionalidad al usuario y bloquea el acceso directo por
        URL. El cambio se aplica al instante.
      </p>
    </>
  )
}
