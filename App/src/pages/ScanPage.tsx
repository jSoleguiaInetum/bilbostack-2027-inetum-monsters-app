import { useCallback, useState } from 'react'
import { useNavigate } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { useRepositories } from '../data/DataProvider'
import { DataError } from '../data/errors'
import { Spinner } from '../components/Spinner'
import { QRScanner } from '../qr/QRScanner'
import type { QRPayload } from '../qr/types'

export function ScanPage() {
  const { user } = useAuth()
  const { qrs: qrRepository } = useRepositories()
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [cameraError, setCameraError] = useState(false)
  const [cameraReady, setCameraReady] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [scanKey, setScanKey] = useState(0)

  const handleScan = useCallback(async (content: string) => {
    setVerifying(true)
    try {
      const { payload } = await qrRepository.resolve(content)
      routePayload(payload)
    } catch (caught) {
      const message = caught instanceof DataError ? caught.message : 'No se pudo verificar el QR'
      setError(message)
      setScanKey(key => key + 1)
    } finally {
      setVerifying(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qrRepository])

  function routePayload(payload: QRPayload) {
    if (payload.type === 'person') {
      if (payload.userId === user?.id) {
        setError('No puedes escanearte a ti mismo')
        setScanKey(key => key + 1)
        return
      }
      navigate(`/user/${payload.userId}`, { state: { payload } })
    } else if (payload.type === 'talk') {
      navigate('/talk-checkin', { state: { payload } })
    } else {
      navigate('/qr-info', { state: { payload } })
    }
  }

  function handleError(msg: string) {
    if (msg.includes('cámara') || msg.includes('acceso')) {
      setCameraError(true)
    } else {
      setError(msg)
      setTimeout(() => setError(''), 3000)
    }
  }

  return (
    <div className="bg-background flex flex-col min-h-screen">
      <header className="page-header flex items-center justify-between px-6 py-4">
        <h1 className="text-lg font-bold text-white">📷 Escanear QR</h1>
        <button
          onClick={() => navigate('/')}
          className="text-tech hover:text-white text-sm transition-colors inline-flex items-center min-h-[44px]"
        >
          ← Volver
        </button>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center px-6 py-6 gap-5">
        <p className="text-tech text-sm">Apunta la cámara al código QR</p>

        {cameraError ? (
          <div className="text-center max-w-xs">
            <p className="text-4xl mb-4">📷</p>
            <p className="text-white font-bold mb-2">Cámara no disponible</p>
            <p className="text-gray-400 text-sm">
              Permite el acceso a la cámara en la configuración de tu navegador y recarga la página.
            </p>
          </div>
        ) : verifying ? (
          <div className="flex flex-col items-center gap-3 py-8">
            <Spinner size={48} />
            <p className="text-tech text-sm">Verificando QR...</p>
          </div>
        ) : (
          <div className="w-full max-w-sm">
            {!cameraReady && (
              <div className="flex flex-col items-center gap-3 py-8">
                <Spinner size={48} />
                <p className="text-tech text-sm">Iniciando cámara...</p>
              </div>
            )}
            <QRScanner
              key={scanKey}
              onScan={content => void handleScan(content)}
              onError={handleError}
              onReady={() => setCameraReady(true)}
            />
          </div>
        )}

        {error && (
          <p className="text-secondary text-sm text-center">{error}</p>
        )}
        {!error && !cameraError && cameraReady && !verifying && (
          <p className="text-tech text-sm animate-pulse">Buscando QR...</p>
        )}

        <div className="w-full max-w-sm p-3 border border-primary bg-surface" style={{ borderColor: '#4A5A8A' }}>
          <p className="text-[10px] font-bold text-white mb-2">Tipos de QR compatibles:</p>
          <ul className="flex flex-col gap-2">
            <li className="flex items-center gap-2 text-[9px] text-tech">
              <span className="text-water">🔵</span> 👤 Persona → Combatir o Añadir contacto
            </li>
            <li className="flex items-center gap-2 text-[9px] text-tech">
              <span className="text-water">🔵</span> 🎤 Charla → Check-in +Aura Tech
            </li>
            <li className="flex items-center gap-2 text-[9px] text-tech">
              <span className="text-water">🔵</span> 🎁 Objeto → Añadir al inventario
            </li>
            <li className="flex items-center gap-2 text-[9px] text-tech">
              <span className="text-water">🔵</span> 📍 Misión → Activar misión
            </li>
          </ul>
        </div>
      </main>
    </div>
  )
}
