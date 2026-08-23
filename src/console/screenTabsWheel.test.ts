import { describe, expect, it } from 'vitest'
import { wheelToHorizontalScroll } from './screenTabsWheel'

/**
 * The real numbers behind the reported defect, measured in a headless browser against the same
 * CSS the strip uses (11px `--console-font`, 2px gap, 2px/6px tab padding, 4px/8px strip
 * padding) with the ten `SCREENS` labels: the content is 597px wide and the desktop panel caps
 * at 480px (`--console-panel-w`). Using those exact figures keeps this test tied to the bug it
 * was written for rather than to invented ones.
 */
const OVERFLOWING = { scrollLeft: 0, scrollWidth: 597, clientWidth: 480 }
const MAX_SCROLL = OVERFLOWING.scrollWidth - OVERFLOWING.clientWidth // 117

describe('wheelToHorizontalScroll', () => {
  it('borrows a vertical wheel to pan right, and claims the event', () => {
    expect(wheelToHorizontalScroll(OVERFLOWING, { deltaX: 0, deltaY: 40 })).toEqual({
      scrollLeft: 40,
      preventDefault: true,
    })
  })

  it('pans back left on an upward wheel', () => {
    expect(
      wheelToHorizontalScroll({ ...OVERFLOWING, scrollLeft: 60 }, { deltaX: 0, deltaY: -25 }),
    ).toEqual({ scrollLeft: 35, preventDefault: true })
  })

  it('clamps to the scrollable range instead of overshooting', () => {
    expect(wheelToHorizontalScroll(OVERFLOWING, { deltaX: 0, deltaY: 9999 })).toEqual({
      scrollLeft: MAX_SCROLL,
      preventDefault: true,
    })
    expect(
      wheelToHorizontalScroll({ ...OVERFLOWING, scrollLeft: 30 }, { deltaX: 0, deltaY: -9999 }),
    ).toEqual({ scrollLeft: 0, preventDefault: true })
  })

  // The three "don't swallow the gesture" cases. Each one matters: a handler that always calls
  // preventDefault() would trap the wheel over a strip that cannot move, which is a worse bug
  // than the one being fixed — the user could no longer scroll the panel underneath it.
  it('does not claim the event at the right end', () => {
    expect(
      wheelToHorizontalScroll({ ...OVERFLOWING, scrollLeft: MAX_SCROLL }, { deltaX: 0, deltaY: 40 }),
    ).toEqual({ scrollLeft: MAX_SCROLL, preventDefault: false })
  })

  it('does not claim the event at the left end', () => {
    expect(wheelToHorizontalScroll(OVERFLOWING, { deltaX: 0, deltaY: -40 })).toEqual({
      scrollLeft: 0,
      preventDefault: false,
    })
  })

  it('does nothing when the strip does not overflow (a wide viewport, or pre-layout)', () => {
    // jsdom and a not-yet-laid-out element both report zeroes — must be a no-op, not a NaN.
    expect(wheelToHorizontalScroll({ scrollLeft: 0, scrollWidth: 0, clientWidth: 0 }, { deltaX: 0, deltaY: 40 }))
      .toEqual({ scrollLeft: 0, preventDefault: false })
    expect(
      wheelToHorizontalScroll({ scrollLeft: 0, scrollWidth: 400, clientWidth: 480 }, { deltaX: 0, deltaY: 40 }),
    ).toEqual({ scrollLeft: 0, preventDefault: false })
  })

  it('leaves a horizontal-dominant wheel to the browser, so the pan is not doubled', () => {
    // A trackpad swipe / tilt wheel already scrolls an overflow-x box natively.
    expect(wheelToHorizontalScroll(OVERFLOWING, { deltaX: 50, deltaY: 10 })).toEqual({
      scrollLeft: 0,
      preventDefault: false,
    })
    expect(wheelToHorizontalScroll(OVERFLOWING, { deltaX: -50, deltaY: 10 })).toEqual({
      scrollLeft: 0,
      preventDefault: false,
    })
  })

  it('treats an exactly-diagonal wheel as vertical (|dx| > |dy| is the only handover)', () => {
    expect(wheelToHorizontalScroll(OVERFLOWING, { deltaX: 20, deltaY: 20 })).toEqual({
      scrollLeft: 20,
      preventDefault: true,
    })
  })
})
