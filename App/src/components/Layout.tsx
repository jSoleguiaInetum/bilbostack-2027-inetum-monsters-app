import { type ReactNode } from 'react'
import { useNavigate, useLocation } from 'react-router'
import { InAppBrowserBanner } from './InAppBrowserBanner'

/**
 * Navegación inferior del prototipo anterior: 4 tabs. Cada tab declara sus
 * rutas "activas" (p. ej. Monstruo también está activo en `/my-monster` y
 * `/qr`, y Escanear lo está en las vistas derivadas del escaneo).
 */
const NAV_TABS = [
  { path: '/', icon: '👾', label: 'Monstruo', activePaths: ['/', '/my-monster', '/qr'] },
  { path: '/scan', icon: '📷', label: 'Escanear', activePaths: ['/scan', '/user/:id', '/talk-checkin', '/qr-info'] },
  { path: '/achievements', icon: '🏆', label: 'Logros', activePaths: ['/achievements'] },
  { path: '/rankings', icon: '📊', label: 'Rankings', activePaths: ['/rankings'] },
]

function isActivePath(pathname: string, activePaths: string[]): boolean {
  return activePaths.some(path => {
    if (path === pathname) return true
    // Soporta rutas con parámetro (p. ej. `/user/:id`).
    if (!path.includes('/:')) return false
    const prefix = path.split('/:')[0]
    return pathname.startsWith(prefix + '/')
  })
}

export function Layout({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const location = useLocation()

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <InAppBrowserBanner />
      <main className="flex-1 pb-20">
        {children}
      </main>

      <nav className="fixed bottom-0 w-full bg-[#161C32] border-t border-primary z-50 flex justify-around py-2">
        {NAV_TABS.map(tab => {
          const isActive = isActivePath(location.pathname, tab.activePaths)
          return (
            <button
              key={tab.path}
              onClick={() => navigate(tab.path)}
              aria-current={isActive ? 'page' : undefined}
              className={[
                'flex flex-1 min-w-0 flex-col items-center justify-center gap-1 px-1 py-1 min-h-[44px] transition-colors relative cursor-pointer',
                isActive ? 'text-[#FF2E93]' : 'text-[#94A3B8] hover:text-white',
              ].join(' ')}
            >
              <span className="text-xl leading-none">{tab.icon}</span>
              <span className="text-[9px] font-medium">{tab.label}</span>
            </button>
          )
        })}
      </nav>
    </div>
  )
}
