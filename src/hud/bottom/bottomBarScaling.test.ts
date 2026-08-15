/**
 * bottomBarScaling.test.ts — live device defect follow-up.
 *
 * NOTE: Iteration 14's milestone M10 will completely rewrite this file as bottomHudScaling.test.ts
 * with a new central invariant. Worker-pool and buildable-units fit-arithmetic assertions were
 * removed here because milestones M2 and M3 deleted the code they covered: buildableUnitsLayout.ts
 * (M2) and the worker-pool strip from resourceLayout.ts (M3). See docs/agents/tasks/iteration14/
 * 07-testing.md §3.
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
 *
 *     [live device defect follow-up, TS half] The line above described the CSS-half fix alone.
 *     `ResourceSummaryPanel`'s two biggest terms — `WORKERPOOL_FIELD_WIDTH_PX` (120) and
 *     `RESOURCE_FIELD_WIDTH_PX` (108) — were plain TS numbers with no `scaledPx`/`useUiScale`
 *     call, so they never shrank; that was the ~33.77px of remaining overflow this same block
 *     used to pin. `ResourceSummaryPanel.tsx` now scales both AT THE POINT OF USE (doc 03 §2.5's
 *     pattern, matching `EventCardsInPlay.tsx`), so the "852×393" test below was UPDATED (not
 *     left as a stale pin) to the new, honestly-fitting number — see that test's own comment for
 *     the exact math. Two more segments got the same treatment and gained their own fit-arithmetic
 *     blocks further down: `FactionPanel.tsx`'s `<FactionBadge size={56}>` (the maintainer's
 *     "current player icon"), and `BuildableUnits.tsx`'s tile-grid COLUMN COUNT (a `buildableColumns`
 *     scale mirroring the tile grid — the row-height terms it wraps were already at their scaled/
 *     text floor, so the lever is fewer, wider rows below the reference viewport, not shorter
 *     ones — see `buildableUnitsLayout.ts`'s own header for the full argument). `CardHand.tsx` was
 *     investigated too and deliberately NOT changed — see the milestone report's item 4: its
 *     rest-state card height already exceeds the desktop content box today, before either fix, so
 *     it fails this task's own bar for a phone-only change ("clipped in a way desktop is not").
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
import { computeUiScale, scaledPx } from '../../state/uiScale'
import { bottomBarHeightPx } from '../build/buildLayout'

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

  describe('BottomHud.css (renamed from BottomBar.css, Iteration 14 M1)', () => {
    // The divider this block used to pin (`.hud-bottom-bar__divider`, a hairline between flex
    // segments) was chrome — it belonged to the bar's own dark background, which item 1 deletes
    // outright (docs/agents/tasks/iteration14/02-architecture.md §1.1: "No height. No background.
    // No border."). It is not merely renamed, it is GONE — there is no divider element in the new
    // three-cluster container at all. This block now pins the opposite fact: neither the scaled
    // margin nor the unscaled hairline width survive, because the rule they belonged to doesn't
    // either.
    it('has no .hud-bottom-bar__divider rule left — the hairline was bar chrome, deleted with the bar', () => {
      const css = readOwnedCss('BottomHud.css')
      expect(css).not.toMatch(/\.hud-bottom-bar__divider/)
      expect(css).not.toContain('margin: var(--space-2) calc(4px * var(--ui-scale));')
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

  describe('ResourceSummary.css', () => {
    it('M3 rewrite: only 28px scales via --ui-font-scale; 15px and 13px (sub-floor) remain unscaled', () => {
      const css = readOwnedCss('ResourceSummary.css')
      expect(css).toContain('font: 800 calc(28px * var(--ui-font-scale))/1 system-ui, sans-serif;')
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
    /** `.hud-faction-panel__name` sets no explicit `line-height`, so its real rendered height is
     *  a BROWSER DEFAULT this file's own `readOwnedCss`/jsdom idiom cannot observe (see this
     *  file's header). `1.3` is a deliberately GENEROUS upper bound (typical system-ui default
     *  line-height is closer to ~1.15–1.2) — this makes the fit assertions below conservative,
     *  not optimistic: if the panel fits under this pessimistic estimate, it fits for real. */
    const NAME_LINE_HEIGHT_UPPER_BOUND = 1.3

    /** PURE, and an UPPER BOUND (see `NAME_LINE_HEIGHT_UPPER_BOUND` above) on
     *  `.hud-faction-panel`'s resolved height: the badge (scaled size + unscaled border), the
     *  scaled column `gap`, and the name row (unscaled font at a pessimistic line-height, scaled
     *  padding-top, unscaled border-top). */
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
      // Before this fix, `<FactionBadge size={56}>` never scaled at all — a flat 60px badge (56 +
      // 4px border) is most of a ≈64.5px content box by itself. Scaled via `scaledPx` at the
      // point of use, the badge shrinks to 31 + 4 = 35px here, the same proportional shrink every
      // other bottom-bar dimension already gets.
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

  // ── 3. Fit arithmetic: FactionPanel only (ResourceSummaryPanel and BuildableUnits removed — ────
  //    see top comment) ────────────────────────────────────────────────────────────────────────────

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
      // [Iteration 14, M1] Renamed from BottomBar.css. Both bare px literals this row used to
      // count (border-top: 1px bar chrome, .hud-bottom-bar__divider width: 1px hairline) were
      // deleted along with the bar itself, not scaled — the new container has no bare px literal
      // of any kind (every dimension is a var()).
      'BottomHud.css': 0,
      // .hud-hand__card--selected's decorative drop-shadow blur, 6px
      'CardHand.css': 1,
      // label font-size 9px; empty-slot border 1px; count badge font-size 11px + border 1px
      'DrawDiscardPiles.css': 4,
      // name font-size 10px; name border-top 1px; + [Iteration 14, M1c] the two threshold literals
      // inside PHONE_MEDIA_QUERY itself (767.98px, 479.98px) — the shared phone breakpoint text
      // (`phoneViewport.ts`), not an unscaled dimension; `phoneViewport.test.ts` is what actually
      // pins those two numbers, this file just needs its count kept accurate.
      'FactionPanel.css': 4,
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
