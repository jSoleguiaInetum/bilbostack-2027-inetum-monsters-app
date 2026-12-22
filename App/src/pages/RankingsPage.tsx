import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { useRepositories } from '../data/DataProvider'
import { Spinner } from '../components/Spinner'
import { MonsterCard } from '../monster/MonsterCard'
import { MonsterFrame } from '../components/MonsterFrame'
import { generateMonster } from '../monster/generator'
import { ARCHETYPES } from '../lib/constants'
import type { Ranking, RankingCategory, RankingEntry } from '../lib/rankings'
import type { MonsterParams } from '../monster/types'

export const RANKINGS_REFRESH_MS = 60_000
const RANKINGS_LIMIT = 20

const TABS: Array<{ category: RankingCategory; label: string }> = [
  { category: 'aura', label: 'Aura Tech' },
  { category: 'expertise', label: 'Expertise' },
  { category: 'contacts', label: 'Contactos' },
  { category: 'wins', label: 'Victorias' },
]

function rankLabel(rank: number): string {
  if (rank === 1) return '🥇'
  if (rank === 2) return '🥈'
  if (rank === 3) return '🥉'
  return String(rank)
}

function RankingRow({
  entry,
  isCurrentUser,
  params,
}: {
  entry: RankingEntry
  isCurrentUser: boolean
  params: MonsterParams | null
}) {
  const archetypeInfo = ARCHETYPES.find(archetype => archetype.key === entry.archetype)

  return (
    <li
      aria-current={isCurrentUser ? 'true' : undefined}
      className={[
        'flex items-center gap-3 border px-3 py-2',
        isCurrentUser ? 'border-secondary bg-dark' : 'border-primary bg-surface',
      ].join(' ')}
      style={isCurrentUser ? { borderColor: '#E20074' } : { borderColor: '#2F3C66' }}
    >
      <span className="w-8 text-center text-xs font-bold text-accent">
        {rankLabel(entry.rank)}
      </span>
      <MonsterFrame borderColor={isCurrentUser ? '#E20074' : '#F5F340'} size={40} innerSize={32}>
        {params ? (
          <MonsterCard params={params} archetype={entry.archetype} evolution={0} size={32} />
        ) : (
          <span className="text-base">{archetypeInfo?.icon ?? '🐾'}</span>
        )}
      </MonsterFrame>
      <div className="min-w-0 flex-1">
        <p className={`truncate text-[11px] font-bold ${isCurrentUser ? 'text-secondary' : 'text-white'}`}>
          {entry.name}
          {isCurrentUser && <span className="ml-2 text-[8px] text-accent">(Tú)</span>}
        </p>
        <p className="text-[8px] text-tech">{archetypeInfo?.name ?? entry.archetype}</p>
      </div>
      <span className="text-sm font-bold text-accent">{entry.score}</span>
    </li>
  )
}

function ErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="py-12 text-center">
      <p className="mb-4 text-4xl">📡</p>
      <p className="mb-2 font-bold text-white">No se pudieron cargar los rankings</p>
      <p className="mb-6 text-xs text-tech">Revisa tu conexión e intenta de nuevo.</p>
      <button onClick={onRetry} className="snes-button has-rose-color">
        Reintentar
      </button>
    </div>
  )
}

