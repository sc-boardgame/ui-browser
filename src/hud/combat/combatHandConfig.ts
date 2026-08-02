/**
 * combatHandConfig — the combat viewport's own `HandLayoutConfig` (doc 05 §4.1).
 *
 * ⚠ **Wave-0 SKELETON.** Seeded values only — a constant has no body to throw from. Milestone
 * **C.3** owns this file and tunes the four numbers against a real render.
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

export const COMBAT_HAND_CONFIG: HandLayoutConfig = {
  ...DEFAULT_HAND_CONFIG,
  /** Roughly double the bottom bar's 84px — this hand must be readable at rest. */
  cardWidth: 160,
  /** A generous slice of the viewport rather than ~8vw. C.3 may derive this from the live width
   *  the same way `handMaxFanWidthPx` does for the bottom bar. */
  maxFanWidthPx: 1280 * 0.45,
  /** Much lower than the bottom bar's 0.85 — cards overlap, but every face stays legible. */
  restOverlap: 0.35,
  hoverOverlap: 0.2,
  maxRotateDeg: 8,
}
