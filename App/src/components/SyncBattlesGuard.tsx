import type { ReactNode } from 'react'
import { Navigate } from 'react-router'
import { DATA_MODE } from '../data/config'
import { FeatureFlagRoute } from './FeatureFlagRoute'

/**
 * Rutas del combate síncrono: solo existen en modo api y con el flag activo.
 * En modo local (o con el flag apagado) se vuelve a Home y sigue el combate simulado.
 */
export function SyncBattlesGuard({ children }: { children: ReactNode }) {
  if (DATA_MODE !== 'api') return <Navigate to="/" replace />
  return <FeatureFlagRoute flag="syncBattles">{children}</FeatureFlagRoute>
}
