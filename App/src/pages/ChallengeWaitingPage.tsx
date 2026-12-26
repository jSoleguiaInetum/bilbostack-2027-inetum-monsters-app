import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { MonsterCard } from '../monster/MonsterCard'
import { MonsterFrame } from '../components/MonsterFrame'
import { MonsterSkeleton } from '../components/MonsterSkeleton'
import { RarityBadge } from '../monster/RarityBadge'
import { Spinner } from '../components/Spinner'
import { generateMonster } from '../monster/generator'
import { useRepositories } from '../data/DataProvider'
import { DataError } from '../data/errors'
import { useSyncBattles } from '../lib/SyncBattlesProvider'
import type { Archetype, MonsterParams } from '../monster/types'

type WaitingPhase = 'waiting' | 'declined' | 'expired'

interface WaitingLocationState {
  opponentId?: string
  opponentName?: string
  opponentEmail?: string
  opponentArchetype?: string
  expiresAt?: string
}

function formatRemaining(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

export function ChallengeWaitingPage() {
  const { roomId = '' } = useParams<{ roomId: string }>()
  const location = useLocation()
  const navigate = useNavigate()
  const { subscribe, clockOffset } = useSyncBattles()
  const { syncBattles } = useRepositories()
  const state = (location.state as WaitingLocationState | null) ?? {}
  const opponentName = state.opponentName ?? 'el rival'
  const opponentEmail = state.opponentEmail ?? null
  const opponentArchetype = (state.opponentArchetype ?? 'developer') as Archetype

  const initialExpiresAt = (() => {
    if (!state.expiresAt) return null
    const parsed = new Date(state.expiresAt).getTime()
    return Number.isFinite(parsed) ? parsed : null
  })()

  const [phase, setPhase] = useState<WaitingPhase>('waiting')
  const [expiresAt, setExpiresAt] = useState<number | null>(initialExpiresAt)
  const [nowTick, setNowTick] = useState(() => Date.now())
  const [cancelling, setCancelling] = useState(false)
  const [params, setParams] = useState<MonsterParams | null>(null)

  const cancelRequestedRef = useRef(false)
  const navigatedRef = useRef(false)

  const goToRoom = () => {
    if (navigatedRef.current) return
    navigatedRef.current = true
    navigate(`/battle/sync/${roomId}`, { replace: true })
  }

  useEffect(() => {
    const unsubscribe = subscribe((event) => {
      if (event.type === 'pending') {
        const found = event.challenges.find((item) => item.roomId === roomId)
        if (found) setExpiresAt(new Date(found.expiresAt).getTime())
        return
      }
      if (event.type === 'active' || event.type === 'room_started') {
        if (event.roomId === roomId) goToRoom()
        return
      }
      if (event.type === 'challenge_resolved' && event.roomId === roomId) {
        if (event.reason === 'accepted') goToRoom()
        else if (event.reason === 'declined') setPhase('declined')
        else setPhase('expired')
      }
    })
    return unsubscribe
  }, [subscribe, roomId]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (initialExpiresAt !== null) return
    let active = true
    syncBattles.getChallenge(roomId).then((challenge) => {
      if (!active) return
      if (challenge.status === 'active') {
        goToRoom()
      } else if (challenge.status === 'pending') {
        setExpiresAt(new Date(challenge.expiresAt).getTime())
      } else {
        setPhase('expired')
      }
    }).catch((error) => {
      if (!active) return
      if (error instanceof DataError && (error.code === 'NOT_FOUND' || error.code === 'ROOM_EXPIRED')) {
        setPhase('expired')
      }
    })
    return () => {
      active = false
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!opponentEmail) return
    let active = true
    generateMonster(opponentEmail).then(({ params: generated }) => {
      if (active) setParams(generated)
    }).catch(() => {
      if (active) setParams(null)
    })
    return () => {
      active = false
    }
  }, [opponentEmail])

  useEffect(() => {
    if (phase !== 'waiting') return
    const timer = window.setInterval(() => setNowTick(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [phase])

  const remainingMs = expiresAt === null ? null : Math.max(0, expiresAt - (nowTick + clockOffset))

  useEffect(() => {
    if (phase !== 'waiting' || remainingMs === null || remainingMs > 0) return
    setPhase('expired')
    if (!cancelRequestedRef.current) {
      cancelRequestedRef.current = true
      void syncBattles.cancel(roomId).catch(() => {})
    }
  }, [phase, remainingMs, roomId, syncBattles])

  const handleCancel = async () => {
    setCancelling(true)
    cancelRequestedRef.current = true
    await syncBattles.cancel(roomId).catch(() => {})
    navigate('/', { replace: true })
  }

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-6 px-6 py-8">
      <header className="page-header w-full -mx-6 px-6 py-4">
        <h1 className="text-base font-bold text-accent text-center">⚔️ COMBATE ⚔️</h1>
      </header>

      {phase === 'waiting' && (
        <>
          <MonsterFrame borderColor="#E20074" size={180}>
            {params ? (
              <MonsterCard params={params} archetype={opponentArchetype} evolution={0} size={148} />
            ) : (
              <MonsterSkeleton size={148} />
            )}
          </MonsterFrame>
          {params && <RarityBadge rarity={params.rarity} />}
          <div className="text-center flex flex-col items-center gap-2">
            <p className="text-white text-sm font-bold">{opponentName}</p>
            <div className="flex items-center gap-2">
              <Spinner size={16} />
              <p className="text-tech text-[10px]">Esperando a que {opponentName} acepte…</p>
            </div>
            {remainingMs !== null && (
              <p className="text-accent text-2xl font-bold mt-2">{formatRemaining(remainingMs)}</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => { void handleCancel() }}
            disabled={cancelling}
            className="snes-button has-ocean-color min-h-[44px]"
          >
            {cancelling ? 'Cancelando…' : 'Cancelar reto'}
          </button>
        </>
      )}

      {phase === 'declined' && (
        <>
          <p className="text-4xl" aria-hidden="true">💔</p>
          <p className="text-white text-xs font-bold text-center">
            {opponentName} ha rechazado el combate
          </p>
          <button
            type="button"
            onClick={() => navigate('/', { replace: true })}
            className="snes-button has-ocean-color min-h-[44px]"
          >
            Volver
          </button>
        </>
      )}

      {phase === 'expired' && (
        <>
          <p className="text-4xl" aria-hidden="true">⏳</p>
          <p className="text-white text-xs font-bold text-center">Sin respuesta</p>
          <button
            type="button"
            onClick={() => navigate('/', { replace: true })}
            className="snes-button has-ocean-color min-h-[44px]"
          >
            Volver
          </button>
        </>
      )}
    </div>
  )
}
