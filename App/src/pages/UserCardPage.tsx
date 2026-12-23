import { useState, useEffect } from 'react'
import { useParams, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { useMetrics } from '../lib/MetricsProvider'
import { MonsterCard } from '../monster/MonsterCard'
import { MonsterFrame } from '../components/MonsterFrame'
import { MonsterSkeleton } from '../components/MonsterSkeleton'
import { RarityBadge } from '../monster/RarityBadge'
import { generateMonster } from '../monster/generator'
import { getEvolutionStage } from '../lib/evolution'
import { computeLevel } from '../lib/level'
import { useRepositories } from '../data/DataProvider'
import { ARCHETYPES } from '../lib/constants'
import type { User } from '../auth/types'
import type { MonsterParams, Archetype } from '../monster/types'
import type { QRPayload } from '../qr/types'
import type { PlayerMetrics } from '../lib/metrics'

export function UserCardPage() {
  const { id } = useParams<{ id: string }>()
  const location = useLocation()
  const navigate = useNavigate()
  const { user, getUserById } = useAuth()
  const { contacts, battles, metrics: metricsRepository, achievements } = useRepositories()

  const { addMetricsReward } = useMetrics()

  const rawPayload = (location.state as { payload?: QRPayload })?.payload
  const payloadFromState = rawPayload?.type === 'person' ? rawPayload : undefined
  const stateContact = (location.state as { name?: string; email?: string; archetype?: Archetype } | null)
  const hasStateContact = Boolean(stateContact?.name && stateContact?.email)

  const [userFromStore, setUserFromStore] = useState<User | null>(null)
  const [lookupDone, setLookupDone] = useState(false)
  const targetEmail = payloadFromState?.email ?? stateContact?.email ?? userFromStore?.email ?? null
  const targetName = payloadFromState?.name ?? stateContact?.name ?? userFromStore?.name ?? null
  const targetArchetype = (payloadFromState?.archetype ?? stateContact?.archetype ?? userFromStore?.archetype ?? 'developer') as Archetype
  const targetId = payloadFromState?.userId ?? id ?? null

  const [params, setParams] = useState<MonsterParams | null>(null)
  const [targetMetrics, setTargetMetrics] = useState<PlayerMetrics | null>(null)
  const [targetLevel, setTargetLevel] = useState<number | null>(null)
  const [connected, setConnected] = useState(false)
  const [alreadyFought, setAlreadyFought] = useState(false)

  useEffect(() => {
    if (!id) {
      setUserFromStore(null)
      setLookupDone(true)
      return
    }

    let active = true
    setLookupDone(false)
    getUserById(id).then((found) => {
      if (!active) return
      setUserFromStore(found)
      setLookupDone(true)
    }).catch(() => {
      if (!active) return
      setUserFromStore(null)
      setLookupDone(true)
    })

    return () => {
      active = false
    }
  }, [id, getUserById])

  useEffect(() => {
    if (!targetEmail) return

    let active = true
    generateMonster(targetEmail).then(({ params }) => {
      if (active) setParams(params)
    })

    return () => {
      active = false
    }
  }, [targetEmail])

  useEffect(() => {
    if (!targetId) return

    let active = true
    metricsRepository.get(targetId).then((metrics) => {
      if (active) setTargetMetrics(metrics)
    }).catch(() => {
      if (active) setTargetMetrics(null)
    })

    return () => {
      active = false
    }
  }, [targetId, metricsRepository])

  useEffect(() => {
    if (userFromStore?.level !== undefined) {
      setTargetLevel(userFromStore.level)
      return
    }
    if (!targetId || !targetMetrics) {
      setTargetLevel(null)
      return
    }

    let active = true
    Promise.all([
      battles.list(targetId).catch(() => []),
      achievements.listUnlocked(targetId).catch(() => []),
    ]).then(([battleList, unlocked]) => {
      if (!active) return
      setTargetLevel(computeLevel({
        expertise: targetMetrics.expertise,
        wins: battleList.filter(battle => battle.outcome === 'win').length,
        achievements: unlocked.length,
      }))
    })

    return () => {
      active = false
    }
  }, [userFromStore, targetId, targetMetrics, battles, achievements])

  useEffect(() => {
    if (!user || !targetId) {
      setConnected(false)
      setAlreadyFought(false)
      return
    }

    let active = true
    contacts.isContact(user.id, targetId).then((value) => {
      if (active) setConnected(value)
    }).catch(() => {
      if (active) setConnected(false)
    })

    battles.hasFought(user.id, targetId).then((fought) => {
      if (active) setAlreadyFought(fought)
    }).catch(() => {
      if (active) setAlreadyFought(false)
    })

    return () => {
      active = false
    }
  }, [user, targetId, contacts, battles])

  if (!targetId || (!payloadFromState && !hasStateContact && lookupDone && !userFromStore)) {
    return (
      <div className="bg-background flex flex-col items-center justify-center gap-4 min-h-screen">
        <p className="text-4xl">🔍</p>
        <p className="text-white font-bold">Usuario no encontrado</p>
        <button onClick={() => navigate('/')} className="text-tech hover:text-white text-sm">
          ← Volver
        </button>
      </div>
    )
  }

  const archetypeInfo = ARCHETYPES.find(a => a.key === targetArchetype)
  const evolution = targetMetrics ? getEvolutionStage(targetMetrics) : 0

  async function handleConnect() {
    if (!user || !targetId || !targetName || !targetEmail) return
    const added = await contacts.add(user.id, {
      userId: targetId,
      name: targetName,
      email: targetEmail,
      archetype: targetArchetype,
    })
    if (added) {
      setConnected(true)
      await addMetricsReward('contact_add', targetArchetype)
    }
  }

  return (
    <div className="bg-background flex flex-col min-h-screen">
      <header className="page-header px-6 py-4">
        <p className="text-tech text-[9px]">QR escaneado</p>
        <h1 className="text-lg font-bold text-white">👤 Participante encontrado</h1>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center gap-6 px-6 py-8">
        <MonsterFrame borderColor="#E20074" size={220}>
          {params ? (
            <MonsterCard params={params} archetype={targetArchetype} evolution={evolution} size={180} />
          ) : (
            <MonsterSkeleton size={180} />
          )}
        </MonsterFrame>

        <div className="text-center flex flex-col items-center gap-1">
          <p className="text-xl font-bold text-white">{params?.monsterName ?? '…'}</p>
          <p className="text-tech text-[10px]">{params?.fullSpecies ?? '…'}</p>
        </div>

        <div className="flex items-center gap-2 flex-wrap justify-center">
          {params && <RarityBadge rarity={params.rarity} />}
          <span className="text-accent text-[10px] font-bold">Evo {evolution}/3</span>
        </div>

        <div className="text-center">
          <p className="text-white text-sm font-bold">
            {targetName} · {archetypeInfo?.name ?? targetArchetype}
          </p>
          {targetLevel !== null && (
            <p className="text-accent text-[10px] font-bold mt-1">🎖️ Nivel {targetLevel}</p>
          )}
          {targetMetrics && (
            <p className="text-tech text-[10px] mt-1">
              ⚡ {targetMetrics.expertise} Expertise · ✨ {targetMetrics.auraTech} Aura Tech
            </p>
          )}
        </div>

        {connected && alreadyFought ? (
          <p className="text-tech text-[10px] text-center">
            ✅ Ya es tu contacto · ⚔️ Ya combatiste
          </p>
        ) : (
          <div className={[
            'grid gap-3 w-full max-w-sm',
            connected ? 'grid-cols-1' : 'grid-cols-1 min-[360px]:grid-cols-2',
          ].join(' ')}>
            {!alreadyFought && (
              <button
                onClick={() => navigate(`/battle/${targetId}`, {
                  state: { name: targetName, email: targetEmail, archetype: targetArchetype }
                })}
                className="snes-button has-rose-color flex flex-col items-center justify-center gap-3 py-3 min-h-[44px]"
              >
                <span className="text-2xl leading-none">⚔️</span>
                <span className="leading-relaxed text-center">Combatir</span>
              </button>
            )}

            {!connected && (
              <button
                onClick={handleConnect}
                className="snes-button has-turquoise-color flex flex-col items-center justify-center gap-3 py-3 min-h-[44px]"
              >
                <span className="text-2xl leading-none">🤝</span>
                <span className="leading-relaxed text-center">Añadir contacto</span>
              </button>
            )}
          </div>
        )}
      </main>
    </div>
  )
}
