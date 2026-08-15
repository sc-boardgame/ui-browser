/**
 * The shared overflow primitive (Iteration 14, docs
 * `.../iteration14/02-architecture.md` §3). The piles, the hand, and the two in-play
 * strips (`EventCardsInPlay` / `TechnologiesInPlay`) are the same mechanism at three
 * settings: a card cluster anchored to the bottom safe-area line, with each card pushed
 * DOWN off the screen by however much of it should be hidden. This module IS that
 * mechanism.
 *
 * PURE and DOM-free — no React, no store — so the geometry is testable without jsdom,
 * and the three components share one definition of "2/3 off the bottom" rather than
 * three ad-hoc ones.
 *
 * ```
 *                       ┌──────────┐  ← card top
 *    visible fraction   │          │
 *    of the card        │          │
 * ─────────────────────  ──────────  ← viewport bottom (minus --safe-bottom)
 *    hidden             │          │     translateY = hiddenPx
 *                       └──────────┘  ← card bottom
 * ```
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
}

export type OverflowState = 'rest' | 'clusterHover' | 'cardHover'

/** PURE. Pixels of the card that hang below the viewport's bottom (safe) edge. */
export function hiddenPx(cardHeightPx: number, spec: OverflowSpec, state: OverflowState): number {
  return Math.round(cardHeightPx * (1 - spec[state]))
}

/** PURE. The visible height (px) at a given state — the term 07-testing.md §3.1's
 *  fit invariant ("every cluster's resting visible height fits inside `--bottom-h`")
 *  is written in. */
export function visiblePx(cardHeightPx: number, spec: OverflowSpec, state: OverflowState): number {
  return Math.round(cardHeightPx * spec[state])
}

/** Piles — "should not be fully in picture… the pile cards should 'overflow' the screen
 *  on the bottom by ~2/3." Static: a pile has no hover behaviour of its own (its
 *  `<Card>`/`<CardBack>` still enlarges, which is a separate mechanism). All three
 *  states are equal by design, not by omission. */
export const PILE_OVERFLOW: OverflowSpec = { rest: 1 / 3, clusterHover: 1 / 3, cardHover: 1 / 3 }

/** Hand — "by default… you don't see the entire cards" / "almost fully visible… still a
 *  slight overflow out of the screen, 4/5 visible" / "fully visible (no overflow)". The
 *  two upper numbers are quoted from the ask verbatim; `rest` is a CHOICE, not a quote —
 *  see 04 §4.2 for why 0.55 and not, say, 1/3. */
export const HAND_OVERFLOW: OverflowSpec = { rest: 0.55, clusterHover: 0.8, cardHover: 1.0 }

/** In-play strips (item 5) — "overflow out of the screen by default… when hovering over
 *  them they are slightly moved up". "Slightly" is the whole spec; there is no third
 *  tier, because item 5 routes the individual card to the prominent display by CLICK,
 *  not by hover, so `cardHover` is set equal to `clusterHover` rather than reaching for
 *  a made-up third number. */
export const IN_PLAY_OVERFLOW: OverflowSpec = { rest: 0.7, clusterHover: 0.9, cardHover: 0.9 }