export function RankingsPage() {
  const { user } = useAuth()
  const { rankings } = useRepositories()
  const [category, setCategory] = useState<RankingCategory>('aura')
  const [ranking, setRanking] = useState<Ranking | null>(null)
  const [monsters, setMonsters] = useState<Map<string, MonsterParams>>(new Map())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    if (!user) return

    const currentUserId = user.id
    let active = true

    async function load(showLoading: boolean) {
      if (showLoading) {
        setLoading(true)
        setRanking(null)
      }

      try {
        const data = await rankings.getByCategory(category, {
          limit: RANKINGS_LIMIT,
          currentUserId,
        })
        if (!active) return
        setRanking(data)
        setError(false)

        const entries = [...data.entries, ...(data.currentUser ? [data.currentUser] : [])]
        const generated = new Map<string, MonsterParams>()
        await Promise.all(entries.map(async (entry) => {
          const { params } = await generateMonster(entry.email)
          generated.set(entry.userId, params)
        }))
        if (!active) return
        setMonsters(generated)
      } catch {
        if (!active) return
        setError(true)
      } finally {
        if (active) setLoading(false)
      }
    }

    void load(true)
    const tick = () => {
      if (document.visibilityState !== 'visible') return
      void load(false)
    }
    const interval = window.setInterval(tick, RANKINGS_REFRESH_MS)
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void load(false)
    }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      active = false
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [user, category, rankings, reloadKey])

  if (!user) return null

  const activeTab = TABS.find(tab => tab.category === category) ?? TABS[0]
  const currentUserIsVisible = ranking?.entries.some(entry => entry.userId === user.id) ?? false

  return (
    <div className="flex flex-col bg-background min-h-screen">
      <header className="page-header flex items-center justify-between px-6 py-4">
        <div>
          <h1 className="text-lg font-bold text-white">📊 Rankings</h1>
          <p className="mt-1 text-[9px] text-tech">Top 20 · se actualiza cada minuto</p>
        </div>
        {ranking && <span className="text-[9px] text-tech">{ranking.entries.length} jugadores</span>}
      </header>

      <div
        role="tablist"
        aria-label="Categorías de ranking"
        className="flex border-b border-primary"
      >
        {TABS.map(tab => {
          const isActive = tab.category === category
          return (
            <button
              key={tab.category}
              id={`ranking-tab-${tab.category}`}
              role="tab"
              aria-selected={isActive}
              aria-controls="rankings-panel"
              onClick={() => setCategory(tab.category)}
              className={[
                'flex flex-1 min-w-0 items-center justify-center px-1 py-3 min-h-[44px] text-[9px] max-[359px]:text-[8px] font-bold transition-colors border-b-2 -mb-px',
                isActive
                  ? 'border-[#FF2E93] text-[#FF2E93]'
                  : 'border-transparent text-tech hover:text-white',
              ].join(' ')}
            >
              {tab.label}
            </button>
          )
        })}
      </div>

      <main
        id="rankings-panel"
        role="tabpanel"
        aria-labelledby={`ranking-tab-${activeTab.category}`}
        className="flex-1 px-4 py-4"
      >
        {loading ? (
          <div className="flex justify-center py-12">
            <Spinner size={40} />
          </div>
        ) : error && !ranking ? (
          <ErrorState onRetry={() => setReloadKey(key => key + 1)} />
        ) : (
          <>
            {error && (
              <p className="mb-3 border border-secondary/50 px-3 py-2 text-[9px] text-secondary">
                No se pudo actualizar. Mostrando los últimos datos.
              </p>
            )}

            {ranking && ranking.entries.length > 0 ? (
              <ol className="flex flex-col gap-2">
                {ranking.entries.map(entry => (
                  <RankingRow
                    key={entry.userId}
                    entry={entry}
                    isCurrentUser={entry.userId === user.id}
                    params={monsters.get(entry.userId) ?? null}
                  />
                ))}
              </ol>
            ) : (
              <div className="py-12 text-center">
                <p className="mb-4 text-4xl">🏁</p>
                <p className="mb-2 font-bold text-white">Sin participantes todavía</p>
                <p className="text-xs text-tech">Suma puntos para aparecer en el ranking.</p>
              </div>
            )}

            {ranking?.currentUser && !currentUserIsVisible && (
              <div className="mt-5">
                <p className="mb-2 text-[9px] font-bold text-tech">TU POSICIÓN</p>
                <ol>
                  <RankingRow
                    entry={ranking.currentUser}
                    isCurrentUser
                    params={monsters.get(ranking.currentUser.userId) ?? null}
                  />
                </ol>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  )
}
