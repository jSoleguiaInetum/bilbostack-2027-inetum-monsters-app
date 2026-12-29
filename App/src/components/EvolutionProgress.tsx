import { getEvolutionStage, getNextEvolution, EVOLUTION_THRESHOLDS } from '../lib/evolution'
import type { PlayerMetrics } from '../lib/metrics'

/**
 * Stepper de evolución: 4 nodos (EVO 0, I, II y III) con estado
 * actual (rosa) / completado (amarillo) / pendiente (gris), más la barra
 * de progreso al siguiente.
 */
export function EvolutionProgress({ metrics }: { metrics: PlayerMetrics }) {
  const current = getEvolutionStage(metrics)
  const next = getNextEvolution(metrics)
  const total = metrics.expertise + metrics.auraTech

  return (
    <div className="w-full max-w-xs">
      <div className="flex items-center justify-between gap-2">
        {EVOLUTION_THRESHOLDS.map(({ stage }) => {
          const isCurrent = stage === current
          const completed = stage < current
          const state = isCurrent ? 'current' : completed ? 'completed' : 'pending'

          if (isCurrent) {
            return (
              <div key={stage} data-state={state} className="flex flex-col items-center gap-1 flex-1">
                <div
                  className="w-8 h-8 rounded-full border-2 flex items-center justify-center text-[10px] font-bold"
                  style={{ borderColor: '#E20074', backgroundColor: '#2B1840', color: '#E20074' }}
                >
                  {stage}
                </div>
                <span className="text-[8px] text-[#FF2E93]">EVO {stage}</span>
              </div>
            )
          }

          if (completed) {
            return (
              <div key={stage} data-state={state} className="flex flex-col items-center gap-1 flex-1">
                <div
                  className="w-8 h-8 rounded-full border-2 flex items-center justify-center text-[10px] font-bold"
                  style={{ borderColor: '#F5F340', backgroundColor: '#2B1840', color: '#F5F340' }}
                >
                  {stage}
                </div>
                <span className="text-[8px] text-[#94A3B8]">EVO {stage}</span>
              </div>
            )
          }

          return (
            <div key={stage} data-state={state} className="flex flex-col items-center gap-1 flex-1">
              <div
                className="w-8 h-8 rounded-full border-2 flex items-center justify-center text-[10px] font-bold"
                style={{ borderColor: '#3B486E', color: '#525B6C' }}
              >
                {stage}
              </div>
              <span className="text-[8px] text-[#525B6C]">EVO {stage}</span>
            </div>
          )
        })}
      </div>

      {next && (
        <div
          className="w-full h-3 mt-3 border border-primary bg-background"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={next.threshold.totalRequired}
          aria-valuenow={total}
          aria-label={`Progreso hacia ${next.threshold.label}`}
        >
          <div
            className="h-full bg-accent transition-all"
            style={{
              width: `${Math.min(100, Math.round((total / next.threshold.totalRequired) * 100))}%`,
            }}
          />
        </div>
      )}

      {next ? (
        <p className="text-[9px] text-[#94A3B8] text-center mt-2 leading-relaxed">
          ({total}/{next.threshold.totalRequired})
        </p>
      ) : (
        <p className="text-[9px] text-nature text-center mt-2 leading-relaxed">
          {EVOLUTION_THRESHOLDS.find(t => t.stage === current)?.label ?? 'Base'} · Evolución máxima
        </p>
      )}
    </div>
  )
}
