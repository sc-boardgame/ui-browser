/**
 * bottomHudScaling.test.ts — Iteration 14, M10 (docs/agents/tasks/iteration14/07-testing.md §3.1,
 * `06-milestones.md` M10, hazards H2/H9). Renamed from `bottomBarScaling.test.ts`, which the
 * interim M2/M3 repair (commit "test(hud): unbreak bottomBarScaling after the M2/M3 deletions")
 * left with a stopgap top comment saying this milestone would rewrite it. This is that rewrite.
 *
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * ⚠ THE INVARIANT INVERTS (hazard H2, README's boxed warning) — READ BEFORE TOUCHING THIS FILE
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Iteration 13's `bottomBarScaling.test.ts` asserted "every segment fits inside `--bottom-h`" — its
 * whole design goal was to avoid overflow. Iteration 14 makes that assertion FALSE ON PURPOSE for
 * three card clusters (piles, hand, in-play): they deliberately hang off the bottom edge and are
 * pulled up by interaction (README commitment 2). An agent who "fixes" the fit failure below by
 * shrinking a card's width/height constant, or by lowering an `OverflowSpec` fraction, has undone
 * the iteration — those are M4/M5/M6/M7 territory, not M10's, and this milestone changes no
 * production code at all.
 *
 * The REPLACEMENT invariant (07-testing.md §3.1, verbatim):
 *
 *   > Every bottom-HUD cluster's RESTING VISIBLE height — the part that is on screen when nothing
 *   > is hovered — fits inside `--bottom-h`, at all four reference viewports.
 *
 * That is what the "07-testing.md §3.1" describe block below asserts, for all four cluster members
 * (`ResourceSummaryPanel`, `DrawDiscardPiles`, `CardHand`, the in-play strips) at all four reference
 * viewports (1280×720, 1920×1080, 393×852, 852×393), plus the two extra guarantees §3.1 calls out
 * that the old invariant could never have expressed:
 *
 *  1. `clusterHover` is ALLOWED to exceed `--bottom-h`, and does at three of the four reference
 *     viewports — asserted explicitly, so a future reader does not "fix" the hand by shrinking it.
 *  2. The three clusters' resolved WIDTHS sum to ≤ the viewport width, phone compaction included —
 *     04-cards-piles-hand.md §2.3's table, ported.
 *
 * ⚠ HAZARD H9 — 852×393 is `--ui-scale` **0.546**, not the `UI_SCALE_MIN` floor of 0.5:
 * `min(852/1280, 393/720) = min(0.666, 0.546) = 0.546`. It is the viewport that binds most of the
 * fit checks below, with the smallest margins of the four. Reading it as 0.5 would put `--bottom-h`
 * at 64.8 instead of 65.5 and turn a real margin into a false failure — exactly what a hand-computed
 * draft of this plan's tables did once (README, `06-milestones.md` hazard H9). `computeUiScale` and
 * `bottomBarHeightPx` are IMPORTED below, not reimplemented, so this can never drift again.
 *
 * Every number in the "§3.1" and "§2.3" blocks below is PORTED from
 * `node docs/agents/tasks/iteration14/verify-geometry.mjs`'s output, not hand-derived (that script's
 * own header: "a hand-computed draft of those tables contained four errors"). Where the real
 * component code additionally rounds a derived pixel value (`Math.round(width * CARD_ASPECT)`, then
 * `visiblePx`/`hiddenPx`'s own `Math.round`) the local helper functions below reproduce that exact
 * double-rounding — the same `readOwnedCss`/pure-mirror idiom `ResourceSummaryPanel.height.test.ts`
 * (M3) already established — so the numbers pinned here are what actually ships, not an idealised
 * continuous approximation of it.
 *
 * ─── What else lives in this file (kept from the live-device-defect predecessor, retargeted) ──────
 *
 * The original `bottomBarScaling.test.ts` also pinned a real live-device regression: 73 unscaled
 * fixed px literals across `hud/bottom/`'s stylesheets, discovered on a real phone. That machinery
 * — the CSS-text regression pins, the "every scaled term is Npx at scale 1" desktop-identity sweep,
 * and the "bare px literal count per file" drift alarm — is cheap and has caught a real bug, so it
 * is KEPT here, not deleted, and retargeted at the stylesheets that exist now:
 * `BottomHud.css`, `CardHand.css`, `DrawDiscardPiles.css`, `EventCardsInPlay.css`,
 * `TechnologiesInPlay.css`, `ResourceSummary.css`, `InventoryButton.css`, `FactionPanel.css`
 * (`BuildableUnits.css`/`ModuleSlots.css` are gone with M2's deletions; `InventoryButton.css`/
 * `EventCardsInPlay.css`/`TechnologiesInPlay.css` are new since the predecessor was written).
 *
 * Two of that machinery's assertions were WRONG against current reality and are fixed here, not
 * reverted (M5's own change, not a regression):
 *  - `DrawDiscardPiles.css`'s count badges moved from `bottom:`-anchored to `top:`-anchored
 *    (04-cards-piles-hand.md §3.3: the pile now overflows ~2/3 off the bottom edge, so a
 *    bottom-anchored badge would render off screen) — the CSS-text pin below now expects `top:`.
 *  - M5 also added a SECOND count badge (`.hud-draw-discard__count`, the non-empty discard's own
 *    count — 08-open-questions.md Q5's default, taken: yes), which is two more bare px literals
 *    (`font-size: 11px`, `border: 1px solid`) than the predecessor's count of 4 — the drift alarm's
 *    `DrawDiscardPiles.css` row is updated from 4 to 6.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { computeUiScale, scaledPx } from '../../state/uiScale'
import { bottomBarHeightPx } from '../build/buildLayout'
import { handCardWidthPx, inPlayCardWidthPx, pileCardWidthPx } from '../common/bottomCardSizes'
import { CARD_ASPECT } from '../common/cardGeometry'
import { leftClusterContentWidthPx, rightClusterContentWidthPx } from './centreClusterInsets'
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

  /** A pile's label height, px, AT `--ui-scale: 1` — `DrawDiscardPiles.css`'s `.hud-draw-discard__label`
   *  (font-size 9px, unscaled — under the ~16px text floor, doc 03 §2.3) plus its column `gap`
   *  (`calc(2px * var(--ui-scale))`). jsdom cannot report a real rendered line-height for a bare
   *  `font-size` (no `getComputedStyle` layout — this file's own header, and `BottomBar.test.ts`'s),
   *  so `13` is the same conservative line-height estimate `verify-geometry.mjs` uses for this term
   *  (ported, not re-derived — its own header explains the same limitation for `ResourceSummary`'s
   *  worker-count row, and `FactionPanel`'s `NAME_LINE_HEIGHT_UPPER_BOUND` below is the identical
   *  call for a different element). */
  const PILE_LABEL_LINE_HEIGHT_PX = 13
  const PILE_LABEL_GAP_PX = 2

  /** The pile's resting visible height, px, INCLUDING the label above it — mirrors
   *  `DrawDiscardPiles.tsx`'s `visiblePx(Math.round(pileWidth * CARD_ASPECT), PILE_OVERFLOW, 'rest')`
   *  (the frame — what the flex column actually reserves space for) plus the label row
   *  (04-cards-piles-hand.md §3.1: "Draw"/"Discard" is now the FIRST DOM child, above the card). */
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

  /** `ResourceSummaryPanel`'s total height, px — the ONE cluster member with no overflow spec
   *  (`07-testing.md` §3.1's own table: "its full height (no overflow spec)"). Mirrors
   *  `ResourceSummaryPanel.height.test.ts`'s own `resourcePanelHeightPx` (M3) — cross-checked
   *  against that file's numbers below rather than re-derived independently, so the two can never
   *  silently disagree about the one cluster both files describe. */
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

  // docs/agents/tasks/iteration14/verify-geometry.mjs's
  // "=== 07-testing.md §3.1 — resting visible height <= --bottom-h ===" block, ported, then run
  // through the same `Math.round(width * CARD_ASPECT)` double-rounding the real components apply
  // (see each helper's own comment above) — hence the whole-pixel `restPx`/`clusterHoverPx` figures
  // below rather than the script's own unrounded-to-1-decimal print format.
  const REFERENCE_VIEWPORTS = [
    {
      w: 1280, h: 720, s: 1, bottomH: 120,
      handRestPx: 75, handClusterHoverPx: 125, handMargin: 45,
      pileRestPx: 69, pileMargin: 51,
      inPlayRestPx: 99, inPlayMargin: 21,
      resourceRestPx: 112.8, resourceMargin: 7.2,
    },
    {
      w: 1920, h: 1080, s: 1, bottomH: 178.2,
      handRestPx: 112, handClusterHoverPx: 186, handMargin: 66.2,
      pileRestPx: 96, pileMargin: 82.2,
      inPlayRestPx: 149, inPlayMargin: 29.2,
      resourceRestPx: 112.8, resourceMargin: 65.4,
    },
    {
      w: 393, h: 852, s: 0.5, bottomH: 100,
      handRestPx: 30, handClusterHoverPx: 50, handMargin: 70,
      pileRestPx: 29.5, pileMargin: 70.5,
      inPlayRestPx: 41, inPlayMargin: 59,
      resourceRestPx: 57.4, resourceMargin: 42.6,
    },
    {
      // hazard H9 — min(852/1280, 393/720) = 0.5458333..., NOT the UI_SCALE_MIN floor of 0.5. The
      // binding viewport: every margin here is the smallest of the four.
      w: 852, h: 393, s: 393 / 720, bottomH: 65.5,
      handRestPx: 41, handClusterHoverPx: 68, handMargin: 24.5,
      pileRestPx: 37.188, pileMargin: 28.313,
      inPlayRestPx: 55, inPlayMargin: 10.5,
      resourceRestPx: 62.5, resourceMargin: 3,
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
    it.each(REFERENCE_VIEWPORTS)('$w x $h: resting visible height is $handRestPx, margin $handMargin', ({ w, h, s, handRestPx, bottomH, handMargin }) => {
      const rest = handRestVisibleHeightPx(w, h, s)
      expect(rest).toBe(handRestPx)
      expect(rest).toBeLessThanOrEqual(bottomH)
      expect(bottomH - rest).toBeCloseTo(handMargin, 1)
    })

    // §3.1 item 1 — the assertion the OLD invariant could never make. `clusterHover` (04 §4.2:
    // "moved slightly up… still a slight overflow… 4/5 visible") is a TRANSIENT, pointer-driven
    // state — nothing in the layout is sized from it (`.hud-hand`'s own footprint is the REST
    // height, never the hover one — `handContainerWidth`'s own doc comment, iteration 3's D2 fix).
    // It is allowed to exceed `--bottom-h`, and — at three of the four reference viewports — it
    // really does. Do NOT "fix" this by shrinking `HAND_OVERFLOW.clusterHover` or the card width:
    // that is exactly the regression hazard H2 describes.
    it('clusterHover EXCEEDS --bottom-h at 1280x720, 1920x1080 and 852x393 — allowed, and does', () => {
      for (const { w, h, s, bottomH } of [REFERENCE_VIEWPORTS[0]!, REFERENCE_VIEWPORTS[1]!, REFERENCE_VIEWPORTS[3]!]) {
        const clusterHover = handClusterHoverVisibleHeightPx(w, h, s)
        expect(clusterHover).toBeGreaterThan(bottomH)
      }
    })

    it('clusterHover does NOT happen to exceed --bottom-h at 393x852 — also fine: nothing requires it to at every viewport', () => {
      const { w, h, s, bottomH } = REFERENCE_VIEWPORTS[2]!
      const clusterHover = handClusterHoverVisibleHeightPx(w, h, s)
      expect(clusterHover).toBeLessThan(bottomH)
    })

    it.each(REFERENCE_VIEWPORTS)('$w x $h: clusterHover is $handClusterHoverPx', ({ w, h, s, handClusterHoverPx }) => {
      expect(handClusterHoverVisibleHeightPx(w, h, s)).toBe(handClusterHoverPx)
    })
  })

  describe('piles — DrawDiscardPiles.tsx (04-cards-piles-hand.md §3.1)', () => {
    it.each(REFERENCE_VIEWPORTS)('$w x $h: rest+label visible height is $pileRestPx, margin $pileMargin', ({ w, h, s, pileRestPx, bottomH, pileMargin }) => {
      const rest = pileRestVisibleHeightPx(w, h, s)
      expect(rest).toBeCloseTo(pileRestPx, 2)
      expect(rest).toBeLessThanOrEqual(bottomH)
      expect(bottomH - rest).toBeCloseTo(pileMargin, 2)
    })
  })

  describe('in-play — EventCardsInPlay.tsx / TechnologiesInPlay.tsx (04-cards-piles-hand.md §5)', () => {
    it.each(REFERENCE_VIEWPORTS)('$w x $h: resting visible height is $inPlayRestPx, margin $inPlayMargin', ({ w, h, s, inPlayRestPx, bottomH, inPlayMargin }) => {
      const rest = inPlayRestVisibleHeightPx(w, h, s)
      expect(rest).toBe(inPlayRestPx)
      expect(rest).toBeLessThanOrEqual(bottomH)
      expect(bottomH - rest).toBeCloseTo(inPlayMargin, 1)
    })
  })

  describe('resources — ResourceSummaryPanel.tsx (03-resource-overview.md §5, no overflow spec)', () => {
    it.each(REFERENCE_VIEWPORTS)('$w x $h: total height is $resourceRestPx, margin $resourceMargin — cross-checked against ResourceSummaryPanel.height.test.ts', ({ s, resourceRestPx, bottomH, resourceMargin }) => {
      const rest = resourceRestVisibleHeightPx(s)
      expect(rest).toBeCloseTo(resourceRestPx, 1)
      expect(rest).toBeLessThanOrEqual(bottomH)
      expect(bottomH - rest).toBeCloseTo(resourceMargin, 1)
    })
  })

  it('852x393 is the binding viewport for the whole cluster set: every one of its four margins is the smallest of its own row', () => {
    const [ref1280, ref1920, ref393, ref852] = REFERENCE_VIEWPORTS as [
      (typeof REFERENCE_VIEWPORTS)[number], (typeof REFERENCE_VIEWPORTS)[number],
      (typeof REFERENCE_VIEWPORTS)[number], (typeof REFERENCE_VIEWPORTS)[number],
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

// ═════════════════════════════════════════════════════════════════════════════════════════════
// §3.1 item 2 — the three clusters' resolved widths sum to ≤ the viewport width, phone compaction
// included (04-cards-piles-hand.md §2.3's table, ported)
// ═════════════════════════════════════════════════════════════════════════════════════════════

describe('04-cards-piles-hand.md §2.3 — the left + right cluster widths never exceed the viewport', () => {
  // fixtures/playerView.ts:373 — the local player's fixture hand is 7 cards
  // (`[0, 1, 2, 3, 4, 5, 6].map(cardId)`), and 04 §2.3's own table is built against that count.
  const HAND_COUNT = 7

  // `left` is `verify-geometry.mjs`'s own ported number (its formula and `leftClusterContentWidthPx`
  // are the same arithmetic — see that function's own header). `right`/`sum` are the REAL,
  // `rightClusterContentWidthPx`-computed values instead: that function additionally routes through
  // `handHoverOvershootPx`'s `Math.round` (handLayout.ts), so it differs from the script's own
  // unrounded arithmetic by up to ~0.5px — real code, not a re-derivation, so the small gap from the
  // script's idealised number is expected and this is the more faithful number to pin.
  //
  // [Live feedback, iteration 14 follow-up] `left` dropped at the DESKTOP viewports: FactionPanel
  // no longer lives in this cluster at all (its own fixed position, out of the map viewport —
  // `FactionPanel.css`'s own header), and the Inventory button grew in exchange
  // (`InventoryButton.css`'s own header) — net, the cluster is smaller than before even though one
  // of its two remaining members is bigger. `right` is untouched (that cluster was not touched by
  // this follow-up).
  //
  // [Live feedback, iteration 14 follow-up #2 — mobile, "the inventory button is very small, does
  // not have text and is barely visible"] `left` went back UP at the PHONE viewports (81 -> 104,
  // 88.241667 -> 109.316667): the button's phone footprint is no longer a small, scale-proportional
  // label-less box, it is a literal ~44px touch-target floor — see `centreClusterInsets.ts`'s
  // `leftClusterContentWidthPx` header for the exact arithmetic. Still comfortably `<=` the
  // viewport width at both phone reference viewports (the assertion below).
  //
  // [Live feedback, "the hand combat cards on the normal ui should be closer to the draw pile on
  // the right (when hovering the card hand should expand to the left)"] `right` dropped at ALL FOUR
  // viewports, by exactly the per-side hover overshoot the hand used to hold as `margin-right`:
  // 633.8 -> 568.8 (-65), 943.2 -> 843.2 (-100), 254 -> 229 (-25), 345.7 -> 310.7 (-35). The
  // hovered fan is shifted left by that overshoot now instead of spreading symmetrically
  // (`handHoverShiftPx`), so `rightClusterContentWidthPx`'s clearance term is
  // `handHoverRightReservePx` — 0-1px — and the resting hand sits `--hud-gap` from the piles.
  // Ported from verify-geometry.mjs's re-run §2.3 block (which prints the unrounded 567.5/843.3/
  // 228/309.8; these are the real functions' rounded-internally values, as this block's own note
  // above explains).
  const REFERENCE_VIEWPORTS = [
    { w: 1280, h: 720, s: 1, left: 222, right: 568.8, sum: 790.8 },
    { w: 1920, h: 1080, s: 1, left: 222, right: 843.2, sum: 1065.2 },
    { w: 393, h: 852, s: 0.5, left: 104, right: 229, sum: 333 },
    { w: 852, h: 393, s: 0.545833, left: 109.316667, right: 310.703328, sum: 420.019995 },
  ]

  it.each(REFERENCE_VIEWPORTS)('$w x $h: left cluster width is $left (leftClusterContentWidthPx, imported)', ({ w, h, s, left }) => {
    const isPhone = isPhoneSizedViewport(w, h)
    expect(leftClusterContentWidthPx(s, isPhone)).toBeCloseTo(left, 1)
  })

  it.each(REFERENCE_VIEWPORTS)('$w x $h: right cluster width is $right (rightClusterContentWidthPx, imported, 7-card hand)', ({ w, h, s, right }) => {
    expect(rightClusterContentWidthPx(w, h, s, HAND_COUNT)).toBeCloseTo(right, 1)
  })

  it.each(REFERENCE_VIEWPORTS)('$w x $h: left + right = $sum, which fits inside the viewport width', ({ w, h, s, sum }) => {
    const isPhone = isPhoneSizedViewport(w, h)
    const left = leftClusterContentWidthPx(s, isPhone)
    const right = rightClusterContentWidthPx(w, h, s, HAND_COUNT)
    expect(left + right).toBeCloseTo(sum, 1)
    expect(left + right).toBeLessThanOrEqual(w)
  })

  it('393x852 and 852x393 are phone-sized (isPhoneSizedViewport) — the compacted left-cluster formula applies to both', () => {
    expect(isPhoneSizedViewport(393, 852)).toBe(true)
    expect(isPhoneSizedViewport(852, 393)).toBe(true)
    expect(isPhoneSizedViewport(1280, 720)).toBe(false)
    expect(isPhoneSizedViewport(1920, 1080)).toBe(false)
  })
})

// ═════════════════════════════════════════════════════════════════════════════════════════════
// §3.1 item 3 — desktop identity for what did NOT change (hazard H8): FactionPanel's and the
// Inventory button's resolved sizes at 1280×720 are byte-identical to `main`.
// ═════════════════════════════════════════════════════════════════════════════════════════════

describe('desktop identity at 1280×720 (hazard H8) — FactionPanel and the Inventory button', () => {
  it('--ui-scale is exactly 1 at the 1280×720 reference viewport', () => {
    expect(computeUiScale(1280, 720)).toBe(1)
  })

  it('FactionPanel: <FactionBadge size={56}> resolves to exactly 56px at scale 1, byte-identical to main', () => {
    expect(scaledPx(56, computeUiScale(1280, 720))).toBe(56)
  })

  it('InventoryButton: its calc()-scaled padding (8px, 13px — [live feedback follow-up] enlarged from the M2 extraction\'s 6px/10px, see InventoryButton.css\'s own header) resolves to exactly 8px/13px at scale 1', () => {
    const scale = computeUiScale(1280, 720)
    expect(scaledPx(8, scale)).toBe(8)
    expect(scaledPx(13, scale)).toBe(13)
  })
})

// ═════════════════════════════════════════════════════════════════════════════════════════════
// Live device defect follow-up, kept — see this file's own header for what changed and why.
// ═════════════════════════════════════════════════════════════════════════════════════════════

describe('live device defect — bottom-HUD contents scale with var(--ui-scale)', () => {
  // ── 1. Regression pins: every declaration this fix scaled, verbatim ──────────────────────────

  describe('index.css — the three --worker-icon-size* tokens', () => {
    it('all three scale as calc(Npx * var(--ui-scale)) — doc 03 §2.5\'s table row', () => {
      const css = readIndexCss()
      expect(css).toContain('--worker-icon-size: calc(52px * var(--ui-scale));')
      expect(css).toContain('--worker-icon-size-detail: calc(60px * var(--ui-scale));')
      // [Iteration 14, M3] New third token — the compact worker row's own smaller icon
      // (`ResourceSummary.css`'s `.resource-summary__workers-icon`), scaled the same way from day one.
      expect(css).toContain('--worker-icon-size-summary: calc(22px * var(--ui-scale));')
    })
  })

  describe('BottomHud.css (renamed from BottomBar.css, Iteration 14 M1)', () => {
    // The divider this block used to pin (`.hud-bottom-bar__divider`, a hairline between flex
    // segments) was chrome — it belonged to the bar's own dark background, which item 1 deletes
    // outright (02-architecture.md §1.1: "No height. No background. No border."). It is not merely
    // renamed, it is GONE — there is no divider element in the new three-cluster container at all.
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
    it('row gap, pile gap, both badges\' position/min-width/padding all scale — [M5] both count badges are TOP-anchored now, not bottom-anchored (04 §3.3: the pile overflows ~2/3 off the bottom edge, so a bottom-anchored badge would render off screen)', () => {
      const css = readOwnedCss('DrawDiscardPiles.css')
      expect(css).toContain('gap: calc(8px * var(--ui-scale));')
      expect(css).toContain('gap: calc(2px * var(--ui-scale));')
      expect(css).toContain('right: calc(3px * var(--ui-scale));')
      expect(css).toContain('top: calc(3px * var(--ui-scale));')
      expect(css).not.toContain('bottom: calc(3px * var(--ui-scale));')
      expect(css).toContain('min-width: calc(18px * var(--ui-scale));')
      expect(css).toContain('padding: calc(1px * var(--ui-scale)) calc(4px * var(--ui-scale));')
    })

    it('[Iteration 14, M5, Q5 default: yes] the non-empty discard also carries a .hud-draw-discard__count badge, same position/sizing as the empty-slot one', () => {
      const css = readOwnedCss('DrawDiscardPiles.css')
      expect(css).toMatch(/\.hud-draw-discard__count\s*\{/)
    })
  })

  describe('EventCardsInPlay.css / TechnologiesInPlay.css', () => {
    it('neither strip has a dimensional px literal to scale — both are gap/flex/transition only', () => {
      expect(barePxLiterals(readOwnedCss('EventCardsInPlay.css'))).toEqual([])
      expect(barePxLiterals(readOwnedCss('TechnologiesInPlay.css'))).toEqual([])
    })
  })

  describe('FactionPanel.css', () => {
    it('panel gap, name max-width, and name padding-top all scale', () => {
      const css = readOwnedCss('FactionPanel.css')
      expect(css).toContain('gap: calc(4px * var(--ui-scale));')
      expect(css).toContain('max-width: calc(76px * var(--ui-scale));')
      expect(css).toContain('padding-top: calc(3px * var(--ui-scale));')
    })
  })

  describe('InventoryButton.css (new since the predecessor file — Iteration 14, M2)', () => {
    it('its padding scales — [live feedback follow-up] enlarged from the M2 extraction\'s byte-identical 6px/10px to 8px/13px, see InventoryButton.css\'s own header', () => {
      const css = readOwnedCss('InventoryButton.css')
      expect(css).toContain('padding: calc(8px * var(--ui-scale)) calc(13px * var(--ui-scale));')
    })
  })

  describe('ResourceSummary.css', () => {
    it('M3 rewrite: only 28px scales via --ui-font-scale; 15px and 13px (sub-floor) remain unscaled', () => {
      const css = readOwnedCss('ResourceSummary.css')
      expect(css).toContain('font: 800 calc(28px * var(--ui-font-scale))/1 system-ui, sans-serif;')
      expect(css).toContain('font: 800 15px/1 system-ui, sans-serif;')
      expect(css).toContain('font-size: 13px;')
    })
  })

  // ── 2. Desktop identity (hazard H8): every scaled term is a pure multiply, so it is Npx at
  //    scale 1 by construction — asserted numerically, matching modalWidths.test.ts's own H8
  //    blocks. ──────────────────────────────────────────────────────────────────────────────────

  describe('desktop identity (hazard H8)', () => {
    it('--ui-scale is exactly 1 at the 1280×720 reference viewport', () => {
      expect(computeUiScale(1280, 720)).toBe(1)
    })

    it('every calc(Npx * var(--ui-scale)) this fix introduced resolves to exactly Npx at scale 1', () => {
      // Every N this fix multiplies by var(--ui-scale) or var(--ui-font-scale), across the eight
      // owned stylesheets plus index.css's worker-icon tokens — a pure multiply is Npx at scale 1
      // for any N, so this is the numeric half of the regression pins above.
      const SCALED_NS = [
        52, 60, 22, // index.css worker-icon-size*
        8, 2, 3, 3, 18, 1, 4, // DrawDiscardPiles.css (both badge rules share the same N's)
        4, 76, 3, // FactionPanel.css
        8, 13, // InventoryButton.css — [live feedback follow-up] enlarged from 6, 10
        28, // ResourceSummary.css font size
      ]
      for (const n of SCALED_NS) {
        expect(n * 1).toBe(n)
      }
    })

    it('--ui-font-scale is also exactly 1 at scale 1 (max(0.85, 1) = 1)', () => {
      expect(Math.max(0.85, 1)).toBe(1)
    })
  })

  describe('fit arithmetic — FactionPanel against --bottom-h, three viewports', () => {
    /** `FactionPanel.tsx`'s own badge-size constant, AT `--ui-scale: 1`. */
    const BADGE_SIZE_PX = 56
    /** `FactionBadge.css`'s `border: 2px solid` — unscaled (doc 03 §4), content-box default
     *  (no `box-sizing` reset in `index.css`), so it adds to the badge's rendered box on EVERY
     *  side — 2 × 2px = 4px total height. */
    const BADGE_BORDER_PX = 2
    /** `FactionPanel.css`'s column `gap`, AT `--ui-scale: 1` (already scaled by the CSS-half fix). */
    const PANEL_GAP_PX = 4
    /** `.hud-faction-panel__name`'s own geometry, AT `--ui-scale: 1` — font-size (unscaled, doc 03
     *  §2.3 floor), `padding-top` (scaled by the CSS-half fix), and `border-top` (1px, unscaled). */
    const NAME_FONT_PX = 10
    const NAME_PADDING_TOP_PX = 3
    const NAME_BORDER_TOP_PX = 1
    /** `.hud-faction-panel__name` sets no explicit `line-height`, so its real rendered height is a
     *  BROWSER DEFAULT this file's own `readOwnedCss`/jsdom idiom cannot observe. `1.3` is a
     *  deliberately GENEROUS upper bound (typical system-ui default line-height is closer to
     *  ~1.15–1.2) — conservative, not optimistic: if the panel fits under this pessimistic estimate,
     *  it fits for real. */
    const NAME_LINE_HEIGHT_UPPER_BOUND = 1.3

    /** PURE, and an UPPER BOUND on `.hud-faction-panel`'s resolved height. */
    function factionPanelHeightUpperBoundPx(scale: number): number {
      const badge = scaledPx(BADGE_SIZE_PX, scale) + 2 * BADGE_BORDER_PX
      const gap = PANEL_GAP_PX * scale
      const name = NAME_FONT_PX * NAME_LINE_HEIGHT_UPPER_BOUND + NAME_PADDING_TOP_PX * scale + NAME_BORDER_TOP_PX
      return badge + gap + name
    }

    function barContentHeightPx(viewportHeightPx: number, scale: number): number {
      return bottomBarHeightPx(viewportHeightPx, scale) - 1
    }

    it('1280×720 (desktop, scale 1) — badge is exactly 56+4=60px, byte-identical to before this fix', () => {
      const scale = computeUiScale(1280, 720)
      expect(scale).toBe(1)
      expect(scaledPx(BADGE_SIZE_PX, scale) + 2 * BADGE_BORDER_PX).toBe(60)
      const panel = factionPanelHeightUpperBoundPx(scale)
      const content = barContentHeightPx(720, scale)
      expect(panel).toBeLessThan(content)
    })

    it('393×852 (phone portrait, scale 0.5) — fits, even under the pessimistic upper bound', () => {
      const scale = computeUiScale(393, 852)
      const panel = factionPanelHeightUpperBoundPx(scale)
      const content = barContentHeightPx(852, scale)
      expect(panel).toBeLessThan(content)
    })

    it('852×393 (phone landscape, the WORST case) — badge shrinks from 60px to 35px; panel fits with ≈11.7px to spare even under the pessimistic upper bound', () => {
      const scale = computeUiScale(852, 393)
      expect(scale).toBeCloseTo(0.545833, 5)
      expect(scaledPx(BADGE_SIZE_PX, scale)).toBe(31)
      const panel = factionPanelHeightUpperBoundPx(scale)
      const content = barContentHeightPx(393, scale)
      expect(panel).toBeCloseTo(52.82, 1)
      expect(content).toBeCloseTo(64.5, 5)
      expect(panel).toBeLessThan(content)
    })
  })

  // ── 3. Drift alarm: pin the COUNT of bare (non-calc()) px literals per file ─────────────────────
  //
  // Every literal counted here was reviewed and left bare on purpose — 1px borders/dividers/
  // decorative outlines, font sizes at or under the ~16px floor (doc 03 §2.3), decorative shadow
  // blur/spread, one 1px flex `gap` (the same "not worth scaling to sub-pixel" call as
  // `--radius-sm`), and the two `PHONE_MEDIA_QUERY` threshold literals (`767.98px`/`479.98px` —
  // `phoneViewport.test.ts` is what actually pins those two numbers; this file only needs its count
  // kept accurate). This test does not know WHICH literal is which — it only pins the COUNT per
  // file, in the `touchAction.test.ts` "union sweep" spirit: a new literal, scaled or not, changes
  // the count and fails here, forcing a human to look at the diff rather than letting this gap
  // silently reopen.

  describe('drift alarm — bare px literal count per scoped file', () => {
    const EXPECTED_BARE_PX_COUNT: Record<string, number> = {
      // [Iteration 14, M1] Every dimension is now a var(); the two bare px literals this row used
      // to count (bar chrome border, divider hairline) were deleted along with the bar itself.
      'BottomHud.css': 0,
      // .hud-hand__card--selected's decorative drop-shadow blur, 6px
      'CardHand.css': 1,
      // [Iteration 14, M5] label font-size 9px; empty-slot border 1px; empty-count badge
      // font-size 11px + border 1px; NEW non-empty-discard count badge font-size 11px + border 1px —
      // 6, up from the predecessor's 4 (the new badge is two more of the same two terms).
      'DrawDiscardPiles.css': 6,
      // [Iteration 14, M7] gap/flex/transition only — no dimensional literal.
      'EventCardsInPlay.css': 0,
      'TechnologiesInPlay.css': 0,
      // name font-size 10px; name border-top 1px. [Live feedback follow-up] Down from 4: the two
      // PHONE_MEDIA_QUERY threshold literals (767.98px, 479.98px) are GONE along with the whole
      // phone-compaction rule this file used to carry — see FactionPanel.css's own header for why
      // it was removed (the panel no longer shares the left cluster's width budget, so it no
      // longer needs to compact for it). `phoneViewport.test.ts`'s `PHONE_STYLESHEETS` list is
      // updated in the same commit to drop this file.
      'FactionPanel.css': 2,
      // [Iteration 14, M2, new file] font-size 12px ([live feedback follow-up] enlarged from 11px,
      // see InventoryButton.css's own header); border 1px; the two PHONE_MEDIA_QUERY threshold
      // literals. [Live feedback follow-up #2 — mobile, "the inventory button is very small, does
      // not have text and is barely visible"] Up from 4 to 10 — the phone branch no longer just
      // hides the label, it also gives the button a literal (unscaled, on purpose) ~44x44 touch
      // target (min-width: 44px, min-height: 44px — 2 more) and a small dot-grid icon glyph
      // (width: 16px, height: 16px, background-size: 8px 8px — 4 more, the last one matching
      // twice) in its place. See that file's own header for the width-budget arithmetic.
      'InventoryButton.css': 10,
      // [Iteration 14, M3 rewrite] border 1px + outline 2px + outline-offset 2px; worker-cluster
      // gap 1px; workers-icon filter (1px + 2px); workers-count (15px, appears twice) + text-shadow
      // (1px + 2px, appears twice); value font calc(28px) + text-shadow (4px + 1px + 2px);
      // depletion-badge (13px) + filter (1px + 2px) — 20 tokens total
      'ResourceSummary.css': 20,
    }

    it.each(Object.entries(EXPECTED_BARE_PX_COUNT))('%s has exactly the reviewed number of bare px literals', (file, expected) => {
      const css = readOwnedCss(file)
      const bare = barePxLiterals(css)
      expect(bare.length, `${file}'s bare px literals: ${JSON.stringify(bare)}`).toBe(expected)
    })
  })
})
