import { useEffect, useMemo, useState } from 'react'
import { useRepositories } from '../data/DataProvider'
import { Spinner } from '../components/Spinner'
import { ARCHETYPES } from '../lib/constants'
import type { User } from '../auth/types'
import type { AdminDashboard } from '../lib/dashboard'

export const ADMIN_REFRESH_MS = 30_000

function formatAverage(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1)
}

function StatCard({ icon, label, value }: { icon: string; label: string; value: string | number }) {
  return (
    <div className="rounded-lg border border-primary bg-surface px-4 py-3">
      <p className="text-[9px] text-gray-500">{icon} {label}</p>
      <p className="mt-2 text-xl font-bold text-tech md:text-2xl">{value}</p>
    </div>
  )
}

function ErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="py-12 text-center">
      <p className="mb-4 text-4xl">📡</p>
      <p className="mb-2 font-bold text-white">No se pudo cargar el panel</p>
      <p className="mb-6 text-xs text-gray-500">Revisa tu conexión e intenta de nuevo.</p>
      <button onClick={onRetry} className="snes-button has-rose-color">
        Reintentar
      </button>
    </div>
  )
}

/**
 * Inicio del panel de administración: estadísticas globales del evento y
 * reparto de participantes por arquetipo y por rol. El resto de secciones
 * (usuarios, feature flags, logros, objetos y QRs) tienen su propia página.
 */
export function AdminPage() {
  const { users: usersRepository, dashboard: dashboardRepository } = useRepositories()
  const [users, setUsers] = useState<User[] | null>(null)
  const [dashboard, setDashboard] = useState<AdminDashboard | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true

    async function load(showLoading: boolean) {
      if (showLoading) setLoading(true)

      try {
        const [nextUsers, nextDashboard] = await Promise.all([
          usersRepository.list(),
          dashboardRepository.getAdminOverview(),
        ])
        if (!active) return
        setUsers(nextUsers)
        setDashboard(nextDashboard)
        setError(false)
      } catch {
        if (!active) return
        setError(true)
      } finally {
        if (active) setLoading(false)
      }
    }

    void load(true)
    const interval = window.setInterval(() => {
      void load(false)
    }, ADMIN_REFRESH_MS)

    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [usersRepository, dashboardRepository, reloadKey])

  const breakdown = useMemo(() => {
    const list = users ?? []
    const byArchetype = ARCHETYPES.map(archetype => ({
      key: archetype.key,
      name: archetype.name,
      icon: archetype.icon,
      count: list.filter(candidate => candidate.archetype === archetype.key).length,
    })).filter(entry => entry.count > 0)
    const admins = list.filter(candidate => candidate.role === 'admin').length

    return {
      byArchetype,
      admins,
      participants: list.length - admins,
    }
  }, [users])

  if (loading && !users) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Spinner size={48} />
      </div>
    )
  }

  if (error && !users) {
    return (
      <div className="min-h-screen bg-background px-4 py-6 md:px-8 md:py-10">
        <ErrorState onRetry={() => setReloadKey(key => key + 1)} />
      </div>
    )
  }

  return (
    <>
      {error && (
        <p className="mb-4 rounded-lg border border-secondary/50 px-3 py-2 text-[9px] text-secondary">
          No se pudo actualizar. Mostrando los últimos datos disponibles.
        </p>
      )}

      <section aria-label="Estadísticas del evento" className="mb-6 grid grid-cols-2 gap-3 md:mb-8 md:grid-cols-3 lg:grid-cols-6">
        <StatCard icon="👾" label="Participantes" value={dashboard?.stats.totalUsers ?? 0} />
        <StatCard icon="⚔️" label="Combates" value={dashboard?.stats.totalBattles ?? 0} />
        <StatCard icon="🤝" label="Contactos" value={dashboard?.stats.totalContacts ?? 0} />
        <StatCard icon="🏆" label="Logros" value={dashboard?.stats.totalAchievements ?? 0} />
        <StatCard icon="⚡" label="Expertise medio" value={formatAverage(dashboard?.stats.averageExpertise ?? 0)} />
        <StatCard icon="✨" label="Aura media" value={formatAverage(dashboard?.stats.averageAuraTech ?? 0)} />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section aria-label="Reparto por arquetipo" className="rounded-lg border border-primary bg-surface p-4">
          <h2 className="mb-3 text-[11px] font-bold text-accent">🧬 Reparto por arquetipo</h2>
          {breakdown.byArchetype.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {breakdown.byArchetype.map(entry => (
                <li key={entry.key} className="flex items-center gap-2">
                  <span className="text-lg">{entry.icon}</span>
                  <span className="min-w-0 flex-1 truncate text-[10px] text-white">{entry.name}</span>
                  <span className="text-[11px] font-bold text-tech">{entry.count}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[9px] text-gray-500">Todavía no hay participantes registrados.</p>
          )}
        </section>

        <section aria-label="Reparto por rol" className="rounded-lg border border-primary bg-surface p-4">
          <h2 className="mb-3 text-[11px] font-bold text-accent">🛡️ Reparto por rol</h2>
          <ul className="flex flex-col gap-2">
            <li className="flex items-center gap-2">
              <span className="text-lg">👾</span>
              <span className="min-w-0 flex-1 text-[10px] text-white">Participantes</span>
              <span className="text-[11px] font-bold text-tech">{breakdown.participants}</span>
            </li>
            <li className="flex items-center gap-2">
              <span className="text-lg">🛡️</span>
              <span className="min-w-0 flex-1 text-[10px] text-white">Administradores</span>
              <span className="text-[11px] font-bold text-secondary">{breakdown.admins}</span>
            </li>
          </ul>
        </section>
      </div>

      <p className="mt-6 rounded-lg border border-primary bg-surface px-4 py-3 text-[9px] text-gray-500">
        Los datos se refrescan cada 30 segundos. Las secciones de usuarios, feature flags, logros,
        objetos y QRs tienen su propia página en el menú superior.
      </p>
    </>
  )
}
