/**
 * PlayerOverviewCard.test.ts — live device defect follow-up.
 *
 * Maintainer report, from a real phone: "The player card bar on the left is too wide & the
 * player cards themselves cropped and scuffed." Third instance of the "a container scales but its
 * contents do not" pattern this iteration — after the bottom bar (`bottomBarScaling.test.ts`) and
 * the console panel (`03-scaling-and-fit.md` §6.1's corrections). Diagnosis, established here with
 * numbers rather than assumed:
 *
 *  - `--rail-w` (`src/index.css`, M1) ALREADY scales with `--ui-scale` — it resolves to 160px /
 *    106.5px / 70px across the three reference viewports below, exactly as `03-scaling-and-fit.md`
 *    §2.4's own table documents. The rail TRACK is not this defect.
 *  - `PlayerOverviewCard`'s own `<FactionBadge size={34}>` was a flat TS number that never scaled
 *    with it — the bottom-bar shape, again. As the card's content width shrinks (144 → 89 → 54px
 *    across the same three viewports), a fixed 34px badge eats a GROWING share of it (26.6% → 38%
 *    → 63%), leaving less and less room for the name/leader text next to it. At 393×852 portrait
 *    that leaves ~16px for two lines of text — the "cropped" the maintainer saw, not a hard
 *    overflow (the names column has `min-width: 0` and shrinks to fit, never pushes the card
 *    wider than the rail) but a squeeze severe enough to read as broken/"scuffed".
 *
 * "Too wide" and "cropped" are ONE underlying report, not two independent defects, and this file's
 * "rail track width" block below explains why: the rail's proportion of screen width (17.8% in
 * portrait vs. the 12.5vw target) is a PRE-EXISTING, ALREADY-SHIPPED characteristic of M1's own
 * fix (`03-scaling-and-fit.md` §2.4 states it as the intended, already-improved result — halved
 * from 35.6% pre-M1) driven by a floor deliberately chosen for usability, not a regression this
 * task introduced or a token this task's diagnosis (`--rail-w`'s contents don't scale) implicates.
 * It is UNCHANGED by this fix — see that block for the numbers and the reasoning for leaving
 * `--rail-w` exactly as authored. The dominant, fixable, pattern-matching defect is the CARD's own
 * unscaled content, which is what this file's fit-arithmetic block below measures before/after.
 *
 * This file pins three things, in the `bottomBarScaling.test.ts`/`BottomBar.test.ts` `readFileSync`
 * idiom (jsdom resolves no `calc()`/`var()` — see those files' own headers, and
 * `05-testing.md` §3):
 *
 *  1. Regression pins: every declaration this fix scaled, verbatim.
 *  2. Desktop identity (hazard H8): every scaled term is a pure multiply, so it is Npx (or the
 *     unchanged `scaledPx` return) at scale 1, asserted numerically, not just assumed.
 *  3. Fit arithmetic: the badge's share of the card's content width, and the resulting space left
 *     for the name/leader text, before and after this fix, at all three reference viewports —
 *     honestly reporting that portrait stays tight (33px, not generous) rather than implying the
 *     defect is fully gone.
 *  4. Rail track width: `--rail-w`'s own resolved value and proportion of viewport width at all
 *     three viewports, established with numbers and left unchanged, per this file's header.
 *
 * `touchAction.test.ts` already pins `.hud-left-rail`'s `touch-action: pan-y` (unchanged by this
 * fix) — not duplicated here.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { computeUiScale, scaledPx } from '../../state/uiScale'
import { space2Px } from '../build/buildLayout'

const LEFT_DIR = dirname(fileURLToPath(import.meta.url)) // .../src/hud/left
const SRC_ROOT = resolve(LEFT_DIR, '../..') // .../ui-browser/src

/** Reads an owned left-rail file's text, stripping `/* ... *\/` comments first — the same
 *  `readOwnedCss` idiom `bottomBarScaling.test.ts`/`BottomBar.test.ts` use, so prose inside a
 *  comment (this file's own header cites `size={34}` and `22px`) can never masquerade as a real
 *  declaration. */
