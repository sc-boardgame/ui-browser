/**
 * previewEnlargeSize.test.ts — the `'preview'` enlarge anchor's size.
 *
 * [Live feedback] *"On desktop, the shown event cards can be a bit larger (when selecting an event
 * card)."* The change was 0.24 → 0.30 on the fraction and 340 → 420 on the cap, and the whole
 * argument for it is arithmetic about specific viewports, so it is asserted rather than narrated.
 *
 * Two properties matter more than any single number: the desktop actually got bigger (raising only
 * the cap would NOT have done that — at 1280 the fraction was already under the old cap), and the
 * phone did not move at all (the readability floor binds there, not the fraction).
 */
import { describe, expect, it } from 'vitest'
import {
  MAX_WIDTH,
  MIN_WIDTH,
  WIDTH_FRACTION,
  MAX_HEIGHT_FRACTION,
  previewEnlargedWidth,
} from './previewEnlargeSize'
import { CARD_ASPECT } from './cardGeometry'

/** What the shipped constants were before this change, to state the delta as a fact. */
const OLD_FRACTION = 0.24
const OLD_MAX_WIDTH = 340
const oldWidth = (vw: number) => Math.min(OLD_MAX_WIDTH, Math.max(MIN_WIDTH, vw * OLD_FRACTION))

describe('the desktop card got bigger — the point of the change', () => {
  it('is larger at 1280x720 than it used to be', () => {
    const now = previewEnlargedWidth(1280, 720)
    expect(now).toBeGreaterThan(oldWidth(1280))
    expect(Math.round(now)).toBe(383)
  })

  it('is larger at 1920x1080 too, up to the new cap', () => {
    const now = previewEnlargedWidth(1920, 1080)
    expect(now).toBeGreaterThan(oldWidth(1920))
    expect(now).toBe(MAX_WIDTH)
  })

  /**
   * The trap this change had to avoid. At 1280 the OLD fraction resolved to 307px, already under
   * the old 340px cap — so lifting the cap alone would have changed nothing on the very viewport
   * the report was about, and only displays wider than ~1417px would have moved.
   */
  it('would NOT have moved at 1280 from a cap raise alone — the fraction is what binds there', () => {
    expect(1280 * OLD_FRACTION).toBeLessThan(OLD_MAX_WIDTH)
    expect(WIDTH_FRACTION).toBeGreaterThan(OLD_FRACTION)
  })
})

describe('the phone is untouched — by arithmetic, not by a device branch', () => {
  it('resolves to exactly the readability floor at 393x852, before and after', () => {
    expect(previewEnlargedWidth(393, 852)).toBe(MIN_WIDTH)
    expect(oldWidth(393)).toBe(MIN_WIDTH)
  })

  it('still floors a landscape phone at the same width', () => {
    expect(previewEnlargedWidth(852, 393)).toBe(MIN_WIDTH)
    expect(oldWidth(852)).toBe(MIN_WIDTH)
  })
})

describe('the height guard the increase brought with it', () => {
  it('never exceeds its share of the viewport height, except where the floor overrides', () => {
    for (const [vw, vh] of [
      [1280, 720],
      [1920, 1080],
      [1440, 600],
      [2560, 700],
      [393, 852],
    ] as const) {
      const height = previewEnlargedWidth(vw, vh) * CARD_ASPECT
      const budget = vh * MAX_HEIGHT_FRACTION
      // `MIN_WIDTH` deliberately wins over the height budget — an unreadable card helps nobody —
      // so the guard is asserted only where it is not being overridden by that floor.
      if (previewEnlargedWidth(vw, vh) > MIN_WIDTH) {
        expect(height, `${vw}x${vh}`).toBeLessThanOrEqual(budget + 0.5)
      }
    }
  })

  it('binds on a short, wide window — the case that had no bound before', () => {
    // 2560x700: the width budget alone would ask for 768px (capped 420); the height budget allows
    // (700 * 0.82) / CARD_ASPECT ≈ 372, which is what must win.
    const w = previewEnlargedWidth(2560, 700)
    expect(w).toBeLessThan(MAX_WIDTH)
    expect(Math.round(w)).toBe(Math.round((700 * MAX_HEIGHT_FRACTION) / CARD_ASPECT))
  })
})
