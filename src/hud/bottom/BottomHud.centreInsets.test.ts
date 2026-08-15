/**
 * BottomHud.centreInsets.test.ts — Iteration 14, M1b (closes docs/agents/tasks/iteration14/
 * 08-open-questions.md Q2: "How the centre cluster learns its bounds").
 *
 * Pure test over `BottomHud.tsx`'s `leftClusterContentWidthPx` / `rightClusterContentWidthPx` /
 * `centreClusterInsets` — no DOM, no store, no jsdom. `rightClusterContentWidthPx` calls the REAL
 * `bottomCardSizes.ts`/`handLayout.ts` functions (imported, not copied), so its numbers are exact
 * to the pixel, not a ported approximation.
 *
 * Expected numbers here are the OUTPUT of those real functions at each of the four reference
 * viewports (04-cards-piles-hand.md §2.3, 7-card reference hand), not hand-typed. They land within
 * ~1px of §2.3's own table because that table's `verify-geometry.mjs` keeps full float precision
 * throughout, while `handContainerWidth`/`handHoverOvershootPx` round to the pixel internally
 * (the real, on-screen behaviour) — see each function's own header comment. Hazard H9: 852×393 is
 * `--ui-scale` 0.546, not 0.5.
 *
 * The LEFT side has no pure size-table module to call (`FactionPanel.tsx`/`InventoryButton.tsx`
 * export none, and are out of this milestone's file scope) — its three literal terms are PORTED
 * from `verify-geometry.mjs`'s own left-cluster breakdown, matching 04 §2.3 exactly at the two
 * desktop viewports (`--ui-scale: 1`, where every term is trivially `* 1`).
 */
import { describe, expect, it } from 'vitest'
import { computeUiScale } from '../../state/uiScale'
import {
  centreClusterInsets,
  leftClusterContentWidthPx,
  rightClusterContentWidthPx,
} from './centreClusterInsets'

const HAND_COUNT = 7 // fixtures/playerView.ts:373 — 04's reference hand

const VIEWPORTS = [
  { name: '1280x720', w: 1280, h: 720 },
  { name: '1920x1080', w: 1920, h: 1080 },
  { name: '393x852', w: 393, h: 852 },
  { name: '852x393', w: 852, h: 393 },
] as const

/** Ported from 04 §2.3's table / this folder's `verify-geometry.mjs`. The LEFT numbers are exact
 *  at `--ui-scale: 1` (both desktop viewports); the phone ones are this milestone's OWN formula
 *  evaluated at that scale (not §2.3's phone rows — those assume the phone label-compaction media
 *  block 02-architecture.md §5 describes, which is separate, not-yet-built work outside
 *  `BottomHud.tsx`/`.css`'s scope. Without it, the left cluster genuinely renders this wide.) */
const EXPECTED = {
  '1280x720': { left: 352, right: 695 },
  '1920x1080': { left: 352, right: 1034 },
  '393x852': { left: 177, right: 257 },
  '852x393': { left: 193, right: 379 },
} as const

describe('leftClusterContentWidthPx — desktop identity against 04 §2.3 (hazard H8)', () => {
  it('1280x720 and 1920x1080 both resolve to exactly 352 (scale 1, no vw/vh term in this formula)', () => {
    expect(leftClusterContentWidthPx(1)).toBe(352)
  })
})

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

describe('centreClusterInsets — the calc() strings Q2 asks for', () => {
  for (const { name, w, h } of VIEWPORTS) {
    it(`${name} — left references --rail-w/--hud-gap, right references --hud-gap, both carry the pinned pixel term`, () => {
      const scale = computeUiScale(w, h)
      const { left, right } = centreClusterInsets(w, h, scale, HAND_COUNT)

      expect(left).toBe(
        `calc(var(--rail-w) + var(--hud-gap) + ${EXPECTED[name].left}px + var(--hud-gap))`,
      )
      // The right term is derived from real (rounding) functions — allow ±1px either side of the
      // pinned expectation rather than a brittle exact string match.
      const rightMatch = right.match(/^calc\(var\(--hud-gap\) \+ (\d+)px \+ var\(--hud-gap\)\)$/)
      expect(rightMatch, `unexpected calc() shape: ${right}`).toBeTruthy()
      const rightPx = Number(rightMatch?.[1])
      expect(rightPx).toBeGreaterThanOrEqual(EXPECTED[name].right - 1)
      expect(rightPx).toBeLessThanOrEqual(EXPECTED[name].right + 1)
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

describe('desktop identity (hazard H8) — 1280x720 and 1920x1080 have --ui-scale 1', () => {
  it('scale is exactly 1 at both desktop reference viewports', () => {
    expect(computeUiScale(1280, 720)).toBe(1)
    expect(computeUiScale(1920, 1080)).toBe(1)
  })
})
