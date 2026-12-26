/**
 * Circular faction/leader emblem. Reused by the Left rail's PlayerOverviewCard and the bottom
 * bar's FactionPanel.
 */
import './FactionBadge.css'

export interface FactionBadgeProps {
  initials: string
  color: string
  size?: number
  className?: string
  /** Real hero/leader art (e.g. PlayerSummary.heroArt). When present, replaces the
   *  initials placeholder with this image; `initials` is still used as `alt` text. */
  imageSrc?: string
}

export function FactionBadge({
  initials,
  color,
  size = 40,
  className,
  imageSrc,
}: FactionBadgeProps) {
  return (
    <div
      className={`hud-faction-badge${imageSrc ? ' hud-faction-badge--image' : ''}${className ? ` ${className}` : ''}`}
      style={{
        width: size,
        height: size,
        background: imageSrc
          ? undefined
          : `radial-gradient(circle at 35% 30%, ${color}, ${color}cc 70%, #00000055)`,
        fontSize: Math.max(10, Math.round(size * 0.34)),
        borderColor: color,
      }}
      role="img"
      aria-label={`Faction badge: ${initials}${imageSrc ? '' : ' (placeholder emblem)'}`}
    >
      {imageSrc ? (
        <img src={imageSrc} alt={initials} className="hud-faction-badge__img" />
      ) : (
        initials
      )}
    </div>
  )
}
