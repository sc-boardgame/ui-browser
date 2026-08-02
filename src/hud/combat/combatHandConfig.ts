/**
 * combatHandConfig — the combat viewport's own `HandLayoutConfig` (doc 05 §4.1).
 *
 * Milestone **C.3** (this file, `CombatHands.tsx`, `CombatHands.css`). Tuned from the Wave-0 seed
 * against the Figma (`combat-design-figma-ROUGH.png`, 1426 × 1026 — the same reference frame
 * `combatLayout.ts`'s band table measures off) and `hud/bottom/CardHand.tsx`'s shipped
 * `DEFAULT_HAND_CONFIG`, not by eye alone.
 *
 * This is a **value, not new maths**. `hud/common/handLayout.ts`'s `computeHandLayout` is reused
 * verbatim; only its config differs, because `DEFAULT_HAND_CONFIG` is tuned for the bottom bar's
 * ~8vw slot and its own comment says it is *"not meant to be readable at rest or on hover"*. In the
 * combat viewport the hand is the player's primary instrument and has a full 15vh band to itself:
 * wider cards, much less overlap, a much larger fan budget.
 *
 * `handLayout.ts` itself is **untouched** by this iteration.
 */
import { DEFAULT_HAND_CONFIG } from '../common/handLayout'
import type { HandLayoutConfig } from '../common/handLayout'

/**
 * Fraction of the viewport width ONE side's resting fan (opponent OR viewer, not both combined) may
 * span — the combat-local analogue of `handLayout.ts`'s `HAND_MAX_WIDTH_VW_FRACTION` (0.08, the
 * bottom bar's ~8vw). Measured directly off the Figma: the viewer's (right) card fan spans roughly
 * x=1043..1303 of the 1426px-wide reference frame (~18%), the opponent's (left) fan roughly
 * x=17..310 (~21%) — both comfortably inside band 5 without the two fans meeting in the middle
 * (there is a wide gap for "Active Modules"/the canvas between them). `0.22` sits just above the
 * larger of those two measurements, giving each fan a little breathing room past what the mock draws
 * exactly, while staying nowhere near the seeded `0.45` (which would let a single side's fan span
 * nearly half the screen — a spread, not a compact readable pile).
 */
export const COMBAT_HAND_MAX_WIDTH_VW_FRACTION = 0.22

/** Derives one side's rest-fan pixel budget from the current viewport width — same seam as
 *  `handMaxFanWidthPx`, kept local here (not added to `handLayout.ts`, which stays untouched) since
 *  it is combat's own proportion, not a shared one. Pure so it is unit-testable without touching
 *  `window`. */
export function combatHandMaxFanWidthPx(viewportWidth: number): number {
  return viewportWidth * COMBAT_HAND_MAX_WIDTH_VW_FRACTION
}

export const COMBAT_HAND_CONFIG: HandLayoutConfig = {
  // Spread first, even though every field below is overridden — `HandLayoutConfig` has exactly
  // these five fields today, so this is a no-op in practice, but it keeps this object's SHAPE
  // pinned to whatever `DEFAULT_HAND_CONFIG` declares rather than to a hand-copied field list: a
  // future sixth field added to `HandLayoutConfig`/`DEFAULT_HAND_CONFIG` shows up here automatically
  // instead of silently defaulting to `undefined`.
  ...DEFAULT_HAND_CONFIG,
  /**
   * Roughly 1.4x the bottom bar's 84px (not the seed's flat double/160) — sized so a card's derived
   * HEIGHT (`cardWidth * CARD_ASPECT`, aspect ≈1.543) lands close to what the Figma actually draws
   * for a hand card: at 120px wide that's ≈185px tall, against band 5's own measured Figma height of
   * ≈156px (1026 - 870). The card is still intentionally taller than its own band — the fan is
   * allowed to rise into band 4's territory at rest, exactly as the Figma draws it, and further into
   * band 3 on enlarge — but 160 (≈247px tall, 1.6x the band) overshot that by much more than the mock
   * shows. This hand must be readable at rest, unlike the bottom bar's compact sliver.
   */
  cardWidth: 120,
  /** `combatHandMaxFanWidthPx(1280)` — self-consistent with the live-width derivation above, the
   *  same discipline `DEFAULT_HAND_CONFIG`'s own comment describes for its 8vw value. The component
   *  always overrides this with the real viewport width, the same way `CardHand.tsx`'s
   *  `useHandConfig` does for the bottom bar. */
  maxFanWidthPx: combatHandMaxFanWidthPx(1280),
  /** Much lower than the bottom bar's 0.85 — kept at the seeded value, which is already reasoned
   *  correctly: cards overlap, but every face stays legible. */
  restOverlap: 0.35,
  /** Smaller than `restOverlap` by construction (`handHoverStep`'s documented invariant) — kept at
   *  the seeded value; combat cards do not need to spread much further on hover, they are already
   *  legible at rest. */
  hoverOverlap: 0.2,
  /** Bumped from the seeded 8 to 10 — the Figma's fan reads as more pronouncedly tilted than the
   *  bottom bar's subtle 6deg fold (outer cards visibly angled, not just a thin rotated sliver); 10
   *  reads closer to that without tipping into the old wide MTG-Arena fan `handLayout.ts`'s own
   *  header comment says this machinery deliberately left behind. */
  maxRotateDeg: 10,
}
