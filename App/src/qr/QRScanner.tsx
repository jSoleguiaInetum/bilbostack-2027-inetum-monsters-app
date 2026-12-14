import { useEffect, useRef } from 'react'
import { Html5Qrcode } from 'html5-qrcode'
import { decodeQrContent } from './qr-codec'

interface QRScannerProps {
  onScan: (content: string) => void
  onError?: (error: string) => void
  onReady?: () => void
}

export function QRScanner({ onScan, onError, onReady }: QRScannerProps) {
  const scannedRef = useRef(false)
  const runningRef = useRef(false)

  useEffect(() => {
    const scanner = new Html5Qrcode('qr-reader')
    let cancelled = false

    scanner
      .start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 250, height: 250 } },
        (decodedText) => {
          if (scannedRef.current || cancelled) return
          if (!decodeQrContent(decodedText)) {
            onError?.('QR no reconocido')
            return
          }
          scannedRef.current = true
          runningRef.current = false
          scanner.stop().catch(() => {})
          onScan(decodedText)
        },
        () => { /* ignorar errores de no-detección frame a frame */ }
      )
      .then(() => {
        runningRef.current = true
        onReady?.()
      })
      .catch(() => {
        onError?.('No se puede acceder a la cámara. Permite el acceso en la configuración de tu navegador.')
      })

    return () => {
      cancelled = true
      if (runningRef.current) {
        runningRef.current = false
        scanner.stop().catch(() => {})
      }
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="relative">
      <p className="text-tech text-sm text-center mb-3">Apunta al QR</p>
      <div className="relative overflow-hidden" style={{ border: '3px solid #F5F340', backgroundColor: '#0B0E1A' }}>
        <div id="qr-reader" style={{ width: '100%' }} />
        {/* Esquinas de enfoque magenta */}
        <div className="absolute top-2 left-2 w-6 h-6 border-t-2 border-l-2" style={{ borderColor: '#E20074' }} />
        <div className="absolute top-2 right-2 w-6 h-6 border-t-2 border-r-2" style={{ borderColor: '#E20074' }} />
        <div className="absolute bottom-2 left-2 w-6 h-6 border-b-2 border-l-2" style={{ borderColor: '#E20074' }} />
        <div className="absolute bottom-2 right-2 w-6 h-6 border-b-2 border-r-2" style={{ borderColor: '#E20074' }} />
        {/* Línea láser de escaneo */}
        <div
          className="scan-line absolute left-3 right-3 h-0.5 pointer-events-none"
          style={{ backgroundColor: '#E20074', boxShadow: '0 0 8px 1px #E20074' }}
        />
      </div>
    </div>
  )
}