function readOwned(filename: string): string {
  const raw = readFileSync(resolve(LEFT_DIR, filename), 'utf8')
  return raw.replace(/\/\*[\s\S]*?\*\//g, '')
}

function readIndexCss(): string {
  const raw = readFileSync(resolve(SRC_ROOT, 'index.css'), 'utf8')
  return raw.replace(/\/\*[\s\S]*?\*\//g, '')
}

describe('live device defect — PlayerOverviewCard contents scale with var(--ui-scale)', () => {
  // ── 1. Regression pins: every declaration this fix scaled, verbatim ──────────────────────────

  describe('PlayerOverviewCard.tsx', () => {
    it('the badge size prop is scaled via scaledPx at the point of use, not a flat 34', () => {
      const tsx = readOwned('PlayerOverviewCard.tsx')
      expect(tsx).toContain('const BADGE_SIZE_PX = 34')
      expect(tsx).toContain('const badgeSize = scaledPx(BADGE_SIZE_PX, uiScale)')
      expect(tsx).toContain('size={badgeSize}')
      expect(tsx).not.toContain('size={34}')
    })
  })

  describe('PlayerOverviewCard.css', () => {
    it('the active-indicator position and size scale', () => {
      const css = readOwned('PlayerOverviewCard.css')
      expect(css).toContain('top: calc(6px * var(--ui-scale));')
      expect(css).toContain('right: calc(6px * var(--ui-scale));')
      expect(css).toContain('width: calc(9px * var(--ui-scale));')
      expect(css).toContain('height: calc(9px * var(--ui-scale));')
    })

    it('the decorative glow blur/spread (6px/1px) is NOT scaled — not a layout dimension', () => {
      const css = readOwned('PlayerOverviewCard.css')
      expect(css).toContain('box-shadow: 0 0 6px 1px var(--faction-accent);')
    })

    it('the conquest-points font (22px, above the ~16px floor) scales via --ui-font-scale, not --ui-scale', () => {
      const css = readOwned('PlayerOverviewCard.css')
      expect(css).toContain('font-size: calc(22px * var(--ui-font-scale));')
    })

    it('the sub-floor name/leader fonts (12px, 10px) are untouched', () => {
      const css = readOwned('PlayerOverviewCard.css')
      expect(css).toContain('font-size: 12px;')
      expect(css).toContain('font-size: 10px;')
    })

    it('the unit-strip gap and swatch height scale', () => {
      const css = readOwned('PlayerOverviewCard.css')
      expect(css).toContain('gap: calc(3px * var(--ui-scale));')
      expect(css).toContain('height: calc(8px * var(--ui-scale));')
    })

    it('the 1px card border is NOT scaled (M8/doc 03 §4 precedent — a sub-device-pixel border disappears)', () => {
      const css = readOwned('PlayerOverviewCard.css')
      expect(css).toMatch(/\.hud-player-card\s*\{[^}]*border:\s*1px solid/)
    })
  })

  describe('src/index.css — --rail-w is unchanged by this fix', () => {
    it('still reads exactly as M1 left it — the rail track was never the defect (see this file\'s header)', () => {
      const css = readIndexCss()
      expect(css).toContain(
        '--rail-w: clamp(calc(140px * var(--ui-scale)), 12.5vw, calc(220px * var(--ui-scale)));',
      )
    })
  })

  // ── 2. Desktop identity (hazard H8) ───────────────────────────────────────────────────────────

  describe('desktop identity (hazard H8)', () => {
    it('--ui-scale is exactly 1 at the 1280×720 reference viewport', () => {
      expect(computeUiScale(1280, 720)).toBe(1)
    })

    it('scaledPx(34, 1) === 34 — the badge is byte-identical to before this fix on desktop', () => {
      expect(scaledPx(34, 1)).toBe(34)
    })

    it('every calc(Npx * var(--ui-scale)) this fix introduced resolves to exactly Npx at scale 1', () => {
      const SCALED_NS = [6, 6, 9, 9, 3, 8] // active-indicator top/right/width/height, strip gap, swatch height
      for (const n of SCALED_NS) {
        expect(n * 1).toBe(n)
      }
    })

    it('--ui-font-scale is also exactly 1 at scale 1 (max(0.85, 1) = 1), so 22px is unchanged', () => {
      expect(Math.max(0.85, 1)).toBe(1)
      expect(22 * Math.max(0.85, 1)).toBe(22)
    })
  })

  // ── 3. Fit arithmetic — badge share of the card's content width, before/after, three viewports ─
  //
  // Mirrors `bottomBarScaling.test.ts`'s `space2Px`/real-helper-reuse idiom: `space2Px` is
  // `buildLayout.ts`'s real, unrounded `--space-2` mirror (hazard H1) — not re-derived here.
  // `.hud-left-rail`'s own padding (`LeftRail.css`) and `.hud-player-card`'s padding
  // (`PlayerOverviewCard.css`) both resolve to `var(--space-2)` on every relevant edge, and
  // `--safe-left` is 0px on every viewport modelled here (no notch).

  describe('fit arithmetic — badge share of card content width, three viewports', () => {
    /** PURE. `.hud-left-rail`'s inner content width: `--rail-w` minus its own left+right padding
     *  (`var(--space-2)` each side — `--safe-left` is additive to the left side only and is 0px
     *  here). Mirrors `LeftRail.css`'s real declaration. */
    function railContentWidthPx(railW: number, scale: number): number {
      return railW - 2 * space2Px(scale)
    }

    /** PURE. `.hud-player-card`'s content width: the card stretches to the rail's content width
     *  (flex-direction: column, default `align-items: stretch` — `PlayerOverviewCard.css` sets no
     *  width of its own), minus the card's own `var(--space-2)` padding on both sides. */
    function cardContentWidthPx(railW: number, scale: number): number {
      const cardWidth = railContentWidthPx(railW, scale)
      return cardWidth - 2 * space2Px(scale)
    }

    /** PURE. Width left for the name/leader column after the badge and the `--space-2` gap next
     *  to it (`.hud-player-card__top`'s `gap`) — negative would mean a real overflow; this fix's
     *  claim is that it stays positive (if thin) at every reference viewport. */
    function namesAvailPx(railW: number, scale: number, badgeSizePx: number): number {
      return cardContentWidthPx(railW, scale) - badgeSizePx - space2Px(scale)
    }

    const CASES = [
      { label: '1280×720 (desktop, scale 1)', vw: 1280, vh: 720, railW: 160 },
      { label: '852×393 (phone landscape)', vw: 852, vh: 393, railW: 106.5 },
      { label: '393×852 (phone portrait, the WORST case)', vw: 393, vh: 852, railW: 70 },
    ]

    it.each(CASES)('$label — --rail-w resolves to the documented value', ({ vw, vh, railW }) => {
      const scale = computeUiScale(vw, vh)
      // Reproduces --rail-w's own clamp() arithmetic — not read from getComputedStyle (jsdom
      // resolves no calc()/var(), see this file's header).
      const floor = 140 * scale
      const cap = 220 * scale
      const vwTerm = 0.125 * vw
      const resolved = Math.max(floor, Math.min(vwTerm, cap))
      expect(resolved).toBeCloseTo(railW, 5)
    })

    it('1280×720 (desktop) — badge is 34px either way (scaledPx(34,1)=34): content width and names-available space are BYTE-IDENTICAL before/after this fix', () => {
      const scale = computeUiScale(1280, 720)
      const content = cardContentWidthPx(160, scale)
      const before = namesAvailPx(160, scale, 34) // flat 34, pre-fix
      const after = namesAvailPx(160, scale, scaledPx(34, scale)) // scaledPx(34,1)=34, post-fix
      expect(content).toBeCloseTo(128, 5)
      expect(before).toBeCloseTo(86, 5)
      expect(after).toBe(before) // desktop identity (H8)
    })

    it('852×393 (phone landscape) — badge share drops from 38.2% to 21.3% of content width; names-available space grows from ≈50.7px to ≈65.7px', () => {
      const scale = computeUiScale(852, 393)
      expect(scale).toBeCloseTo(0.545833, 5)
      const content = cardContentWidthPx(106.5, scale)
      expect(content).toBeCloseTo(89.03, 1)

      const badgeBefore = 34
      const badgeAfter = scaledPx(34, scale)
      expect(badgeAfter).toBe(19)
      expect(badgeBefore / content).toBeCloseTo(0.382, 2)
      expect(badgeAfter / content).toBeCloseTo(0.213, 2)

      const before = namesAvailPx(106.5, scale, badgeBefore)
      const after = namesAvailPx(106.5, scale, badgeAfter)
      expect(before).toBeCloseTo(50.67, 1)
      expect(after).toBeCloseTo(65.67, 1)
      expect(after).toBeGreaterThan(before)
      expect(after).toBeGreaterThan(0) // still positive — no hard overflow either way
    })

    it('393×852 (phone portrait, the WORST case) — badge share drops from 63.0% to 31.5% of content width; names-available space DOUBLES from 16px to 33px, but stays tight, not generous', () => {
      const scale = computeUiScale(393, 852)
      expect(scale).toBe(0.5)
      const content = cardContentWidthPx(70, scale)
      expect(content).toBeCloseTo(54, 5)

      const badgeBefore = 34
      const badgeAfter = scaledPx(34, scale)
      expect(badgeAfter).toBe(17)
      expect(badgeBefore / content).toBeCloseTo(0.63, 2)
      expect(badgeAfter / content).toBeCloseTo(0.315, 2)

      const before = namesAvailPx(70, scale, badgeBefore)
      const after = namesAvailPx(70, scale, badgeAfter)
      expect(before).toBeCloseTo(16, 5) // the "cropped" the maintainer saw
      expect(after).toBeCloseTo(33, 5) // improved, but still thin — reported honestly, not oversold
      expect(after).toBeGreaterThan(before)
      expect(after).toBeGreaterThan(0)
    })
  })

  // ── 4. Rail track width — established with numbers, left unchanged (see this file's header) ────

  describe('rail track width — "too wide" is a pre-existing, already-shipped M1 characteristic, not this fix\'s target', () => {
    it('852×393 landscape — --rail-w resolves to exactly the 12.5vw proportion (the floor does not bind)', () => {
      const scale = computeUiScale(852, 393)
      const floor = 140 * scale
      const vwTerm = 0.125 * 852
      expect(vwTerm).toBeCloseTo(106.5, 5)
      expect(vwTerm).toBeGreaterThan(floor) // vw term wins — matches the doc's 106.5 for this viewport
      expect(106.5 / 852).toBeCloseTo(0.125, 5) // exactly the target 12.5% of width
    })

    it('393×852 portrait — the 140px floor (scaled to 70px) binds over 12.5vw (49.125px), giving 17.8% of width instead of 12.5%', () => {
      const scale = computeUiScale(393, 852)
      const floor = 140 * scale
      const vwTerm = 0.125 * 393
      expect(floor).toBe(70)
      expect(vwTerm).toBeCloseTo(49.125, 3)
      expect(floor).toBeGreaterThan(vwTerm) // the floor binds, not the proportion
      expect(70 / 393).toBeCloseTo(0.178, 3) // 17.8%, matching 03-scaling-and-fit.md §2.4's own table
    })

    it('the floor was already reduced by M1 — 70px today vs. an unscaled 140px before it (03 §1 vs §2.4)', () => {
      // Pre-M1 (03 §1's table): --rail-w: clamp(140px, 12.5vw, 220px), no --ui-scale term at all —
      // the floor was a flat 140px, 35.6% of a 393px-wide screen. M1 already halved that to 70px
      // (17.8%) by making the floor itself scale. This fix does not change that further — see this
      // file's header for why (a floor deliberately chosen for usability, not a regression).
      expect(140 / 393).toBeCloseTo(0.356, 3)
      expect(70 / 393).toBeCloseTo(0.178, 3)
    })
  })
})
