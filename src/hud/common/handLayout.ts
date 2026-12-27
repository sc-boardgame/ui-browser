/**
 * Pure logic: the compact, right-side hand fan.
 *
 * This module intentionally does NOT know about "enlarging" a card anymore — that's `<Card>`'s
 * `forceEnlarged` portal (see Card.tsx), driven by `uiStore.selectedCardId`.
 *
 * Coordinate convention: this module is horizontal-only — X offset and rotation.
 */
import { CARD_ASPECT } from './cardGeometry'

export interface HandLayoutConfig {
  /**
   * Rest width of a hand card, px — this default documents "what it is at 1280×720, `--ui-scale:
   * 1`"; the component always overrides it with the real, viewport-derived
   * `handCardWidthPx(...)` [Live feedback re-tune, *"make the individual cards a bit smaller"*]
   * 112 → 101, tracking `handCardWidthPx`'s own 10% trim (`handCardWidthPx(1280, 720, 1)` =
   * 100.8).
   */
  cardWidth: number
  /** Total horizontal budget the RESRT fan may span (center-to-center, first to last
   * card), px — the component derives this from `handMaxFanWidthPx(viewportWidth)`
   * (`HAND_MAX_WIDTH_VW_FRACTION`). Only constrains the rest state; hover is allowed to
   * exceed it a little. */
  maxFanWidthPx: number
  /**
   * 0..1 — how much of each card's width its neighbor covers AT REST. [Live feedback re-tune,
   * *"bring them closer together"*] 0.55 → 0.60: each card still shows a 40px strip of its own
   * face at 1280×720 (was 50px), so the fan reads as a hand of distinct cards rather than
   * iteration-13's stack of slivers — it is just a tighter one.
   */
  restOverlap: number
  /**
   * 0..1 — overlap ON HOVER of the hand region.
   *
   * It still narrows by 10% in absolute px, because it multiplies the now-smaller `cardWidth`.
   */
  hoverOverlap: number
  /** Clamp on total rotation spread (deg) across the whole fan, for a subtle fanned-hand look. */
  maxRotateDeg: number
}

/** A hand card's fan geometry for a given interaction state (rest or hover — selected by
 * whichever `step` the caller passed to `computeHandLayout`). */
export interface HandCardLayout {
  /** Horizontal offset from the fan's center, px. */
  translateX: number
  rotateDeg: number
  zIndex: number
}

/**
 * Fraction of the viewport width the RESTING hand may occupy — the rest fan's span budget.
 * Exported so both the component and tests derive the same budget from a viewport width.
 */
export const HAND_MAX_WIDTH_VW_FRACTION = 0.26

/** Derives the rest fan's pixel width budget from the current viewport width — the "the
 * component passes in the actual pixel budget from vw" seam. Pure so it's unit-testable
 * without touching `window`. */
export function handMaxFanWidthPx(viewportWidth: number): number {
  return viewportWidth * HAND_MAX_WIDTH_VW_FRACTION
}

export const DEFAULT_HAND_CONFIG: HandLayoutConfig = {
  cardWidth: 101,
  // It stays as the ceiling it always was — a very large hand still hits it (see
  // `handRestStep`'s `count = 20` case) — not because any reference viewport needs it.
  maxFanWidthPx: 1280 * HAND_MAX_WIDTH_VW_FRACTION,
  restOverlap: 0.6,
  hoverOverlap: 0.38,
  maxRotateDeg: 10,
}

/** Highest base z-index at rest (rightmost/topmost card in the stack). */
const BASE_Z_INDEX = 1000

/**
 * Step (px) between card centers AT REST. Constrained by BOTH an overlap-derived ceiling
 * (`cardWidth * (1 - restOverlap)`) and the `maxFanWidthPx` budget spread across `count - 1`
 * gaps — whichever is smaller wins, so the rest fan can never exceed the
 * `HAND_MAX_WIDTH_VW_FRACTION` budget even for large hands, and never exceeds the overlap
 * ceiling for small ones.
 */
export function handRestStep(count: number, cfg: HandLayoutConfig): number {
  if (count <= 1) return 0
  const overlapStep = cfg.cardWidth * (1 - cfg.restOverlap)
  const budgetStep = Math.max(cfg.maxFanWidthPx / (count - 1), 0)
  return Math.min(overlapStep, budgetStep)
}

/**
 * Step (px) between card centers when the hand region is HOVERED. Uses the smaller, fixed
 * `hoverOverlap` (not the `maxFanWidthPx` budget — hover is allowed to extend a little past the
 * rest budget).
 */
export function handHoverStep(count: number, cfg: HandLayoutConfig): number {
  if (count <= 1) return 0
  return cfg.cardWidth * (1 - cfg.hoverOverlap)
}

/**
 * Fan geometry for card `index` of `count`, given the step (px between centers) for
 * whichever discrete state is active — pass `handRestStep(...)` or `handHoverStep(...)`.
 * Returns the card's position and its z-index in the fan's normal stacking order.
 */
export function computeHandLayout(
  count: number,
  index: number,
  cfg: HandLayoutConfig,
  step: number,
): HandCardLayout {
  if (count <= 0) {
    return { translateX: 0, rotateDeg: 0, zIndex: 0 }
  }

  const center = (count - 1) / 2
  const offset = index - center
  const maxOffsetMag = Math.max(center, 1e-6)
  const normalizedOffset = clamp(offset / maxOffsetMag, -1, 1)

  const translateX = offset * step
  const halfSpread = cfg.maxRotateDeg / 2
  const rotateDeg = clamp(normalizedOffset * halfSpread, -halfSpread, halfSpread)

  const zIndex = BASE_Z_INDEX + index

  return { translateX, rotateDeg, zIndex }
}

