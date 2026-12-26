/**
 * clickVsDrag — the shared click-vs-drag screen-pixel threshold.
 *
 * Extracted from `hud/build/placementDrag.ts`'s own `isClickNotDrag`/`DRAG_THRESHOLD_PX` (the
 * parked-item click-vs-drag discriminator) so `scene/` can reuse the exact SAME predicate for
 * the unit-token pointer-up three-way split (`scene/controls/useDragToken.ts`) without crossing
 * the forbidden `scene → hud` edge — `hud/` may import `scene/`, never the reverse.
 */

/** A release within this many CSS pixels of the press reads as a CLICK, not a DRAG. */
export const DRAG_THRESHOLD_PX = 4

/** True when a press→release travel of `(dx, dy)` CSS pixels should be treated as a CLICK rather
 *  than a DRAG. Pure; the boundary itself counts as a click. */
export function isClickNotDrag(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) <= DRAG_THRESHOLD_PX
}
