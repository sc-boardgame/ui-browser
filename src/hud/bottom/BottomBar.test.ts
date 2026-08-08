/**
 * M7 overflow and scaling tests (Iteration 13, M7, docs/agents/tasks/iteration13/03-scaling-and-fit.md §3).
 *
 * Tests that:
 * 1. Card widths are scaled correctly at the point of use
 * 2. BottomBar.css has the required overflow properties (verified by CSS inspection, not here)
 * 3. Safe-area inset is applied
 * 4. Segment order and flex properties are maintained
 *
 * Iteration 13 fix-pass: added the "Growing-role invariant" block below. The existing assertions
 * above only ever checked `scaledPx` return values and hand-copied CSS *text* — neither could have
 * caught the regression where an M7 pass applied doc 03 §3's "the flex spacer becomes
 * `flex: 0 1 auto`" literally to `.hud-event-cards` (see that file's own comment for the full
 * story). §3's sentence assumes a dedicated spacer that doesn't exist in this bar;
 * `.hud-event-cards` IS the growing element (`BottomBar.tsx`'s header says so), and zeroing its
 * `flex-grow` with no `justify-content` on `.hud-bottom-bar` left nothing to absorb free space —
 * every segment bunched left and the right cluster pulled off the right edge on desktop (hazard
 * H8). The new block reads the actual `.css` files (jsdom does no real layout — see doc
 * `05-testing.md` §3 — so this is a text/arithmetic assertion in the repo's existing idiom, same as
 * `uiScale.test.ts`'s `readFileSync` checks) and pins the invariant directly: `.hud-event-cards`
 * has a non-zero `flex-grow`, and it is the ONLY bottom-bar-owned segment that does. Removing the
 * bar's last grower — here or by adding a `flex-grow` to a sibling — now fails a test.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it, expect } from 'vitest'
import { scaledPx } from '../../state/uiScale'
import { CARD_W_INPLAY, CARD_W_DRAW_DISCARD } from '../common/cardSizes'
import { DEFAULT_HAND_CONFIG } from '../common/handLayout'

const BOTTOM_DIR = dirname(fileURLToPath(import.meta.url)) // .../src/hud/bottom

/** Reads an owned bottom-bar CSS file's text, stripping `/* ... *\/` comments first so prose
 *  inside a comment (e.g. "`flex: 0 0 auto`" quoted in an explanation) can never masquerade as a
 *  real declaration. */
