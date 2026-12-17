import type { Archetype, Evolution, MonsterParams } from '../monster/types'
import type { RankingCategory, RankingEntry } from './rankings'

export interface DashboardStats {
  totalUsers: number
  totalBattles: number
  totalContacts: number
  totalAchievements: number
}

export interface AdminDashboardStats extends DashboardStats {
  averageExpertise: number
  averageAuraTech: number
}

export interface AdminDashboard {
  stats: AdminDashboardStats
}

export interface RecentEvolution {
  userId: string
  name: string
  archetype: Archetype
  stage: Evolution
  totalPoints: number
  evolvedAt: string
}

/**
 * Participante de la pantalla pública de evento (`/dashboard-public-results`):
 * datos mínimos para pintar su monstruo en el carrusel sin exponer el email.
 * El servidor calcula los parámetros del monstruo a partir del email; el
 * adaptador local usa el generador del cliente.
 */
export interface EventParticipant {
  userId: string
  name: string
  archetype: Archetype
  stage: Evolution
  totalPoints: number
  monster: MonsterParams
}

export interface PublicDashboard {
  stats: DashboardStats
  rankings: Record<RankingCategory, RankingEntry[]>
  recentEvolutions: RecentEvolution[]
}

export interface DashboardOptions {
  rankingsLimit?: number
  evolutionsLimit?: number
}
