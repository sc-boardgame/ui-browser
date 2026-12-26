/**
 * combatHandConfig — the combat viewport's own `HandLayoutConfig`.
 *
 * `hud/common/handLayout.ts`'s `computeHandLayout` is reused verbatim; only its config differs,
 * because `DEFAULT_HAND_CONFIG` is tuned for the bottom bar's ~8vw slot and its own comment says
 * it is *"not meant to be readable at rest or on hover"*.
 */
import { COMBAT_HAND_OVERFLOW, visiblePx } from '../common/bottomOverflow'
import {
  DEFAULT_HAND_CONFIG,
  handContainerWidth,
  handHoverStep,
  handRestStep,
} from '../common/handLayout'
import type { OverflowSpec } from '../common/bottomOverflow'
import type { HandLayoutConfig } from '../common/handLayout'
import { isPhoneSizedViewport } from '../common/phoneViewport'

/**
 * Fraction of the viewport width ONE side's resting fan (opponent OR viewer, not both combined)
 * may span — the combat-local analogue of `handLayout.ts`'s `HAND_MAX_WIDTH_VW_FRACTION` (0.08,
 * the bottom bar's ~8vw).
 */
export const COMBAT_HAND_MAX_WIDTH_VW_FRACTION = 0.22

/**
 * The combat-hand unification task moved `.hud-combat__commands` to the bottom-RIGHT corner and
 * renamed this constant's role from "a zone at the centre both fans avoid" to "the panel's own
 * right-edge footprint".
 *
 * **What did NOT revert: the reserve is still a real bound, not a heuristic ceiling.**
 */
export const COMBAT_COMMANDS_RESERVE_PX = 360

/**
 * The margin kept between a cluster's own edge and the commands panel's reserve zone (in whichever
 * layout that reserve currently describes — see {@link COMBAT_COMMANDS_RESERVE_PX}'s own history),
 * so two boxes never land flush on the same pixel.
 */
const COMBAT_HANDS_CLEARANCE_MARGIN_PX = 12

/**
 * The fixed inset between the viewport's edge and either hand cluster's own box — SYMMETRIC
 * again (this task): with `.hud-combat__commands` back at the centre, there is no longer a
 * reason for the right side to carry a different inset than the left.
 */
export const COMBAT_HANDS_EDGE_PADDING_PX = 24

/**
 * Mirrors `COMBAT_HAND_CONFIG.cardWidth` below, pulled out to its own constant: the object
 * literal builds `maxFanWidthPx` by calling `combatHandMaxFanWidthPx`, which needs this value
 * BEFORE `COMBAT_HAND_CONFIG` exists — reading `COMBAT_HAND_CONFIG.cardWidth` from inside that
 * function would be a circular read (a TDZ crash), not a cyclic-but-safe one.
 */
const COMBAT_HAND_CARD_WIDTH_PX = 105

/**
 * The largest fan span at which the OPPONENT's cluster (inset {@link
 * COMBAT_HANDS_EDGE_PADDING_PX} from the left edge) and the VIEWER's cluster (the same inset
 * from the right edge, symmetric again this task) still do not reach into the commands panel's
 * own centred reserve zone, with {@link COMBAT_HANDS_CLEARANCE_MARGIN_PX} to spare on each side.
 */
function combatCentreClearBudget(viewportWidth: number, reservePx: number): number {
  return (
    (viewportWidth - reservePx) / 2 -
    COMBAT_HANDS_EDGE_PADDING_PX -
    COMBAT_HANDS_CLEARANCE_MARGIN_PX -
    COMBAT_HAND_CARD_WIDTH_PX
  )
}

/**
 * Derives one side's rest-fan pixel budget from the current viewport width — same seam as
 * `handMaxFanWidthPx`, kept local here (not added to `handLayout.ts`, which stays untouched)
 * since it is combat's own proportion, not a shared one. Pure so it is unit-testable without
 * touching `window`.
 */
export function combatHandMaxFanWidthPx(viewportWidth: number): number {
  const widthBudget = viewportWidth * COMBAT_HAND_MAX_WIDTH_VW_FRACTION
  const centerClearBudget = combatCentreClearBudget(viewportWidth, COMBAT_COMMANDS_RESERVE_PX)
  return Math.max(Math.min(widthBudget, centerClearBudget), 0)
}

