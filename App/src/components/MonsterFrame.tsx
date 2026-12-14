import type { ReactNode } from 'react'

interface MonsterFrameProps {
  children: ReactNode
  /** Color del borde exterior (p. ej. `#F5F340` jugador, `#E20074` rival). */
  borderColor?: string
  /** Diámetro/ lado del marco en píxeles (el contenido se centra dentro). */
  size?: number
  /** Tamaño del monstruo interno (por defecto ocupa casi todo el marco). */
  innerSize?: number
  className?: string
}

/**
 * Marco cuadrado estilo "prototipo anterior": borde exterior sólido coloreado,
 * fondo navy y costura interior discontinua alrededor del monstruo.
 */
export function MonsterFrame({
  children,
  borderColor = '#F5F340',
  size = 240,
  innerSize,
  className = '',
}: MonsterFrameProps) {
  const monsterSize = innerSize ?? Math.round(size * 0.82)

  return (
    <div
      className={`relative flex items-center justify-center ${className}`}
      style={{
        width: size,
        height: size,
        backgroundColor: '#263154',
        border: `3px solid ${borderColor}`,
        boxShadow: 'inset 0 0 0 4px #1B223B',
      }}
    >
      <div
        className="absolute inset-2 pointer-events-none"
        style={{ border: `2px dashed ${borderColor}`, opacity: 0.7 }}
      />
      <div style={{ width: monsterSize, height: monsterSize }}>{children}</div>
    </div>
  )
}
