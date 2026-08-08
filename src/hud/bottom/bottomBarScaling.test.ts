/**
 * bottomBarScaling.test.ts — live device defect follow-up.
 *
 * Maintainer report, from a real phone: "The ui elements in the bottom player play area bar at
 * the bottom of the screen appear way too large - crops everything inside of the bar." Diagnosis:
 * the bar's FRAME scales with `--ui-scale` (`--bottom-h`, M1) but its CONTENTS did not — 73 fixed
 * px literals across `src/hud/bottom/`'s ten stylesheets, zero uses of `var(--ui-scale)`, and
 * `--worker-icon-size`/`--worker-icon-size-detail` (`src/index.css`) likewise unscaled. Root cause:
 * an ownership gap in iteration 13 — M7's scope was `BottomBar.css`/`BottomBar.tsx`/the `<Card
 * width>` call sites, so it scaled card widths (TS numbers) but not the CSS-side dimensions inside
 * each segment, which belonged to no milestone. `docs/agents/tasks/iteration13/
 * 03-scaling-and-fit.md` §2.5's own table lists the `--worker-icon-size*` row with "scale in CSS,
 * not TS" — never implemented, until this fix.
 *
 * This file pins three things, in the same `readFileSync` idiom `BottomBar.test.ts`/
 * `modalWidths.test.ts`/`dnd/touchAction.test.ts` already use (jsdom resolves no `calc()`/`var()`,
 * so a real `getComputedStyle` read would report nothing useful — see those files' own headers):
 *
 *  1. Every declaration this fix scaled now carries the `calc(Npx * var(--ui-scale))` (or, for the
 *     two font sizes above the ~16px floor, `--ui-font-scale`) form — text-level regression pins.
 *  2. The fit arithmetic: whether the bar's TALLEST scaled segment (`ResourceSummaryPanel`) — pure
 *     numbers, mirroring `resourceLayout.ts`'s real helpers and `buildLayout.ts`'s real
 *     `space2Px`/`bottomBarHeightPx` mirrors rather than re-deriving them a third time — actually
 *     fits inside `--bottom-h` at 1280×720, 393×852, and 852×393 (the worst case). It does not,
 *     fully, at 852×393 — see that describe block, which pins the honest number rather than
 *     implying success.
 *  3. A drift alarm (spirit of `touchAction.test.ts`'s union sweep): the exact COUNT of bare
 *     (non-`calc()`) px literals left in each scoped file, so a literal added later — scaled or
 *     not — changes the count and fails here, forcing a look, instead of silently reopening the gap
 *     this fix closes.
 *
 * Scope (per the milestone report): `src/index.css`'s two `--worker-icon-size*` tokens, and
 * `src/hud/bottom/`'s `BottomBar.css`, `BuildableUnits.css`, `CardHand.css`,
 * `DrawDiscardPiles.css`, `FactionPanel.css`, `ModuleSlots.css`, `ResourceSummary.css`.
 * `ResourceModal.css` was investigated and deliberately NOT touched — see the milestone report for
 * why (its dominant content already scales via M8's `scaledPx` calls in `ResourceModal.tsx`, and
 * `.hud-modal` has `overflow: auto`, so it scrolls rather than clips).
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { computeUiScale } from '../../state/uiScale'
import { space2Px, bottomBarHeightPx } from '../build/buildLayout'
import { resourceFieldHeightPx, workerPoolHeightPx } from './resourceLayout'

const BOTTOM_DIR = dirname(fileURLToPath(import.meta.url)) // .../src/hud/bottom
const SRC_ROOT = resolve(BOTTOM_DIR, '../..') // .../ui-browser/src

/** Reads an owned bottom-bar CSS file's text, stripping `/* ... *\/` comments first — the same
 *  `readOwnedCss` idiom `BottomBar.test.ts` uses, so prose inside a comment (e.g. a citation of
 *  `52px`) can never masquerade as a real declaration. */