export const COMBAT_HAND_CONFIG: HandLayoutConfig = {
  // Spread first, even though every field below is overridden — `HandLayoutConfig` has exactly
  // these five fields today, so this is a no-op in practice, but it keeps this object's SHAPE
  // pinned to whatever `DEFAULT_HAND_CONFIG` declares rather than to a hand-copied field list: a
  // future sixth field added to `HandLayoutConfig`/`DEFAULT_HAND_CONFIG` shows up here
  // automatically instead of silently defaulting to `undefined`.
  ...DEFAULT_HAND_CONFIG,
  /**
   * See {@link COMBAT_HAND_CARD_WIDTH_PX}'s own doc comment — the live-feedback retune this task
   * makes, 120 -> 105, bringing this hand's card width much closer to the bottom-HUD hand's
   * `handCardWidthPx(1280, 720, 1)` ≈ 100.8px, while staying on this file's own fixed Figma
   * frame rather than `--ui-scale`.
   */
  cardWidth: COMBAT_HAND_CARD_WIDTH_PX,
  /** `combatHandMaxFanWidthPx(1280)` — self-consistent with the live-width derivation above, the
   *  same discipline `DEFAULT_HAND_CONFIG`'s own comment describes for its 8vw value. The component
   *  always overrides this with the real viewport width, the same way `CardHand.tsx`'s
   *  `useHandConfig` does for the bottom bar. */
  maxFanWidthPx: combatHandMaxFanWidthPx(1280),
  /**
   * Lowered from 0.6 back to 0.35.
   *
   * ⚠ This is NOT a contradiction of the earlier live-feedback round that raised this from 0.35
   * to 0.6 (*"especially when there are many combat cards on a hand, the hand gets too long
   * (horizontally) in non-expanded state; make sure cards overlap more … the hand should not get
   * larger than a fixed value"*).
   */
  restOverlap: 0.35,
  /**
   * Smaller than `restOverlap` by construction (`handHoverStep`'s documented invariant) — kept
   * at the seeded value; still `< 0.35` after this task's retune, so the invariant holds
   * unchanged.
   */
  hoverOverlap: 0.2,
  /**
   * Bumped from the seeded 8 to 10 — the Figma's fan reads as more pronouncedly tilted than the
   * bottom bar's subtle 6deg fold (outer cards visibly angled, not just a thin rotated sliver);
   * 10 reads closer to that without tipping into the old wide MTG-Arena fan `handLayout.ts`'s
   * own header comment says this machinery deliberately left behind.
   */
  maxRotateDeg: 10,
}

/**
 * The commands panel's own worst-case OUTER width on a PHONE-sized viewport
 * (`isPhoneSizedViewport`, `phoneViewport.ts`) — `CombatCommands.css`'s phone override,
 * `max-width: min(40vw, 170px)`, mirrored the same way {@link COMBAT_COMMANDS_RESERVE_PX}
 * mirrors the desktop `min(60vw, 360px)`: the flat px term alone, since `min(40vw, N) <= N` at
 * every width, so 170 is the panel's true phone-sized maximum regardless of exactly how narrow
 * the phone is.
 */
export const COMBAT_COMMANDS_PHONE_RESERVE_PX = 170

/**
 * The commands-panel reserve {@link combatHandHoverStep} clears against, at the given viewport —
 * the phone-sized figure on a phone, the desktop figure everywhere else.
 */
function combatHoverCommandsReservePx(viewportWidthPx: number, viewportHeightPx: number): number {
  return isPhoneSizedViewport(viewportWidthPx, viewportHeightPx)
    ? COMBAT_COMMANDS_PHONE_RESERVE_PX
    : COMBAT_COMMANDS_RESERVE_PX
}

/**
 * ⚠⚠ `combatHoverMaxHalfSpanPx` was HERE, and is DELETED.
 *
 * It asked "how far may EITHER side of the hovered fan spread past the cluster box's own
 * centre", and answered `min(roomTowardScreenEdge, roomTowardReserve) - margin` — because it
 * assumed the fan grows SYMMETRICALLY about that fixed centre, which is what `computeHandLayout`
 * alone does.
 */

/**
 * PURE. The widest FAN SPAN (px, centre of the first card to centre of the last — the same
 * quantity `HandLayoutConfig.maxFanWidthPx` names, so the two budgets are directly comparable) a
 * HOVERED cluster may reach, given that its outer edge is pinned and the whole expansion goes
 * inward.
 */
