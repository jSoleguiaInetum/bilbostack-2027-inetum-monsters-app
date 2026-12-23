import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react'
import { emptyMetrics, type PlayerMetrics, type ActionType } from './metrics'
import type { AchievementContext, UnlockedAchievement } from './achievements'
import type { Mission } from './missions'
import { AchievementToast } from '../components/AchievementToast'
import { MissionToast } from '../components/MissionToast'
import { ContactNoticeToast, type ContactNotice } from '../components/ContactNoticeToast'
import { useAuth } from '../auth/AuthProvider'
import { useRepositories } from '../data/DataProvider'
import { DATA_MODE } from '../data/config'
import { getSeenAt, setSeenAt } from '../data/local/seen-state'
import { useFeatureFlags } from './FeatureFlagsProvider'
import { generateMonster } from '../monster/generator'
import type { Archetype } from '../monster/types'

interface MetricsContextValue {
  metrics: PlayerMetrics
  addMetricsReward: (
    action: ActionType,
    contactArchetype?: Archetype,
    expertiseArchetype?: Archetype,
  ) => Promise<PlayerMetrics>
  refreshMetrics: () => Promise<void>
}

const MetricsContext = createContext<MetricsContextValue | null>(null)

const MAX_ACHIEVEMENT_PASSES = 12
const CONTACT_POLL_MS = 30_000

