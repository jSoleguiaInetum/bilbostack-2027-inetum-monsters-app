import { useEffect, useMemo, useState } from 'react'
import { useRepositories } from '../data/DataProvider'
import { useFeatureFlags } from '../lib/FeatureFlagsProvider'
import { Spinner } from '../components/Spinner'
import { MonsterCard } from '../monster/MonsterCard'
import { ARCHETYPES } from '../lib/constants'
import type { EventParticipant } from '../lib/dashboard'
import type { PublicDashboard } from '../lib/dashboard'
import type { RankingCategory, RankingEntry } from '../lib/rankings'
import type { Evolution } from '../monster/types'

export const PUBLIC_RESULTS_REFRESH_MS = 30_000
export const RESULTS_PARTICIPANTS_LIMIT = 60
const CAROUSEL_PAGE_SIZE = 6
const CAROUSEL_ROTATE_MS = 6_000

const CATEGORY_META: Array<{ category: RankingCategory; label: string; icon: string }> = [
  { category: 'aura', label: 'Aura Tech', icon: '✨' },
  { category: 'expertise', label: 'Expertise', icon: '⚡' },
  { category: 'contacts', label: 'Contactos', icon: '👥' },
  { category: 'wins', label: 'Victorias', icon: '⚔️' },
]

const STAGE_ICONS: Record<Evolution, string> = {
  0: '🥚',
  1: '🐣',
  2: '🦎',
  3: '🐉',
}

function chunk<T>(items: T[], size: number): T[][] {
  const pages: T[][] = []
  for (let index = 0; index < items.length; index += size) {
    pages.push(items.slice(index, index + size))
  }
  return pages
}

function ErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 text-center">
      <p className="mb-4 text-4xl">📡</p>
      <p className="mb-2 font-bold text-white">No se pudo cargar la pantalla del evento</p>
      <p className="mb-6 text-xs text-gray-500">Revisa tu conexión e intenta de nuevo.</p>
      <button onClick={onRetry} className="snes-button has-rose-color">
        Reintentar
      </button>
    </div>
  )
}

