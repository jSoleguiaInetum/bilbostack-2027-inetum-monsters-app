import type { Rarity } from './types'

interface RarityBadgeProps {
  rarity: Rarity
}

export function RarityBadge({ rarity }: RarityBadgeProps) {
  return (
    <span
      className="pixel-badge text-[10px] font-bold"
      style={{ color: rarity.color, backgroundColor: rarity.bgColor }}
    >
      {rarity.name}
    </span>
  )
}
