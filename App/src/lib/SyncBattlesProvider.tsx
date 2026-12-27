import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { useRepositories } from '../data/DataProvider'
import { DATA_MODE } from '../data/config'
import { DataError } from '../data/errors'
import type {
  ChallengeInfo,
  ChallengeResolvedReason,
} from '../data/ports'
import { useFeatureFlags } from './FeatureFlagsProvider'

export type InboxEvent =
  | { type: 'pending'; challenges: ChallengeInfo[] }
  | { type: 'active'; roomId: string }
  | { type: 'challenge'; info: ChallengeInfo }
  | { type: 'challenge_resolved'; roomId: string; reason: ChallengeResolvedReason }
  | { type: 'room_started'; roomId: string }

export interface SyncBattlesContextValue {
  connected: boolean
  challenges: ChallengeInfo[]
  activeRoomId: string | null
  clockOffset: number
  acceptChallenge(roomId: string): Promise<void>
  declineChallenge(roomId: string): Promise<void>
  dismissChallenge(roomId: string): void
  dismissActiveRoom(): void
  /** Retira el banner de sala activa cuando la sala termina o se cancela. */
  endRoom(roomId: string): void
  subscribe(listener: (event: InboxEvent) => void): () => void
}

const SyncBattlesContext = createContext<SyncBattlesContextValue | null>(null)

export function useSyncBattles(): SyncBattlesContextValue {
  const context = useContext(SyncBattlesContext)
  if (!context) {
    throw new Error('useSyncBattles debe usarse dentro de SyncBattlesProvider')
  }
  return context
}

function isExpired(info: ChallengeInfo, clockOffset: number): boolean {
  return new Date(info.expiresAt).getTime() <= Date.now() + clockOffset
}

function secondsLabel(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

export function SyncBattlesProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const { syncBattles } = useRepositories()
  const { loading: flagsLoading, isEnabled } = useFeatureFlags()
  const navigate = useNavigate()
  const navigateRef = useRef(navigate)
  navigateRef.current = navigate

  const active = DATA_MODE === 'api' && !flagsLoading && isEnabled('syncBattles') && user !== null

  const [connected, setConnected] = useState(false)
  const [challenges, setChallenges] = useState<ChallengeInfo[]>([])
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null)
  const [clockOffset, setClockOffset] = useState(0)

  const clockOffsetRef = useRef(0)
  const listenersRef = useRef<Set<(event: InboxEvent) => void>>(new Set())

  const notify = useCallback((event: InboxEvent) => {
    for (const listener of listenersRef.current) {
      try {
        listener(event)
      } catch {
        // Un listener roto no debe afectar al resto.
      }
    }
  }, [])

  useEffect(() => {
    if (!active) {
      setConnected((prev) => (prev ? false : prev))
      setChallenges((prev) => (prev.length === 0 ? prev : []))
      setActiveRoomId((prev) => (prev === null ? prev : null))
      setClockOffset((prev) => (prev === 0 ? prev : 0))
      clockOffsetRef.current = 0
      return
    }

    let disposed = false
    let attempt = 0
    let timer: number | undefined
    let closeSocket: (() => void) | undefined
    let isOpen = false

    const updateOffset = (serverNow: number) => {
      const offset = serverNow - Date.now()
      clockOffsetRef.current = offset
      setClockOffset(offset)
    }

    const connect = () => {
      if (disposed) return
      closeSocket = syncBattles.connectInbox({
        onOpen: () => {
          isOpen = true
          setConnected(true)
        },
        onClose: () => {
          isOpen = false
          setConnected(false)
          if (disposed) return
          const delay = Math.min(5_000, 1_000 * 2 ** Math.min(attempt, 3))
          attempt += 1
          timer = window.setTimeout(connect, delay)
        },
        onServerNow: updateOffset,
        onPending: (list) => {
          attempt = 0
          setChallenges(list.filter((item) => !isExpired(item, clockOffsetRef.current)))
          notify({ type: 'pending', challenges: list })
        },
        onActive: (roomId) => {
          attempt = 0
          setActiveRoomId(roomId)
          notify({ type: 'active', roomId })
        },
        onChallenge: (info) => {
          attempt = 0
          setChallenges((prev) => (
            prev.some((item) => item.roomId === info.roomId) ? prev : [...prev, info]
          ))
          notify({ type: 'challenge', info })
        },
        onResolved: (roomId, reason) => {
          setChallenges((prev) => prev.filter((item) => item.roomId !== roomId))
          // 'accepted' mantiene el banner (la sala acaba de abrirse); el resto
          // de razones (incluida 'finished' al terminar el combate) lo retira.
          if (reason !== 'accepted') {
            setActiveRoomId((prev) => (prev === roomId ? null : prev))
          }
          notify({ type: 'challenge_resolved', roomId, reason })
        },
        onRoomStarted: (roomId) => {
          setActiveRoomId(roomId)
          notify({ type: 'room_started', roomId })
        },
      })
    }

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && !isOpen) {
        window.clearTimeout(timer)
        attempt = 0
        closeSocket?.()
        connect()
      }
    }

    connect()
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      disposed = true
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibility)
      closeSocket?.()
    }
  }, [active, syncBattles, user?.id, notify])

  const acceptChallenge = useCallback(async (roomId: string) => {
    try {
      await syncBattles.accept(roomId)
      setChallenges((prev) => prev.filter((item) => item.roomId !== roomId))
      setActiveRoomId((prev) => (prev === roomId ? null : prev))
      navigateRef.current(`/battle/sync/${roomId}`, { replace: true })
    } catch (error) {
      if (error instanceof DataError && (error.code === 'ROOM_EXPIRED' || error.code === 'NOT_FOUND')) {
        setChallenges((prev) => prev.filter((item) => item.roomId !== roomId))
      }
      throw error
    }
  }, [syncBattles])

  const declineChallenge = useCallback(async (roomId: string): Promise<void> => {
    setChallenges((prev) => prev.filter((item) => item.roomId !== roomId))
    try {
      await syncBattles.decline(roomId)
    } catch {
      // Rechazo optimista: si el reto ya caducó no hay nada que hacer.
    }
  }, [syncBattles])

  const dismissChallenge = useCallback((roomId: string) => {
    setChallenges((prev) => prev.filter((item) => item.roomId !== roomId))
  }, [])

  const dismissActiveRoom = useCallback(() => {
    setActiveRoomId(null)
  }, [])

  const endRoom = useCallback((roomId: string) => {
    setActiveRoomId((prev) => (prev === roomId ? null : prev))
  }, [])

  const subscribe = useCallback((listener: (event: InboxEvent) => void) => {
    listenersRef.current.add(listener)
    return () => {
      listenersRef.current.delete(listener)
    }
  }, [])

  const value = useMemo<SyncBattlesContextValue>(() => ({
    connected,
    challenges,
    activeRoomId,
    clockOffset,
    acceptChallenge,
    declineChallenge,
    dismissChallenge,
    dismissActiveRoom,
    endRoom,
    subscribe,
  }), [
    connected,
    challenges,
    activeRoomId,
    clockOffset,
    acceptChallenge,
    declineChallenge,
    dismissChallenge,
    dismissActiveRoom,
    endRoom,
    subscribe,
  ])

  return (
    <SyncBattlesContext value={value}>
      {children}
      <ChallengeModal />
      <ActiveRoomBanner />
    </SyncBattlesContext>
  )
}