export function combatHandHoverMaxFanSpanPx(
  viewportWidthPx: number,
  viewportHeightPx: number,
): number {
  const reserve = combatHoverCommandsReservePx(viewportWidthPx, viewportHeightPx)
  return Math.max(combatCentreClearBudget(viewportWidthPx, reserve), 0)
}

/**
 * The step (px between card centres) the combat hand's HOVERED viewer fan actually renders at —
 * `handHoverStep`'s raw answer (`hud/common/handLayout.ts`, called verbatim, never
 * re-implemented), clamped down to whatever {@link combatHandHoverMaxFanSpanPx} proves is safe
 * at this viewport, and never allowed BELOW the resting step.
 */
export function combatHandHoverStep(
  count: number,
  viewportWidthPx: number,
  viewportHeightPx: number,
  cfg: HandLayoutConfig,
): number {
  if (count <= 1) return 0
  const rawHoverStep = handHoverStep(count, cfg)
  const restStep = handRestStep(count, cfg)
  const capStep = combatHandHoverMaxFanSpanPx(viewportWidthPx, viewportHeightPx) / (count - 1)
  return Math.max(restStep, Math.min(rawHoverStep, capStep))
}

/**
 * PURE. The signed X offset (px) `CombatHands.tsx` adds to EVERY card's `translateX` while the
 * viewer's fan is hovered — **negative, i.e. leftward/inward for the viewer's right-hand
 * cluster** (the opponent's mirrored cluster negates it along with every other horizontal term,
 * so "inward" means rightward there; it never hovers, so in practice it is only ever 0).
 */
export function combatHandHoverShiftPx(
  count: number,
  viewportWidthPx: number,
  viewportHeightPx: number,
  cfg: HandLayoutConfig,
): number {
  if (count <= 1) return 0
  const hoverStep = combatHandHoverStep(count, viewportWidthPx, viewportHeightPx, cfg)
  const hoverWidth = (count - 1) * hoverStep + cfg.cardWidth
  const shift = (handContainerWidth(count, cfg) - hoverWidth) / 2
  // `< 0 ? … : 0` rather than `Math.min(0, …)`: the latter yields `-0` for a zero shift, which is a
  // different value to `Object.is` (and to a strict test) while being invisible in a px string.
  return shift < 0 ? shift : 0
}

/**
 * ⭐⭐ PURE.
 *
 * `CombatHands.tsx`'s header carries the whole state machine; this function owns only the
 * NUMBER, and the reason it is a number rather than an angle or a rectangle.
 */
export function combatHandDragEscapePx(
  cardHeightPx: number,
  overflow = COMBAT_HAND_OVERFLOW,
): number {
  return Math.round(visiblePx(cardHeightPx, overflow, 'rest') / 2)
}

/** ⚠ `COMBAT_HAND_HOVER_LIFT_PX` was here, and is DELETED by the combat-hand unification. */

/** Phones show less of each resting card: the skirmish board needs that height more, and a tap
 *  lifts the hand anyway. */
const COMBAT_HAND_OVERFLOW_PHONE: OverflowSpec = { ...COMBAT_HAND_OVERFLOW, rest: 0.44 }

export function combatHandOverflow(
  viewportWidthPx: number,
  viewportHeightPx: number,
): OverflowSpec {
  return isPhoneSizedViewport(viewportWidthPx, viewportHeightPx)
    ? COMBAT_HAND_OVERFLOW_PHONE
    : COMBAT_HAND_OVERFLOW
}

/** The widest a resting hand gets, as CSS: the action bar between the two hands keeps clear of it. */
export const COMBAT_HAND_RESERVE_CSS = `calc(${
  COMBAT_HANDS_EDGE_PADDING_PX + COMBAT_HANDS_CLEARANCE_MARGIN_PX + COMBAT_HAND_CARD_WIDTH_PX
}px + max(0px, min(${COMBAT_HAND_MAX_WIDTH_VW_FRACTION * 100}vw, 50vw - ${
  COMBAT_COMMANDS_RESERVE_PX / 2 +
  COMBAT_HANDS_EDGE_PADDING_PX +
  COMBAT_HANDS_CLEARANCE_MARGIN_PX +
  COMBAT_HAND_CARD_WIDTH_PX
}px)))`