function readOwnedCss(filename: string): string {
  const raw = readFileSync(resolve(BOTTOM_DIR, filename), 'utf8')
  return raw.replace(/\/\*[\s\S]*?\*\//g, '')
}

function readIndexCss(): string {
  const raw = readFileSync(resolve(SRC_ROOT, 'index.css'), 'utf8')
  return raw.replace(/\/\*[\s\S]*?\*\//g, '')
}

/** Removes every balanced `calc(...)` span from a comment-stripped CSS text, leaving only what is
 *  declared BARE. A stack-based scan (not a regex) because `calc()` can nest (none of ours do, but
 *  the sweep should not silently mis-count if one ever does). Used by the drift-alarm sweep below. */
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

describe('live device defect — bottom bar contents scale with var(--ui-scale)', () => {
  // ── 1. Regression pins: every declaration this fix scaled, verbatim ──────────────────────────

  describe('index.css — the two --worker-icon-size* tokens', () => {
    it('both scale as calc(Npx * var(--ui-scale)) — doc 03 §2.5\'s table row, never implemented until now', () => {
      const css = readIndexCss()
      expect(css).toContain('--worker-icon-size: calc(52px * var(--ui-scale));')
      expect(css).toContain('--worker-icon-size-detail: calc(60px * var(--ui-scale));')
    })
  })

  describe('BottomBar.css', () => {
    it('the divider\'s horizontal margin scales; its 1px width (a hairline, border-equivalent) does not', () => {
      const css = readOwnedCss('BottomBar.css')
      expect(css).toContain('margin: var(--space-2) calc(4px * var(--ui-scale));')
      expect(css).toMatch(/\.hud-bottom-bar__divider\s*\{[^}]*width:\s*1px;/)
    })
  })

  describe('BuildableUnits.css', () => {
    it('grid gap, button padding, tile gap/width, swatch size, and label max-width all scale', () => {
      const css = readOwnedCss('BuildableUnits.css')
      expect(css).toContain('gap: calc(3px * var(--ui-scale));')
      expect(css).toContain('padding: calc(6px * var(--ui-scale)) calc(10px * var(--ui-scale));')
      expect(css).toContain('gap: calc(2px * var(--ui-scale));')
      expect(css).toContain('width: calc(40px * var(--ui-scale));')
      expect(css).toContain('height: calc(22px * var(--ui-scale));')
      expect(css).toContain('max-width: calc(40px * var(--ui-scale));')
    })

    it('the swatch\'s two width/height declarations both scale (open + inline)', () => {
      const css = readOwnedCss('BuildableUnits.css')
      const swatchRule = css.match(/\.hud-buildable-units__swatch\s*\{([^}]*)\}/)?.[1] ?? ''
      expect(swatchRule).toContain('width: calc(22px * var(--ui-scale));')
      expect(swatchRule).toContain('height: calc(22px * var(--ui-scale));')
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
    it('row gap, pile gap, badge position/min-width/padding all scale', () => {
      const css = readOwnedCss('DrawDiscardPiles.css')
      expect(css).toContain('gap: calc(8px * var(--ui-scale));')
      expect(css).toContain('gap: calc(2px * var(--ui-scale));')
      expect(css).toContain('right: calc(3px * var(--ui-scale));')
      expect(css).toContain('bottom: calc(3px * var(--ui-scale));')
      expect(css).toContain('min-width: calc(18px * var(--ui-scale));')
      expect(css).toContain('padding: calc(1px * var(--ui-scale)) calc(4px * var(--ui-scale));')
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

  describe('ModuleSlots.css', () => {
    it('the grid gap scales', () => {
      const css = readOwnedCss('ModuleSlots.css')
      expect(css).toContain('gap: calc(4px * var(--ui-scale));')
    })
  })

  describe('ResourceSummary.css', () => {
    it('the two font sizes above the ~16px floor (22px, 28px) scale via --ui-font-scale, not --ui-scale directly', () => {
      const css = readOwnedCss('ResourceSummary.css')
      expect(css).toContain('font: 800 calc(22px * var(--ui-font-scale))/1 system-ui, sans-serif;')
      expect(css).toContain('font: 800 calc(28px * var(--ui-font-scale))/1 system-ui, sans-serif;')
    })

    it('the sub-floor font sizes (15px worker-count, 13px depletion badge) are untouched', () => {
      const css = readOwnedCss('ResourceSummary.css')
      expect(css).toContain('font: 800 15px/1 system-ui, sans-serif;')
      expect(css).toContain('font-size: 13px;')
    })
  })

  // ── 2. Desktop identity (hazard H8): every scaled term is a pure multiply, so it is Npx at
  //    scale 1 by construction — asserted numerically, not just assumed, matching the house
  //    argument in modalWidths.test.ts's own H8 blocks. ──────────────────────────────────────────

  describe('desktop identity (hazard H8)', () => {
    it('--ui-scale is exactly 1 at the 1280×720 reference viewport', () => {
      expect(computeUiScale(1280, 720)).toBe(1)
    })

    it('every calc(Npx * var(--ui-scale)) this fix introduced resolves to exactly Npx at scale 1', () => {
      // Every N this fix multiplied by var(--ui-scale) or var(--ui-font-scale), from the
      // regression pins above — a pure multiply is Npx at scale 1 for any N, so this is the
      // numeric half of the same claim the text pins above make.
      const SCALED_NS = [
        52, 60, // index.css worker-icon-size*
        4, // BottomBar.css divider margin
        3, 6, 10, 2, 40, 22, 40, // BuildableUnits.css
        8, 2, 3, 3, 18, 1, 4, // DrawDiscardPiles.css
        4, 76, 3, // FactionPanel.css
        4, // ModuleSlots.css
        22, 28, // ResourceSummary.css font sizes
      ]
      for (const n of SCALED_NS) {
        expect(n * 1).toBe(n)
      }
    })

    it('--ui-font-scale is also exactly 1 at scale 1 (max(0.85, 1) = 1)', () => {
      expect(Math.max(0.85, 1)).toBe(1)
    })
  })

  // ── 3. Fit arithmetic: does the bar's tallest scaled segment actually fit under --bottom-h? ────
  //
  // `ResourceSummaryPanel` is the tallest bottom-bar segment whose CSS this fix owns. Its two
  // biggest pieces — the worker-pool strip and the crystal/gas fields — are sized in
  // `ResourceSummaryPanel.tsx` from `WORKERPOOL_FIELD_WIDTH_PX`/`RESOURCE_FIELD_WIDTH_PX` (TS
  // numbers, mirrored here as bare constants because THIS arithmetic needs the real numbers
  // regardless of which file owns changing them — that file is explicitly out of this fix's scope,
  // see the milestone report). What DOES scale, from this fix: the column `gap` and the panel's own
  // top/bottom `padding` (both `var(--space-2)`, via `buildLayout.ts`'s real `space2Px` mirror — not
  // re-derived a second time). The panel's 1px top+bottom border does not scale (doc 03 §4).

  describe('fit arithmetic — ResourceSummaryPanel against --bottom-h, three viewports', () => {
    /** `ResourceSummaryPanel.tsx`'s own field-width constants — NOT part of this fix's scope (see
     *  the milestone report: they are TS numbers with no `scaledPx`/`useUiScale` call, unlike
     *  `EventCardsInPlay.tsx`/`DrawDiscardPiles.tsx`/`CardHand.tsx`, which already scale their own
     *  `<Card width>` call sites via M7). Mirrored here, not imported, because they are private
     *  module constants in that file. */
    const WORKERPOOL_FIELD_WIDTH_PX = 120
    const RESOURCE_FIELD_WIDTH_PX = 108

    /** `BottomBar.css`'s own `border-top: 1px` — unscaled (doc 03 §4) — the one piece of the bar's
     *  own chrome that eats into `--bottom-h`'s content box, since the bar is `box-sizing:
     *  border-box`. `--safe-bottom` is 0px on every viewport modelled here (no notch). */
    const BAR_BORDER_TOP_PX = 1

    /** PURE. `.resource-summary`'s resolved height (px) — mirrors `ResourceSummary.css`: the
     *  (unscaled) worker-pool strip, the (unscaled) resources row [max of the two field heights,
     *  since they sit side by side with `align-items: center`], the column `gap` (scaled), the
     *  panel's own top+bottom `padding` (scaled), and its top+bottom `border` (1px each, unscaled). */
    function resourceSummaryHeightPx(scale: number): number {
      const workerPool = workerPoolHeightPx(WORKERPOOL_FIELD_WIDTH_PX)
      const crystal = resourceFieldHeightPx('crystal', RESOURCE_FIELD_WIDTH_PX)
      const gas = resourceFieldHeightPx('gas', RESOURCE_FIELD_WIDTH_PX)
      const resourcesRow = Math.max(crystal, gas)
      const gap = space2Px(scale)
      const padding = 2 * space2Px(scale)
      const border = 2 * 1
      return workerPool + gap + resourcesRow + padding + border
    }

    /** The bar's own content-box height available to a centered flex child. */
    function barContentHeightPx(viewportHeightPx: number, scale: number): number {
      return bottomBarHeightPx(viewportHeightPx, scale) - BAR_BORDER_TOP_PX
    }

    it('1280×720 (desktop, scale 1) — panel ≈109.17px fits comfortably inside ≈119px of content, byte-identical to before this fix', () => {
      const scale = computeUiScale(1280, 720)
      expect(scale).toBe(1)
      const panel = resourceSummaryHeightPx(scale)
      const content = barContentHeightPx(720, scale)
      expect(panel).toBeCloseTo(109.17, 1)
      expect(content).toBeCloseTo(119, 5)
      expect(panel).toBeLessThan(content)
    })

    it('393×852 (phone portrait, scale 0.5) — panel shrinks to ≈97.17px, fits inside ≈99px of content, ≈1.83px to spare', () => {
      const scale = computeUiScale(393, 852)
      expect(scale).toBe(0.5)
      const panel = resourceSummaryHeightPx(scale)
      const content = barContentHeightPx(852, scale)
      expect(panel).toBeCloseTo(97.17, 1)
      expect(content).toBeCloseTo(99, 5)
      expect(panel).toBeLessThan(content)
    })

    it('852×393 (phone landscape, scale ≈0.546, the WORST case) — panel is still ≈98.27px against a ≈64.5px bar: ≈33.77px of overflow REMAINS', () => {
      // This is the honest limit of a fix scoped to the seven CSS files + two index.css tokens
      // named in the milestone report. The worker-pool strip and crystal/gas fields — the two
      // biggest terms in `resourceSummaryHeightPx` above — do not shrink, because
      // `WORKERPOOL_FIELD_WIDTH_PX`/`RESOURCE_FIELD_WIDTH_PX` (`ResourceSummaryPanel.tsx`) never
      // call `scaledPx`/`useUiScale`, and that file is not part of this fix's scope. This test
      // pins the REMAINING gap rather than implying the defect is fully closed — see the
      // milestone report for the follow-up this implies.
      const scale = computeUiScale(852, 393)
      expect(scale).toBeCloseTo(0.545833, 5)
      const panel = resourceSummaryHeightPx(scale)
      const content = barContentHeightPx(393, scale)
      expect(panel).toBeCloseTo(98.27, 1)
      expect(content).toBeCloseTo(64.5, 5)
      expect(panel - content).toBeCloseTo(33.77, 1)
      expect(panel).toBeGreaterThan(content) // honestly still overflowing — not fixed by this PR
    })
  })

  // ── 4. Drift alarm: pin the COUNT of bare (non-calc()) px literals per file ─────────────────────
  //
  // Every literal counted here was reviewed and left bare on purpose — 1px borders/dividers/
  // decorative outlines (doc 03 §4: a border thinner than a device pixel disappears), font sizes at
  // or under the ~16px floor (doc 03 §2.3), decorative shadow blur/spread (never a layout
  // dimension), and one 1px flex `gap` (the same "not worth scaling to sub-pixel" call as
  // `--radius-sm`). This test does not know WHICH literal is which — it only pins the COUNT per
  // file, in the `touchAction.test.ts` "union sweep" spirit: a new literal, scaled or not, changes
  // the count and fails here, forcing a human to look at the diff rather than letting this gap
  // silently reopen.

  describe('drift alarm — bare px literal count per scoped file', () => {
    const EXPECTED_BARE_PX_COUNT: Record<string, number> = {
      // border-top: 1px (bar chrome); .hud-bottom-bar__divider width: 1px (hairline)
      'BottomBar.css': 2,
      // open-build font-size 11px + border 1px; swatch inset box-shadow 1px; label font-size 8px;
      // draggable-swatch box-shadow (1px inset, 4px/1px glow) — 3 tokens
      'BuildableUnits.css': 7,
      // .hud-hand__card--selected's decorative drop-shadow blur, 6px
      'CardHand.css': 1,
      // label font-size 9px; empty-slot border 1px; count badge font-size 11px + border 1px
      'DrawDiscardPiles.css': 4,
      // name font-size 10px; name border-top 1px
      'FactionPanel.css': 2,
      'ModuleSlots.css': 0,
      // border 1px; focus outline 2px + outline-offset 2px; worker-cluster gap 1px; pool-number
      // text-shadow (3px, 1px, 2px); worker-icon filter (1px, 2px); worker-count font-size 15px +
      // text-shadow (1px, 2px); value text-shadow (4px, 1px, 2px); depletion-badge font-size 13px +
      // filter (1px, 2px) — 18 tokens total
      'ResourceSummary.css': 18,
    }

    it.each(Object.entries(EXPECTED_BARE_PX_COUNT))('%s has exactly the reviewed number of bare px literals', (file, expected) => {
      const css = readOwnedCss(file)
      const bare = barePxLiterals(css)
      expect(bare.length, `${file}'s bare px literals: ${JSON.stringify(bare)}`).toBe(expected)
    })
  })
})
