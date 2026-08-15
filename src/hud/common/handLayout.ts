/**
 * Pure logic: the compact, right-side hand fan (docs .../iteration2/03-cards-and-hand.md
 * §3.2, reworked; sizing re-tuned in Iteration 14, docs
 * .../iteration14/04-cards-piles-hand.md §4.1). Given N cards and a card's index,
 * compute its X offset/rotation/z-index for two discrete geometry states — **rest**
 * (moderately overlapped — Iteration 14 drops the overlap enough that each card's face
 * is identifiable at a glance, re-tightened one notch on live feedback, still capped to
 * a small viewport-width budget) and
 * **hover** (a little more spread, still overlapping) — plus the z-index bump for
 * whichever card is CLICK-selected.
 *
 * This module intentionally does NOT know about "enlarging" a card anymore — that's
 * `<Card>`'s `forceEnlarged` portal (see Card.tsx), driven by `uiStore.selectedCardId`.
 * All this module computes is where the small, overlapped card sits in the fan.
 *
 * Coordinate convention: this module is horizontal-only — X offset and rotation. The
 * hand's VERTICAL overflow (Iteration 14 items 4/5: the hand hangs off the bottom edge
 * at rest and lifts on hover) is a separate, shared mechanism — `bottomOverflow.ts`'s
 * `hiddenPx`/`HAND_OVERFLOW` — applied by the component as an additional `translateY`,
 * not by this module. There's no `translateYRest`/protrusion/arc-droop/reachability math
 * here (that whole machinery, plus `focusedCardLift`/`handHoverLift`/`focusedCardScale`,
 * was retired along with the centered full-reveal fan, and Iteration 14 does not bring
 * it back — the MTG-Arena reference it cites is about size and overflow, not a curved
 * fan, 04 §4.4). Only a horizontal `translateX` and a subtle fan `rotateDeg` remain.
 */
import { CARD_ASPECT } from './cardGeometry'

