/**
 * screenTabsWheel — turns a vertical mouse wheel into horizontal panning for the Overview
 * sub-tab strip (`.console-tabs`, ScreenView.css).
 *
 * ── Why this exists ─────────────────────────────────────────────────────────────────────────
 * The strip is `flex-wrap: nowrap` + `overflow-x: auto` (a maintainer ruling: the tabs must sit
 * next to each other and scroll, not collapse onto a second row). That change was made for, and
 * verified on, a phone — where `touch-action: pan-x` makes it scroll by finger. On desktop the
 * same strip had no way to scroll at all:
 *
 *   - measured, not assumed: the ten labels need **597px** of content width, and the desktop
 *     panel caps at 480px (`--console-panel-w`, index.css) — so 117px hangs off the right edge;
 *   - `scrollbar-width: none` and the `::-webkit-scrollbar { display: none }` rule hide the one
 *     affordance a mouse user has (they were added because a horizontal scrollbar is taller than
 *     the ~20px strip it would sit in);
 *   - a wheel's `deltaY` does not scroll a horizontally-overflowing box, so spinning the wheel
 *     over the strip does nothing.
 *
 * The reported symptom — "overflowing to the right and not scrollable" — is exactly that
 * combination. `ScreenView.css` now also shows a slim scrollbar on fine-pointer devices so the
 * overflow is *visible*; this module makes the wheel actually move it.
 *
 * ── Why a pure function ─────────────────────────────────────────────────────────────────────
 * Scroll geometry is layout, and jsdom has no layout engine — `scrollWidth`/`clientWidth` are
 * always 0 there, so a rendered test could never exercise the interesting branches. Keeping the
 * arithmetic here, over a plain readonly geometry record, makes every branch (no overflow, both
 * edges, a horizontal-dominant trackpad swipe) testable without a browser. `ScreenTabs` supplies
 * the real element's numbers.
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
 * A **horizontal-dominant** wheel (`|deltaX| > |deltaY|` — a trackpad two-finger swipe, or a
 * tilt wheel) is left entirely alone: the browser already scrolls an `overflow-x` box natively
 * for those, and translating them here would double the movement. Only the vertical axis, which
 * the browser would otherwise waste on this box, is borrowed.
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
