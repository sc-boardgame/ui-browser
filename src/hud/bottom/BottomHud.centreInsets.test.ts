/**
 * BottomHud.centreInsets.test.ts — Iteration 14, M1b (closes docs/agents/tasks/iteration14/
 * 08-open-questions.md Q2: "How the centre cluster learns its bounds"), extended by M1c
 * (02-architecture.md §5, the phone compaction block — `centreClusterInsets.ts`'s own header has
 * the full story of hazard H6, the inline-style-vs-CSS-rule trap M1c closes).
 *
 * Pure test over `BottomHud.tsx`'s `leftClusterContentWidthPx` / `rightClusterContentWidthPx` /
 * `centreClusterInsets` — no DOM, no store, no jsdom. `rightClusterContentWidthPx` calls the REAL
 * `bottomCardSizes.ts`/`handLayout.ts` functions (imported, not copied), so its numbers are exact
 * to the pixel, not a ported approximation. `rightClusterContentWidthPx` is untouched by M1c — the
 * phone compaction is entirely a left-cluster/centre-cluster-position story.
 *
 * Expected numbers here are the OUTPUT of those real functions at each of the four reference
 * viewports (04-cards-piles-hand.md §2.3, 7-card reference hand), not hand-typed. They land within
 * ~1px of §2.3's own table because that table's `verify-geometry.mjs` keeps full float precision
 * throughout, while `handContainerWidth`/`handHoverOvershootPx` round to the pixel internally
 * (the real, on-screen behaviour) — see each function's own header comment. Hazard H9: 852×393 is
 * `--ui-scale` 0.546, not 0.5.
 *
 * The LEFT side has no pure size-table module to call (`InventoryButton.tsx` exports none, and is
 * out of this milestone's file scope) — its literal terms are PORTED from `verify-geometry.mjs`'s
 * own left-cluster breakdown. It matches 04 §2.3 exactly at all four reference viewports now that
 * M1c's compaction block exists (`InventoryButton.css` actually hides the label those phone rows
 * assume) — before M1c, the phone LEFT figures pinned here were the uncompacted 177/193, and this
 * file's own comment said so.
 *
 * [Live feedback, iteration 14 follow-up] The LEFT numbers below changed again, for two combined
 * reasons — see `centreClusterInsets.ts`'s own header for the full arithmetic:
 *   1. `FactionPanel` no longer renders in the left cluster at all (it moved to its own fixed
 *      position, out of the map viewport — `FactionPanel.css`'s own header). Its badge/gap/name
 *      contribution (134 design-px) and one of the cluster's two gaps are simply gone.
 *   2. The Inventory button got bigger (`InventoryButton.css`'s own header) — its ported footprint
 *      moves from 92 to 104 (labeled, desktop).
 *   3. `FactionPanel.css`'s own phone-compaction rule (hiding the leader's name) was REMOVED in
 *      this same follow-up — it no longer shares this cluster's width budget, so it no longer
 *      needs to compact for it (see that file's own header for the full reasoning). Only the
 *      Inventory button's label still compacts on phone.
 * DESKTOP: 352 -> 222 (108 resource-term unchanged, - 134 faction, + 12 button growth (92->104),
 * - 8 one fewer gap) = 352 - 134 + 12 - 8 = 222.
 *
 * [Live feedback, iteration 14 follow-up #2 — mobile, *"the inventory button is very small, does
 * not have text and is barely visible"*] The PHONE numbers changed again, in the OTHER direction —
 * bigger, not smaller. `InventoryButton.css`'s phone branch no longer shrinks the button to a
 * padding-only, label-less box (the old `42 * scale` term); it now gives it a literal, unscaled
 * ~44px touch-target floor plus a small icon glyph, replacing the hidden label (that stylesheet's
 * own header has the width-budget arithmetic for why the label still does not fit, and why 44px is
 * safely inside the remaining budget at both phone reference viewports). PHONE: 81.0 -> 104.0
 * (393×852) and ≈88.24 -> ≈109.32 (852×393).
 *
 * [Live feedback, *"the hand combat cards on the normal ui should be closer to the draw pile on the
 * right (when hovering the card hand should expand to the left)"*] The RIGHT numbers changed, at
 * every viewport, for the first time since M1b. `rightClusterContentWidthPx`'s second term was
 * `handHoverOvershootPx` — the per-side overshoot of a symmetric hover spread, held as the hand's
 * permanent `margin-right`. The hovered fan now shifts LEFT by that overshoot instead of spreading
 * both ways, so the term is `handHoverRightReservePx` (0-1px of rounding slack) and the whole
 * overshoot comes off this cluster's width: 634 -> 569 (1280×720), 943 -> 843 (1920×1080),
 * 254 -> 229 (393×852), 346 -> 311 (852×393). The centre cluster gets that width
 * back — and the hovered fan reaches twice as far over it, which is unmanaged by design (04 §4.3;
 * `centreClusterInsets.ts`'s own header states the trade).
 */
import { describe, expect, it } from 'vitest'
import { computeUiScale } from '../../state/uiScale'
import {
  centreClusterInsets,
  leftClusterContentWidthPx,
  rightClusterContentWidthPx,
} from './centreClusterInsets'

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

