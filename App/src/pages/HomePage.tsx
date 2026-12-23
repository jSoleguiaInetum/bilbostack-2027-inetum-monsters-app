import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { isAdminRole } from '../auth/roles'
import { useMetrics } from '../lib/MetricsProvider'
import { useRepositories } from '../data/DataProvider'
import { MonsterCard } from '../monster/MonsterCard'
import { MonsterFrame } from '../components/MonsterFrame'
import { MonsterSkeleton } from '../components/MonsterSkeleton'
import { EvolutionProgress } from '../components/EvolutionProgress'
import { RarityBadge } from '../monster/RarityBadge'
import { ShareCardModal } from '../components/ShareCardModal'
import { generateMonster } from '../monster/generator'
import { getEvolutionStage } from '../lib/evolution'
import { computeLevel } from '../lib/level'
import { ARCHETYPES } from '../lib/constants'
import type { MonsterParams, Archetype } from '../monster/types'

export function HomePage() {
  const { user, signOut } = useAuth()
  const { metrics } = useMetrics()
  const { battles: battlesRepository, achievements: achievementsRepository } = useRepositories()
  const navigate = useNavigate()

  const [params, setParams] = useState<MonsterParams | null>(null)
  const [wins, setWins] = useState(0)
  const [achievementCount, setAchievementCount] = useState(0)
  const [shareOpen, setShareOpen] = useState(false)

  useEffect(() => {
    if (!user) return
    let active = true
    generateMonster(user.email).then(({ params }) => {
      if (active) setParams(params)
    })
    return () => {
      active = false
    }
  }, [user])

  useEffect(() => {
    if (!user) return
    let active = true
    battlesRepository.list(user.id).then((list) => {
      if (active) setWins(list.filter(battle => battle.outcome === 'win').length)
    }).catch(() => {
      if (active) setWins(0)
    })
    achievementsRepository.listUnlocked(user.id).then((unlocked) => {
      if (active) setAchievementCount(unlocked.length)
    }).catch(() => {
      if (active) setAchievementCount(0)
    })
    return () => {
      active = false
    }
  }, [user, battlesRepository, achievementsRepository])

  if (!user) return null

  const archetypeInfo = ARCHETYPES.find(archetype => archetype.key === user.archetype)
  const evolution = getEvolutionStage(metrics)
  const evoLabel = `Evo ${evolution}/3`
  const level = computeLevel({
    expertise: metrics.expertise,
    wins,
    achievements: achievementCount,
  })

  return (
    <div className="bg-background flex flex-col">
      <header className="page-header flex items-start justify-between gap-3 px-5 py-4">
        <div className="min-w-0">
          <p className="text-tech text-[9px]">Bienvenid@</p>
          <h1 className="text-lg font-bold text-white truncate">{user.name}</h1>
        </div>
        <div className="flex flex-col items-end gap-2">
          <span className="pixel-badge text-[9px] font-bold" style={{ color: '#4DC9FF' }}>
            {archetypeInfo?.name ?? user.archetype}
          </span>
          <div className="flex items-center gap-3">
            {isAdminRole(user.role) && (
              <Link to="/admin" className="text-tech hover:text-white text-[9px] transition-colors">
                Admin
              </Link>
            )}
            <button
              onClick={() => signOut().then(() => navigate('/login'))}
              className="text-tech hover:text-white text-[9px] transition-colors inline-flex items-center min-h-[44px] px-1"
            >
              Salir
            </button>
          </div>
        </div>
      </header>

      <main className="flex flex-col items-center gap-5 px-4 py-6">
        <section
          aria-label="Monstruo"
          className="w-full max-w-sm pixel-panel flex flex-col items-center gap-4 p-5 text-center"
        >
          <MonsterFrame borderColor="#F5F340" size={200}>
            {params ? (
              <MonsterCard params={params} archetype={user.archetype} evolution={evolution} size={164} />
            ) : (
              <MonsterSkeleton size={164} />
            )}
          </MonsterFrame>

          <div className="flex flex-col items-center gap-2">
            <p className="text-xl font-bold text-white">{params?.monsterName ?? '…'}</p>
            <p className="text-tech text-[10px]">
              Tipo: <span className="text-white">{params?.fullSpecies ?? '…'}</span>
            </p>
          </div>

          <div className="flex items-center gap-3 flex-wrap justify-center">
            {params && <RarityBadge rarity={params.rarity} />}
            <span className="text-accent text-[10px] font-bold">{evoLabel}</span>
            <span
              className="pixel-badge text-[9px] font-bold"
              style={{ color: '#F5F340' }}
            >
              Nv. {level}
            </span>
          </div>

          <div className="w-full">
            <EvolutionProgress metrics={metrics} />
          </div>
        </section>

        <section
          aria-label="Expertise"
          className="w-full max-w-sm pixel-panel flex flex-col gap-4 p-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="text-center flex-1">
              <p className="text-2xl font-bold text-accent">{metrics.expertise}</p>
              <p className="text-[9px] text-tech">Expertise total</p>
            </div>
            <div className="text-center flex-1">
              <p className="text-2xl font-bold text-secondary">{metrics.auraTech}</p>
              <p className="text-[9px] text-tech">Aura Tech</p>
            </div>
            <div className="text-center flex-1">
              <p className="text-2xl font-bold text-white">{level}</p>
              <p className="text-[9px] text-tech">Nivel</p>
            </div>
          </div>

          <h2 className="text-[10px] font-bold text-white">Expertise por arquetipo</h2>
          <ul className="grid grid-cols-2 gap-2">
            {ARCHETYPES.map((archetype) => {
              const value = metrics.expertiseByArchetype[archetype.key as Archetype] ?? 0
              const isOwn = archetype.key === user.archetype
              return (
                <li
                  key={archetype.key}
                  aria-label={`Expertise ${archetype.name}`}
                  className={[
                    'flex items-center justify-between gap-2 border px-2 py-2 min-w-0',
                    isOwn ? 'border-secondary bg-dark' : 'border-primary bg-surface',
                  ].join(' ')}
                  style={isOwn ? { borderColor: '#E20074' } : { borderColor: '#2F3C66' }}
                >
                  <span className="flex items-center gap-1 min-w-0">
                    <span aria-hidden="true">{archetype.icon}</span>
                    <span className="text-[8px] text-tech truncate">{archetype.name}</span>
                  </span>
                  <span className="text-[10px] font-bold text-accent">{value}</span>
                </li>
              )
            })}
          </ul>
        </section>

        <section
          aria-label="Accesos"
          className="w-full max-w-sm grid grid-cols-1 gap-3"
        >
          <Link
            to="/achievements"
            className="snes-button has-turquoise-color pixel-button-turquoise flex flex-col items-center justify-center gap-2 px-3 py-3 min-h-16 text-center"
          >
            <span className="text-xl leading-none" aria-hidden="true">🏆</span>
            <span>Logros · {achievementCount} conseguidos</span>
          </Link>
          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="snes-button has-phantom-color pixel-button-phantom flex flex-col items-center justify-center gap-2 px-3 py-3 min-h-16 text-center"
          >
            <span className="text-xl leading-none" aria-hidden="true">📤</span>
            <span>Tarjeta compartible</span>
          </button>
        </section>
      </main>

      <ShareCardModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        user={user}
        metrics={metrics}
      />
    </div>
  )
}
