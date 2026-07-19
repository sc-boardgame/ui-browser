/**
 * Pure logic: the compact, right-side hand fan (docs .../iteration2/03-cards-and-hand.md
 * §3.2, reworked). Given N cards and a card's index, compute its X offset/rotation/
 * z-index for two discrete geometry states — **rest** (heavily overlapped, capped to a
 * small viewport-width budget) and **hover** (a little more spread, still overlapping) —
 * plus the z-index bump for whichever card is CLICK-selected.
 *
 * This module intentionally does NOT know about "enlarging" a card anymore — that's
 * `<Card>`'s `forceEnlarged` portal (see Card.tsx), driven by `uiStore.selectedCardId`.
 * All this module computes is where the small, overlapped card sits in the fan.
 *
 * Coordinate convention: the hand renders inline (in `BottomBar`'s right cluster, between
 * `EventCardsInPlay` and `DrawDiscardPiles`), not as a floating/clipped overlay — so
 * there's no `translateYRest`/protrusion/arc-droop/reachability math here anymore (that
 * whole machinery, plus `focusedCardLift`/`handHoverLift`/`focusedCardScale`, was retired
 * along with the centered full-reveal fan). Only a horizontal `translateX` and a subtle
 * fan `rotateDeg` remain.
 */
import { CARD_ASPECT } from './cardGeometry'

export interface HandLayoutConfig {
  /** Rest width of a hand card, px. Compact — this hand is not meant to be readable at
   * rest or on hover; only the click-selected card (rendered full-size via `<Card
   * forceEnlarged>`) needs to be readable. */
  cardWidth: number
  /** Total horizontal budget the RESRT fan may span (center-to-center, first to last
   * card), px — the component derives this from `handMaxFanWidthPx(viewportWidth)`
   * (≈8vw). Only constrains the rest state; hover is allowed to exceed it a little. */
  maxFanWidthPx: number
  /** 0..1 — how much of each card's width its neighbor covers AT REST. Large (close to
   * 1) so only a thin sliver of each card shows. */
  restOverlap: number
  /** 0..1 — overlap ON HOVER of the hand region. Smaller than `restOverlap` (cards
   * spread out a little) but still > 0 (cards still overlap — this is not the old
   * full-reveal fan). */
  hoverOverlap: number
  /** Clamp on total rotation spread (deg) across the whole fan, for a subtle fanned-hand
   * look. Kept small — this is flavor, not the old wide MTG-Arena fan. */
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

/** Fraction of the viewport width the RESTING hand may occupy (the ~8vw ask). Exported
 * so both the component and tests derive the same budget from a viewport width. */
export const HAND_MAX_WIDTH_VW_FRACTION = 0.08

/** Derives the rest fan's pixel width budget from the current viewport width — the "the
 * component passes in the actual pixel budget from 8vw" seam. Pure so it's unit-testable
 * without touching `window`. */
export function handMaxFanWidthPx(viewportWidth: number): number {
  return viewportWidth * HAND_MAX_WIDTH_VW_FRACTION
}

export const DEFAULT_HAND_CONFIG: HandLayoutConfig = {
  cardWidth: 84,
  // Matches handMaxFanWidthPx(1280) — a plausible default viewport — so the shipped
  // default is self-consistent; the component always overrides with the real value.
  maxFanWidthPx: 1280 * HAND_MAX_WIDTH_VW_FRACTION,
  restOverlap: 0.85,
  hoverOverlap: 0.68,
  maxRotateDeg: 6,
}

/** Highest base z-index at rest (rightmost/topmost card in the stack); kept comfortably
 * below the selected-card boost (`SELECTED_Z_INDEX`). */
const BASE_Z_INDEX = 1000

/** z-index applied to whichever card is click-selected — above every other hand card. */
const SELECTED_Z_INDEX = 5000

/**
 * Step (px) between card centers AT REST. Constrained by BOTH a heavy-overlap floor
 * (`cardWidth * (1 - restOverlap)`, small) and the `maxFanWidthPx` budget spread across
 * `count - 1` gaps — whichever is smaller wins, so the rest fan can never exceed the
 * ~8vw budget even for large hands, and is always heavily overlapped for small ones.
 */
export function handRestStep(count: number, cfg: HandLayoutConfig): number {
  if (count <= 1) return 0
  const overlapStep = cfg.cardWidth * (1 - cfg.restOverlap)
  const budgetStep = Math.max(cfg.maxFanWidthPx / (count - 1), 0)
  return Math.min(overlapStep, budgetStep)
}

/**
 * Step (px) between card centers when the hand region is HOVERED. Uses the smaller,
 * fixed `hoverOverlap` (not the `maxFanWidthPx` budget — hover is allowed to extend a
 * little past the rest budget). Since `hoverOverlap < restOverlap` by construction,
 * this is always `>` `handRestStep(count, cfg)` and — because `hoverOverlap > 0` — always
 * `< cardWidth`, i.e. the fan still overlaps, just a little less.
 */
export function handHoverStep(count: number, cfg: HandLayoutConfig): number {
  if (count <= 1) return 0
  return cfg.cardWidth * (1 - cfg.hoverOverlap)
}

/**
 * Fan geometry for card `index` of `count`, given the step (px between centers) for
 * whichever discrete state is active — pass `handRestStep(...)` or
 * `handHoverStep(...)`. Pass `selectedIndex` (the currently click-selected card, if any)
 * so the same pure function can express the z-order half of "the selected card renders
 * above everything else in the fan"; omit it (or pass `null`) for the plain at-rest
 * ordering, where later cards stack slightly above earlier ones (like a hand fanned in
 * the other player's view).
 */
export function computeHandLayout(
  count: number,
  index: number,
  cfg: HandLayoutConfig,
  step: number,
  selectedIndex: number | null = null,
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

  const zIndex = selectedIndex === index ? SELECTED_Z_INDEX : BASE_Z_INDEX + index

  return { translateX, rotateDeg, zIndex }
}

/** Card height, px, derived from `cfg.cardWidth` via the shared card aspect ratio. Used
 * by the component to size the fan's fixed-height container. */
export function handCardHeight(cfg: HandLayoutConfig): number {
  return cfg.cardWidth * CARD_ASPECT
}

/**
 * Pixel width of the hand's OUTER container/slot (Iteration 3, docs
 * .../iteration3/04-cards-and-hand.md D2) — the fan span (center-to-center, first card
 * to last) at REST, plus one card width so the outermost cards' halves aren't clipped.
 *
 * Deliberately takes no `step`/hover-state input: it is ALWAYS derived from
 * `handRestStep`, never `handHoverStep`. That's the fix for the bug where hovering the
 * hand grew this width, which — because the hand is a flex item in `BottomBar`'s right
 * cluster — reflowed its siblings (`EventCardsInPlay`, `DrawDiscardPiles`) sideways.
 * The component now sizes BOTH `.hud-hand` (the fixed flex slot) and `.hud-hand__fan`
 * from this single rest-only value, in both interaction states, and lets the hovered
 * fan's per-card `translateX` (still computed from `handHoverStep`) overflow that fixed
 * box via `overflow: visible` instead of growing it — so hovering spreads the cards
 * symmetrically about the fan's own center without moving anything else in the bar.
 */
export function handContainerWidth(count: number, cfg: HandLayoutConfig): number {
  const step = handRestStep(count, cfg)
  const fanSpan = count > 0 ? Math.abs(computeHandLayout(count, count - 1, cfg, step).translateX) * 2 : 0
  return Math.max(cfg.cardWidth, Math.round(fanSpan + cfg.cardWidth))
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}
