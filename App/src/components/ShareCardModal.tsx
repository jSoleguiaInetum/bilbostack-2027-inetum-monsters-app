import { useEffect, useRef, useState } from 'react'
import { useRepositories } from '../data/DataProvider'
import { API_BASE_URL, DATA_MODE } from '../data/config'
import { generateMonster } from '../monster/generator'
import {
  buildShareCardModel,
  buildShareLinks,
  buildShareUrl,
  type ShareCardModel,
  type ShareCardRanking,
} from '../lib/share-card'
import { canvasToBlob, drawShareCard, downloadShareCard } from '../lib/share-card-canvas'
import { Spinner } from './Spinner'
import type { User } from '../auth/types'
import type { PlayerMetrics } from '../lib/metrics'
import type { Achievement } from '../lib/achievements'
import { RANKING_CATEGORIES } from '../lib/rankings'
import type { RankingCategory } from '../lib/rankings'
import { defaultAppSettings } from '../lib/settings'

const COPIED_SHARE_TEXT_NOTICE = 'Texto copiado al portapapeles. Pégalo en tu publicación: LinkedIn no añade el texto automáticamente.'

/**
 * Copia el texto del share al portapapeles. LinkedIn descarta el texto cuando
 * se comparte una imagen, así que se ofrece copiado para pegarlo a mano.
 * Debe invocarse dentro del gesto del usuario para no perder la activación.
 */
