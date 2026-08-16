/**
 * PlayBoundary.test.ts — live device defect follow-up.
 *
 * [Amended, Iteration 14, M1 (docs/agents/tasks/iteration14/02-architecture.md §2.3)] Item 1
 * ("remove the bottom bar entirely… the map viewport should be extended to the bottom of the
 * screen") moves this frame's BOTTOM edge too, on top of the LEFT/RIGHT fix this file otherwise
 * documents below: there is no bar left for the frame to clear, so `bottom` drops the `--bottom-h`
 * term entirely — `calc(var(--safe-bottom) + var(--hud-gap))`, same shape `right` already had. The
 * floating card clusters are allowed to overlap this decorative, `pointer-events: none` frame,
 * exactly as they overlap the map itself. `playBoundaryAfter` below is updated to match; `before`
 * intentionally still uses the OLD bottom formula so the delta stays visible and testable.
 *
 * Maintainer report, from a real iPhone in landscape: "It is not only the console button but the
 * entire map viewport - it does not stretch over the entire available screen but just stops a few
 * cm away from the end on the left and on the right (few cm away from screen end on the right /
 * few cm away from vertical player cards column on the left)."
 *
 * Diagnosis (see `PlayBoundary.css`'s own header for the full argument): `.map-viewport`
 * (`index.css`) is genuinely `inset: 0` — the `<canvas>` really is full-bleed, on every viewport,
 * before and after this fix (asserted below). What actually stops short of the screen edges is
 * `.hud-play-boundary` — the decorative, `pointer-events: none` green frame (mockup + doc
 * 04-main-viewport.md §6.6) that visually reads, to a player, as "the edge of the map". Iteration
 * 13 M6 added `+ var(--safe-left)`/`+ var(--safe-right)` to this frame's left/right insets on the
 * (correct, for top/bottom) assumption that the neighboring bar's box grew by that inset — true
 * for `TopBar`/`BottomBar` (their `height` really is `--topbar-h/--bottom-h + --safe-top/bottom`),
 * false for `LeftRail`, whose box stays a fixed `width: var(--rail-w)` and spends `--safe-left`
 * entirely on internal `padding-left`, and vacuous on the right, where there is no rail at all and
 * nothing on this non-interactive frame needs protecting from the notch cutout.
 *
 * This file is PURE arithmetic — no jsdom `getComputedStyle` (jsdom resolves neither `calc()` nor
 * `env()`) — mirroring `PlayBoundary.css`'s formulas as JS functions, exactly the `readOwnedCss` +
 * mirrored-arithmetic idiom `bottomBarScaling.test.ts`/`modalWidths.test.ts` already use, kept in
 * sync with the literal CSS by the `toContain` assertions in the first block.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { computeUiScale } from '../state/uiScale'

const HUD_DIR = dirname(fileURLToPath(import.meta.url)) // .../src/hud
const SRC_ROOT = resolve(HUD_DIR, '..') // .../ui-browser/src

function readOwnedCss(filename: string): string {
  const raw = readFileSync(resolve(HUD_DIR, filename), 'utf8')
  return raw.replace(/\/\*[\s\S]*?\*\//g, '')
}

function readIndexCss(): string {
  const raw = readFileSync(resolve(SRC_ROOT, 'index.css'), 'utf8')
  return raw.replace(/\/\*[\s\S]*?\*\//g, '')
}

// ── Pure mirrors of the CSS tokens involved (index.css) ───────────────────────────────────────

function railWPx(vw: number, scale: number): number {
  // [Iteration 16] Widened for the redesigned player card (`src/index.css`'s own note).
  return Math.min(Math.max(190 * scale, 0.16 * vw), 280 * scale)
}

function topbarHPx(vh: number, scale: number): number {
  return Math.min(Math.max(40 * scale, 0.06 * vh), 56 * scale)
}

function bottomHPx(vh: number, scale: number): number {
  return Math.min(Math.max(120 * scale, 0.165 * vh), 200 * scale)
}

function hudGapPx(scale: number): number {
  return 8 * scale
}

// ── Pure mirrors of `.hud-play-boundary`'s four insets ────────────────────────────────────────

interface SafeInsets {
  top: number
  bottom: number
  left: number
  right: number
}

const NO_NOTCH: SafeInsets = { top: 0, bottom: 0, left: 0, right: 0 }

/** The BEFORE shape (pre-fix): every edge additive with its own `--safe-*` token. */
function playBoundaryBefore(vw: number, vh: number, safe: SafeInsets) {
  const scale = computeUiScale(vw, vh)
  const gap = hudGapPx(scale)
  const left = railWPx(vw, scale) + safe.left + gap
  const right = safe.right + gap
  const top = topbarHPx(vh, scale) + safe.top + gap
  const bottom = bottomHPx(vh, scale) + safe.bottom + gap
  return { left, right, top, bottom, width: vw - left - right }
}

