import { ARCHETYPES } from '../lib/constants'
import type { Archetype } from '../monster/types'

interface ArchetypeSelectorProps {
  selected: Archetype | null
  onSelect: (archetype: Archetype) => void
}

export function ArchetypeSelector({ selected, onSelect }: ArchetypeSelectorProps) {
  return (
    <div className="grid grid-cols-2 gap-3" role="group" aria-label="Selecciona tu arquetipo">
      {ARCHETYPES.map((arch) => {
        const isSelected = selected === arch.key
        return (
          <button
            key={arch.key}
            type="button"
            onClick={() => onSelect(arch.key as Archetype)}
            aria-pressed={isSelected}
            className={[
              'snes-blockquote flex flex-col items-center justify-center gap-3 p-4 min-h-28 cursor-pointer transition-all',
              isSelected ? 'is-selected' : '',
            ].join(' ')}
          >
            <div className="text-3xl leading-none">{arch.icon}</div>
            <div className="text-[11px] font-bold text-white text-center">{arch.name}</div>
          </button>
        )
      })}
    </div>
  )
}
