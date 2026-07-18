/**
 * Pure logic: the MTG-Arena-style hand fan (docs
 * .../iteration2/03-cards-and-hand.md §3.2). Given N cards and a card's index, compute
 * its rest position (dynamic spacing/overlap derived from the count, not a fixed
 * per-card pixel step) plus the three interaction-lift helpers that drive the
 * component's discrete hover states (rest / hand-hovered / card-focused) via CSS
 * transitions — no per-frame React here.
 *
 * Coordinate convention (matches CSS `transform: translateY(px)`): positive Y is DOWN.
 * `translateYRest` is how far a card sits below the hand container's baseline at rest
 * (this is what makes it protrude past the viewport bottom). The interaction lifts
 * (`handHoverLift`, `focusedCardLift`) are magnitudes to SUBTRACT from a card's Y
 * translate to raise it — the component composes `translateYRest - lift`.
 *
 * The reachability invariant (§3.1.6 — the defining MTG-Arena feel): when a card is
 * focused, it must rise so high above the resting row that sliding the mouse sideways
 * lands back on a neighbor's still-reachable hover target instead of on the focused
 * card's now-enlarged body. `focusedCardLift` is derived (not just picked) so this
 * holds for any `HandLayoutConfig` — see the derivation in its doc comment.
 */
import { CARD_ASPECT } from './cardGeometry'

export interface HandLayoutConfig {
  /** Rest width of a hand card, px (bigger than the old collapsed-fan's 92). */
  cardWidth: number
  /** Total horizontal budget the fan may span, px (≈ play-area width); the fan never
   * exceeds this for counts that don't force the `minOverlap` floor (see §3.2 test). */
  maxFanWidth: number
  /** 0..1 — the most a card may overlap its neighbor (reached with many cards). */
  minOverlap: number
  /** px — the most spacing between card centers (reached with few cards). */
  maxGap: number
  /** How far a resting card sits below the viewport bottom, px. */
  restProtrudePx: number
  /** Gentle vertical arc across the fan — outer cards dip down slightly relative to
   * the center card, like a physically fanned hand. */
  arcCurvePx: number
  /** Clamp on total rotation spread (deg) across the whole fan. */
  maxRotateDeg: number
}

/** A hand card's rest-state geometry (before any hover-lift is applied). */
export interface HandCardLayout {
  /** Horizontal offset from the hand's center, px. */
  translateX: number
  /** Vertical offset at rest, px — positive = pushed down / off-screen. */
  translateYRest: number
  rotateDeg: number
  zIndex: number
}

export const DEFAULT_HAND_CONFIG: HandLayoutConfig = {
  cardWidth: 130,
  maxFanWidth: 820,
  minOverlap: 0.7,
  maxGap: 20,
  restProtrudePx: 70,
  arcCurvePx: 10,
  maxRotateDeg: 16,
}

/** px of breathing room added on top of the strict minimum in the lift derivations
 * below, so the invariants hold with margin rather than exactly at the boundary. */
const REACHABILITY_MARGIN_PX = 16

/** Highest base z-index at rest (center card); kept comfortably above other HUD
 * content and well below the focused-card boost (see `FOCUSED_Z_INDEX`). */
const BASE_Z_INDEX = 1000

/** z-index applied to whichever card is focused — above every other hand card and
 * above `BASE_Z_INDEX`'s full range, satisfying "focused card above all others". */
const FOCUSED_Z_INDEX = 5000

/** Step (px) between card centers, derived from count so the fan fits `maxFanWidth`:
 * tightens monotonically as count grows, clamped to `[cardWidth*(1-minOverlap),
 * cardWidth+maxGap]` so few cards don't spread absurdly far and many cards don't
 * overlap past readability. */
export function handStep(count: number, cfg: HandLayoutConfig): number {
  if (count <= 1) return 0
  const minStep = cfg.cardWidth * (1 - cfg.minOverlap)
  const maxStep = cfg.cardWidth + cfg.maxGap
  const budgetStep = cfg.maxFanWidth / count
  return clamp(budgetStep, minStep, maxStep)
}

/**
 * Rest-state layout for card `index` of `count`. Pass `focusedIndex` (the currently
 * hovered/focused card, if any) so the SAME pure function can express the z-order half
 * of the reachability invariant: the focused card's z-index must beat every other
 * card's, at any count. Omit it (or pass `null`) for the plain at-rest ordering, where
 * the center card sits highest — matching a hand physically held.
 */
export function computeHandLayout(
  count: number,
  index: number,
  cfg: HandLayoutConfig,
  focusedIndex: number | null = null,
): HandCardLayout {
  if (count <= 0) {
    return { translateX: 0, translateYRest: cfg.restProtrudePx, rotateDeg: 0, zIndex: 0 }
  }

  const step = handStep(count, cfg)
  const center = (count - 1) / 2
  const offset = index - center
  const maxOffsetMag = Math.max(center, 1e-6)
  const normalizedOffset = clamp(offset / maxOffsetMag, -1, 1)

  const translateX = offset * step
  const halfSpread = cfg.maxRotateDeg / 2
  const rotateDeg = clamp(normalizedOffset * halfSpread, -halfSpread, halfSpread)
  // Outer cards dip down slightly (droop ~ squared distance from center), like a
  // physically fanned hand; the center card sits at the pure restProtrudePx baseline.
  const translateYRest = cfg.restProtrudePx + normalizedOffset * normalizedOffset * cfg.arcCurvePx

  const zIndex =
    focusedIndex === index ? FOCUSED_Z_INDEX : BASE_Z_INDEX - Math.round(Math.abs(offset) * 10)

  return { translateX, translateYRest, rotateDeg, zIndex }
}

/** Card height, px, derived from `cfg.cardWidth` via the shared card aspect ratio. */
function cardHeight(cfg: HandLayoutConfig): number {
  return cfg.cardWidth * CARD_ASPECT
}

/**
 * Whole-hand hover lift: applied to every card when the pointer is anywhere within the
 * hand region (not a specific card). Must clear the deepest rest-protrusion — the
 * outermost card's arc dip, `restProtrudePx + arcCurvePx` — plus a margin, so hovering
 * the hand brings every card fully on-screen (none still clipped by the viewport edge).
 */
export function handHoverLift(cfg: HandLayoutConfig): number {
  return cfg.restProtrudePx + cfg.arcCurvePx + REACHABILITY_MARGIN_PX
}

/** Enlarge factor applied to the focused card (rest width * this = its focused width). */
export function focusedCardScale(): number {
  return 1.55
}

/**
 * Per-card focus lift, applied ON TOP OF `handHoverLift` to only the focused card.
 *
 * Derivation (the reachability invariant, §3.1.6): the focused card scales up with a
 * bottom-anchored transform-origin, so its BOTTOM edge position depends only on lift,
 * not scale. For the focused card's bottom edge to clear above a neighbor's TOP edge
 * (so the enlarged body never covers a neighbor's hover target), we need:
 *
 *   focusedCardLift > (worst-case rest-offset gap between cards) + cardHeight + margin
 *
 * The worst-case gap between any two cards' `translateYRest` is `arcCurvePx` (center
 * vs. outermost card). Using the UNSCALED `cardHeight` (not the focused/enlarged
 * height) is deliberate — it's what guarantees the focused card clears the neighbor's
 * top edge regardless of how much it's scaled, since scaling grows upward from the
 * same (already-cleared) bottom edge.
 */
export function focusedCardLift(cfg: HandLayoutConfig): number {
  return cardHeight(cfg) + cfg.arcCurvePx + REACHABILITY_MARGIN_PX * 2
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}
