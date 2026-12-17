import type { PlayerMetrics } from '../lib/metrics'

interface MetricsDisplayProps {
  metrics: PlayerMetrics
  compact?: boolean
}

/** Tope visual de las barras: con 30 la barra se llena por completo. */
const BAR_MAX = 30

function barWidth(value: number): number {
  return Math.max(0, Math.min(100, Math.round((value / BAR_MAX) * 100)))
}

function MetricBar({
  icon,
  label,
  value,
  barColor,
  valueColor,
}: {
  icon: string
  label: string
  value: number
  barColor: string
  valueColor: string
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-bold text-white">
          {icon} {label}
        </span>
        <span className="text-[12px] font-bold" style={{ color: valueColor }}>{value}</span>
      </div>
      <div
        className="h-3 w-full overflow-hidden border border-primary bg-background"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={BAR_MAX}
        aria-valuenow={value}
        aria-label={label}
      >
        <div
          className="h-full transition-all duration-500"
          style={{
            width: `${barWidth(value)}%`,
            background: barColor,
          }}
        />
      </div>
    </div>
  )
}

export function MetricsDisplay({ metrics, compact }: MetricsDisplayProps) {
  if (compact) {
    return (
      <div className="flex gap-4 text-xs">
        <span className="text-accent">⚡ {metrics.expertise}</span>
        <span className="text-energy">✨ {metrics.auraTech}</span>
      </div>
    )
  }

  return (
    <div className="w-full max-w-sm p-3 border border-primary bg-surface" style={{ borderColor: '#4A5A8A' }}>
      <div className="flex flex-col gap-3">
        <MetricBar icon="⚡" label="EXPERTISE" value={metrics.expertise} barColor="#00B5FF" valueColor="#F5F340" />
        <MetricBar icon="✨" label="AURA TECH" value={metrics.auraTech} barColor="#E20074" valueColor="#F5F340" />
      </div>
    </div>
  )
}
