import { useEffect, useState, type FormEvent } from 'react'
import { useRepositories } from '../data/DataProvider'
import { useFeatureFlags } from '../lib/FeatureFlagsProvider'
import { FEATURE_FLAG_DEFINITIONS, featureFlagDefinitionsFor } from '../lib/feature-flags'
import {
  DEFAULT_PAGE_SIZE,
  DEFAULT_SHARE_CLIPBOARD_TEXT,
  DEFAULT_SHARE_IMAGE_TEXT,
  MAX_PAGE_SIZE,
  MAX_SHARE_CLIPBOARD_TEXT_LENGTH,
  MAX_SHARE_IMAGE_TEXT_LENGTH,
  MIN_PAGE_SIZE,
} from '../lib/settings'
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

  const { settings: settingsRepository } = useRepositories()

  const [updatingFlag, setUpdatingFlag] = useState<FeatureFlagKey | null>(null)
  const [flagUpdateError, setFlagUpdateError] = useState<string | null>(null)
  const [pageSizeInput, setPageSizeInput] = useState(String(DEFAULT_PAGE_SIZE))
  const [settingsLoading, setSettingsLoading] = useState(true)
  const [savingSettings, setSavingSettings] = useState(false)
  const [settingsError, setSettingsError] = useState<string | null>(null)
  const [settingsSaved, setSettingsSaved] = useState(false)
  const [shareImageTextInput, setShareImageTextInput] = useState(DEFAULT_SHARE_IMAGE_TEXT)
  const [shareClipboardTextInput, setShareClipboardTextInput] = useState(DEFAULT_SHARE_CLIPBOARD_TEXT)
  const [savingShareTexts, setSavingShareTexts] = useState(false)
  const [shareTextsError, setShareTextsError] = useState<string | null>(null)
  const [shareTextsSaved, setShareTextsSaved] = useState(false)

  useEffect(() => {
    let active = true
    settingsRepository.get()
      .then((next) => {
        if (!active) return
        setPageSizeInput(String(next.pageSize))
        setShareImageTextInput(next.shareImageText)
        setShareClipboardTextInput(next.shareClipboardText)
        setSettingsLoading(false)
      })
      .catch(() => {
        if (!active) return
        setSettingsError('No se pudo cargar el ajuste. Se usa el valor por defecto.')
        setSettingsLoading(false)
      })
    return () => {
      active = false
    }
  }, [settingsRepository])

  async function savePageSize(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSettingsSaved(false)

    const parsed = Number(pageSizeInput)
    if (!Number.isInteger(parsed) || parsed < MIN_PAGE_SIZE || parsed > MAX_PAGE_SIZE) {
      setSettingsError(
        `Introduce un número entero entre ${MIN_PAGE_SIZE} y ${MAX_PAGE_SIZE}.`,
      )
      return
    }

    setSavingSettings(true)
    setSettingsError(null)
    try {
      const next = await settingsRepository.update({ pageSize: parsed })
      setPageSizeInput(String(next.pageSize))
      setSettingsSaved(true)
    } catch {
      setSettingsError('No se pudo guardar el ajuste. Inténtalo de nuevo.')
    } finally {
      setSavingSettings(false)
    }
  }

  async function saveShareTexts(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setShareTextsSaved(false)

    const imageText = shareImageTextInput.trim()
    const clipboardText = shareClipboardTextInput.trim()
    if (!imageText) {
      setShareTextsError('El texto de la imagen no puede estar vacío.')
      return
    }
    if (imageText.length > MAX_SHARE_IMAGE_TEXT_LENGTH) {
      setShareTextsError(`El texto de la imagen no puede superar ${MAX_SHARE_IMAGE_TEXT_LENGTH} caracteres.`)
      return
    }
    if (!clipboardText) {
      setShareTextsError('El texto del portapapeles no puede estar vacío.')
      return
    }
    if (clipboardText.length > MAX_SHARE_CLIPBOARD_TEXT_LENGTH) {
      setShareTextsError(`El texto del portapapeles no puede superar ${MAX_SHARE_CLIPBOARD_TEXT_LENGTH} caracteres.`)
      return
    }

    setSavingShareTexts(true)
    setShareTextsError(null)
    try {
      const next = await settingsRepository.update({
        shareImageText: imageText,
        shareClipboardText: clipboardText,
      })
      setShareImageTextInput(next.shareImageText)
      setShareClipboardTextInput(next.shareClipboardText)
      setShareTextsSaved(true)
    } catch {
      setShareTextsError('No se pudieron guardar los textos. Inténtalo de nuevo.')
    } finally {
      setSavingShareTexts(false)
    }
  }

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

  function renderFlag(definition: (typeof FEATURE_FLAG_DEFINITIONS)[number]) {
    const enabled = featureFlagValues[definition.key]
    const isUpdating = updatingFlag === definition.key

    return (
      <li
        key={definition.key}
        className="flex flex-col gap-3 px-4 py-3 md:flex-row md:items-center"
      >
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold text-white">{definition.name}</p>
          <p className="text-[8px] text-tech">{definition.description}</p>
        </div>
        <span
          className={[
            'w-fit rounded-full border px-2 py-1 text-[8px] font-bold',
            enabled
              ? 'border-secondary text-secondary'
              : 'border-primary text-tech',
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
            'snes-button text-[9px]',
            enabled ? 'has-phantom-color' : 'has-nature-color',
            flagsLoading ? 'opacity-50' : '',
          ].join(' ')}
        >
          {isUpdating ? 'Guardando...' : enabled ? 'Deshabilitar' : 'Habilitar'}
        </button>
      </li>
    )
  }

  return (
    <>
      <section aria-label="Feature flags" className="rounded-lg border border-primary bg-surface">
        <header className="border-b border-primary px-4 py-3">
          <h2 className="text-[11px] font-bold text-accent">🚩 Feature flags</h2>
          <p className="mt-1 text-[9px] text-tech">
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
          {featureFlagDefinitionsFor('general').map(renderFlag)}
        </ul>
      </section>

      <section
        aria-label="Pantalla del evento"
        className="mt-6 rounded-lg border border-primary bg-surface"
      >
        <header className="border-b border-primary px-4 py-3">
          <h2 className="text-[11px] font-bold text-accent">📺 Pantalla del evento</h2>
          <p className="mt-1 text-[9px] text-tech">
            Secciones y paneles de <code>/dashboard-public-results</code>: carrusel de monstruos,
            un flag por cada panel de ranking (11) y el QR de acceso a la app.
          </p>
        </header>

        <ul className="divide-y divide-primary">
          {featureFlagDefinitionsFor('event').map(renderFlag)}
        </ul>
      </section>

      <p className="mt-6 rounded-lg border border-primary bg-surface px-4 py-3 text-[9px] text-tech">
        Un flag deshabilitado oculta la funcionalidad al usuario y bloquea el acceso directo por
        URL. El cambio se aplica al instante.
      </p>

      <section
        aria-label="Ajustes generales"
        className="mt-6 rounded-lg border border-primary bg-surface"
      >
        <header className="border-b border-primary px-4 py-3">
          <h2 className="text-[11px] font-bold text-accent">⚙️ Ajustes generales</h2>
          <p className="mt-1 text-[9px] text-tech">
            Configuración global de la aplicación para todos los participantes.
          </p>
        </header>

        <form
          noValidate
          onSubmit={(event) => void savePageSize(event)}
          className="flex flex-col gap-3 px-4 py-4 md:flex-row md:items-end"
        >
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <label htmlFor="page-size-input" className="text-[10px] font-bold text-white">
              Elementos por página
            </label>
            <p id="page-size-help" className="text-[9px] text-tech">
              Paginado de Historial y Contactos (entre {MIN_PAGE_SIZE} y {MAX_PAGE_SIZE}; por defecto {DEFAULT_PAGE_SIZE}).
            </p>
            <input
              id="page-size-input"
              type="number"
              inputMode="numeric"
              min={MIN_PAGE_SIZE}
              max={MAX_PAGE_SIZE}
              step={1}
              aria-describedby="page-size-help"
              value={pageSizeInput}
              onChange={(event) => {
                setPageSizeInput(event.target.value)
                setSettingsSaved(false)
              }}
              disabled={settingsLoading || savingSettings}
              className="snes-input w-28"
            />
          </div>
          <button
            type="submit"
            disabled={settingsLoading || savingSettings}
            className={[
              'snes-button has-nature-color text-[9px]',
              settingsLoading || savingSettings ? 'opacity-50' : '',
            ].join(' ')}
          >
            {savingSettings ? 'Guardando...' : 'Guardar ajuste'}
          </button>
        </form>

        {settingsError && (
          <p role="alert" className="border-t border-primary px-4 py-2 text-[9px] text-secondary">
            {settingsError}
          </p>
        )}
        {settingsSaved && !settingsError && (
          <p role="status" className="border-t border-primary px-4 py-2 text-[9px] text-secondary">
            Ajuste guardado.
          </p>
        )}
      </section>

      <section
        aria-label="Textos de las tarjetas compartibles"
        className="mt-6 rounded-lg border border-primary bg-surface"
      >
        <header className="border-b border-primary px-4 py-3">
          <h2 className="text-[11px] font-bold text-accent">🖼️ Textos de las tarjetas compartibles</h2>
          <p className="mt-1 text-[9px] text-tech">
            Frase que se pinta arriba del todo en las imágenes de las tarjetas y plantilla del texto
            que se copia al portapapeles al compartir. Los logros conservan su propio texto.
          </p>
        </header>

        <form
          noValidate
          onSubmit={(event) => void saveShareTexts(event)}
          className="flex flex-col gap-4 px-4 py-4"
        >
          <div className="flex flex-col gap-2">
            <label htmlFor="share-image-text-input" className="text-[10px] font-bold text-white">
              Texto en la imagen
            </label>
            <p id="share-image-text-help" className="text-[9px] text-tech">
              Se muestra arriba del todo, antes de la tarjeta (máximo {MAX_SHARE_IMAGE_TEXT_LENGTH} caracteres).
            </p>
            <input
              id="share-image-text-input"
              type="text"
              maxLength={MAX_SHARE_IMAGE_TEXT_LENGTH}
              aria-describedby="share-image-text-help"
              value={shareImageTextInput}
              onChange={(event) => {
                setShareImageTextInput(event.target.value)
                setShareTextsSaved(false)
              }}
              disabled={settingsLoading || savingShareTexts}
              className="snes-input w-full"
            />
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="share-clipboard-text-input" className="text-[10px] font-bold text-white">
              Texto para el portapapeles
            </label>
            <p id="share-clipboard-text-help" className="text-[9px] text-tech">
              Plantilla del texto que se copia al portapapeles (máximo {MAX_SHARE_CLIPBOARD_TEXT_LENGTH} caracteres).
              Marcadores disponibles: {'{userName}'}, {'{monsterName}'}, {'{level}'}, {'{expertise}'}, {'{auraTech}'}, {'{achievementCount}'}.
            </p>
            <textarea
              id="share-clipboard-text-input"
              rows={3}
              maxLength={MAX_SHARE_CLIPBOARD_TEXT_LENGTH}
              aria-describedby="share-clipboard-text-help"
              value={shareClipboardTextInput}
              onChange={(event) => {
                setShareClipboardTextInput(event.target.value)
                setShareTextsSaved(false)
              }}
              disabled={settingsLoading || savingShareTexts}
              className="snes-input w-full"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={settingsLoading || savingShareTexts}
              className={[
                'snes-button has-nature-color text-[9px]',
                settingsLoading || savingShareTexts ? 'opacity-50' : '',
              ].join(' ')}
            >
              {savingShareTexts ? 'Guardando...' : 'Guardar textos'}
            </button>
          </div>
        </form>

        {shareTextsError && (
          <p role="alert" className="border-t border-primary px-4 py-2 text-[9px] text-secondary">
            {shareTextsError}
          </p>
        )}
        {shareTextsSaved && !shareTextsError && (
          <p role="status" className="border-t border-primary px-4 py-2 text-[9px] text-secondary">
            Textos guardados.
          </p>
        )}
      </section>
    </>
  )
}
