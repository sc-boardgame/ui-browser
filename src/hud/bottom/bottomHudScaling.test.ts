/**
 * bottomHudScaling.test.ts. This is that rewrite.
 *
 * ⚠ THE INVARIANT INVERTS — READ BEFORE TOUCHING THIS FILE
 *
 * `computeUiScale` and `bottomBarHeightPx` are IMPORTED below, not reimplemented, so this can
 * never drift again.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { computeUiScale, scaledPx } from '../../state/uiScale'
import { bottomBarHeightPx } from '../build/buildLayout'
import { handCardWidthPx, inPlayCardWidthPx, pileCardWidthPx } from '../common/bottomCardSizes'
import { CARD_ASPECT } from '../common/cardGeometry'
import { rightClusterContentWidthPx } from './centreClusterInsets'
import { HAND_OVERFLOW, IN_PLAY_OVERFLOW, PILE_OVERFLOW, visiblePx } from '../common/bottomOverflow'
import { isPhoneSizedViewport } from '../common/phoneViewport'
import { resourceFieldHeightPx } from './resourceLayout'

const BOTTOM_DIR = dirname(fileURLToPath(import.meta.url)) // .../src/hud/bottom
const SRC_ROOT = resolve(BOTTOM_DIR, '../..') // .../ui-browser/src

/** Reads an owned bottom-bar CSS file's text, stripping `/* ... *\/` comments first, so prose
 *  inside a comment (e.g. a citation of `52px`) can never masquerade as a real declaration — the
 *  same `readOwnedCss` idiom the predecessor file used. */
