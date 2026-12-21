import { Link } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { QRDisplay } from '../qr/QRDisplay'
import { QrIcon } from '../components/icons/QrIcon'
import { ARCHETYPES } from '../lib/constants'

export function MyQrPage() {
  const { user } = useAuth()

  if (!user) return null

  const archetypeInfo = ARCHETYPES.find(archetype => archetype.key === user.archetype)
  const payload = {
    type: 'person' as const,
    userId: user.id,
    name: user.name,
    email: user.email,
    archetype: user.archetype,
  }

  return (
    <div className="bg-background flex flex-col">
      <header className="page-header flex items-center justify-between px-6 py-4">
        <h1 className="text-lg font-bold text-white flex items-center gap-2">
          <QrIcon size={18} /> Mi Código QR
        </h1>
        <Link to="/" className="text-tech hover:text-white text-sm transition-colors">
          Inicio
        </Link>
      </header>

      <main className="flex flex-1 flex-col items-center gap-5 px-6 py-8">
        <p className="text-tech text-sm">Muestra este código para interactuar</p>

        <div className="p-2" style={{ border: '3px solid #F5F340', backgroundColor: '#FFFFFF' }}>
          <QRDisplay payload={payload} size={Math.min(260, window.innerWidth - 120)} />
        </div>

        <div className="text-center flex flex-col items-center gap-2">
          <p className="text-lg font-bold text-white">{user.name}</p>
          <span className="pixel-badge text-[9px] font-bold" style={{ color: '#4DC9FF' }}>
            {archetypeInfo?.name ?? user.archetype}
          </span>
        </div>

        <div className="w-full max-w-xs p-3 border border-primary bg-surface" style={{ borderColor: '#4A5A8A' }}>
          <p className="text-[10px] font-bold text-white mb-2">Al escanear tu QR, pueden:</p>
          <ul className="flex flex-col gap-2">
            <li className="flex items-center gap-2 text-[9px] text-tech">
              <span className="text-secondary">🔴</span> ⚔️ Retarte a un combate
            </li>
            <li className="flex items-center gap-2 text-[9px] text-tech">
              <span className="text-secondary">🔴</span> 🤝 Añadirte como contacto
            </li>
          </ul>
        </div>
      </main>
    </div>
  )
}
