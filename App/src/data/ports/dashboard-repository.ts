import type {
  AdminDashboard,
  DashboardOptions,
  EventParticipant,
  PublicDashboard,
} from '../../lib/dashboard'

export interface DashboardRepository {
  getOverview(options?: DashboardOptions): Promise<PublicDashboard>
  getAdminOverview(): Promise<AdminDashboard>
  /**
   * Participantes de la pantalla pública de evento: monstruo (parámetros ya
   * resueltos, sin exponer el email), arquetipo y estadio de evolución.
   */
  getEventParticipants(limit?: number): Promise<EventParticipant[]>
}