export function ChallengeModal() {
  const { challenges, clockOffset, acceptChallenge, declineChallenge, dismissChallenge } = useSyncBattles()
  const location = useLocation()
  const challenge = challenges[0] ?? null
  const roomId = challenge?.roomId ?? null

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    setSubmitting(false)
    setError(null)
    setNow(Date.now())
  }, [roomId])

  useEffect(() => {
    if (!roomId) return
    const timer = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [roomId])

  const remainingMs = challenge
    ? Math.max(0, new Date(challenge.expiresAt).getTime() - (now + clockOffset))
    : 0

  useEffect(() => {
    if (!challenge || submitting) return
    if (remainingMs <= 0) dismissChallenge(challenge.roomId)
  }, [challenge, remainingMs, submitting, dismissChallenge])

  if (!challenge || location.pathname.startsWith('/battle/sync/')) return null

  const handleAccept = async () => {
    setSubmitting(true)
    setError(null)
    try {
      await acceptChallenge(challenge.roomId)
    } catch (caught) {
      const code = caught instanceof DataError ? caught.code : 'UNKNOWN'
      if (code === 'ROOM_EXPIRED' || code === 'NOT_FOUND') setError('El reto ha caducado')
      else if (code === 'OPPONENT_BUSY') setError('Ya tienes un combate o reto activo')
      else setError('No se pudo aceptar el reto')
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[110] bg-black/80 flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Reto de combate"
        className="pixel-panel w-full max-w-sm p-4 flex flex-col gap-3"
      >
        <p className="text-2xl text-center" aria-hidden="true">⚔️</p>
        <p className="text-white text-xs font-bold text-center leading-relaxed">
          {challenge.from.name} te reta a un combate
        </p>
        <p className="text-accent text-[10px] text-center">{secondsLabel(remainingMs)}</p>
        {error && (
          <p className="text-secondary text-[10px] text-center" role="alert">{error}</p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => { void declineChallenge(challenge.roomId) }}
            disabled={submitting}
            className="snes-button has-ocean-color min-h-[44px] flex items-center justify-center"
          >
            Rechazar
          </button>
          <button
            type="button"
            onClick={() => { void handleAccept() }}
            disabled={submitting}
            className="snes-button has-rose-color min-h-[44px] flex items-center justify-center"
          >
            {submitting ? 'Aceptando…' : 'Aceptar'}
          </button>
        </div>
      </div>
    </div>
  )
}

export function ActiveRoomBanner() {
  const { activeRoomId, dismissActiveRoom } = useSyncBattles()
  const location = useLocation()
  const navigate = useNavigate()

  if (!activeRoomId || location.pathname.startsWith('/battle/sync/')) return null

  const handleEnter = () => {
    dismissActiveRoom()
    navigate(`/battle/sync/${activeRoomId}`)
  }

  return (
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[90] w-[calc(100%-2rem)] max-w-sm">
      <div className="snes-blockquote is-selected px-4 py-3">
        <div className="flex items-start gap-3">
          <span className="text-2xl leading-none" aria-hidden="true">⚔️</span>
          <div className="min-w-0 flex-1">
            <p className="text-accent text-[10px] font-bold">¡Combate iniciado!</p>
            <p className="text-white text-[11px] leading-relaxed">Tu sala está lista</p>
          </div>
          <button
            type="button"
            onClick={dismissActiveRoom}
            aria-label="Cerrar aviso"
            className="flex items-center justify-center min-h-[44px] min-w-[44px] -my-2 -mr-2 text-tech hover:text-white text-sm leading-none cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>
        <button
          type="button"
          onClick={handleEnter}
          className="snes-button has-rose-color w-full mt-3 flex items-center justify-center gap-2 min-h-[44px]"
        >
          Entrar
        </button>
      </div>
    </div>
  )
}
