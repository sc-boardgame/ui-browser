/**
 * [PLACEHOLDER] circular faction/leader emblem: color fill + initials, no real logo
 * (docs .../05-component-specs.md §1.2, §2.1, §4). Reused by the Left rail's
 * PlayerOverviewCard and the bottom bar's FactionPanel.
 */
import './FactionBadge.css'

export interface FactionBadgeProps {
  initials: string
  color: string
  size?: number
  className?: string
}

export function FactionBadge({ initials, color, size = 40, className }: FactionBadgeProps) {
  return (
    <div
      className={`hud-faction-badge${className ? ` ${className}` : ''}`}
      style={{
        width: size,
        height: size,
        background: `radial-gradient(circle at 35% 30%, ${color}, ${color}cc 70%, #00000055)`,
        fontSize: Math.max(10, Math.round(size * 0.34)),
        borderColor: color,
      }}
      role="img"
      aria-label={`Faction badge: ${initials} (placeholder emblem)`}
    >
      {initials}
    </div>
  )
}