/** The AFTER shape — this file's original fix (left/right no longer read `--safe-left`/
 *  `--safe-right` — the box each was meant to clear, `LeftRail` and nothing respectively, never
 *  grew by them) PLUS Iteration 14 M1's bottom-edge move (`02-architecture.md` §2.3): the map now
 *  runs to the bottom edge, so this frame no longer clears `--bottom-h` at all — only
 *  `--safe-bottom` (a notched device's home indicator, a real physical obstruction) + `--hud-gap`.
 *  Top is untouched — `TopBar` really does grow by `--safe-top`. */
function playBoundaryAfter(vw: number, vh: number, safe: SafeInsets) {
  const scale = computeUiScale(vw, vh)
  const gap = hudGapPx(scale)
  const left = railWPx(vw, scale) + gap
  const right = gap
  const top = topbarHPx(vh, scale) + safe.top + gap
  const bottom = safe.bottom + gap
  return { left, right, top, bottom, width: vw - left - right }
}

describe('live device defect — PlayBoundary frame reaches the screen edges on a notched phone', () => {
  // ── 1. Regression pins: the exact CSS this fix changed ─────────────────────────────────────

  describe('PlayBoundary.css', () => {
    it('left/right no longer add --safe-left/--safe-right; top is unchanged; bottom no longer reads --bottom-h (Iteration 14, M1)', () => {
      const css = readOwnedCss('PlayBoundary.css')
      expect(css).toContain('left: calc(var(--rail-w) + var(--hud-gap));')
      expect(css).toContain('right: var(--hud-gap);')
      expect(css).toContain('top: calc(var(--topbar-h) + var(--safe-top) + var(--hud-gap));')
      // [Iteration 14, M1] Item 1 removes the bar this frame used to clear — the frame's bottom
      // edge is now just the notch/home-indicator inset plus breathing room.
      expect(css).toContain('bottom: calc(var(--safe-bottom) + var(--hud-gap));')
      // The removed terms must be gone, not just reformatted elsewhere in the rule.
      expect(css).not.toMatch(/left:\s*calc\([^)]*--safe-left/)
      expect(css).not.toMatch(/right:\s*calc\([^)]*--safe-right/)
      expect(css).not.toMatch(/bottom:\s*calc\([^)]*--bottom-h/)
    })
  })

  // ── 2. `.map-viewport` (the real <canvas>) was already, and remains, genuinely full-bleed —
  //    the defect was never in the canvas itself. ─────────────────────────────────────────────

  describe('index.css — .map-viewport is untouched by this fix', () => {
    it('is still exactly `inset: 0`, no --safe-*/--rail-w term of any kind', () => {
      const css = readIndexCss()
      const rule = css.match(/\.map-viewport\s*\{([^}]*)\}/)?.[1] ?? ''
      expect(rule).toMatch(/inset:\s*0;/)
      expect(rule).not.toMatch(/--safe-|--rail-w/)
    })
  })

  // ── 3. Desktop identity (hazard H8): --safe-* is 0px on every non-notched device, so removing
  //    a `+ 0` term changes nothing there — asserted numerically, not assumed. ──────────────────

  describe('desktop identity (hazard H8)', () => {
    it('1280×720, no notch: left/right/top/width resolve identically before vs. after; bottom is the iteration-14 delta, by design', () => {
      const before = playBoundaryBefore(1280, 720, NO_NOTCH)
      const after = playBoundaryAfter(1280, 720, NO_NOTCH)
      // left/right/top/width are this file's original subject (the notch-defect fix) and are
      // untouched by iteration 14.
      expect(after.left).toBeCloseTo(before.left, 10)
      expect(after.right).toBeCloseTo(before.right, 10)
      expect(after.top).toBeCloseTo(before.top, 10)
      expect(after.width).toBeCloseTo(before.width, 10)
      expect(before.left).toBeCloseTo(212.8, 5) // 204.8 (--rail-w, widened in iteration 16) + 8 (--hud-gap)
      expect(before.right).toBeCloseTo(8, 5)
      expect(before.width).toBeCloseTo(1059.2, 5)
      // [Iteration 14, M1] `bottom` is now DELIBERATELY different — item 1 drops the `--bottom-h`
      // term from this one formula (02 §2.3). `--safe-bottom` is 0px here (no notch), so `after`
      // resolves to `--hud-gap` alone.
      expect(before.bottom).toBeCloseTo(128, 5) // 120 (--bottom-h) + 0 + 8 (--hud-gap) — the OLD shape
      expect(after.bottom).toBeCloseTo(8, 5) // --hud-gap only, no --bottom-h term
    })

    it('any --ui-scale (desktop or shrunk) with every --safe-* at 0px: left/right/top/width match before vs. after; bottom differs by exactly --bottom-h', () => {
      for (const [vw, vh] of [
        [1280, 720],
        [1920, 1080],
        [852, 393],
        [393, 852],
      ] as const) {
        const before = playBoundaryBefore(vw, vh, NO_NOTCH)
        const after = playBoundaryAfter(vw, vh, NO_NOTCH)
        expect(after.left).toBeCloseTo(before.left, 10)
        expect(after.right).toBeCloseTo(before.right, 10)
        expect(after.top).toBeCloseTo(before.top, 10)
        expect(after.width).toBeCloseTo(before.width, 10)
        // [Iteration 14, M1] The one deliberate difference at every scale: `before` still adds
        // `--bottom-h`, `after` no longer does.
        const scale = computeUiScale(vw, vh)
        expect(before.bottom - after.bottom).toBeCloseTo(bottomHPx(vh, scale), 10)
      }
    })
  })

  // ── 4. The actual defect + fix, on a notched phone in landscape. Two sub-cases (notch on the
  //    left vs. the right edge of the rotated screen) since only ONE of --safe-left/--safe-right
  //    is ever non-zero on a real device at once — see this file's header. `--safe-bottom` (home
  //    indicator) stays real and non-zero in landscape too; this fix does not touch it. ─────────

  describe('852×393 landscape, notched phone — the reported defect', () => {
    const SAFE_BOTTOM = 21 // home indicator, always horizontal at the rotated "bottom"
    const NOTCH_PX = 44 // iPhone landscape safe-area-inset on the notch/Dynamic-Island side (44–59px)

    it('notch on the right edge: right-side gap closes by exactly NOTCH_PX; left is untouched (was already 0)', () => {
      const safe: SafeInsets = { top: 0, bottom: SAFE_BOTTOM, left: 0, right: NOTCH_PX }
      const before = playBoundaryBefore(852, 393, safe)
      const after = playBoundaryAfter(852, 393, safe)

      expect(before.left).toBeCloseTo(140.687, 2) // 136.32 (--rail-w, iteration 16) + 0 + 4.367 (--hud-gap)
      expect(before.right).toBeCloseTo(48.367, 2) // 44 (--safe-right) + 4.367
      expect(before.width).toBeCloseTo(662.946, 2)

      expect(after.left).toBeCloseTo(before.left, 5) // left was already correct (--safe-left was 0)
      expect(after.right).toBeCloseTo(4.367, 2) // --hud-gap only
      expect(after.width).toBeCloseTo(706.946, 2)

      expect(after.width - before.width).toBeCloseTo(NOTCH_PX, 5)
      // Top genuinely needs --safe-top: it stays in the formula and stays unchanged by this fix.
      expect(after.top).toBeCloseTo(before.top, 10)
      // [Iteration 14, M1] Bottom is NO LONGER unchanged — item 1 (02 §2.3) drops the
      // `--bottom-h` term from this one formula, since the map now runs to the bottom edge and
      // there is no bar left for this frame to clear. `before` keeps the OLD (pre-iteration-14)
      // shape for comparison; `after` is the new, real one.
      expect(before.bottom).toBeCloseTo(90.867, 2) // 65.5 (--bottom-h) + 21 (--safe-bottom) + 4.367
      expect(after.bottom).toBeCloseTo(25.367, 2) // 21 (--safe-bottom) + 4.367 (--hud-gap) only
    })

    it('notch on the left edge: left-side gap closes by exactly NOTCH_PX; right is untouched (was already 0)', () => {
      const safe: SafeInsets = { top: 0, bottom: SAFE_BOTTOM, left: NOTCH_PX, right: 0 }
      const before = playBoundaryBefore(852, 393, safe)
      const after = playBoundaryAfter(852, 393, safe)

      expect(before.left).toBeCloseTo(184.687, 2) // 136.32 + 44 + 4.367
      expect(before.right).toBeCloseTo(4.367, 2)
      expect(before.width).toBeCloseTo(662.946, 2)

      expect(after.left).toBeCloseTo(140.687, 2) // 136.32 (--rail-w) + 4.367 (--hud-gap) only
      expect(after.right).toBeCloseTo(before.right, 5) // right was already correct
      expect(after.width).toBeCloseTo(706.946, 2)

      expect(after.width - before.width).toBeCloseTo(NOTCH_PX, 5)
    })
  })

  describe('393×852 portrait — --safe-left/--safe-right are 0 on this axis; nothing moves', () => {
    it('before === after (the reported defect is landscape-only)', () => {
      const safe: SafeInsets = { top: 59, bottom: 34, left: 0, right: 0 } // top notch + home indicator
      const before = playBoundaryBefore(393, 852, safe)
      const after = playBoundaryAfter(393, 852, safe)
      expect(after.left).toBeCloseTo(before.left, 10)
      expect(after.right).toBeCloseTo(before.right, 10)
      expect(after.width).toBeCloseTo(before.width, 10)
    })
  })
})
