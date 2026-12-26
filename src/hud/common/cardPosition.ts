/**
 * Pure logic: given a card preview's on-screen rect and the viewport size, compute where the
 * full-quality enlarged overlay should sit so it stays fully on-screen and centers on the
 * preview it grew from.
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
 * Centers `enlargedSize` over `previewRect`'s center, then clamps so the enlarged box never
 * overflows `viewport` (leaving `margin` px of breathing room on each edge).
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