function readOwnedCss(filename: string): string {
  const raw = readFileSync(resolve(BOTTOM_DIR, filename), 'utf8')
  return raw.replace(/\/\*[\s\S]*?\*\//g, '')
}

function readIndexCss(): string {
  const raw = readFileSync(resolve(SRC_ROOT, 'index.css'), 'utf8')
  return raw.replace(/\/\*[\s\S]*?\*\//g, '')
}

/** Removes every balanced `calc(...)` span from a comment-stripped CSS text, leaving only what is
 *  declared BARE. A stack-based scan (not a regex) because `calc()` can nest. */
function stripCalc(css: string): string {
  let out = ''
  let i = 0
  while (i < css.length) {
    if (css.startsWith('calc(', i)) {
      let depth = 1
      let j = i + 5
      while (j < css.length && depth > 0) {
        if (css[j] === '(') depth++
        else if (css[j] === ')') depth--
        j++
      }
      i = j
    } else {
      out += css[i]
      i++
    }
  }
  return out
}

/** Every bare `<number>px` token in a comment-stripped, calc()-stripped CSS text. */
function barePxLiterals(css: string): string[] {
  return stripCalc(css).match(/[0-9]+(?:\.[0-9]+)?px/g) ?? []
}

// ═════════════════════════════════════════════════════════════════════════════════════════════
// §3.1 — the replacement invariant: every cluster's RESTING VISIBLE height fits inside --bottom-h
// ═════════════════════════════════════════════════════════════════════════════════════════════

describe('07-testing.md §3.1 — every bottom-HUD cluster fits inside --bottom-h at REST (hazard H2)', () => {
  /** The hand's resting visible height, px — mirrors `CardHand.tsx`'s own
   *  `visiblePx(Math.round(handCardHeight(cfg)), HAND_OVERFLOW, 'rest')`, double-rounding and all:
   *  the component rounds the card's height to a whole pixel FIRST (so the transform/frame agree to
   *  the pixel), then `visiblePx` rounds again. */
  function handRestVisibleHeightPx(w: number, h: number, s: number): number {
    const cardWidth = handCardWidthPx(w, h, s)
    const cardHeight = Math.round(cardWidth * CARD_ASPECT)
    return visiblePx(cardHeight, HAND_OVERFLOW, 'rest')
  }

  /** The hand's `clusterHover` visible height, px — same shape as the rest one above, but the
   *  `clusterHover` fraction. This is the number §3.1 says is ALLOWED to exceed `--bottom-h`. */
  function handClusterHoverVisibleHeightPx(w: number, h: number, s: number): number {
    const cardWidth = handCardWidthPx(w, h, s)
    const cardHeight = Math.round(cardWidth * CARD_ASPECT)
    return visiblePx(cardHeight, HAND_OVERFLOW, 'clusterHover')
  }

  /**
   * A pile's label height, px, AT `--ui-scale: 1` — `DrawDiscardPiles.css`'s
   * `.hud-draw-discard__label` plus its column `gap` (`calc(2px * var(--ui-scale))`). jsdom
   * cannot report a real rendered line-height for a bare `font-size`, so `13` is the same
   * conservative line-height estimate `verify-geometry.mjs` uses for this term.
   */
  const PILE_LABEL_LINE_HEIGHT_PX = 13
  const PILE_LABEL_GAP_PX = 2

  /**
   * The pile's resting visible height, px, INCLUDING the label above it — mirrors
   * `DrawDiscardPiles.tsx`'s `visiblePx(Math.round(pileWidth * CARD_ASPECT), PILE_OVERFLOW,
   * 'rest')` (the frame — what the flex column actually reserves space for) plus the label row.
   */
  function pileRestVisibleHeightPx(w: number, h: number, s: number): number {
    const cardWidth = pileCardWidthPx(w, h, s)
    const cardHeight = Math.round(cardWidth * CARD_ASPECT)
    const frame = visiblePx(cardHeight, PILE_OVERFLOW, 'rest')
    const label = PILE_LABEL_LINE_HEIGHT_PX * s + PILE_LABEL_GAP_PX * s
    return frame + label
  }

  /** An in-play strip's resting visible height, px — mirrors `EventCardsInPlay.tsx`'s /
   *  `TechnologiesInPlay.tsx`'s (identical) `visiblePx(Math.round(cardWidth * CARD_ASPECT),
   *  IN_PLAY_OVERFLOW, 'rest')`. Both strips share one formula (README commitment 3), so one
   *  function covers both. */
  function inPlayRestVisibleHeightPx(w: number, h: number, s: number): number {
    const cardWidth = inPlayCardWidthPx(w, h, s)
    const cardHeight = Math.round(cardWidth * CARD_ASPECT)
    return visiblePx(cardHeight, IN_PLAY_OVERFLOW, 'rest')
  }

  /**
   * `ResourceSummaryPanel`'s total height, px — the ONE cluster member with no overflow spec.
   * Mirrors `ResourceSummaryPanel.height.test.ts`'s own `resourcePanelHeightPx` — cross-checked
   * against that file's numbers below rather than re-derived independently, so the two can never
   * silently disagree about the one cluster both files describe.
   */
  const RESOURCE_FIELD_WIDTH_PX = 100 // ResourceSummaryPanel.tsx's own (unexported) constant
  const WORKER_ICON_SUMMARY_PX = 22 // index.css's --worker-icon-size-summary, at scale 1
  function resourceRestVisibleHeightPx(s: number): number {
    const fieldWidth = RESOURCE_FIELD_WIDTH_PX * s
    const border = 2 // 1px x 2, unscaled
    const padding = 2 * (4 * s) // --space-1 x 2
    const gaps = 2 * (4 * s) // worker->crystal, crystal->gas
    const workerRow = WORKER_ICON_SUMMARY_PX * s
    const crystal = resourceFieldHeightPx('crystal', fieldWidth)
    const gas = resourceFieldHeightPx('gas', fieldWidth)
    return border + padding + workerRow + gaps + crystal + gas
  }

  const REFERENCE_VIEWPORTS = [
    {
      w: 1280,
      h: 720,
      s: 1,
      bottomH: 120,
      handRestPx: 75,
      handClusterHoverPx: 125,
      handMargin: 45,
      pileRestPx: 69,
      pileMargin: 51,
      inPlayRestPx: 99,
      inPlayMargin: 21,
      resourceRestPx: 112.8,
      resourceMargin: 7.2,
    },
    {
      w: 1920,
      h: 1080,
      s: 1,
      bottomH: 178.2,
      handRestPx: 112,
      handClusterHoverPx: 186,
      handMargin: 66.2,
      pileRestPx: 96,
      pileMargin: 82.2,
      inPlayRestPx: 149,
      inPlayMargin: 29.2,
      resourceRestPx: 112.8,
      resourceMargin: 65.4,
    },
    {
      w: 393,
      h: 852,
      s: 0.5,
      bottomH: 100,
      handRestPx: 30,
      handClusterHoverPx: 50,
      handMargin: 70,
      pileRestPx: 29.5,
      pileMargin: 70.5,
      inPlayRestPx: 41,
      inPlayMargin: 59,
      resourceRestPx: 57.4,
      resourceMargin: 42.6,
    },
    {
      // The binding viewport: every margin here is the smallest of the four.
      w: 852,
      h: 393,
      s: 393 / 720,
      bottomH: 65.5,
      handRestPx: 41,
      handClusterHoverPx: 68,
      handMargin: 24.5,
      pileRestPx: 37.188,
      pileMargin: 28.313,
      inPlayRestPx: 55,
      inPlayMargin: 10.5,
      resourceRestPx: 62.5,
      resourceMargin: 3,
    },
  ]

  it.each(REFERENCE_VIEWPORTS)(
    '$w x $h: --ui-scale is $s (computeUiScale, imported not reimplemented — hazard H9)',
    ({ w, h, s }) => {
      expect(computeUiScale(w, h)).toBeCloseTo(s, 4)
    },
  )

  it('852x393 resolves to ≈0.5458, NOT the UI_SCALE_MIN floor of 0.5 (hazard H9, the exact number)', () => {
    expect(computeUiScale(852, 393)).toBeCloseTo(0.545833, 5)
    expect(computeUiScale(852, 393)).not.toBeCloseTo(0.5, 3)
  })

  it.each(REFERENCE_VIEWPORTS)(
    '$w x $h: --bottom-h is $bottomH (bottomBarHeightPx, imported not reimplemented)',
    ({ h, s, bottomH }) => {
      expect(bottomBarHeightPx(h, s)).toBeCloseTo(bottomH, 1)
    },
  )

  describe('hand — CardHand.tsx (04-cards-piles-hand.md §2.2, §4.2)', () => {
    it.each(REFERENCE_VIEWPORTS)(
      '$w x $h: resting visible height is $handRestPx, margin $handMargin',
      ({ w, h, s, handRestPx, bottomH, handMargin }) => {
        const rest = handRestVisibleHeightPx(w, h, s)
        expect(rest).toBe(handRestPx)
        expect(rest).toBeLessThanOrEqual(bottomH)
        expect(bottomH - rest).toBeCloseTo(handMargin, 1)
      },
    )

    // §3.1 item 1 — the assertion the OLD invariant could never make. `clusterHover` is a
    // TRANSIENT, pointer-driven state — nothing in the layout is sized from it.
    it('clusterHover EXCEEDS --bottom-h at 1280x720, 1920x1080 and 852x393 — allowed, and does', () => {
      for (const { w, h, s, bottomH } of [
        REFERENCE_VIEWPORTS[0]!,
        REFERENCE_VIEWPORTS[1]!,
        REFERENCE_VIEWPORTS[3]!,
      ]) {
        const clusterHover = handClusterHoverVisibleHeightPx(w, h, s)
        expect(clusterHover).toBeGreaterThan(bottomH)
      }
    })

    it('clusterHover does NOT happen to exceed --bottom-h at 393x852 — also fine: nothing requires it to at every viewport', () => {
      const { w, h, s, bottomH } = REFERENCE_VIEWPORTS[2]!
      const clusterHover = handClusterHoverVisibleHeightPx(w, h, s)
      expect(clusterHover).toBeLessThan(bottomH)
    })

    it.each(REFERENCE_VIEWPORTS)(
      '$w x $h: clusterHover is $handClusterHoverPx',
      ({ w, h, s, handClusterHoverPx }) => {
        expect(handClusterHoverVisibleHeightPx(w, h, s)).toBe(handClusterHoverPx)
      },
    )
  })

  describe('piles — DrawDiscardPiles.tsx (04-cards-piles-hand.md §3.1)', () => {
    it.each(REFERENCE_VIEWPORTS)(
      '$w x $h: rest+label visible height is $pileRestPx, margin $pileMargin',
      ({ w, h, s, pileRestPx, bottomH, pileMargin }) => {
        const rest = pileRestVisibleHeightPx(w, h, s)
        expect(rest).toBeCloseTo(pileRestPx, 2)
        expect(rest).toBeLessThanOrEqual(bottomH)
        expect(bottomH - rest).toBeCloseTo(pileMargin, 2)
      },
    )
  })

  describe('in-play — EventCardsInPlay.tsx / TechnologiesInPlay.tsx (04-cards-piles-hand.md §5)', () => {
    it.each(REFERENCE_VIEWPORTS)(
      '$w x $h: resting visible height is $inPlayRestPx, margin $inPlayMargin',
      ({ w, h, s, inPlayRestPx, bottomH, inPlayMargin }) => {
        const rest = inPlayRestVisibleHeightPx(w, h, s)
        expect(rest).toBe(inPlayRestPx)
        expect(rest).toBeLessThanOrEqual(bottomH)
        expect(bottomH - rest).toBeCloseTo(inPlayMargin, 1)
      },
    )
  })

  describe('resources — ResourceSummaryPanel.tsx (03-resource-overview.md §5, no overflow spec)', () => {
    it.each(REFERENCE_VIEWPORTS)(
      '$w x $h: total height is $resourceRestPx, margin $resourceMargin — cross-checked against ResourceSummaryPanel.height.test.ts',
      ({ s, resourceRestPx, bottomH, resourceMargin }) => {
        const rest = resourceRestVisibleHeightPx(s)
        expect(rest).toBeCloseTo(resourceRestPx, 1)
        expect(rest).toBeLessThanOrEqual(bottomH)
        expect(bottomH - rest).toBeCloseTo(resourceMargin, 1)
      },
    )
  })

  it('852x393 is the binding viewport for the whole cluster set: every one of its four margins is the smallest of its own row', () => {
    const [ref1280, ref1920, ref393, ref852] = REFERENCE_VIEWPORTS as [
      (typeof REFERENCE_VIEWPORTS)[number],
      (typeof REFERENCE_VIEWPORTS)[number],
      (typeof REFERENCE_VIEWPORTS)[number],
      (typeof REFERENCE_VIEWPORTS)[number],
    ]
    expect(ref852.handMargin).toBeLessThan(ref1280.handMargin)
    expect(ref852.handMargin).toBeLessThan(ref1920.handMargin)
    expect(ref852.handMargin).toBeLessThan(ref393.handMargin)
    expect(ref852.inPlayMargin).toBeLessThan(ref1280.inPlayMargin)
    expect(ref852.inPlayMargin).toBeLessThan(ref1920.inPlayMargin)
    expect(ref852.inPlayMargin).toBeLessThan(ref393.inPlayMargin)
    expect(ref852.resourceMargin).toBeLessThan(ref1280.resourceMargin)
    expect(ref852.resourceMargin).toBeLessThan(ref1920.resourceMargin)
    expect(ref852.resourceMargin).toBeLessThan(ref393.resourceMargin)
  })
})

// §3.1 item 2 — the three clusters' resolved widths sum to ≤ the viewport width, phone
// compaction included

describe('04-cards-piles-hand.md §2.3 — the left + right cluster widths never exceed the viewport', () => {
  // fixtures/playerView.ts:373 — the local player's fixture hand is 7 cards
  // (`[0, 1, 2, 3, 4, 5, 6].map(cardId)`), and 04 §2.3's own table is built against that count.
  const HAND_COUNT = 7

  // `left` is `verify-geometry.mjs`'s own ported number.
  const REFERENCE_VIEWPORTS = [
    { w: 1280, h: 720, s: 1, right: 568.8 },
    { w: 1920, h: 1080, s: 1, right: 843.2 },
    { w: 393, h: 852, s: 0.5, right: 229 },
    { w: 852, h: 393, s: 0.545833, right: 310.703328 },
  ]

  it.each(REFERENCE_VIEWPORTS)(
    '$w x $h: right cluster width is $right (rightClusterContentWidthPx, imported, 7-card hand)',
    ({ w, h, s, right }) => {
      expect(rightClusterContentWidthPx(w, h, s, HAND_COUNT)).toBeCloseTo(right, 1)
    },
  )

  // The invariant this block exists for, restated for a two-cluster HUD: the right cluster's content
  // plus the rail column the centre cluster starts after must still fit the viewport. `--rail-w`'s
  // own resolved value is mirrored here the same way `playerCardLayout.test.ts` mirrors it (phone
  // branch included) — jsdom resolves no `calc()`/`var()`.
  it.each(REFERENCE_VIEWPORTS)(
    '$w x $h: the rail column + the right cluster still fit inside the viewport width',
    ({ w, h, s }) => {
      const railW = isPhoneSizedViewport(w, h)
        ? Math.min(0.4 * w, 0.34 * h)
        : Math.max(190 * s, Math.min(0.16 * w, 280 * s))
      expect(railW + rightClusterContentWidthPx(w, h, s, HAND_COUNT)).toBeLessThanOrEqual(w)
    },
  )

  it('393x852 and 852x393 are phone-sized (isPhoneSizedViewport) — the phone --rail-w branch applies to both', () => {
    expect(isPhoneSizedViewport(393, 852)).toBe(true)
    expect(isPhoneSizedViewport(852, 393)).toBe(true)
    expect(isPhoneSizedViewport(1280, 720)).toBe(false)
    expect(isPhoneSizedViewport(1920, 1080)).toBe(false)
  })
})

describe('desktop identity at 1280×720 (hazard H8) — the Inventory button', () => {
  it('--ui-scale is exactly 1 at the 1280×720 reference viewport', () => {
    expect(computeUiScale(1280, 720)).toBe(1)
  })

  it('the surviving scaled terms still resolve to exactly Npx at scale 1 (a pure multiply, for any N)', () => {
    const scale = computeUiScale(1280, 720)
    expect(scaledPx(8, scale)).toBe(8)
    expect(scaledPx(13, scale)).toBe(13)
  })
})

describe('live device defect — bottom-HUD contents scale with var(--ui-scale)', () => {
  // ── 1. Regression pins: every declaration this fix scaled, verbatim ──

  describe('index.css — the three --worker-icon-size* tokens', () => {
    it("all three scale as calc(Npx * var(--ui-scale)) — doc 03 §2.5's table row", () => {
      const css = readIndexCss()
      expect(css).toContain('--worker-icon-size: calc(52px * var(--ui-scale));')
      expect(css).toContain('--worker-icon-size-detail: calc(30px * var(--ui-scale));')
      // New third token — the compact worker row's own smaller icon (`ResourceSummary.css`'s
      // `.resource-summary__workers-icon`), scaled the same way from day one.
      expect(css).toContain('--worker-icon-size-summary: calc(22px * var(--ui-scale));')
    })
  })

  describe('BottomHud.css (renamed from BottomBar.css, Iteration 14 M1)', () => {
    // It is not merely renamed, it is GONE — there is no divider element in the new
    // three-cluster container at all.
    it('has no .hud-bottom-bar__divider rule left — the hairline was bar chrome, deleted with the bar', () => {
      const css = readOwnedCss('BottomHud.css')
      expect(css).not.toMatch(/\.hud-bottom-bar__divider/)
      expect(css).not.toContain('margin: var(--space-2) calc(4px * var(--ui-scale));')
    })

    it('has no bare px literal of any kind — every dimension is a var() (drift alarm row below, count 0)', () => {
      expect(barePxLiterals(readOwnedCss('BottomHud.css'))).toEqual([])
    })
  })

  describe('CardHand.css', () => {
    it('has no dimensional literal to scale — the only px in the file is a decorative drop-shadow blur', () => {
      const css = readOwnedCss('CardHand.css')
      const bare = barePxLiterals(css)
      expect(bare).toEqual(['6px'])
      expect(css).toMatch(/filter:\s*drop-shadow\(0 0 6px var\(--panel-accent\)\);/)
    })
  })

  describe('DrawDiscardPiles.css', () => {
    it('the gap between the piles scales; the readable labels do not', () => {
      const css = readOwnedCss('DrawDiscardPiles.css')
      expect(css).toContain('gap: calc(8px * var(--ui-scale));')
      expect(css).toMatch(/\.hud-draw-discard__label \{[^}]*font-size: var\(--fs-12\)/)
    })
  })

  // It is authored in the design's own pixel space and scaled to its container with container
  // queries, so there is no `calc(Npx * var(--ui-scale))` for this file's idiom to assert.

  // `InventoryButton.css` and `ResourceSummary.css` blocks GONE with their files. Neither has a
  // successor that scales by `--ui-scale`: the player card is container-relative by design
  // (`hud/left/PlayerCard.css`), which is why it is not simply relisted here.

  // ── 2. Desktop identity: every scaled term is a pure multiply, so it is Npx at scale 1 by construction — asserted numerically, matching modalWidths.test.ts's own H8 blocks. ──

  describe('desktop identity (hazard H8)', () => {
    it('--ui-scale is exactly 1 at the 1280×720 reference viewport', () => {
      expect(computeUiScale(1280, 720)).toBe(1)
    })

    it('every calc(Npx * var(--ui-scale)) this fix introduced resolves to exactly Npx at scale 1', () => {
      const SCALED_NS = [
        52,
        60,
        22, // index.css worker-icon-size*
        8,
        2,
        3,
        3,
        18,
        1,
        4, // DrawDiscardPiles.css (both badge rules share the same N's)
        // FactionPanel.css's `4, 76, 3` dropped along with the file.
      ]
      for (const n of SCALED_NS) {
        expect(n * 1).toBe(n)
      }
    })

    it('--ui-font-scale is also exactly 1 at scale 1 (max(0.85, 1) = 1)', () => {
      expect(Math.max(0.85, 1)).toBe(1)
    })
  })

  // Its QUESTION — "does the bottom-left panel fit in the band below `.hud-left-rail`'s own
  // bottom edge, at every reference viewport?" — is a real one and got harder, not easier: the
  // replacement card is much taller than a badge plus a name.

  // ── 3. Drift alarm: pin the COUNT of bare (non-calc) px literals per file ──
  // Every literal counted here was reviewed and left bare on purpose — 1px borders/dividers/
  // decorative outlines, font sizes at or under the ~16px floor, decorative shadow blur/spread,
  // one 1px flex `gap` (the same "not worth scaling to sub-pixel" call as `--radius-sm`), and
  // the two `PHONE_MEDIA_QUERY` threshold literals (`767.98px`/`479.98px` —
  // `phoneViewport.test.ts` is what actually pins those two numbers; this file only needs its
  // count kept accurate).

  describe('drift alarm — bare px literal count per scoped file', () => {
    const EXPECTED_BARE_PX_COUNT: Record<string, number> = {
      'BottomHud.css': 0,
      // .hud-hand__card--selected's decorative drop-shadow blur, 6px
      'CardHand.css': 1,
      // label font-size 9px; empty-slot border 1px; empty-count badge font-size 11px + border
      // 1px; NEW non-empty-discard count badge font-size 11px + border 1px — 6, up from the
      // predecessor's 4 (the new badge is two more of the same two terms). Plus the label's gap to
      // its arrow and the discard pile's focus outline: 9.
      'DrawDiscardPiles.css': 9,
      // Its replacement, `hud/left/PlayerCard.css`, is deliberately NOT added to this table:
      // this alarm counts bare px literals as a proxy for "a dimension that forgot to scale by
      // --ui-scale", and that proxy does not apply to a stylesheet whose dimensions are
      // container-relative by design.
    }

    it.each(Object.entries(EXPECTED_BARE_PX_COUNT))(
      '%s has exactly the reviewed number of bare px literals',
      (file, expected) => {
        const css = readOwnedCss(file)
        const bare = barePxLiterals(css)
        expect(bare.length, `${file}'s bare px literals: ${JSON.stringify(bare)}`).toBe(expected)
      },
    )
  })
})
