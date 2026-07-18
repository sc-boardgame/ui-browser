/**
 * Pure logic: the MTG-Arena-style open-hand fan (docs .../05-component-specs.md §2.6).
 * Given N cards and a card's index, compute its per-card rotation/offset/stacking so
 * the whole hand reads as a shallow arc, splayed around the center card.
 */
export interface FanConfig {
  /** Degrees of rotation added per step away from the center card. */
  anglePerCard: number
  /** Hard clamp on rotation magnitude so very large hands don't over-rotate the ends. */
  maxAngleDeg: number
  /** Horizontal px offset per step away from the center card. */
  spacingPx: number
  /** Vertical droop coefficient (px), scaled by the squared distance from center — the
   * outer cards dip down slightly like a physically fanned hand of cards. */
  curvePx: number
}

export const DEFAULT_FAN_CONFIG: FanConfig = {
  anglePerCard: 6,
  maxAngleDeg: 28,
  spacingPx: 46,
  curvePx: 5,
}

export interface FanCardLayout {
  rotateDeg: number
  translateX: number
  translateY: number
  /** Center-most cards stack on top of their neighbors, like a hand physically held. */
  zIndex: number
}

export function computeHandFanLayout(
  count: number,
  index: number,
  config: FanConfig,
): FanCardLayout {
  if (count <= 0) {
    return { rotateDeg: 0, translateX: 0, translateY: 0, zIndex: 0 }
  }
  const center = (count - 1) / 2
  const offset = index - center

  const halfSpread = config.maxAngleDeg / 2
  const rotateDeg = clamp(offset * config.anglePerCard, -halfSpread, halfSpread)
  const translateX = offset * config.spacingPx
  const translateY = offset * offset * config.curvePx
  // Base zIndex kept comfortably above other HUD content; center card highest.
  const zIndex = 1000 - Math.round(Math.abs(offset) * 10)

  return { rotateDeg, translateX, translateY, zIndex }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}