async function copyShareText(text: string): Promise<boolean> {
  try {
    if (typeof navigator.clipboard?.writeText === 'function') {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Continúa con el fallback.
  }
  try {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    const copied = typeof document.execCommand === 'function' && document.execCommand('copy')
    document.body.removeChild(textarea)
    return copied
  } catch {
    return false
  }
}

/** Posición del usuario en cada ranking; un fallo de una categoría no rompe la tarjeta. */
async function loadRankingPositions(
  rankings: { getByCategory: (category: RankingCategory, options?: { limit?: number; currentUserId?: string }) => Promise<{ currentUser: { rank: number } | null }> },
  userId: string,
): Promise<ShareCardRanking[]> {
  const positions = await Promise.all(
    RANKING_CATEGORIES.map(category =>
      rankings.getByCategory(category, { limit: 1, currentUserId: userId })
        .then(ranking => (ranking.currentUser ? { category, rank: ranking.currentUser.rank } : null))
        .catch(() => null)
    ),
  )
  return positions.filter((position): position is ShareCardRanking => position !== null)
}

interface ShareCardBodyProps {
  user: User
  metrics: PlayerMetrics
  featuredAchievementId?: string
  /** `false` cuando la tarjeta es de otro participante (ficha de contacto). */
  isOwn?: boolean
  /** `false` para mostrar solo la tarjeta (sin vista previa ni botones). */
  showChrome?: boolean
  /** `'linkedin'` muestra un único botón «Compartir en LinkedIn» (logros). */
  actions?: 'full' | 'linkedin'
}

/**
 * Contenido de la tarjeta compartible (vista previa en canvas + acciones).
 * Se usa dentro del modal («Tu tarjeta» en Home) y embebido en la ficha de
 * contacto.
 */
export function ShareCardBody({
  user,
  metrics,
  featuredAchievementId,
  isOwn = true,
  showChrome = true,
  actions = 'full',
}: ShareCardBodyProps) {
  const { achievements, rankings, battles, inventory, settings } = useRepositories()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [model, setModel] = useState<ShareCardModel | null>(null)
  const [error, setError] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [downloading, setDownloading] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [shareNotice, setShareNotice] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setModel(null)
    setError(false)
    setActionError(null)
    setShareNotice(null)

    Promise.all([
      generateMonster(user.email),
      achievements.listDefinitions(),
      achievements.listUnlocked(user.id),
      loadRankingPositions(rankings, user.id),
      battles.list(user.id),
      inventory.listDefinitions(),
      settings.get().catch(() => defaultAppSettings()),
    ]).then(([{ params }, definitions, unlocked, rankingPositions, battleList, objects, appSettings]) => {
      if (!active) return

      const unlockedIds = new Set(unlocked.map(achievement => achievement.id))
      const unlockedAchievements = definitions.filter(achievement => unlockedIds.has(achievement.id))
      const wins = battleList.filter(battle => battle.outcome === 'win').length
      setModel(buildShareCardModel({
        user,
        metrics,
        params,
        achievements: unlockedAchievements,
        wins,
        featuredAchievementId,
        rankings: rankingPositions,
        objects: objects.map(object => ({ id: object.id, name: object.name })),
        shareImageText: appSettings.shareImageText,
        shareClipboardText: appSettings.shareClipboardText,
      }))
    }).catch(() => {
      if (active) setError(true)
    })

    return () => {
      active = false
    }
  }, [user, metrics, achievements, rankings, battles, inventory, settings, featuredAchievementId])

  useEffect(() => {
    if (!model || !canvasRef.current) return

    let active = true
    drawShareCard(canvasRef.current, model).catch(() => {
      if (active) setError(true)
    })

    return () => {
      active = false
    }
  }, [model])

  // En modo `api` se comparte la URL pública del server (OG dinámico por
  // usuario); en modo `local` no hay server y se comparte el dashboard.
  const shareUrl = DATA_MODE === 'api' && API_BASE_URL
    ? `${API_BASE_URL.replace(/\/+$/, '')}/share/${user.id}`
    : buildShareUrl(window.location.origin)
  const links = model ? buildShareLinks(shareUrl, model.shareText) : null

  async function handleDownload() {
    if (!canvasRef.current || !model) return
    setDownloading(true)
    setActionError(null)
    try {
      await downloadShareCard(canvasRef.current, model.fileName)
    } catch {
      setActionError('No se pudo descargar la tarjeta.')
    } finally {
      setDownloading(false)
    }
  }

  async function handleShare() {
    if (!model || !canvasRef.current || !links) return
    setSharing(true)
    setActionError(null)
    setShareNotice(null)
    // Copia el texto dentro del gesto del usuario (antes de cualquier await):
    // LinkedIn descarta el texto al compartir una imagen y así puede pegarse.
    const copyPromise = copyShareText(model.shareText)
    try {
      // Genera la imagen PNG al vuelo desde el canvas para compartirla como archivo.
      const blob = await canvasToBlob(canvasRef.current)
      const file = new File([blob], model.fileName, { type: 'image/png' })
      const nav = navigator as Navigator & { canShare?: (data?: ShareData) => boolean }
      // Flujo híbrido para todos los botones «Compartir en LinkedIn» (tarjeta
      // propia y logros): si el dispositivo soporta Web Share con archivos se
      // adjunta el PNG directamente; si no, se avisa, se descarga la imagen y
      // se abre LinkedIn. El mensaje y los hashtags van además incrustados en
      // la propia imagen.
      const canShareFiles = Boolean(
        typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ files: [file] })),
      )
      if (canShareFiles) {
        try {
          await nav.share({
            title: 'BilboStack 2027',
            text: model.shareText,
            files: [file],
          })
          if (await copyPromise) setShareNotice(COPIED_SHARE_TEXT_NOTICE)
          return
        } catch (caught) {
          // Si el usuario cancela, no forzamos descarga ni redirección.
          if (caught instanceof DOMException && caught.name === 'AbortError') {
            if (await copyPromise) setShareNotice(COPIED_SHARE_TEXT_NOTICE)
            return
          }
        }
      }
      const copied = await copyPromise
      const fallbackNotice = 'Tu dispositivo no permite compartir la imagen directamente, vamos a generarla para que puedas descargarla y compartirla.'
      setShareNotice(copied ? `${fallbackNotice} ${COPIED_SHARE_TEXT_NOTICE}` : fallbackNotice)
      await downloadShareCard(canvasRef.current, model.fileName)
      window.open(links.linkedin, '_blank', 'noopener,noreferrer')
    } catch {
      setActionError('No se pudo generar la imagen para compartir.')
    } finally {
      setSharing(false)
    }
  }

  return (
    <>
      {showChrome && actions === 'full' && (
        <p className="mb-3 text-[9px] text-tech">Vista previa 1080 × 1080 · PNG</p>
      )}

      {error ? (
        <div className="py-16 text-center">
          <p className="mb-3 text-3xl">📡</p>
          <p className="text-sm text-white">No se pudo generar la tarjeta.</p>
          <p className="mt-2 text-[10px] text-tech">Inténtalo de nuevo en unos segundos.</p>
        </div>
      ) : model ? (
        <>
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={`${isOwn ? 'Tu tarjeta' : 'Tarjeta'} de ${model.featured?.name ?? model.userName}`}
            className="w-full h-auto rounded border border-primary bg-background"
          />

          {showChrome && actions === 'linkedin' && (
            <div className="mt-4">
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={handleDownload}
                  disabled={downloading}
                  className="snes-button has-sunshine-color relative overflow-hidden w-full text-[8px]"
                >
                  {downloading && <span className="share-progress" aria-hidden="true" />}
                  <span className="relative z-10">{downloading ? 'Generando…' : 'Descargar logro'}</span>
                </button>
                <button
                  onClick={handleShare}
                  disabled={sharing}
                  className="snes-button has-ocean-color relative overflow-hidden w-full text-[8px]"
                >
                  {sharing && <span className="share-progress" aria-hidden="true" />}
                  <span className="relative z-10">
                    {sharing ? 'Generando imagen…' : 'Compartir en LinkedIn'}
                  </span>
                </button>
              </div>
              {actionError && <p className="mt-3 text-center text-[10px] text-rose-color">{actionError}</p>}
            </div>
          )}

          {showChrome && actions === 'full' && (
            <div className="mt-4 flex flex-col gap-2">
              <button
                onClick={handleDownload}
                disabled={downloading}
                className="snes-button has-sunshine-color relative overflow-hidden w-full"
              >
                {downloading && <span className="share-progress" aria-hidden="true" />}
                <span className="relative z-10">{downloading ? 'Generando…' : 'Descargar PNG'}</span>
              </button>
              <button
                onClick={handleShare}
                disabled={sharing}
                className="snes-button has-ocean-color relative overflow-hidden w-full"
              >
                {sharing && <span className="share-progress" aria-hidden="true" />}
                <span className="relative z-10">
                  {sharing ? 'Generando imagen…' : 'Compartir en LinkedIn'}
                </span>
              </button>
              {actionError && <p className="mt-3 text-center text-[10px] text-rose-color">{actionError}</p>}
            </div>
          )}

          {shareNotice && (
            <p role="status" className="mt-3 text-center text-[10px] text-tech">
              {shareNotice}
            </p>
          )}
        </>
      ) : (
        <div className="flex justify-center py-20">
          <Spinner size={36} />
        </div>
      )}
    </>
  )
}