export function MetricsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const { isEnabled } = useFeatureFlags()
  const {
    metrics: metricsRepository,
    contacts: contactsRepository,
    battles: battlesRepository,
    achievements: achievementsRepository,
    missions: missionsRepository,
    inventory: inventoryRepository,
  } = useRepositories()
  const [metrics, setMetrics] = useState<PlayerMetrics>(emptyMetrics())
  const [toastQueue, setToastQueue] = useState<UnlockedAchievement[]>([])
  const [currentToast, setCurrentToast] = useState<UnlockedAchievement | null>(null)
  const [missionQueue, setMissionQueue] = useState<Mission[]>([])
  const [currentMission, setCurrentMission] = useState<Mission | null>(null)
  const [noticeQueue, setNoticeQueue] = useState<ContactNotice[]>([])
  const [currentNotice, setCurrentNotice] = useState<ContactNotice | null>(null)

  useEffect(() => {
    if (!user) {
      setMetrics(emptyMetrics())
      setNoticeQueue([])
      setCurrentNotice(null)
      return
    }

    let active = true
    ;(async () => {
      try {
        let current = await metricsRepository.get(user.id)
        if (current.history.length === 0) {
          const { params } = await generateMonster(user.email)
          current = await metricsRepository.initialize(user.id, params.rarity.name, user.archetype)
        }
        if (active) setMetrics(current)
      } catch {
        if (active) setMetrics(emptyMetrics())
      }
    })()

    return () => {
      active = false
    }
  }, [user, metricsRepository])

  useEffect(() => {
    if (!currentToast && toastQueue.length > 0) {
      setCurrentToast(toastQueue[0])
      setToastQueue(q => q.slice(1))
    }
  }, [currentToast, toastQueue])

  useEffect(() => {
    if (!currentMission && missionQueue.length > 0) {
      setCurrentMission(missionQueue[0])
      setMissionQueue(q => q.slice(1))
    }
  }, [currentMission, missionQueue])

  useEffect(() => {
    if (!currentNotice && noticeQueue.length > 0) {
      setCurrentNotice(noticeQueue[0])
      setNoticeQueue(q => q.slice(1))
    }
  }, [currentNotice, noticeQueue])

  const handleAchievementCheck = useCallback(async (
    updatedMetrics: PlayerMetrics,
  ): Promise<PlayerMetrics> => {
    if (!user) return updatedMetrics

    const [allContacts, allBattles] = await Promise.all([
      contactsRepository.list(user.id),
      battlesRepository.list(user.id),
    ])
    const baseContext = {
      userId: user.id,
      contactCount: allContacts.length,
      battleCount: allBattles.length,
      battleWins: allBattles.filter(b => b.outcome === 'win').length,
      uniqueArchetypesContacted: new Set(allContacts.map(c => c.archetype)).size,
    }

    let currentMetrics = updatedMetrics
    const newlyUnlocked: UnlockedAchievement[] = []

    for (let pass = 0; pass < MAX_ACHIEVEMENT_PASSES; pass++) {
      const context: AchievementContext = { ...baseContext, metrics: currentMetrics }
      const unlocked = await achievementsRepository.checkAndUnlock(user.id, context)
      if (unlocked.length === 0) break

      newlyUnlocked.push(...unlocked)
      for (const achievement of unlocked) {
        currentMetrics = await metricsRepository.addReward(
          user.id,
          'achievement',
          undefined,
          user.archetype,
        )
        if (achievement.objectId) {
          await inventoryRepository.add(user.id, {
            objectId: achievement.objectId,
            source: 'achievement',
          })
        }
      }
    }

    if (newlyUnlocked.length > 0) {
      setMetrics(currentMetrics)
      setToastQueue(q => [...q, ...newlyUnlocked])
    }

    return currentMetrics
  }, [user, contactsRepository, battlesRepository, achievementsRepository, metricsRepository, inventoryRepository])

  const handleProgressCheck = useCallback(async (
    updatedMetrics: PlayerMetrics,
  ): Promise<PlayerMetrics> => {
    const afterAchievements = await handleAchievementCheck(updatedMetrics)
    if (!user || !isEnabled('missions')) return afterAchievements

    const result = await missionsRepository.checkAndComplete(user.id)
    if (result.completed.length === 0) return afterAchievements

    setMetrics(result.metrics)
    setMissionQueue(q => [...q, ...result.completed])
    return handleAchievementCheck(result.metrics)
  }, [user, isEnabled, missionsRepository, handleAchievementCheck])

  const refreshMetrics = useCallback(async () => {
    if (!user) return
    const current = await metricsRepository.get(user.id)
    setMetrics(current)
    await handleProgressCheck(current)
  }, [user, metricsRepository, handleProgressCheck])

  const addMetricsRewardCb = useCallback(async (
    action: ActionType,
    contactArchetype?: Archetype,
    expertiseArchetype?: Archetype,
  ): Promise<PlayerMetrics> => {
    if (!user) return metrics
    const updated = await metricsRepository.addReward(
      user.id,
      action,
      contactArchetype,
      user.archetype,
      expertiseArchetype,
    )
    setMetrics(updated)
    return handleProgressCheck(updated)
  }, [user, metrics, metricsRepository, handleProgressCheck])

  // Sondeo de contactos espejados (solo modo api y con la pestaña visible):
  // avisa al receptor de que le han añadido y sincroniza la recompensa que el
  // servidor ya le ha aplicado.
  useEffect(() => {
    if (!user || DATA_MODE !== 'api') return

    let cancelled = false

    const check = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const list = await contactsRepository.list(user.id)
        if (cancelled) return

        const seen = getSeenAt(user.id)
        // Primera vez en este dispositivo: no anunciar historial antiguo, pero
        // sí los contactos espejados muy recientes (ventana de 2 ticks) para no
        // perder el que acaba de ocurrir mientras se prueba.
        const baseline = seen ?? new Date(Date.now() - CONTACT_POLL_MS * 2).toISOString()
        const unseen = list
          .filter(contact => contact.origin === 'mirror' && contact.connectedAt > baseline)
          .sort((a, b) => a.connectedAt.localeCompare(b.connectedAt))

        if (unseen.length === 0) {
          if (seen === null) setSeenAt(user.id, new Date().toISOString())
          return
        }

        setSeenAt(user.id, unseen[unseen.length - 1].connectedAt)
        setNoticeQueue(q => [
          ...q,
          ...unseen.map(contact => ({ userId: contact.userId, name: contact.name })),
        ])
        void refreshMetrics()
      } catch {
        /* red/BD no disponibles: reintentar en el siguiente tick */
      }
    }

    void check()
    const interval = window.setInterval(() => { void check() }, CONTACT_POLL_MS)
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void check()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelled = true
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [user, contactsRepository, refreshMetrics])

  return (
    <MetricsContext value={{ metrics, addMetricsReward: addMetricsRewardCb, refreshMetrics }}>
      {children}
      <AchievementToast
        achievement={currentToast}
        onDismiss={() => setCurrentToast(null)}
      />
      <MissionToast
        mission={currentToast || toastQueue.length > 0 ? null : currentMission}
        onDismiss={() => setCurrentMission(null)}
      />
      {currentNotice && (
        <ContactNoticeToast
          notice={currentNotice}
          onDismiss={() => setCurrentNotice(null)}
        />
      )}
    </MetricsContext>
  )
}

export function useMetrics(): MetricsContextValue {
  const context = useContext(MetricsContext)
  if (!context) throw new Error('useMetrics debe usarse dentro de MetricsProvider')
  return context
}