export interface HandLayoutConfig {
  /** Rest width of a hand card, px — this default documents "what it is at 1280×720,
   * `--ui-scale: 1`"; the component always overrides it with the real, viewport-derived
   * `handCardWidthPx(...)` (`bottomCardSizes.ts`). [Iteration 14] Raised from 84 to 112
   * alongside `restOverlap` dropping to 0.55 — the resting fan is now meant to be
   * identifiable at a glance (docs `.../iteration14/04-cards-piles-hand.md` §1, §4.1);
   * only the click-selected card needs to be FULLY readable. [Live feedback re-tune,
   * *"make the individual cards a bit smaller"*] 112 → 101, tracking
   * `handCardWidthPx`'s own 10% trim (`handCardWidthPx(1280, 720, 1)` = 100.8). */
  cardWidth: number
  /** Total horizontal budget the RESRT fan may span (center-to-center, first to last
   * card), px — the component derives this from `handMaxFanWidthPx(viewportWidth)`
   * (`HAND_MAX_WIDTH_VW_FRACTION`). Only constrains the rest state; hover is allowed to
   * exceed it a little. */
  maxFanWidthPx: number
  /** 0..1 — how much of each card's width its neighbor covers AT REST. [Iteration 14]
   * Dropped from 0.85 (a thin sliver) to 0.55 — the sliver becomes a readable card face
   * (docs `.../iteration14/04-cards-piles-hand.md` §1). [Live feedback re-tune, *"bring
   * them closer together"*] 0.55 → 0.60: each card still shows a 40px strip of its own
   * face at 1280×720 (was 50px), so the fan reads as a hand of distinct cards rather
   * than iteration-13's stack of slivers — it is just a tighter one. Deliberately NOT
   * pushed further: past ~0.7 the exposed strip stops being wide enough to tell two
   * cards apart, which is the regression this iteration exists to undo. */
  restOverlap: number
  /** 0..1 — overlap ON HOVER of the hand region. Smaller than `restOverlap` (cards
   * spread out a little) but still > 0 (cards still overlap — this is not the old
   * full-reveal fan). [Iteration 14] Dropped from 0.68 to 0.38 — close to the MTG-Arena
   * reference image's ~0.19, backed off so the fan stays right-of-centre (04 §4.1).
   * ⚠ [Live feedback re-tune] Deliberately UNCHANGED at 0.38 while `restOverlap` rose:
   * hover is the READING state, and the whole point of the lift is that a hovered hand
   * becomes legible. It still narrows by 10% in absolute px, because it multiplies the
   * now-smaller `cardWidth`. The one consequence to know about: the hovered fan now
   * overhangs its resting footprint by more (66px/side at 1280×720, was 56.9), which is
   * exactly what `handHoverOvershootPx` is for — it is derived, so the clearance follows
   * automatically. ⚠ [Live feedback] That overhang is no longer split evenly: the whole
   * `2 × 66px` goes LEFT (`handHoverShiftPx`), because the piles are immediately to the
   * right and the ask is *"when hovering the card hand should expand to the left"*. */
  hoverOverlap: number
  /** Clamp on total rotation spread (deg) across the whole fan, for a subtle fanned-hand
   * look. [Iteration 14] Raised from 6 to 10 — a more visible fan, still far short of
   * the MTG-Arena reference's wide arc (04 §4.1). */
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

/** Fraction of the viewport width the RESTING hand may occupy — the rest fan's span
 * budget (docs `.../iteration14/04-cards-piles-hand.md` §4.1; §2.3's "right cluster ≈
 * 54%" falls out of this). [Iteration 14] Raised from 0.08 to 0.26 alongside the wider
 * cards and lower overlap. Exported so both the component and tests derive the same
 * budget from a viewport width. */
export const HAND_MAX_WIDTH_VW_FRACTION = 0.26

/** Derives the rest fan's pixel width budget from the current viewport width — the "the
 * component passes in the actual pixel budget from vw" seam. Pure so it's unit-testable
 * without touching `window`. */
export function handMaxFanWidthPx(viewportWidth: number): number {
  return viewportWidth * HAND_MAX_WIDTH_VW_FRACTION
}

export const DEFAULT_HAND_CONFIG: HandLayoutConfig = {
  cardWidth: 101,
  // Matches handMaxFanWidthPx(1280) — a plausible default viewport — so the shipped
  // default is self-consistent; the component always overrides with the real value.
  // ⚠ [Live feedback re-tune] This budget no longer BINDS at any reference viewport: the
  // tighter `restOverlap` below makes the overlap-derived step the smaller of the two
  // everywhere, including 393×852 (16.0 vs the budget's 17.0), where the budget used to
  // win. It stays as the ceiling it always was — a very large hand still hits it (see
  // `handRestStep`'s `count = 20` case) — not because any reference viewport needs it.
  maxFanWidthPx: 1280 * HAND_MAX_WIDTH_VW_FRACTION,
  restOverlap: 0.6,
  hoverOverlap: 0.38,
  maxRotateDeg: 10,
}

/** Highest base z-index at rest (rightmost/topmost card in the stack). */
const BASE_Z_INDEX = 1000

/**
 * Step (px) between card centers AT REST. Constrained by BOTH an overlap-derived
 * ceiling (`cardWidth * (1 - restOverlap)`) and the `maxFanWidthPx` budget spread across
 * `count - 1` gaps — whichever is smaller wins, so the rest fan can never exceed the
 * `HAND_MAX_WIDTH_VW_FRACTION` budget even for large hands, and never exceeds the
 * overlap ceiling for small ones.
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
 *
 * [Live feedback, *"once held … I want to be able to swipe my thumb left and right on the card
 * hand to immediately swap between the card that is shown prominently"*] This is the scrub
 * gesture's whole geometry, and it is here — pure, argument-order-matched to `computeHandLayout`,
 * unit-tested next to it — rather than as DOM hit-testing inside `CardHand.tsx`, for the reason
 * every other module in this cluster (`bottomCardSizes.ts`, `bottomOverflow.ts`,
 * `centreClusterInsets.ts`) is: the fan's geometry is already known exactly, and re-discovering it
 * from `elementFromPoint` would make it discoverable only in a browser. `CardHand` supplies one
 * number — `clientX` minus the fan's centre — and gets an index back.
 *
 * ## Which card is "under" a point, when they overlap
 *
 * The fan is deliberately overlapped (`restOverlap` 0.6), and `computeHandLayout` stacks it with a
 * z-index that RISES with the index, so card `i` is painted over by card `i + 1` and all that is
 * visible of it is a `step`-wide strip at its left edge. The card the finger is genuinely on is
 * therefore the TOPMOST one whose box contains the point — the largest `i` with
 * `centre(i) - cardWidth/2 <= offsetX` — which is exactly what a DOM hit test would return, and
 * exactly the strip the user can see. (Nearest-centre would be a different, wrong answer: it flips
 * at the midpoint between two centres, which under a 0.6 overlap is a point buried under the
 * neighbour that is painted on top of it.)
 *
 * Solving `(i - centre) * step <= offsetX + cardWidth/2` for `i` and flooring gives that largest
 * index in one step, with no loop and no per-card box list.
 *
 * ## Total, and clamped rather than "off the end"
 *
 * A point past either end of the fan returns the outermost card on that side, not `-1`: a finger
 * that slides beyond the last card should keep showing the last card, not blank the prominent
 * display. The one genuinely empty answer, an empty hand, returns `-1` — callers index an array
 * with this, and `hand[-1]` is `undefined`, which is the honest result rather than a fabricated
 * card 0.
 *
 * @param count how many cards are in the fan
 * @param offsetX px from the fan's centre, positive right (`clientX - fanCentreClientX`)
 * @param cfg the same config `computeHandLayout` was given — only `cardWidth` is read
 * @param step px between card centres: `handRestStep(...)` or `handHoverStep(...)`, whichever
 *   state the fan is CURRENTLY in (the caller knows; this module deliberately does not)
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
 * hand grew this width. [Iteration 14, docs `.../iteration14/04-cards-piles-hand.md`
 * §4.3] The REASON changes even though the value doesn't: the hand is no longer a flex
 * item with siblings to reflow (it lives in its own absolutely-positioned cluster,
 * `02-architecture.md` §1.2) — this rest-derived width is now the hand's on-screen
 * footprint, and it is what the right cluster's total width (alongside the piles) is
 * computed from. The hovered fan's per-card `translateX` (still computed from
 * `handHoverStep`) overflows that footprint via `overflow: visible` rather than growing
 * it — see `handHoverOvershootPx` below for how far.
 */
export function handContainerWidth(count: number, cfg: HandLayoutConfig): number {
  const step = handRestStep(count, cfg)
  const fanSpan = count > 0 ? Math.abs(computeHandLayout(count, count - 1, cfg, step).translateX) * 2 : 0
  return Math.max(cfg.cardWidth, Math.round(fanSpan + cfg.cardWidth))
}

/**
 * PURE. How far past `handContainerWidth`'s edge a SYMMETRICALLY spread hovered fan would reach,
 * per side (px) — the raw geometry term, still the input to everything below.
 *
 * ⚠ This is no longer what `CardHand` reserves on its right. It used to be: the hovered fan spread
 * symmetrically about the hand's centre, so the hand carried `margin-right: handHoverOvershootPx`
 * — a PERMANENT gap between the resting hand and `DrawDiscardPiles`, sized for a state that is not
 * on screen most of the time (66px of it at 1280×720). [Live feedback, *"the hand combat cards on
 * the normal ui should be closer to the draw pile on the right (when hovering the card hand should
 * expand to the left)"*] the expansion is now ONE-SIDED — see {@link handHoverShiftPx} and
 * {@link handHoverRightReservePx}. The resting hand sits against the piles and the whole `2 ×`
 * this number of extra spread goes leftward, into the map space the fan is already allowed to
 * paint over (04 §4.3's "the LEFTWARD overshoot stays unmanaged, deliberately").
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
 *
 * `computeHandLayout` spreads the fan symmetrically about the hand's centre, which is right for a
 * fan that owns the space on both sides. This hand does not: `DrawDiscardPiles` is immediately to
 * its right and the map is to its left. Shifting the whole hovered fan left by exactly the per-side
 * overshoot puts its RIGHT edge back where the resting fan's right edge was, and doubles the
 * leftward reach — *"when hovering the card hand should expand to the left"*, expressed as one
 * pure number rather than as a second, hover-only layout mode.
 *
 * Deliberately a shift of the whole fan and not a re-anchoring inside `computeHandLayout`: that
 * function is shared with `hud/combat/CombatHands.tsx`, whose two fans are centred in their own
 * clusters and must keep spreading symmetrically. Nothing about `computeHandLayout` changes.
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
 *
 * The invariant it exists to state: **the hovered fan's right edge never crosses the resting
 * footprint's right edge by more than this**, and this is the whole distance between the resting
 * hand and `DrawDiscardPiles` beyond the cluster's own `--hud-gap`.
 *
 * It is 0 or 1px, always — the shift cancels the overshoot exactly, and all that survives is
 * {@link handHoverOvershootPx}'s own `Math.round`, which can leave the fan up to half a pixel wide
 * of the footprint. Rounded UP so the reservation can never be short. That is the point: the old
 * `margin-right: handHoverOvershootPx` reserved 66px at 1280×720 for a symmetric spread; a
 * one-sided spread needs the rounding slack and nothing else.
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
