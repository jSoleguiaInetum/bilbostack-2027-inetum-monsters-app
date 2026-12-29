import { useState, useEffect } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { useMetrics } from '../lib/MetricsProvider'
import { useRepositories } from '../data/DataProvider'
import { ShareCardModal } from '../components/ShareCardModal'
import type { Achievement, AchievementContext } from '../lib/achievements'

export function AchievementsPage() {
  const { user } = useAuth()
  const { metrics } = useMetrics()
  const { achievements, contacts, battles } = useRepositories()
  const [definitions, setDefinitions] = useState<Achievement[]>([])
  const [unlockedIds, setUnlockedIds] = useState<Set<string>>(new Set())
  const [context, setContext] = useState<AchievementContext | null>(null)
  const [shareAchievement, setShareAchievement] = useState<Achievement | null>(null)

  useEffect(() => {
    if (!user) return

    let active = true
    Promise.all([
      achievements.listDefinitions(),
      achievements.listUnlocked(user.id),
      contacts.list(user.id),
      battles.list(user.id),
    ]).then(([availableAchievements, unlocked, allContacts, allBattles]) => {
      if (!active) return
      setDefinitions(availableAchievements)
      setUnlockedIds(new Set(unlocked.map(achievement => achievement.id)))
      setContext({
        userId: user.id,
        metrics,
        contactCount: allContacts.length,
        battleCount: allBattles.length,
        battleWins: allBattles.filter(battle => battle.outcome === 'win').length,
        uniqueArchetypesContacted: new Set(allContacts.map(contact => contact.archetype)).size,
      })
    }).catch(() => {
      if (!active) return
      setDefinitions([])
      setUnlockedIds(new Set())
      setContext(null)
    })

    return () => {
      active = false
    }
  }, [user, metrics, achievements, contacts, battles])

  if (!user) return null

  // Los logros desbloqueados se muestran primero; dentro de cada grupo se
  // mantiene el orden de definición (sort estable).
  const visibleAchievements = definitions
    .filter(a => !a.hidden || unlockedIds.has(a.id))
    .sort((a, b) => Number(unlockedIds.has(b.id)) - Number(unlockedIds.has(a.id)))

  return (
    <div className="bg-background flex flex-col min-h-screen">
      <header className="page-header px-6 py-4">
        <h1 className="text-lg font-bold text-white">🏆 Logros</h1>
        <p className="text-tech text-[9px] mt-1">{unlockedIds.size} / {definitions.length} desbloqueados</p>
      </header>

      <main className="flex-1 px-4 py-4">
        <div className="grid grid-cols-2 gap-3">
          {visibleAchievements.map(achievement => {
            const isUnlocked = unlockedIds.has(achievement.id)
            return (
              <button
                key={achievement.id}
                type="button"
                disabled={!isUnlocked}
                onClick={() => isUnlocked && setShareAchievement(achievement)}
                aria-label={isUnlocked ? `Compartir ${achievement.name}` : `${achievement.name} (bloqueado)`}
                className="flex flex-col items-center justify-center gap-2 p-3 min-h-32 text-center transition-all"
                style={
                  isUnlocked
                    ? { backgroundColor: '#232D4B', border: '2px solid #F5F340' }
                    : { backgroundColor: '#1E2742', border: '2px solid #3B486E', cursor: 'default' }
                }
              >
                <span className={`text-3xl leading-none ${isUnlocked ? '' : 'grayscale'}`}>
                  {isUnlocked ? achievement.icon : '🔒'}
                </span>
                <span className={`text-[10px] font-bold leading-relaxed ${isUnlocked ? 'text-white' : 'text-[#94A3B8]'}`}>
                  {achievement.name}
                </span>
                {isUnlocked ? (
                  <span className="text-accent text-[8px]">+2 Aura Tech</span>
                ) : (
                  <span className="text-[#525B6C] text-[8px] italic leading-relaxed">{achievement.description}</span>
                )}
              </button>
            )
          })}
        </div>

        <div className="mt-6 p-3 border border-primary bg-surface" style={{ borderColor: '#4A5A8A' }}>
          <p className="text-tech text-[9px] mb-2 text-center">Progreso</p>
          <div className="flex gap-4 justify-center text-[9px]">
            <span className="text-tech">👥 {context?.contactCount ?? 0} contactos</span>
            <span className="text-tech">⚔️ {context?.battleCount ?? 0} combates</span>
            <span className="text-tech">🏆 {context?.battleWins ?? 0} victorias</span>
          </div>
        </div>
      </main>

      <ShareCardModal
        open={shareAchievement !== null}
        onClose={() => setShareAchievement(null)}
        user={user}
        metrics={metrics}
        featuredAchievementId={shareAchievement?.id}
        achievement={shareAchievement ?? undefined}
      />
    </div>
  )
}
