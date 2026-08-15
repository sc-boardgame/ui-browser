/**
 * Ported from `docs/agents/tasks/iteration14/verify-geometry.mjs`'s output — run with
 * `node docs/agents/tasks/iteration14/verify-geometry.mjs` — not re-derived by hand
 * (hazard H9: 852×393 resolves to `--ui-scale` 0.546, not the naive 0.5 floor, and a
 * hand-computed draft of this table contained four errors for exactly that reason).
 *
 * `computeUiScale`/`bottomBarHeightPx` are IMPORTED, not re-implemented, so the scale
 * and `--bottom-h` this file checks against can never silently drift from the real ones
 * (docs `.../iteration14/07-testing.md` §2).
 *
 * [Live feedback re-tune — *"Card hand is just a little bit too large (make the individual
 * cards a bit smaller and bring them closer together)"* + *"make the overflow of the hand
 * outside of the screen a bit more"*] Every HAND row below moved; the pile and in-play rows
 * did not (the feedback names the hand only). Two of this file's knobs are behind those
 * rows — `handCardWidthPx`'s 10% trim (`bottomCardSizes.ts`) and `HAND_OVERFLOW.rest`
 * 0.55 → 0.48 (`bottomOverflow.ts`) — and both tables were re-run through
 * `verify-geometry.mjs`, not adjusted by hand.
 */
import { describe, expect, it } from 'vitest'
import { handCardWidthPx, inPlayCardWidthPx, pileCardWidthPx } from './bottomCardSizes'
import { HAND_OVERFLOW, IN_PLAY_OVERFLOW, visiblePx } from './bottomOverflow'
import { CARD_ASPECT } from './cardGeometry'
import { computeUiScale } from '../../state/uiScale'
import { bottomBarHeightPx } from '../build/buildLayout'

/** The four reference viewports (docs `.../iteration14/07-testing.md` §2), unchanged from
 *  Iteration 13. */
const VIEWPORTS = [
  { name: '1280x720', w: 1280, h: 720 },
  { name: '1920x1080', w: 1920, h: 1080 },
  { name: '393x852', w: 393, h: 852 },
  { name: '852x393', w: 852, h: 393 },
] as const

/**
 * docs `.../iteration14/04-cards-piles-hand.md` §2.2's table, ported verbatim from
 * `verify-geometry.mjs`'s printed output (rounded to 1 decimal there, so this file
 * asserts against that same precision via `toBeCloseTo(expected, 1)`).
 */
const EXPECTED = {
  '1280x720': {
    scale: 1.0,
    bottomH: 120.0,
    handW: 100.8,
    handH: 155.5,
    handRestVisible: 74.6,
    handClusterHoverVisible: 124.4,
    pileW: 104.4,
    pileH: 161.1,
    inPlayW: 92.2,
    inPlayH: 142.2,
    inPlayRestVisible: 99.5,
  },
  '1920x1080': {
    scale: 1.0,
    bottomH: 178.2,
    handW: 151.2,
    handH: 233.3,
    handRestVisible: 112.0,
    handClusterHoverVisible: 186.6,
    pileW: 156.6,
    pileH: 241.6,
    inPlayW: 138.2,
    inPlayH: 213.3,
    inPlayRestVisible: 149.3,
  },
  '393x852': {
    scale: 0.5,
    bottomH: 100.0,
    handW: 40.0,
    handH: 61.7,
    handRestVisible: 29.6,
    handClusterHoverVisible: 49.4,
    pileW: 42.0,
    pileH: 64.8,
    inPlayW: 38.0,
    inPlayH: 58.6,
    inPlayRestVisible: 41.0,
  },
  '852x393': {
    scale: 0.546,
    bottomH: 65.5,
    handW: 55.0,
    handH: 84.9,
    handRestVisible: 40.7,
    handClusterHoverVisible: 67.9,
    pileW: 57.0,
    pileH: 87.9,
    inPlayW: 50.3,
    inPlayH: 77.6,
    inPlayRestVisible: 54.3,
  },
} as const

describe('--ui-scale at the four reference viewports (imported, not re-derived — H9)', () => {
  for (const { name, w, h } of VIEWPORTS) {
    it(`${name}`, () => {
      expect(computeUiScale(w, h)).toBeCloseTo(EXPECTED[name].scale, 3)
    })
  }

  it('852x393 is 0.546, NOT the UI_SCALE_MIN floor of 0.5 (hazard H9)', () => {
    expect(computeUiScale(852, 393)).toBeCloseTo(0.546, 3)
    expect(computeUiScale(852, 393)).not.toBeCloseTo(0.5, 3)
  })
})

describe('the 12-width table (3 functions x 4 viewports), 04 §2.2, ported from verify-geometry.mjs', () => {
  for (const { name, w, h } of VIEWPORTS) {
    const scale = computeUiScale(w, h)
    const expected = EXPECTED[name]

    it(`${name} — handCardWidthPx`, () => {
      expect(handCardWidthPx(w, h, scale)).toBeCloseTo(expected.handW, 1)
    })
    it(`${name} — pileCardWidthPx`, () => {
      expect(pileCardWidthPx(w, h, scale)).toBeCloseTo(expected.pileW, 1)
    })
    it(`${name} — inPlayCardWidthPx`, () => {
      expect(inPlayCardWidthPx(w, h, scale)).toBeCloseTo(expected.inPlayW, 1)
    })
  }
})

