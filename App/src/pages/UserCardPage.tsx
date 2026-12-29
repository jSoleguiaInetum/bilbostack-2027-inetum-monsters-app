import { useState, useEffect } from 'react'
import { useParams, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { useMetrics } from '../lib/MetricsProvider'
import { MonsterCard } from '../monster/MonsterCard'
import { MonsterFrame } from '../components/MonsterFrame'
import { MonsterSkeleton } from '../components/MonsterSkeleton'
import { EvolutionProgress } from '../components/EvolutionProgress'
import { ShareCardBody } from '../components/ShareCardModal'
import { RarityBadge } from '../monster/RarityBadge'
import { generateMonster } from '../monster/generator'
import { getEvolutionStage } from '../lib/evolution'
import { computeLevel } from '../lib/level'
import { useRepositories } from '../data/DataProvider'
import { DATA_MODE } from '../data/config'
import { DataError } from '../data/errors'
import { useFeatureFlags } from '../lib/FeatureFlagsProvider'
import { ARCHETYPES } from '../lib/constants'
import type { User } from '../auth/types'
import type { MonsterParams, Archetype } from '../monster/types'
import type { QRPayload } from '../qr/types'
import type { PlayerMetrics } from '../lib/metrics'

export function appShouldUseSyncBattles(mode: string, enabled: boolean): boolean {
  return mode === 'api' && enabled
}

export function UserCardPage() {
  const { id } = useParams<{ id: string }>()
  const location = useLocation()
  const navigate = useNavigate()
  const { user, getUserById } = useAuth()
  const { contacts, battles, metrics: metricsRepository, achievements, syncBattles } = useRepositories()

  const { addMetricsReward } = useMetrics()
  const { isEnabled } = useFeatureFlags()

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
  const [myBattleOutcome, setMyBattleOutcome] = useState<'win' | 'loss' | 'draw' | null>(null)
  const [relationshipLoaded, setRelationshipLoaded] = useState(false)
  const [challenging, setChallenging] = useState(false)
  const [challengeError, setChallengeError] = useState<string | null>(null)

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
      setMyBattleOutcome(null)
      setRelationshipLoaded(false)
      return
    }

    let active = true
    setRelationshipLoaded(false)
    Promise.allSettled([
      contacts.isContact(user.id, targetId),
      battles.hasFought(user.id, targetId),
      battles.list(user.id),
    ]).then(([contactResult, foughtResult, listResult]) => {
      if (!active) return
      setConnected(contactResult.status === 'fulfilled' ? contactResult.value : false)
      setAlreadyFought(foughtResult.status === 'fulfilled' ? foughtResult.value : false)
      if (listResult.status === 'fulfilled') {
        const battle = listResult.value.find(item => item.opponentId === targetId)
        setMyBattleOutcome(battle ? battle.outcome : null)
      } else {
        setMyBattleOutcome(null)
      }
      setRelationshipLoaded(true)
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

  const fromScan = Boolean(payloadFromState) || hasStateContact
  const fromContacts = Boolean((location.state as { fromContacts?: boolean } | null)?.fromContacts)
  const contactCardOnly = fromContacts && !fromScan
  const showCombat = Boolean(payloadFromState) && !connected && !alreadyFought && targetId !== user?.id
  const syncEnabled = appShouldUseSyncBattles(DATA_MODE, isEnabled('syncBattles'))
  const contactFriend = myBattleOutcome === null
    ? { icon: '🤝', text: 'Contactasteis pacíficamente' }
    : myBattleOutcome === 'win'
      ? { icon: '⚔️👑', text: 'Le venciste limpiamente en combate singular (o eso quieres que crean)' }
      : myBattleOutcome === 'draw'
        ? { icon: '⚔️🤗', text: 'Aprendiste otra forma de no ganar un combate' }
        : { icon: '⚔️💀', text: 'Aprendiste otra forma de no ganar un combate' }
  const shareUser: User | null = userFromStore ?? (
    targetId && targetEmail && targetName
      ? {
          id: targetId,
          email: targetEmail,
          name: targetName,
          archetype: targetArchetype,
          role: 'participant',
          createdAt: '',
        }
      : null
  )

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

  async function handleCombat() {
    if (!user || !targetId) return
    if (!syncEnabled) {
      navigate(`/battle/${targetId}`, {
        state: { name: targetName, email: targetEmail, archetype: targetArchetype },
      })
      return
    }
    setChallenging(true)
    setChallengeError(null)
    try {
      const result = await syncBattles.challenge(targetId)
      if (result.status === 'active') {
        navigate(`/battle/sync/${result.roomId}`, { replace: true })
      } else {
        navigate(`/battle/waiting/${result.roomId}`, {
          state: {
            opponentId: targetId,
            opponentName: targetName,
            opponentEmail: targetEmail,
            opponentArchetype: targetArchetype,
            expiresAt: result.expiresAt,
          },
        })
      }
    } catch (error) {
      const code = error instanceof DataError ? error.code : 'UNKNOWN'
      if (code === 'OPPONENT_BUSY') setChallengeError(`No es posible retar a ${targetName}`)
      else if (code === 'ALREADY_FOUGHT') setChallengeError(`Ya has combatido con ${targetName}`)
      else if (code === 'YOU_ARE_BUSY') setChallengeError('Resuelve tu reto o combate pendiente')
      else if (code === 'NOT_FOUND') setChallengeError('No se pudo encontrar a este participante')
      else if (code === 'VALIDATION') setChallengeError('No puedes retarte a ti mismo')
      else setChallengeError('No se pudo iniciar el reto. Inténtalo de nuevo.')
    } finally {
      setChallenging(false)
    }
  }

  return (
    <div className="bg-background flex flex-col min-h-screen">
      <header className="page-header flex items-start justify-between gap-3 px-5 py-4">
        <div className="min-w-0">
          <p className="text-tech text-[9px]">{fromScan ? 'QR escaneado' : 'Contacto'}</p>
          <h1 className="text-lg font-bold text-white truncate">{targetName ?? 'Participante encontrado'}</h1>
        </div>
        <div className="flex flex-col items-end gap-2">
          {!contactCardOnly && (
            <span className="pixel-badge text-[9px] font-bold" style={{ color: '#4DC9FF' }}>
              {archetypeInfo?.name ?? targetArchetype}
            </span>
          )}
          {!fromScan && (
            <button
              type="button"
              onClick={() => navigate('/contacts')}
              className="text-tech hover:text-white text-[9px] transition-colors inline-flex items-center min-h-[44px] px-1"
            >
              ← Contactos
            </button>
          )}
        </div>
      </header>

      <main className="flex flex-col items-center gap-5 px-4 py-6">
        {contactCardOnly ? (
          <div
            className="w-full max-w-sm p-2 rounded-xl"
            style={{
              background: 'linear-gradient(135deg, #1B223B 0%, #2B1840 55%, #C2185B 100%)',
              border: '4px solid #F5F340',
            }}
          >
            <div className="flex flex-col gap-4 p-3">
              <section
                aria-label="Contacto"
                className="flex flex-col items-center gap-2 text-center"
              >
                <p className="text-xl font-bold text-white">{targetName ?? shareUser?.name ?? '…'}</p>
                <span className="pixel-badge text-[9px] font-bold" style={{ color: '#4DC9FF' }}>
                  {archetypeInfo?.name ?? targetArchetype}
                </span>
              </section>

              <section
                aria-label="Monstruo"
                className="flex flex-col items-center gap-3 text-center"
              >
                <div className="py-3">
                  <MonsterFrame borderColor="#F5F340" size={180}>
                    {params ? (
                      <MonsterCard params={params} archetype={targetArchetype} evolution={evolution} size={148} />
                    ) : (
                      <MonsterSkeleton size={148} />
                    )}
                  </MonsterFrame>
                </div>

                <div className="flex flex-col items-center gap-2">
                  <p className="text-lg font-bold text-white">{params?.monsterName ?? '…'}</p>
                  <p className="text-tech text-[10px]">{params?.fullSpecies ?? '…'}</p>
                  <span
                    className="pixel-badge text-[9px] font-bold"
                    style={{ color: '#F5F340' }}
                  >
                    Nv. {targetLevel ?? '…'}
                  </span>
                </div>

                {targetMetrics && (
                  <div className="mt-2 grid w-full grid-cols-2 gap-2">
                    <div className="flex min-h-20 flex-col items-center justify-between gap-3 rounded border border-[#4A5A8A] bg-black/20 px-1 pt-2 pb-4 text-center">
                      <p className="flex min-h-7 items-end justify-center text-[8px] leading-tight text-tech">Expertise</p>
                      <p className="text-lg font-bold leading-none text-accent">{targetMetrics.expertise}</p>
                    </div>
                    <div className="flex min-h-20 flex-col items-center justify-between gap-3 rounded border border-[#4A5A8A] bg-black/20 px-1 pt-2 pb-4 text-center">
                      <p className="flex min-h-7 items-end justify-center text-[8px] leading-tight text-tech">Aura Tech</p>
                      <p className="text-lg font-bold leading-none text-secondary">{targetMetrics.auraTech}</p>
                    </div>
                  </div>
                )}

                <div className="mt-2 mb-2 flex w-full items-center gap-2" aria-hidden="true">
                  <span className="h-px flex-1 bg-[#4A5A8A]" />
                  <span className="flex items-center justify-center text-[28px] leading-none">{contactFriend.icon}</span>
                  <span className="h-px flex-1 bg-[#4A5A8A]" />
                </div>
                <p className="text-[10px] text-tech text-center">{contactFriend.text}</p>
              </section>
            </div>
          </div>
        ) : (
          <>
        <section
          aria-label="Monstruo"
          className="w-full max-w-sm pixel-panel flex flex-col items-center gap-4 p-5 text-center"
        >
          <MonsterFrame borderColor="#F5F340" size={200}>
            {params ? (
              <MonsterCard params={params} archetype={targetArchetype} evolution={evolution} size={164} />
            ) : (
              <MonsterSkeleton size={164} />
            )}
          </MonsterFrame>

          <div className="flex flex-col items-center gap-2">
            <p className="text-xl font-bold text-white">{params?.monsterName ?? '…'}</p>
            <p className="text-tech text-[10px]">
              <span className="text-white">{params?.fullSpecies ?? '…'}</span>
            </p>
          </div>

          <div className="flex items-center gap-3 flex-wrap justify-center">
            {params && <RarityBadge rarity={params.rarity} />}
            {targetLevel !== null && (
              <span className="pixel-badge text-[9px] font-bold" style={{ color: '#F5F340' }}>
                Nv. {targetLevel}
              </span>
            )}
          </div>

          {targetMetrics && (
            <div className="w-full">
              <EvolutionProgress metrics={targetMetrics} />
            </div>
          )}
        </section>

        {targetMetrics && (
          <section
            aria-label="Expertise"
            className="w-full max-w-sm pixel-panel flex flex-col gap-4 p-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="text-center flex-1">
                <p className="text-[9px] text-tech">Expertise</p>
                <p className="text-2xl font-bold text-accent">{targetMetrics.expertise}</p>
              </div>
              <div className="text-center flex-1">
                <p className="text-[9px] text-tech">Aura Tech</p>
                <p className="text-2xl font-bold text-secondary">{targetMetrics.auraTech}</p>
              </div>
            </div>

            <h2 className="text-[10px] font-bold text-white">Expertise por arquetipo</h2>
            <ul className="flex flex-col gap-2">
              {ARCHETYPES.map((archetype) => {
                const value = targetMetrics.expertiseByArchetype[archetype.key as Archetype] ?? 0
                const isOwn = archetype.key === targetArchetype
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
        )}

        {relationshipLoaded && connected && (
          <p className="text-tech text-[10px] text-center">
            {alreadyFought ? '✅ Ya es tu contacto · ⚔️ Ya combatiste' : '✅ Ya es tu contacto'}
          </p>
        )}

        {relationshipLoaded && !connected && (
          <section
            aria-label="Acciones"
            className={[
              'w-full max-w-sm grid gap-3',
              showCombat ? 'grid-cols-1 min-[360px]:grid-cols-2' : 'grid-cols-1',
            ].join(' ')}
          >
            {showCombat && (
              <button
                onClick={handleCombat}
                disabled={challenging}
                className="snes-button has-rose-color flex flex-col items-center justify-center gap-2 px-3 py-3 min-h-16 text-center"
              >
                <span className="text-xl leading-none" aria-hidden="true">⚔️</span>
                <span>{challenging ? 'Retando…' : 'Combatir'}</span>
              </button>
            )}

            <button
              onClick={handleConnect}
              className="snes-button has-turquoise-color pixel-button-turquoise flex flex-col items-center justify-center gap-2 px-3 py-3 min-h-16 text-center"
            >
              <span className="text-xl leading-none" aria-hidden="true">🤝</span>
              <span>Añadir contacto</span>
            </button>
          </section>
        )}

        {challengeError && (
          <p role="alert" className="text-secondary text-[11px] text-center">{challengeError}</p>
        )}

        {shareUser && targetMetrics && (
          <section
            aria-label="Tarjeta"
            className="w-full max-w-sm pixel-panel flex flex-col p-5"
          >
            <h2 className="text-[10px] font-bold text-white">
              {targetId === user?.id ? '📤 Tu tarjeta' : `📤 Tarjeta de ${shareUser.name}`}
            </h2>
            <p className="mt-2 mb-4 text-[9px] text-tech">
              {targetId === user?.id ? 'Comparte tu monstruo en redes sociales' : 'Comparte su monstruo en redes sociales'}
            </p>
            <ShareCardBody
              user={shareUser}
              metrics={targetMetrics}
              isOwn={targetId === user?.id}
            />
          </section>
        )}
          </>
        )}
      </main>
    </div>
  )
}