interface ShareCardModalProps {
  open: boolean
  onClose: () => void
  user: User
  metrics: PlayerMetrics
  featuredAchievementId?: string
  /** Logro destacado: la tarjeta se centra en él y solo ofrece compartir en LinkedIn. */
  achievement?: Achievement
  /** `false` cuando la tarjeta es de otro participante (ficha de contacto). */
  isOwn?: boolean
}

export function ShareCardModal({
  open,
  onClose,
  user,
  metrics,
  featuredAchievementId,
  achievement,
  isOwn = true,
}: ShareCardModalProps) {
  useEffect(() => {
    if (!open) return

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-card-title"
        className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-lg border border-primary bg-surface p-4"
        onClick={event => event.stopPropagation()}
      >
        <header
          className="mb-4 flex items-center justify-between gap-4 px-4 py-3 -mx-4 -mt-4"
          style={{ background: 'linear-gradient(135deg, #1B223B 0%, #2B1840 55%, #E20074 100%)', borderBottom: '2px solid #E20074' }}
        >
          <div>
            <h2 id="share-card-title" className="text-sm font-bold text-white">
              {achievement
                ? `🏆 ${achievement.name}`
                : isOwn
                  ? '📤 Tu tarjeta'
                  : `📤 Tarjeta de ${user.name}`}
            </h2>
            <p className="mt-2 text-[9px] text-tech">
              {achievement
                ? achievement.description
                : isOwn
                  ? 'Comparte tu monstruo en redes sociales'
                  : 'Comparte su monstruo en redes sociales'}
            </p>
          </div>
          <button onClick={onClose} className="text-tech hover:text-white text-xs min-h-[44px] min-w-[44px] px-2 -mr-2">
            Cerrar
          </button>
        </header>

        <ShareCardBody
          user={user}
          metrics={metrics}
          featuredAchievementId={featuredAchievementId}
          isOwn={isOwn}
          actions={achievement ? 'linkedin' : 'full'}
        />
      </div>
    </div>
  )
}