/** Ported from 04 §2.3's table / this folder's `verify-geometry.mjs`. The desktop LEFT numbers are
 *  exact at `--ui-scale: 1`; the phone LEFT numbers are the COMPACTED figures (M1c) — §2.3's own
 *  phone rows, marked `[phone: compaction + raised full-width row]`. */
const EXPECTED = {
  '1280x720': { left: 222, right: 569 },
  '1920x1080': { left: 222, right: 843 },
  '393x852': { left: 104, right: 229 },
  '852x393': { left: 109.316667, right: 311 },
} as const

describe('leftClusterContentWidthPx — desktop identity against 04 §2.3 (hazard H8, live-feedback follow-up)', () => {
  it('1280x720 and 1920x1080 both resolve to exactly 222 (scale 1, no vw/vh term in this formula)', () => {
    expect(leftClusterContentWidthPx(1, false)).toBe(222)
  })
})

describe('leftClusterContentWidthPx — phone touch-target floor (M1c, 02-architecture.md §5, re-decided by the mobile follow-up, "the inventory button is... barely visible")', () => {
  it("393x852 (scale 0.5) resolves to 104.0px, this follow-up's own phone row", () => {
    const scale = computeUiScale(393, 852)
    expect(scale).toBe(0.5)
    expect(leftClusterContentWidthPx(scale, true)).toBeCloseTo(104, 5)
  })

  it("852x393 (scale ≈ 0.546, hazard H9) resolves to ≈109.3167px, this follow-up's own phone row", () => {
    const scale = computeUiScale(852, 393)
    expect(leftClusterContentWidthPx(scale, true)).toBeCloseTo(109.316667, 5)
  })

  it('the phone button footprint (44px) is a LITERAL, not `* scale` — it does not shrink as scale drops toward the phone-range floor (0.5), unlike every other term in this formula', () => {
    const lower = leftClusterContentWidthPx(0.5, true)
    const higher = leftClusterContentWidthPx(0.6, true)
    // The resource+gap terms grow with scale, so the whole function still grows — but the DELTA
    // between the two scales is exactly the resource+gap growth, because the button term is fixed.
    const resourceGapDelta = (100 * 0.6 + 8 * 0.6 + 2 + 8 * 0.6) - (100 * 0.5 + 8 * 0.5 + 2 + 8 * 0.5)
    expect(higher - lower).toBeCloseTo(resourceGapDelta, 5)
  })

  it('at 393x852 the phone figure is STILL smaller than the desktop formula evaluated at the same scale — but by much less than before (8px, not 31px): the touch-target floor closed most of the gap between "compacted" and "the desktop button", which is the point (bigger, not smaller than before)', () => {
    const scale = computeUiScale(393, 852)
    const phone = leftClusterContentWidthPx(scale, true)
    const desktop = leftClusterContentWidthPx(scale, false)
    expect(phone).toBeLessThan(desktop)
    // desktop(s) = 220s + 2 (the whole formula collapses to this at any scale); phone(s) = 116s + 46
    // (resource + gap + the fixed 44 button). Their difference, desktop - phone, is `104s - 44`,
    // which is positive (desktop still bigger) for any phone-range scale above 44/104 ≈ 0.423 — and
    // `computeUiScale`'s phone-range floor is 0.5, so this holds throughout: 8px at scale 0.5 (was
    // 31px pre-follow-up), growing toward the top of the phone-range scale band.
    expect(desktop - phone).toBeCloseTo(104 * scale - 44, 5)
    expect(desktop - phone).toBeCloseTo(8, 5)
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

describe('centreClusterInsets — desktop: the calc() strings Q2 asks for', () => {
  for (const { name, w, h } of DESKTOP_VIEWPORTS) {
    it(`${name} — left references --rail-w/--hud-gap, right references --hud-gap, both carry the pinned pixel term, no bottom override`, () => {
      const scale = computeUiScale(w, h)
      const { left, right, bottom } = centreClusterInsets(w, h, scale, HAND_COUNT)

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
      // Hazard H8: nothing about this milestone's phone branch leaks into the desktop result.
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
  // This is the exact object `BottomHud.tsx` spreads onto the centre cluster's inline `style` —
  // i.e. what actually reaches the DOM/browser — not the CSS text 02-architecture.md §5 shows.
  //
  // The bug this guards against: pasting §5's block as a `.hud-bottom-hud__cluster--centre` rule
  // under `PHONE_MEDIA_QUERY` in `BottomHud.css` compiles clean and reads correctly in review, but
  // M1b already made this cluster's `left`/`right` inline styles, and an inline style always beats
  // a stylesheet rule. If `centreClusterInsets` had NOT been given a phone branch (i.e. if the fix
  // had been CSS-only), it would still return the desktop `calc(var(--rail-w) + ...)` string here,
  // and this test would fail — which is the point: it fails exactly when the override bug is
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

  it('centreClusterInsets carries no `bottom` override at either desktop reference viewport, so BottomHud.css\'s shared `bottom: var(--safe-bottom)` rule applies unopposed — M1c changes nothing at desktop size', () => {
    expect(centreClusterInsets(1280, 720, 1, HAND_COUNT).bottom).toBeUndefined()
    expect(centreClusterInsets(1920, 1080, 1, HAND_COUNT).bottom).toBeUndefined()
  })
})