describe('derived heights (width x CARD_ASPECT), same table', () => {
  for (const { name, w, h } of VIEWPORTS) {
    const scale = computeUiScale(w, h)
    const expected = EXPECTED[name]

    it(`${name} — hand height`, () => {
      expect(handCardWidthPx(w, h, scale) * CARD_ASPECT).toBeCloseTo(expected.handH, 1)
    })
    it(`${name} — pile height`, () => {
      expect(pileCardWidthPx(w, h, scale) * CARD_ASPECT).toBeCloseTo(expected.pileH, 1)
    })
    it(`${name} — in-play height`, () => {
      expect(inPlayCardWidthPx(w, h, scale) * CARD_ASPECT).toBeCloseTo(expected.inPlayH, 1)
    })
  }
})

describe('resting/clusterHover visible heights, the fit-invariant table (07-testing.md §3.1)', () => {
  // `visiblePx` rounds to the nearest WHOLE pixel (`bottomOverflow.ts`), while the table's
  // numbers (ported from `verify-geometry.mjs`) are the unrounded fraction shown to one decimal
  // — so the two can legitimately differ by close to a pixel. "Matches the table" here means
  // within that one-pixel rounding band, not `toBeCloseTo`'s much tighter default tolerance.
  const withinOnePixel = (actual: number, expected: number) =>
    expect(Math.abs(actual - expected)).toBeLessThanOrEqual(1)

  for (const { name, w, h } of VIEWPORTS) {
    const scale = computeUiScale(w, h)
    const expected = EXPECTED[name]
    const handHeight = handCardWidthPx(w, h, scale) * CARD_ASPECT
    const inPlayHeight = inPlayCardWidthPx(w, h, scale) * CARD_ASPECT

    it(`${name} — hand visible at rest (0.48) matches the table and fits --bottom-h`, () => {
      const visible = visiblePx(handHeight, HAND_OVERFLOW, 'rest')
      withinOnePixel(visible, expected.handRestVisible)
      expect(visible).toBeLessThanOrEqual(bottomBarHeightPx(h, scale))
    })

    it(`${name} — hand visible at clusterHover (0.8) matches the table and is ALLOWED to exceed --bottom-h`, () => {
      // Deliberate — clusterHover is transient and pointer-driven; nothing is sized from it
      // (docs .../iteration14/04-cards-piles-hand.md §2.2's note under the table).
      const visible = visiblePx(handHeight, HAND_OVERFLOW, 'clusterHover')
      withinOnePixel(visible, expected.handClusterHoverVisible)
    })

    it(`${name} — in-play visible at rest (0.7) matches the table and fits --bottom-h`, () => {
      const visible = visiblePx(inPlayHeight, IN_PLAY_OVERFLOW, 'rest')
      withinOnePixel(visible, expected.inPlayRestVisible)
      expect(visible).toBeLessThanOrEqual(bottomBarHeightPx(h, scale))
    })

    it(`${name} — --bottom-h itself matches the table (imported bottomBarHeightPx, not re-derived)`, () => {
      expect(bottomBarHeightPx(h, scale)).toBeCloseTo(expected.bottomH, 1)
    })
  }
})

describe('the hand floor (80) is BELOW the piles\' floor (84) — 04 §2.1, deliberate', () => {
  it('at 393x852 both hit their floors, and the inversion is visible in the resolved widths', () => {
    const scale = computeUiScale(393, 852)
    expect(handCardWidthPx(393, 852, scale)).toBeCloseTo(80 * scale, 1)
    expect(pileCardWidthPx(393, 852, scale)).toBeCloseTo(84 * scale, 1)
    expect(pileCardWidthPx(393, 852, scale)).toBeGreaterThan(handCardWidthPx(393, 852, scale))
  })
})

describe('clamp floor binds at a tiny/tall-narrow viewport', () => {
  it('handCardWidthPx floors at 80 * scale', () => {
    const scale = computeUiScale(50, 50) // scale floors to UI_SCALE_MIN (0.5)
    expect(handCardWidthPx(50, 50, scale)).toBeCloseTo(80 * scale, 6)
  })
  it('pileCardWidthPx floors at 84 * scale', () => {
    const scale = computeUiScale(50, 50)
    expect(pileCardWidthPx(50, 50, scale)).toBeCloseTo(84 * scale, 6)
  })
  it('inPlayCardWidthPx floors at 76 * scale', () => {
    const scale = computeUiScale(50, 50)
    expect(inPlayCardWidthPx(50, 50, scale)).toBeCloseTo(76 * scale, 6)
  })
})

describe('clamp cap binds at a very large viewport', () => {
  it('handCardWidthPx caps at 158 * scale ([live feedback re-tune] was 175 — see bottomCardSizes.ts on why the cap moved and the floor did not)', () => {
    const scale = computeUiScale(6000, 6000) // scale caps at 1
    expect(scale).toBe(1)
    expect(handCardWidthPx(6000, 6000, scale)).toBeCloseTo(158, 6)
  })
  it('pileCardWidthPx caps at 160 * scale', () => {
    const scale = computeUiScale(6000, 6000)
    expect(pileCardWidthPx(6000, 6000, scale)).toBeCloseTo(160, 6)
  })
  it('inPlayCardWidthPx caps at 140 * scale', () => {
    const scale = computeUiScale(6000, 6000)
    expect(inPlayCardWidthPx(6000, 6000, scale)).toBeCloseTo(140, 6)
  })
})

describe('desktop identity (hazard H8) — scale 1 at/above the 1280x720 reference', () => {
  it('is stable for any scale >= 1280x720 (computeUiScale never exceeds 1)', () => {
    expect(computeUiScale(1280, 720)).toBe(1)
    expect(computeUiScale(1920, 1080)).toBe(1)
    expect(handCardWidthPx(1280, 720, 1)).toBeCloseTo(EXPECTED['1280x720'].handW, 1)
  })
})
