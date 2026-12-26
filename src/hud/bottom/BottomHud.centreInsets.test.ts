/** BottomHud.centreInsets.test.ts, extended by M1c. */
import { describe, expect, it } from 'vitest'
import { computeUiScale } from '../../state/uiScale'
import { centreClusterInsets, rightClusterContentWidthPx } from './centreClusterInsets'

const HAND_COUNT = 7 // fixtures/playerView.ts:373 — 04's reference hand

const DESKTOP_VIEWPORTS = [
  { name: '1280x720', w: 1280, h: 720 },
  { name: '1920x1080', w: 1920, h: 1080 },
] as const

const PHONE_VIEWPORTS = [
  { name: '393x852', w: 393, h: 852 },
  { name: '852x393', w: 852, h: 393 },
] as const

const VIEWPORTS = [...DESKTOP_VIEWPORTS, ...PHONE_VIEWPORTS] as const

/**
 * Ported from 04 §2.3's table / this folder's `verify-geometry.mjs`. The desktop LEFT numbers
 * are exact at `--ui-scale: 1`; the phone LEFT numbers are the COMPACTED figures — §2.3's own
 * phone rows, marked `[phone: compaction + raised full-width row]`.
 */
const EXPECTED = {
  '1280x720': { left: 222, right: 569 },
  '1920x1080': { left: 222, right: 843 },
  '393x852': { left: 104, right: 229 },
  '852x393': { left: 109.316667, right: 311 },
} as const

// See `centreClusterInsets.ts`'s own note.

describe('rightClusterContentWidthPx — calls the real bottomCardSizes.ts/handLayout.ts functions', () => {
  for (const { name, w, h } of VIEWPORTS) {
    it(`${name}`, () => {
      const scale = computeUiScale(w, h)
      const width = rightClusterContentWidthPx(w, h, scale, HAND_COUNT)
      expect(Math.round(width)).toBeGreaterThanOrEqual(EXPECTED[name].right - 1)
      expect(Math.round(width)).toBeLessThanOrEqual(EXPECTED[name].right + 1)
    })
  }
})

describe('centreClusterInsets — desktop: the calc() strings Q2 asks for', () => {
  for (const { name, w, h } of DESKTOP_VIEWPORTS) {
    it(`${name} — left clears the rail column only, right references --hud-gap and carries the pinned pixel term, no bottom override`, () => {
      const scale = computeUiScale(w, h)
      const { left, right, bottom } = centreClusterInsets(w, h, scale, HAND_COUNT)

      // See `centreClusterInsets.ts`'s own note.
      expect(left).toBe('calc(var(--rail-w) + var(--hud-gap))')
      // The right term is derived from real (rounding) functions — allow ±1px either side of the
      // pinned expectation rather than a brittle exact string match.
      const rightMatch = right.match(/^calc\(var\(--hud-gap\) \+ (\d+)px \+ var\(--hud-gap\)\)$/)
      expect(rightMatch, `unexpected calc() shape: ${right}`).toBeTruthy()
      const rightPx = Number(rightMatch?.[1])
      expect(rightPx).toBeGreaterThanOrEqual(EXPECTED[name].right - 1)
      expect(rightPx).toBeLessThanOrEqual(EXPECTED[name].right + 1)
      expect(bottom).toBeUndefined()
    })
  }

  it('neither inset re-derives --rail-w numerically — both calc() strings reference the CSS custom property verbatim', () => {
    const { left } = centreClusterInsets(1280, 720, 1, HAND_COUNT)
    expect(left).toMatch(/var\(--rail-w\)/)
  })

  it('hand count affects only the right inset, never the left', () => {
    const scale = computeUiScale(1280, 720)
    const fewCards = centreClusterInsets(1280, 720, scale, 1)
    const manyCards = centreClusterInsets(1280, 720, scale, 12)
    expect(fewCards.left).toBe(manyCards.left)
    expect(fewCards.right).not.toBe(manyCards.right)
  })
})

describe('centreClusterInsets — phone: the RESOLVED/APPLIED position (M1c, hazard H6 / the inline-style override trap)', () => {
  // If `centreClusterInsets` had NOT been given a phone branch (i.e. if the fix had been
  // CSS-only), it would still return the desktop `calc(var(--rail-w) +...)` string here, and
  // this test would fail — which is the point: it fails exactly when the override bug is
  // present, not merely when the CSS text is missing the block.
  for (const { name, w, h } of PHONE_VIEWPORTS) {
    it(`${name} resolves to left: '0', right: '0', bottom raised by --bottom-h — never the desktop calc() string`, () => {
      const scale = computeUiScale(w, h)
      const { left, right, bottom } = centreClusterInsets(w, h, scale, HAND_COUNT)
      expect(left).toBe('0')
      expect(right).toBe('0')
      expect(bottom).toBe('calc(var(--safe-bottom) + var(--bottom-h))')
      expect(left).not.toMatch(/var\(--rail-w\)/)
      expect(right).not.toMatch(/var\(--hud-gap\)/)
    })
  }
})

describe('desktop identity (hazard H8) — 1280x720 and 1920x1080 have --ui-scale 1', () => {
  it('scale is exactly 1 at both desktop reference viewports', () => {
    expect(computeUiScale(1280, 720)).toBe(1)
    expect(computeUiScale(1920, 1080)).toBe(1)
  })

  it("centreClusterInsets carries no `bottom` override at either desktop reference viewport, so BottomHud.css's shared `bottom: var(--safe-bottom)` rule applies unopposed — M1c changes nothing at desktop size", () => {
    expect(centreClusterInsets(1280, 720, 1, HAND_COUNT).bottom).toBeUndefined()
    expect(centreClusterInsets(1920, 1080, 1, HAND_COUNT).bottom).toBeUndefined()
  })
})
