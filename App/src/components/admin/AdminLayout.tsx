import { Link, NavLink, Outlet } from 'react-router'
import { useAuth } from '../../auth/AuthProvider'
import { roleInfo } from '../../auth/roles'

interface AdminSection {
  to: string
  label: string
  icon: string
  end?: boolean
}

/**
 * Secciones del panel de administración. Cada una tiene su propia ruta bajo
 * `/admin` (`/admin`, `/admin/users`, ...) salvo "Resultados públicos", que
 * enlaza con la pantalla de evento. Se navega con enlaces reales para que el
 * menú superior funcione también con teclado y lector de pantalla.
 */
const ADMIN_SECTIONS: AdminSection[] = [
  { to: '/admin', label: 'Inicio', icon: '📊', end: true },
  { to: '/admin/users', label: 'Usuarios', icon: '👥' },
  { to: '/admin/flags', label: 'Feature flags', icon: '🚩' },
  { to: '/admin/achievements', label: 'Logros', icon: '🏅' },
  { to: '/admin/objects', label: 'Objetos', icon: '📦' },
  { to: '/admin/qrs', label: 'QRs', icon: '🔳' },
  { to: '/dashboard-public-results', label: 'Resultados públicos', icon: '📺' },
]

/**
 * Marco común de las páginas de administración: cabecera, menú superior y el
 * contenido de la sección activa (vía `Outlet`).
 */
export function AdminLayout() {
  const { user } = useAuth()

  return (
    <div className="min-h-screen bg-background px-4 py-6 md:px-8 md:py-10">
      <header className="mb-4 flex flex-col gap-3 md:mb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-xl font-bold text-white md:text-3xl">Panel de administración</h1>
          <p className="mt-2 text-[10px] text-gray-500 md:text-xs">
            {user?.name} · {roleInfo(user?.role ?? 'participant')?.name ?? 'Participante'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex w-fit items-center gap-2 rounded-full border border-secondary px-3 py-1 text-[9px] font-bold text-secondary">
            <span className="h-2 w-2 animate-pulse rounded-full bg-secondary" />
            EN VIVO · 30 s
          </span>
          <Link to="/my-monster" className="snes-link text-tech text-[10px]">
            Volver a Mi Criatura
          </Link>
        </div>
      </header>

      <nav
        aria-label="Navegación del panel de administración"
        className="mb-6 mt-3 flex flex-wrap gap-2 md:mb-8"
      >
        {ADMIN_SECTIONS.map(section => (
          <NavLink
            key={section.to}
            to={section.to}
            end={section.end}
            className={({ isActive }) => [
              'pixel-panel flex items-center gap-2 px-3 py-2 text-[9px] font-bold transition-colors',
              isActive ? 'is-selected text-white' : 'text-tech hover:text-white',
            ].join(' ')}
          >
            <span className="text-base leading-none">{section.icon}</span>
            {section.label}
          </NavLink>
        ))}
      </nav>

      <Outlet />
    </div>
  )
}
