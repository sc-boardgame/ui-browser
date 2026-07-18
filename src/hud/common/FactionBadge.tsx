/**
 * Circular faction/leader emblem (docs .../05-component-specs.md §1.2, §2.1, §4;
 * Iteration 2 docs .../iteration2/04-resources-and-faction-ui.md §3). Reused by the
 * Left rail's PlayerOverviewCard and the bottom bar's FactionPanel.
 *
 * Iteration 2: when `imageSrc` is supplied, renders the real hero/leader PNG (fixed
 * square, `object-fit: contain` so the near-square-but-not-identical hero art — 382²
 * to 1126² px, see 01 §4.6 — never stretches) inside the same colored ring/border used
 * for player identity. When `imageSrc` is absent, falls back to the original
 * [PLACEHOLDER] color-fill + initials rendering unchanged, so any other caller keeps
 * working. `initials` is always kept as the `alt`/fallback text.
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

export function FactionBadge({ initials, color, size = 40, className, imageSrc }: FactionBadgeProps) {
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
