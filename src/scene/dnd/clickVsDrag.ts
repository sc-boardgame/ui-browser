/**
 * clickVsDrag — the shared click-vs-drag screen-pixel threshold (Iteration 6, Stream F, docs
 * .../iteration6/08-destroy-targeting.md §4.1).
 *
 * Extracted from `hud/build/placementDrag.ts`'s own `isClickNotDrag`/`DRAG_THRESHOLD_PX` (the
 * parked-item click-vs-drag discriminator) so `scene/**` can reuse the exact SAME predicate for
 * the unit-token pointer-up three-way split (`scene/controls/useDragToken.ts`) without crossing
 * the forbidden `scene → hud` edge — `hud/**` may import `scene/**`, never the reverse (doc 08
 * §4.1: "It cannot be imported from `scene/**` as it stands … Extract the predicate + its
 * threshold constant into a small pure module both can import"). `placementDrag.ts` now re-
 * exports from here instead of declaring its own copy, so there is one threshold, not two that
 * drift — its own `DRAG_THRESHOLD_PX` doc comment (a deliberately tighter value than
 * `sceneConstants.CLICK_TRAVEL_THRESHOLD_PX`, the unrelated planet click-vs-pan discriminator)
 * still applies verbatim; only the module that owns the constant moved.
 */

/** A release within this many CSS pixels of the press reads as a CLICK, not a DRAG. */
export const DRAG_THRESHOLD_PX = 4

/** True when a press→release travel of `(dx, dy)` CSS pixels should be treated as a CLICK rather
 *  than a DRAG. Pure; the boundary itself counts as a click. */
export function isClickNotDrag(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) <= DRAG_THRESHOLD_PX
}