/**
 * PURE. **The inverse of {@link computeHandLayout}**: given a horizontal offset from the fan's
 * CENTRE (px, positive = right — the same origin and sign `computeHandLayout` returns
 * `translateX` in), which card index is under it?
 */
export function handCardIndexAtOffsetX(
  count: number,
  offsetX: number,
  cfg: HandLayoutConfig,
  step: number,
): number {
  if (count <= 0) return -1
  // `step` is 0 for a single card (`handRestStep`/`handHoverStep` both return 0 at `count <= 1`),
  // and a non-positive step would otherwise divide by zero or invert the fan. One card: it is the
  // answer wherever the finger is.
  if (count === 1 || step <= 0) return 0

  const centre = (count - 1) / 2
  const index = Math.floor(centre + (offsetX + cfg.cardWidth / 2) / step)
  return Math.min(Math.max(index, 0), count - 1)
}

/**
 * Which card a mouse at this point is on, by the part of each card its right-hand neighbour leaves
 * visible. The raised card lies on top of its neighbours, so asking the browser instead would skip
 * cards on the way from left to right. `offsetX` is measured from the fan's centre, `offsetY` from
 * the centre line of a raised card.
 */
export function handCardIndexAtPoint(
  count: number,
  offsetX: number,
  offsetY: number,
  cfg: HandLayoutConfig,
  step: number,
): number {
  for (let index = count - 1; index > 0; index--) {
    const { translateX, rotateDeg } = computeHandLayout(count, index, cfg, step)
    const angle = (rotateDeg * Math.PI) / 180
    const fromCardCentre = (offsetX - translateX) * Math.cos(angle) + offsetY * Math.sin(angle)
    if (fromCardCentre >= -cfg.cardWidth / 2) return index
  }
  return count > 0 ? 0 : -1
}

/** Card height, px, derived from `cfg.cardWidth` via the shared card aspect ratio. Used
 * by the component to size the fan's fixed-height container. */
export function handCardHeight(cfg: HandLayoutConfig): number {
  return cfg.cardWidth * CARD_ASPECT
}

/**
 * Pixel width of the hand's OUTER container/slot — the fan span (center-to-center, first card to
 * last) at REST, plus one card width so the outermost cards' halves aren't clipped.
 *
 * Deliberately takes no `step`/hover-state input: it is ALWAYS derived from `handRestStep`,
 * never `handHoverStep`.
 */
export function handContainerWidth(count: number, cfg: HandLayoutConfig): number {
  const step = handRestStep(count, cfg)
  const fanSpan =
    count > 0 ? Math.abs(computeHandLayout(count, count - 1, cfg, step).translateX) * 2 : 0
  return Math.max(cfg.cardWidth, Math.round(fanSpan + cfg.cardWidth))
}

/**
 * PURE. How far past `handContainerWidth`'s edge a SYMMETRICALLY spread hovered fan would reach,
 * per side (px) — the raw geometry term, still the input to everything below.
 */
export function handHoverOvershootPx(count: number, cfg: HandLayoutConfig): number {
  if (count <= 1) return 0
  const hoverSpan = handHoverSpanPx(count, cfg)
  return Math.max(0, Math.round((hoverSpan - handContainerWidth(count, cfg)) / 2))
}

/** Total width (px) the hovered fan covers, outer edge to outer edge: `count - 1` hover steps
 *  between centres plus one whole card. Shared by the three functions below so the "how wide is
 *  the hovered fan" question is answered in exactly one place. */
function handHoverSpanPx(count: number, cfg: HandLayoutConfig): number {
  if (count <= 0) return 0
  return (count - 1) * handHoverStep(count, cfg) + cfg.cardWidth
}

/**
 * PURE. The signed X offset (px, **negative = leftward**) `CardHand` adds to EVERY card's
 * `translateX` while the hand is hovered — the directional half of {@link handHoverOvershootPx}.
 */
export function handHoverShiftPx(count: number, cfg: HandLayoutConfig): number {
  const overshoot = handHoverOvershootPx(count, cfg)
  // `overshoot === 0 ? 0` rather than a bare `-overshoot`: negating zero yields `-0`, which is a
  // different value to `Object.is` (and to a strict test) while being invisible in a px string.
  return overshoot === 0 ? 0 : -overshoot
}

/**
 * PURE. How much clearance the hand must STILL reserve on its right for the hovered fan (px),
 * given the leftward shift above — i.e. what `CardHand` applies as `margin-right`, and what
 * `centreClusterInsets.ts` counts into the right cluster's width.
 */
export function handHoverRightReservePx(count: number, cfg: HandLayoutConfig): number {
  if (count <= 1) return 0
  // Both edges measured from the fan's centre, which is the hand box's own centre.
  const hoverRightEdge = handHoverSpanPx(count, cfg) / 2 + handHoverShiftPx(count, cfg)
  const footprintRightEdge = handContainerWidth(count, cfg) / 2
  return Math.max(0, Math.ceil(hoverRightEdge - footprintRightEdge))
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}
