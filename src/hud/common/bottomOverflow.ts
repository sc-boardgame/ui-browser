/**
 * The shared overflow primitive. The piles, the hand, the two in-play strips (`EventCardsInPlay`
 * / `TechnologiesInPlay`) and — since the combat-hand unification — the combat viewport's two
 * hand fans are the same mechanism at four settings: a card cluster anchored to the bottom
 * safe-area line, with each card pushed DOWN off the screen by however much of it should be
 * hidden.
 *
 * ⚠ **The contract is only valid when the card's BOTTOM edge sits on the anchor line.**
 */

/** How much of a card is on screen, per interaction state. 1 = fully visible, 0 = fully
 *  hidden. Monotone by contract: `rest <= clusterHover <= cardHover`. */
export interface OverflowSpec {
  /** Nothing is being interacted with. */
  rest: number
  /** The pointer is anywhere in the cluster's own hit area. */
  clusterHover: number
  /** The pointer is on THIS card. Ignored on touch — 05 §4.2. */
  cardHover: number
  /**
   * OPTIONAL. Extra lift at the `'cardHover'` tier ONLY, as a fraction of the card's height,
   * measured ABOVE the anchor line — i.e. past "fully visible, flush with the bottom edge",
   * which is all the three fractions above can express (they saturate at 1).
   */
  cardHoverLift?: number
}

export type OverflowState = 'rest' | 'clusterHover' | 'cardHover'

/** PURE. Pixels of the card that hang below the viewport's bottom (safe) edge. */
export function hiddenPx(cardHeightPx: number, spec: OverflowSpec, state: OverflowState): number {
  return Math.round(cardHeightPx * (1 - spec[state]))
}

/** PURE. */
export function visiblePx(cardHeightPx: number, spec: OverflowSpec, state: OverflowState): number {
  return Math.round(cardHeightPx * spec[state])
}

/**
 * PURE. Pixels the card is lifted ABOVE the anchor line — the {@link OverflowSpec.cardHoverLift}
 * term, which only ever applies at the `'cardHover'` tier and is 0 for every spec that does not
 * declare one.
 */
export function cardLiftPx(cardHeightPx: number, spec: OverflowSpec, state: OverflowState): number {
  if (state !== 'cardHover') return 0
  return Math.round(cardHeightPx * (spec.cardHoverLift ?? 0))
}

/**
 * PURE. The single `translateY` a consumer applies to a bottom-anchored card: `hiddenPx` pushes
 * it DOWN off the screen, `cardLiftPx` pulls it UP past the anchor line.
 */
export function overflowTranslateYPx(
  cardHeightPx: number,
  spec: OverflowSpec,
  state: OverflowState,
): number {
  return hiddenPx(cardHeightPx, spec, state) - cardLiftPx(cardHeightPx, spec, state)
}

/** PURE. How much higher the hovered card stands than its neighbours. */
export function raisedAboveNeighboursPx(cardHeightPx: number, spec: OverflowSpec): number {
  return (
    overflowTranslateYPx(cardHeightPx, spec, 'clusterHover') -
    overflowTranslateYPx(cardHeightPx, spec, 'cardHover')
  )
}

/** Piles — "should not be fully in picture… the pile cards should 'overflow' the screen
 *  on the bottom by ~2/3." Static: a pile has no hover behaviour of its own (its
 *  `<Card>`/`<CardBack>` still enlarges, which is a separate mechanism). All three
 *  states are equal by design, not by omission. */
export const PILE_OVERFLOW: OverflowSpec = { rest: 1 / 3, clusterHover: 1 / 3, cardHover: 1 / 3 }

/**
 * Hand — "by default… you don't see the entire cards" / "almost fully visible… still a slight
 * overflow out of the screen, 4/5 visible" / "fully visible (no overflow)".
 *
 * ⚠ `clusterHover` (0.8) and `cardHover` (1.0) are the VERBATIM quotes and must not be re-tuned.
 */
export const HAND_OVERFLOW: OverflowSpec = {
  rest: 0.48,
  clusterHover: 0.8,
  cardHover: 1.0,
  cardHoverLift: 0.25,
}

/**
 * In-play strips (item 5) — "overflow out of the screen by default… when hovering over them they
 * are slightly moved up". "Slightly" is the whole spec; there is no third tier, because item 5
 * routes the individual card to the prominent display by CLICK, not by hover, so `cardHover` is
 * set equal to `clusterHover` rather than reaching for a made-up third number.
 */
export const IN_PLAY_OVERFLOW: OverflowSpec = { rest: 0.7, clusterHover: 0.9, cardHover: 0.9 }

/**
 * The COMBAT viewport's two hand fans (`hud/combat/CombatHands.tsx`) — the fourth surface, and a
 * fourth SETTING of this one mechanism rather than a fourth implementation of it.
 */
export const COMBAT_HAND_OVERFLOW: OverflowSpec = {
  rest: 0.72,
  clusterHover: 0.88,
  cardHover: 1,
  cardHoverLift: 0.25,
}