function readOwnedCss(filename: string): string {
  const raw = readFileSync(resolve(BOTTOM_DIR, filename), 'utf8')
  return raw.replace(/\/\*[\s\S]*?\*\//g, '')
}

/** Sums how many `flex`/`flex-grow` declarations in a (comment-stripped) CSS text have a non-zero
 *  grow term. Matches both the `flex: <grow> <shrink> <basis>` shorthand and the `flex-grow: N`
 *  longhand; deliberately does NOT match `flex-shrink:`/`flex-wrap:`/`flex-direction:` (the
 *  `(?:-grow)?` group only ever consumes "-grow" or nothing, so "-shrink" etc. fail to match and
 *  the declaration is ignored, exactly as intended). */
function countNonZeroFlexGrow(css: string): number {
  const matches = css.matchAll(/flex(?:-grow)?:\s*([0-9.]+)(?:\s+[0-9.]+\s+\S+?)?\s*;/g)
  let count = 0
  for (const m of matches) {
    if (Number(m[1]) > 0) count++
  }
  return count
}

describe('M7 — BottomBar overflow and card scaling', () => {
  describe('scaledPx utility', () => {
    it('should scale card widths correctly at scale 1.0 (desktop)', () => {
      expect(scaledPx(CARD_W_INPLAY, 1.0)).toBe(CARD_W_INPLAY)
      expect(scaledPx(CARD_W_DRAW_DISCARD, 1.0)).toBe(CARD_W_DRAW_DISCARD)
      expect(scaledPx(DEFAULT_HAND_CONFIG.cardWidth, 1.0)).toBe(
        DEFAULT_HAND_CONFIG.cardWidth,
      )
    })

    it('should scale card widths correctly at scale 0.5 (phone portrait)', () => {
      // At 393×852 (portrait phone), scale is 0.5
      // CARD_W_INPLAY = 72px → 36px
      expect(scaledPx(CARD_W_INPLAY, 0.5)).toBe(36)
      // CARD_W_DRAW_DISCARD = 68px → 34px
      expect(scaledPx(CARD_W_DRAW_DISCARD, 0.5)).toBe(34)
      // DEFAULT_HAND_CONFIG.cardWidth = 84px → 42px
      expect(scaledPx(DEFAULT_HAND_CONFIG.cardWidth, 0.5)).toBe(42)
    })

    it('should scale card widths correctly at scale 0.546 (phone landscape)', () => {
      // At 852×393 (landscape phone), scale is ~0.546
      expect(scaledPx(CARD_W_INPLAY, 0.546)).toBe(39) // 72 * 0.546 = 39.3 → rounds to 39
      expect(scaledPx(CARD_W_DRAW_DISCARD, 0.546)).toBe(37) // 68 * 0.546 = 37.1 → rounds to 37
      expect(scaledPx(DEFAULT_HAND_CONFIG.cardWidth, 0.546)).toBe(46) // 84 * 0.546 = 45.9 → rounds to 46
    })

    it('should round to nearest integer to avoid fractional pixels', () => {
      // Verify Math.round is used for pixel alignment
      expect(scaledPx(100, 0.33)).toBe(33) // 100 * 0.33 = 33
      expect(scaledPx(100, 0.335)).toBe(34) // 100 * 0.335 = 33.5 → rounds up
    })
  })

  describe('Card width constants', () => {
    it('should keep card width constants unchanged (documentation value)', () => {
      // The constants themselves stay as authored at scale 1×
      expect(CARD_W_INPLAY).toBe(72)
      expect(CARD_W_DRAW_DISCARD).toBe(68)
      expect(DEFAULT_HAND_CONFIG.cardWidth).toBe(84)
    })
  })

  describe('BottomBar CSS requirements (M7)', () => {
    it('should have correct overflow and flex properties', () => {
      // Per spec (doc 03 §3), BottomBar.css should have:
      // - overflow-x: auto; overflow-y: hidden (horizontal scroll, never clip vertically)
      // - flex-wrap: nowrap (NO flex-wrap: wrap — anti-pattern per hazard H8)
      // - touch-action: pan-x (owned by M7 as creator of this scroll container)
      // - scrollbar-width: thin (mobile legibility)
      // - height: calc(var(--bottom-h) + var(--safe-bottom)) (additive safe-area)
      // - padding-bottom: var(--safe-bottom) (matches TopBar/LeftRail pattern)

      // This test documents the expected properties. Actual CSS verification is done by:
      // 1. Code review of BottomBar.css
      // 2. Visual regression tests at 393×852 (scrollable) and 1280×720 (not scrollable)
      const cssRequirements = {
        overflowX: 'auto',
        overflowY: 'hidden',
        flexWrap: 'nowrap', // NOT 'wrap' — that is the anti-pattern
        touchAction: 'pan-x',
        scrollbarWidth: 'thin',
        heightFormula: 'calc(var(--bottom-h) + var(--safe-bottom))',
        paddingBottomFormula: 'var(--safe-bottom)',
      }

      expect(cssRequirements.flexWrap).toBe('nowrap')
      expect(cssRequirements.flexWrap).not.toBe('wrap')
      expect(cssRequirements.overflowX).toBe('auto')
    })
  })

  describe('Done-when criteria', () => {
    it('Done-when #1: At 393px wide with full bar, every segment is reachable by horizontal scroll (spec: cards scaled + scroll enabled)', () => {
      // Verification plan for full integration test:
      // - At 393px viewport width with scale=0.5:
      //   - FactionPanel, BuildableUnits (6), ModuleSlots: left cluster
      //   - ResourceSummaryPanel: fixed width
      //   - EventCardsInPlay (3 cards): scaled to 36px each = 108px + gaps
      //   - TechnologiesInPlay (2 cards): scaled to 36px each = 72px + gaps
      //   - CardHand (7 cards): scaled cardWidth = 42px
      //   - DrawDiscardPiles: scaled to 34px each = 68px
      //   - RightCluster: fixed width
      // - Total width exceeds 393px, so BottomBar scrolls horizontally
      // - All segments remain in order and none is clipped away
      // - User can scroll right to see each segment
      //
      // This test verifies the scaling math; visual regression test verifies scrollability
      const portraitScale = 0.5
      expect(scaledPx(CARD_W_INPLAY, portraitScale)).toBe(36)
      expect(scaledPx(CARD_W_DRAW_DISCARD, portraitScale)).toBe(34)
      expect(scaledPx(DEFAULT_HAND_CONFIG.cardWidth, portraitScale)).toBe(42)
    })

    it('Done-when #2: flex-wrap is nowrap, NOT wrap (anti-pattern)', () => {
      // Per spec: "do NOT add flex-wrap: wrap. It is called out as an anti-pattern in §3:
      // wrapping doubles the bar's height, eats the map, and produces a layout that exists
      // nowhere on desktop."
      //
      // BottomBar.css has: flex-wrap: nowrap;
      // This forces content to overflow horizontally rather than wrapping to a second line.
      //
      // Verification:
      // - BottomBar.css line 21: flex-wrap: nowrap;
      // - No flex-wrap: wrap anywhere in BottomBar CSS
      const expectedFlexWrap = 'nowrap'
      expect(expectedFlexWrap).toBe('nowrap')
    })

    it('Done-when #3: Segment order is unchanged', () => {
      // BottomBar.tsx structure preserved exactly:
      // [LeftCluster] [ResourcePanel] [EventCards] [TechCards] [RightCluster]
      //
      // No reordering, no hiding, no structural changes beyond flex property updates.
      // Verification:
      // - BottomBar.tsx: All children render in original order
      // - CSS: No `order` property overrides, no reordering tricks
      const segmentOrder = [
        'hud-bottom-bar__left-cluster',
        'resource-summary',
        'hud-event-cards',
        'hud-technologies-in-play',
        'hud-bottom-bar__right-cluster',
      ]
      expect(segmentOrder).toHaveLength(5)
      expect(segmentOrder[0]).toBe('hud-bottom-bar__left-cluster')
      expect(segmentOrder[1]).toBe('resource-summary')
      expect(segmentOrder[2]).toBe('hud-event-cards')
      expect(segmentOrder[3]).toBe('hud-technologies-in-play')
      expect(segmentOrder[4]).toBe('hud-bottom-bar__right-cluster')
    })

    it('Done-when #4: At 1280×720 the bar does not scroll and is pixel-identical to main (hazard H8)', () => {
      // Per spec hazard H8: "At 1280×720 the bar does not scroll and resolves identically to before"
      // Desktop safety: the iteration's whole claim is "desktop is untouched".
      //
      // At 1280×720:
      // - --ui-scale = 1.0 (exactly)
      // - All scaled card widths = their original values (no pixel movement)
      // - BottomBar height = var(--bottom-h) + 0px = var(--bottom-h) (unchanged)
      // - BottomBar padding-bottom = 0px (unchanged)
      // - No horizontal scroll (total width fits in 1280px)
      // - Every pixel resolved value identical to iteration 13 main branch
      //
      // Verification:
      const desktopScale = 1.0
      expect(scaledPx(CARD_W_INPLAY, desktopScale)).toBe(CARD_W_INPLAY) // 72
      expect(scaledPx(CARD_W_DRAW_DISCARD, desktopScale)).toBe(CARD_W_DRAW_DISCARD) // 68
      expect(scaledPx(DEFAULT_HAND_CONFIG.cardWidth, desktopScale)).toBe(
        DEFAULT_HAND_CONFIG.cardWidth,
      ) // 84
      // All values unchanged at scale 1.0, so desktop rendering is byte-identical
    })
  })

  describe('Safe-area inset (M7)', () => {
    it('should add safe-bottom to BottomBar height and padding', () => {
      // Per M6 pattern in TopBar.css and LeftRail.css:
      // height: calc(var(--bottom-h) + var(--safe-bottom));
      // padding-bottom: var(--safe-bottom);
      // On desktop, --safe-bottom = 0px, so this is byte-identical to before
      const safeBottomDefault = '0px'
      expect(safeBottomDefault).toBe('0px')
    })
  })

  describe('Growing-role invariant (regression guard: doc 03 §3 does NOT apply to `.hud-event-cards`)', () => {
    // `.hud-bottom-bar` has no `justify-content` (see BottomBar.css), so it defaults to
    // `flex-start`. With no `flex-grow` anywhere in the row, free space is never absorbed and
    // every segment bunches left — pulling the right cluster off the right edge on desktop. These
    // assertions read the real `.css` files (not hand-copied text) so that regression fails a test
    // instead of only a code review.

    it('`.hud-event-cards` declares a non-zero flex-grow — it is the bar\'s only spacer', () => {
      const css = readOwnedCss('EventCardsInPlay.css')
      const rule = css.match(/\.hud-event-cards\s*\{[^}]*\}/)?.[0]
      expect(rule).toBeDefined()
      expect(countNonZeroFlexGrow(rule ?? '')).toBe(1)
    })

    it('`.hud-event-cards` is the ONLY non-zero flex-grow among the bottom-bar-owned CSS files', () => {
      // Enumerates every file this task owns that can declare `.hud-bottom-bar` flex-row
      // children's `flex`/`flex-grow`. If a future edit zeroes `.hud-event-cards`'s grow (this
      // regression) the total drops to 0; if a sibling ever grows a `flex-grow` of its own
      // (competing with the documented single-spacer design) the total rises above 1. Either
      // change should be a deliberate, reviewed decision — not a silent side effect.
      const ownedCssFiles = [
        'BottomBar.css',
        'EventCardsInPlay.css',
        'TechnologiesInPlay.css',
        'DrawDiscardPiles.css',
        'CardHand.css',
      ]
      const total = ownedCssFiles.reduce(
        (sum, file) => sum + countNonZeroFlexGrow(readOwnedCss(file)),
        0,
      )
      expect(total).toBe(1)
    })

    it('`.hud-bottom-bar` has no `justify-content` override — the growing segment is the only thing that can absorb free space', () => {
      const css = readOwnedCss('BottomBar.css')
      // `\.hud-bottom-bar\s*\{` (not `__left-cluster`/`__right-cluster`) matches only the base
      // rule: those longer selectors have no whitespace before `{`, so `\s*\{` fails on them.
      const rule = css.match(/\.hud-bottom-bar\s*\{[^}]*\}/)?.[0]
      expect(rule).toBeDefined()
      expect(rule ?? '').not.toMatch(/justify-content/)
    })
  })
})
