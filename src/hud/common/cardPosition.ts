/**
 * Pure logic: given a card preview's on-screen rect and the viewport size, compute
 * where the full-quality enlarged overlay (docs .../05-component-specs.md §4.1, the
 * z-hud-pop layer) should sit so it stays fully on-screen and centers on the preview
 * it grew from.
 */
export interface Rect {
  left: number
  top: number
  width: number
  height: number
}

export interface Size {
  width: number
  height: number
}

export interface Position {
  left: number
  top: number
}

/**
 * Centers `enlargedSize` over `previewRect`'s center, then clamps so the enlarged
 * box never overflows `viewport` (leaving `margin` px of breathing room on each
 * edge). If the enlarged box is larger than the viewport minus margins, it is
 * clamped to the margin on the near edge (allowed to touch/overlap the far edge —
 * there is no way to keep both edges clear when the content itself doesn't fit).
 *
 * `liftPx` (Iteration 3, docs .../iteration3/04-cards-and-hand.md D1) biases the
 * vertical centering upward by that many px BEFORE clamping — so a card previewed
 * near the bottom of the screen (the hand, event cards, discard) floats its enlarged
 * overlay higher, clearing the lower play-area UI underneath, while the clamp still
 * guarantees the box never leaves the viewport (a large lift on a top-of-screen card
 * just gets clamped to `margin`, never pushed off-screen). Defaults to 0, which keeps
 * every existing caller's behavior unchanged.
 *
 * A `liftPx` on the order of the viewport height (Iteration 3.1, docs
 * .../iteration3.1/README.md Stream D2) reliably pins the box to the TOP `margin`
 * regardless of preview position or enlarged size: the pre-clamp ideal top is at most
 * `viewport.height`, so subtracting a full viewport height from it always drives the
 * ideal below `margin`, and the clamp does the rest. See `Card.tsx`'s
 * `ENLARGED_TOP_ANCHOR_FRACTION` for the real caller.
 */
export function computeEnlargedPosition(
  previewRect: Rect,
  viewport: Size,
  enlargedSize: Size,
  margin = 12,
  liftPx = 0,
): Position {
  const centerX = previewRect.left + previewRect.width / 2
  const centerY = previewRect.top + previewRect.height / 2

  const idealLeft = centerX - enlargedSize.width / 2
  const idealTop = centerY - enlargedSize.height / 2 - liftPx

  const left = clamp(idealLeft, margin, viewport.width - enlargedSize.width - margin)
  const top = clamp(idealTop, margin, viewport.height - enlargedSize.height - margin)

  return { left, top }
}

/** Clamps `value` to `[min, max]`; if `min > max` (content wider than the viewport
 * minus margins), prefers `min` so the box stays anchored to the near edge. */
function clamp(value: number, min: number, max: number): number {
  if (min > max) return min
  return Math.min(Math.max(value, min), max)
}
