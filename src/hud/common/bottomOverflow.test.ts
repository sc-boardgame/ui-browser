import { describe, expect, it } from 'vitest'
import {
  HAND_OVERFLOW,
  IN_PLAY_OVERFLOW,
  PILE_OVERFLOW,
  hiddenPx,
  visiblePx,
} from './bottomOverflow'
import type { OverflowSpec, OverflowState } from './bottomOverflow'

const SPECS: Record<string, OverflowSpec> = {
  PILE_OVERFLOW,
  HAND_OVERFLOW,
  IN_PLAY_OVERFLOW,
}
const STATES: OverflowState[] = ['rest', 'clusterHover', 'cardHover']

describe('monotonicity — rest <= clusterHover <= cardHover, for all three specs', () => {
  for (const [name, spec] of Object.entries(SPECS)) {
    it(`${name} is monotone`, () => {
      expect(spec.rest).toBeLessThanOrEqual(spec.clusterHover)
      expect(spec.clusterHover).toBeLessThanOrEqual(spec.cardHover)
    })
  }
})

describe('the numbers quoted from the ask, verbatim', () => {
  it('PILE_OVERFLOW — "overflow the screen on the bottom by ~2/3" — all three states are 1/3, by design', () => {
    expect(PILE_OVERFLOW.rest).toBe(1 / 3)
    expect(PILE_OVERFLOW.clusterHover).toBe(1 / 3)
    expect(PILE_OVERFLOW.cardHover).toBe(1 / 3)
  })

  it('HAND_OVERFLOW.clusterHover — "almost fully visible... 4/5 visible" — is 0.8', () => {
    expect(HAND_OVERFLOW.clusterHover).toBe(0.8)
  })

  it('HAND_OVERFLOW.cardHover — "fully visible (no overflow)" — is 1.0', () => {
    expect(HAND_OVERFLOW.cardHover).toBe(1.0)
  })
})

describe('hiddenPx', () => {
  it('is 0 at cardHover for the hand ONLY — the hand is the only surface with a fully-visible tier', () => {
    const h = 200
    expect(hiddenPx(h, HAND_OVERFLOW, 'cardHover')).toBe(0)
    expect(hiddenPx(h, PILE_OVERFLOW, 'cardHover')).toBeGreaterThan(0)
    expect(hiddenPx(h, IN_PLAY_OVERFLOW, 'cardHover')).toBeGreaterThan(0)
  })

  it('is exactly 2/3 of the card height for the pile at rest, matching the ask\'s "~2/3"', () => {
    const h = 300
    expect(hiddenPx(h, PILE_OVERFLOW, 'rest')).toBe(Math.round(h * (2 / 3)))
  })

  it('is monotonically non-increasing across rest -> clusterHover -> cardHover, for every spec', () => {
    const h = 173
    for (const spec of Object.values(SPECS)) {
      const hiddenByState = STATES.map((state) => hiddenPx(h, spec, state))
      expect(hiddenByState[1]).toBeLessThanOrEqual(hiddenByState[0])
      expect(hiddenByState[2]).toBeLessThanOrEqual(hiddenByState[1])
    }
  })
})

describe('visiblePx + hiddenPx === h (within rounding)', () => {
  // Both `visiblePx` and `hiddenPx` independently round to the nearest WHOLE pixel, so their
  // sum can differ from the unrounded `h` by up to ~1px (each term can round by up to 0.5px in
  // the same direction) — "within rounding" means within that one-pixel band, not
  // `toBeCloseTo`'s much tighter default tolerance.
  const withinOnePixel = (sum: number, h: number) => expect(Math.abs(sum - h)).toBeLessThanOrEqual(1)

  for (const [name, spec] of Object.entries(SPECS)) {
    for (const state of STATES) {
      it(`${name} / ${state}`, () => {
        const h = 161.3
        const visible = visiblePx(h, spec, state)
        const hidden = hiddenPx(h, spec, state)
        withinOnePixel(visible + hidden, h)
      })
    }
  }

  it('holds across a range of heights, not just one fixture', () => {
    for (const h of [1, 50, 94.7, 161.1, 258.3, 999.5]) {
      for (const spec of Object.values(SPECS)) {
        for (const state of STATES) {
          withinOnePixel(visiblePx(h, spec, state) + hiddenPx(h, spec, state), h)
        }
      }
    }
  })
})

describe('degenerate / edge inputs', () => {
  it('a zero-height card is fully hidden and fully visible-as-zero at every state', () => {
    for (const spec of Object.values(SPECS)) {
      for (const state of STATES) {
        expect(visiblePx(0, spec, state)).toBe(0)
        expect(hiddenPx(0, spec, state)).toBe(0)
      }
    }
  })

  it('is deterministic — same inputs, same output', () => {
    expect(hiddenPx(150, HAND_OVERFLOW, 'clusterHover')).toBe(hiddenPx(150, HAND_OVERFLOW, 'clusterHover'))
    expect(visiblePx(150, HAND_OVERFLOW, 'clusterHover')).toBe(visiblePx(150, HAND_OVERFLOW, 'clusterHover'))
  })
})
