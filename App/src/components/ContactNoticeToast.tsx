import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'

export interface ContactNotice {
  userId: string
  name: string
}

interface ContactNoticeToastProps {
  notice: ContactNotice
  onDismiss: () => void
}

const AUTO_DISMISS_MS = 8000

/**
 * Aviso al receptor de un contacto espejado. Se monta solo cuando hay aviso,
 * así que puede usar `useNavigate` sin afectar a tests que renderizan
 * `MetricsProvider` fuera de un router.
 */
export function ContactNoticeToast({ notice, onDismiss }: ContactNoticeToastProps) {
  const navigate = useNavigate()
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    setVisible(true)
    const timer = window.setTimeout(onDismiss, AUTO_DISMISS_MS)
    return () => window.clearTimeout(timer)
  }, [notice, onDismiss])

  const handleCombat = () => {
    onDismiss()
    navigate(`/user/${notice.userId}`, {
      state: { name: notice.name },
    })
  }

  return (
    <div className={`pointer-events-none fixed top-4 left-1/2 -translate-x-1/2 z-[100] w-[calc(100%-2rem)] max-w-sm transition-all duration-300 ${visible ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-4'}`}>
      <div className={`snes-blockquote is-selected px-4 py-3 ${visible ? 'pointer-events-auto' : 'pointer-events-none'}`}>
        <div className="flex items-start gap-3">
          <span className="text-2xl leading-none" aria-hidden="true">🤝</span>
          <div className="min-w-0 flex-1">
            <p className="text-accent text-[10px] font-bold">NUEVO CONTACTO</p>
            <p className="text-white text-[11px] leading-relaxed">
              <span className="font-bold">{notice.name}</span> te ha añadido como contacto
            </p>
            <p className="text-tech text-[9px] mt-1">Puedes iniciar un combate para ganar puntos</p>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Cerrar aviso"
            className="flex items-center justify-center min-h-[44px] min-w-[44px] -my-2 -mr-2 text-tech hover:text-white text-sm leading-none cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>
        <button
          type="button"
          onClick={handleCombat}
          className="snes-button has-rose-color w-full mt-3 text-[10px] flex items-center justify-center gap-2"
        >
          ⚔️ Combatir
        </button>
      </div>
    </div>
  )
}
