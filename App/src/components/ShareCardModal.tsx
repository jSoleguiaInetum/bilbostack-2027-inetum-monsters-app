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
import { drawShareCard, downloadShareCard } from '../lib/share-card-canvas'
import { Spinner } from './Spinner'
import type { User } from '../auth/types'
import type { PlayerMetrics } from '../lib/metrics'
import { RANKING_CATEGORIES } from '../lib/rankings'
import type { RankingCategory } from '../lib/rankings'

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

interface ShareCardModalProps {
  open: boolean
  onClose: () => void
  user: User
  metrics: PlayerMetrics
  featuredAchievementId?: string
  /** `false` cuando la tarjeta es de otro participante (ficha de contacto). */
  isOwn?: boolean
}

export function ShareCardModal({
  open,
  onClose,
  user,
  metrics,
  featuredAchievementId,
  isOwn = true,
}: ShareCardModalProps) {
  const { achievements, rankings, battles } = useRepositories()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [model, setModel] = useState<ShareCardModel | null>(null)
  const [error, setError] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!open) return

    let active = true
    setModel(null)
    setError(false)
    setActionError(null)
    setCopied(false)

    Promise.all([
      generateMonster(user.email),
      achievements.listDefinitions(),
      achievements.listUnlocked(user.id),
      loadRankingPositions(rankings, user.id),
      battles.list(user.id),
    ]).then(([{ params }, definitions, unlocked, rankingPositions, battleList]) => {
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
      }))
    }).catch(() => {
      if (active) setError(true)
    })

    return () => {
      active = false
    }
  }, [open, user, metrics, achievements, rankings, battles, featuredAchievementId])

  useEffect(() => {
    if (!open || !model || !canvasRef.current) return

    let active = true
    drawShareCard(canvasRef.current, model).catch(() => {
      if (active) setError(true)
    })

    return () => {
      active = false
    }
  }, [open, model])

  useEffect(() => {
    if (!open) return

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  if (!open) return null

  // En modo `api` se comparte la URL pública del server (OG dinámico por
  // usuario); en modo `local` no hay server y se comparte el dashboard.
  const shareUrl = DATA_MODE === 'api' && API_BASE_URL
    ? `${API_BASE_URL.replace(/\/+$/, '')}/share/${user.id}`
    : buildShareUrl(window.location.origin)
  const links = model ? buildShareLinks(shareUrl, model.shareText) : null

  async function handleDownload() {
    if (!canvasRef.current || !model) return
    try {
      await downloadShareCard(canvasRef.current, model.fileName)
    } catch {
      setActionError('No se pudo descargar la tarjeta.')
    }
  }

  async function handleCopy() {
    if (!model) return
    try {
      await navigator.clipboard.writeText(`${model.shareText}\n${shareUrl}`)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setActionError('No se pudo copiar el texto.')
    }
  }

  async function handleShare() {
    if (!model) return
    if (navigator.share) {
      try {
        await navigator.share({ title: 'BilboStack 2027', text: model.shareText, url: shareUrl })
        return
      } catch {
        // El usuario canceló o el navegador no lo soportó; seguimos con el fallback.
      }
    }
    if (links) window.open(links.linkedin, '_blank', 'noopener,noreferrer')
  }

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
              {isOwn ? '📤 Tu tarjeta' : `📤 Tarjeta de ${user.name}`}
            </h2>
            <p className="mt-2 text-[9px] text-tech">
              {isOwn ? 'Comparte tu monstruo en redes sociales' : 'Comparte su monstruo en redes sociales'}
            </p>
          </div>
          <button onClick={onClose} className="text-tech hover:text-white text-xs min-h-[44px] min-w-[44px] px-2 -mr-2">
            Cerrar
          </button>
        </header>

        <p className="mb-3 text-[9px] text-tech">Vista previa 1080 × 1080 · PNG</p>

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

            <div className="mt-4 grid grid-cols-2 gap-2">
              <button onClick={handleDownload} className="snes-button has-sunshine-color col-span-2">
                Descargar PNG
              </button>
              <button onClick={handleCopy} className="snes-button has-turquoise-color">
                {copied ? '📋 ¡Copiado!' : '📋 Copiar link'}
              </button>
              <button onClick={handleShare} className="snes-button has-rose-color">
                🔗 Compartir
              </button>
            </div>

            {actionError && <p className="mt-3 text-center text-[10px] text-rose-color">{actionError}</p>}
          </>
        ) : (
          <div className="flex justify-center py-20">
            <Spinner size={36} />
          </div>
        )}
      </div>
    </div>
  )
}
