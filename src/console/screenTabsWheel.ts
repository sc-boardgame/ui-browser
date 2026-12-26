/**
 * screenTabsWheel — turns a vertical mouse wheel into horizontal panning for the Overview
 * sub-tab strip (`.console-tabs`, ScreenView.css).
 */

/** The scroll geometry this needs from the strip — the three numbers, nothing else. */
export interface TabStripGeometry {
  scrollLeft: number
  scrollWidth: number
  clientWidth: number
}

export interface WheelPan {
  /** Where the strip should be scrolled to, already clamped to the scrollable range. */
  scrollLeft: number
  /**
   * Whether the handler should call `preventDefault()`. True ONLY when this pan actually moves
   * the strip. At either end — or with nothing to scroll — it stays false so the gesture falls
   * through to whatever ancestor can use it, rather than being swallowed over a dead strip.
   */
  preventDefault: boolean
}

/**
 * Maps one wheel event onto the strip's horizontal scroll position.
 *
 * Only the vertical axis, which the browser would otherwise waste on this box, is borrowed.
 */
export function wheelToHorizontalScroll(
  { scrollLeft, scrollWidth, clientWidth }: TabStripGeometry,
  { deltaX, deltaY }: { deltaX: number; deltaY: number },
): WheelPan {
  const maxScrollLeft = scrollWidth - clientWidth
  const unchanged = { scrollLeft, preventDefault: false }

  // Nothing overflows (or the element has not been laid out yet) — leave the gesture alone.
  if (maxScrollLeft <= 0) return unchanged

  // The browser handles this one itself.
  if (Math.abs(deltaX) > Math.abs(deltaY)) return unchanged

  const next = Math.min(Math.max(scrollLeft + deltaY, 0), maxScrollLeft)

  // At an end and still pushing outward: report no movement so the event is not swallowed.
  if (next === scrollLeft) return unchanged

  return { scrollLeft: next, preventDefault: true }
}