function MonsterCarousel({ participants }: { participants: EventParticipant[] }) {
  const pages = useMemo(
    () => chunk(participants, CAROUSEL_PAGE_SIZE),
    [participants],
  )
  const [pageIndex, setPageIndex] = useState(0)

  useEffect(() => {
    setPageIndex(0)
  }, [participants])

  useEffect(() => {
    if (pages.length <= 1) return
    const timer = window.setInterval(() => {
      setPageIndex(current => (current + 1) % pages.length)
    }, CAROUSEL_ROTATE_MS)
    return () => window.clearInterval(timer)
  }, [pages.length])

  if (participants.length === 0) {
    return (
      <p className="text-[10px] text-gray-500">
        Todavía no hay participantes registrados.
      </p>
    )
  }

  const page = pages[pageIndex] ?? []

  return (
    <div className="flex flex-col gap-4">
      <div
        key={pageIndex}
        className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6"
      >
        {page.map(participant => {
          const archetype = ARCHETYPES.find(item => item.key === participant.archetype)
          return (
            <figure
              key={participant.userId}
              className="pixel-panel flex flex-col items-center gap-2 p-4"
            >
              <MonsterCard
                params={participant.monster}
                archetype={participant.archetype}
                evolution={participant.stage}
                size={132}
              />
              <figcaption className="flex flex-col items-center gap-1 text-center">
                <p className="truncate text-[10px] font-bold text-white">
                  {participant.monster.monsterName || participant.name}
                </p>
                <p className="truncate text-[8px] text-tech">
                  {archetype?.icon ?? '🐾'} {participant.name}
                </p>
                <p className="text-[8px] font-bold text-accent">
                  {STAGE_ICONS[participant.stage]} {participant.totalPoints} pts
                </p>
              </figcaption>
            </figure>
          )
        })}
      </div>

      {pages.length > 1 && (
        <div className="flex items-center justify-center gap-2" aria-hidden="true">
          {pages.map((_, index) => (
            <span
              key={index}
              className={[
                'h-2 w-2 rounded-full',
                index === pageIndex ? 'bg-secondary' : 'bg-primary',
              ].join(' ')}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function RankingPanel({
  label,
  icon,
  entries,
}: {
  label: string
  icon: string
  entries: RankingEntry[]
}) {
  return (
    <section className="pixel-panel p-4">
      <h2 className="mb-3 text-[11px] font-bold text-accent">{icon} {label}</h2>
      {entries.length > 0 ? (
        <ol className="flex flex-col gap-2">
          {entries.map(entry => {
            const archetype = ARCHETYPES.find(item => item.key === entry.archetype)
            return (
              <li key={entry.userId} className="flex items-center gap-2">
                <span className="w-5 text-center text-[10px] font-bold text-accent">{entry.rank}</span>
                <span className="text-base">{archetype?.icon ?? '🐾'}</span>
                <span className="min-w-0 flex-1 truncate text-[10px] text-white">{entry.name}</span>
                <span className="text-[12px] font-bold text-tech">{entry.score}</span>
              </li>
            )
          })}
        </ol>
      ) : (
        <p className="text-[9px] text-gray-500">Sin datos todavía</p>
      )}
    </section>
  )
}

function ReservedQrPanel() {
  return (
    <section className="pixel-panel flex flex-col items-center gap-3 p-6 text-center">
      <h2 className="text-[11px] font-bold text-accent">🔳 QR del evento</h2>
      <div className="flex h-40 w-40 items-center justify-center border-2 border-dashed border-primary">
        <span className="px-4 text-center text-[9px] text-gray-500">
          Hueco reservado para el QR publicable (contenido por definir)
        </span>
      </div>
      <p className="text-[8px] text-gray-500">
        Se configura desde el panel de administración.
      </p>
    </section>
  )
}

/**
 * Pantalla pública de evento (`/dashboard-public-results`): pensada para
 * proyector o pantalla grande, sin autenticación ni navegación inferior.
 * Las secciones (carrusel, rankings y QR) se activan desde `/admin/flags`.
 */
export function PublicResultsPage() {
  const { dashboard: dashboardRepository } = useRepositories()
  const { isEnabled } = useFeatureFlags()

  const [participants, setParticipants] = useState<EventParticipant[] | null>(null)
  const [overview, setOverview] = useState<PublicDashboard | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  const showMonsters = isEnabled('resultsMonsters')
  const showRankings = isEnabled('resultsRankings')
  const showQr = isEnabled('resultsQr')

  useEffect(() => {
    let active = true

    async function load(showLoading: boolean) {
      if (showLoading) setLoading(true)

      try {
        const [nextParticipants, nextOverview] = await Promise.all([
          showMonsters
            ? dashboardRepository.getEventParticipants(RESULTS_PARTICIPANTS_LIMIT)
            : Promise.resolve([]),
          showRankings
            ? dashboardRepository.getOverview({ rankingsLimit: 5, evolutionsLimit: 0 })
            : Promise.resolve(null),
        ])
        if (!active) return
        setParticipants(nextParticipants)
        if (nextOverview) setOverview(nextOverview)
        setError(false)
      } catch {
        if (!active) return
        setError(true)
      } finally {
        if (active) setLoading(false)
      }
    }

    void load(true)
    // Ahorro de requests (free tier de Workers): solo se refresca con la
    // pestaña visible, y al volver a ella se recarga al momento.
    const tick = () => {
      if (document.visibilityState !== 'visible') return
      void load(false)
    }
    const interval = window.setInterval(tick, PUBLIC_RESULTS_REFRESH_MS)
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void load(false)
    }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      active = false
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [dashboardRepository, reloadKey, showMonsters, showRankings])

  if (loading && !participants && !overview) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Spinner size={48} />
      </div>
    )
  }

  if (error && !participants && !overview) {
    return (
      <div className="min-h-screen bg-background">
        <ErrorState onRetry={() => setReloadKey(key => key + 1)} />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background px-4 py-6 md:px-8 md:py-10">
      <div className="mx-auto max-w-7xl">
        <header className="mb-6 flex flex-col gap-3 md:mb-8 md:flex-row md:items-end md:justify-between">
          <div>
            <h1 className="text-xl font-bold text-white md:text-3xl">Pantalla del evento</h1>
            <p className="mt-2 text-[10px] text-gray-500 md:text-xs">
              BilboStack 2027 · monstruos, rankings y actividad en directo
            </p>
          </div>
          <span className="inline-flex w-fit items-center gap-2 rounded-full border border-secondary px-3 py-1 text-[9px] font-bold text-secondary">
            <span className="h-2 w-2 animate-pulse rounded-full bg-secondary" />
            EN VIVO · 30 s
          </span>
        </header>

        {error && (
          <p className="mb-4 rounded-lg border border-secondary/50 px-3 py-2 text-[9px] text-secondary">
            No se pudo actualizar. Mostrando los últimos datos disponibles.
          </p>
        )}

        {showMonsters && (
          <section aria-label="Monstruos de los participantes" className="mb-6 md:mb-8">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[12px] font-bold text-accent">👾 Monstruos de los participantes</h2>
              <p className="text-[9px] text-gray-500">
                {participants?.length ?? 0} participantes
              </p>
            </div>
            {participants && <MonsterCarousel participants={participants} />}
          </section>
        )}

        {showRankings && overview && (
          <section aria-label="Rankings" className="mb-6 md:mb-8">
            <h2 className="mb-3 text-[12px] font-bold text-accent">📊 Rankings</h2>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              {CATEGORY_META.map(meta => (
                <RankingPanel
                  key={meta.category}
                  label={meta.label}
                  icon={meta.icon}
                  entries={overview.rankings[meta.category]}
                />
              ))}
            </div>
          </section>
        )}

        {showQr && <ReservedQrPanel />}
      </div>
    </div>
  )
}
