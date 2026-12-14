import { Navigate } from 'react-router'

/**
 * La pantalla de "Mi Criatura" quedó unificada con el Home (`/`). Esta ruta se
 * mantiene por retrocompatibilidad de navegación y redirige a la pantalla
 * principal.
 */
export function MyMonsterPage() {
  return <Navigate to="/" replace />
}
