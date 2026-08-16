/**
 * tokenBudget.test — Iteration 13, M6, docs/agents/tasks/iteration13/04-milestones.md §2 "M6"
 * done-when #1: "At each of the four reference viewports the resolved chrome cost matches 03
 * §2.4's table — a pure test over the token arithmetic, not a screenshot."
 *
 * This mirrors `src/index.css`'s three sizing tokens' `clamp()` arithmetic (`--rail-w`,
 * `--bottom-h`, `--topbar-h`) exactly as authored there, using the SAME `computeUiScale` M1's
 * `state/uiScale.ts` exports (not a re-derivation) for the scale factor. Per doc 03 §2.6, every
 * number asserted below is ported verbatim from `docs/agents/tasks/iteration13/
 * verify-geometry.mjs`'s section 1 output ("after" row), not hand-computed — that script exists
 * because a hand-computed draft of this exact table contained four errors.
 */
import { describe, it, expect } from 'vitest'
import { computeUiScale } from './uiScale'

const clamp = (min: number, v: number, max: number) => Math.min(Math.max(v, min), max)

/** Mirrors `src/index.css`'s `--rail-w`/`--bottom-h`/`--topbar-h` `clamp()` expressions
 *  (doc 03 §2.4): every FIXED px term multiplied by `--ui-scale`, every `vw`/`vh` proportional
 *  term left untouched. */
function resolvedTokens(w: number, h: number) {
  const s = computeUiScale(w, h)
  return {
    scale: s,
    topbar: clamp(40 * s, h * 0.06, 56 * s),
    bottom: clamp(120 * s, h * 0.165, 200 * s),
    // [Iteration 16] Widened for the redesigned player card — see `--rail-w`'s own note in
    // `src/index.css` and the arithmetic in `hud/left/playerCardLayout.test.ts`.
    rail: clamp(190 * s, w * 0.16, 280 * s),
  }
}

/** The four reference viewports doc 04 §2 "M6" done-when #1 names, each pinned against
 *  `verify-geometry.mjs`'s printed "after" row for 03 §2.4's table. */
const REFERENCE_VIEWPORTS: Array<{
  label: string
  w: number
  h: number
  scale: number
  topbar: number
  bottom: number
  rail: number
  mapW: number
  mapH: number
}> = [
  { label: 'phone portrait', w: 393, h: 852, scale: 0.5, topbar: 28, bottom: 100, rail: 95, mapW: 298, mapH: 724 },
  {
    label: 'phone landscape',
    w: 852,
    h: 393,
    scale: 0.546,
    topbar: 23.6,
    bottom: 65.5,
    rail: 136.3,
    mapW: 715.7,
    mapH: 303.9,
  },
  {
    label: 'tablet portrait',
    w: 820,
    h: 1180,
    scale: 0.641,
    topbar: 35.9,
    bottom: 128.1,
    rail: 131.2,
    mapW: 688.8,
    mapH: 1016,
  },
  {
    label: 'desktop minimum',
    w: 1280,
    h: 720,
    scale: 1,
    topbar: 43.2,
    bottom: 120,
    rail: 204.8,
    mapW: 1075.2,
    mapH: 556.8,
  },
]

describe('resolved chrome cost — doc 03 §2.4 (M6 done-when #1)', () => {
  for (const ref of REFERENCE_VIEWPORTS) {
    describe(`${ref.w}×${ref.h} (${ref.label})`, () => {
      const t = resolvedTokens(ref.w, ref.h)

      it('resolves --ui-scale', () => {
        expect(t.scale).toBeCloseTo(ref.scale, 3)
      })

      it('resolves --topbar-h', () => {
        expect(t.topbar).toBeCloseTo(ref.topbar, 1)
      })

      it('resolves --bottom-h', () => {
        expect(t.bottom).toBeCloseTo(ref.bottom, 1)
      })

      it('resolves --rail-w', () => {
        expect(t.rail).toBeCloseTo(ref.rail, 1)
      })

      it('leaves a map region matching 03 §2.4 (viewport minus rail/topbar/bottom)', () => {
        expect(ref.w - t.rail).toBeCloseTo(ref.mapW, 1)
        expect(ref.h - t.topbar - t.bottom).toBeCloseTo(ref.mapH, 1)
      })
    })
  }
})

describe('393×852 --bottom-h binds the scaled MAX, not the scaled min (03 §2.4\'s called-out result)', () => {
  it('16.5vh of 852px (140.6) exceeds 200px * 0.5 (100) — the max term wins', () => {
    const s = computeUiScale(393, 852)
    expect(852 * 0.165).toBeGreaterThan(200 * s)
    expect(resolvedTokens(393, 852).bottom).toBeCloseTo(200 * s, 5)
  })
})

describe('desktop ≥1280×720 is byte-identical to the pre-M1 tokens (hazard H8)', () => {
  it('1280×720: every fixed px term resolves to its literal (scale === 1)', () => {
    const t = resolvedTokens(1280, 720)
    expect(t.scale).toBe(1)
    expect(t.topbar).toBeCloseTo(43.2, 5) // clamp(40, 43.2, 56)
    expect(t.bottom).toBe(120) // clamp(120, 118.8, 200) -> min term wins, same as pre-M1
    expect(t.rail).toBeCloseTo(204.8, 5) // clamp(190, 204.8, 280)
  })

  it('1920×1080: still scale 1, matching the pre-scaling desktop table (doc 03 §1)', () => {
    const t = resolvedTokens(1920, 1080)
    expect(t.scale).toBe(1)
    expect(t.topbar).toBeCloseTo(56, 1)
    expect(t.bottom).toBeCloseTo(178.2, 1)
    expect(t.rail).toBeCloseTo(280, 1) // 16vw of 1920 = 307.2, clamps to the 280 max
  })
})
