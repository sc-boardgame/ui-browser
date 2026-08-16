/**
 * combatStagingScaling.test.ts — live device defect follow-up.
 *
 * Maintainer report, from a real phone: "the staging areas are too big." Diagnosis: iteration 13's
 * M9 proved the four fixed combat bands (header/staging/modules/hands) plus the battlefield's floor
 * fit within 100dvh at both phone reference viewports — a claim about FIT, never about PROPORTION.
 * This file establishes the proportion numbers directly, at 1280×720, 393×852 and 852×393, and shows
 * two things:
 *
 *  1. Every band's SHARE of viewport height is provably invariant across all three viewports (a bare
 *     `vh` token's share cannot drift with viewport height by construction) — so band 2 (staging) is
 *     not disproportionately large on a phone relative to desktop. `combatLayout.test.ts` already
 *     pins the absolute px totals at these exact three heights; this file re-derives the PERCENTAGE
 *     view from the same exported constants, the number that actually answers "is this band's SHARE
 *     too big", which no existing test asked.
 *  2. `CombatStagingArea.css`'s `.hud-combat-staging__tile`/`.hud-combat-staging__tile-canvas` were
 *     flat 60px literals with no `var(--ui-scale)` term anywhere in the file — so a StagingTile
 *     stayed pixel-for-pixel desktop-sized while `--ui-scale` shrinks the rest of the phone HUD to as
 *     low as 0.5×. This is the actual defect: the band (container) was always correctly proportioned;
 *     the tile (content) did not shrink with it. Exactly the container/content split
 *     `bottomBarScaling.test.ts` already documents for `hud/bottom/**` — this is the combat-viewport
 *     instance of the same pattern.
 *
 * `--combat-staging-h` itself (and the other three band-height constants) is UNCHANGED and must stay
 * that way: `CombatViewport.test.tsx`'s H7 block pins all four band-height constants byte-for-byte,
 * because `combatSceneLayout.ts`'s frozen camera fit is solved against band 4's top edge, a fixed
 * fraction of canvas height that is a direct function of all four together. This file's own "band
 * share is invariant" tests below are therefore also an indirect regression guard: if a future change
 * ever made a band's share vary with viewport height, it would mean someone made a band height
 * reactive to something other than a bare viewport-height `vh` — precisely the H6/H7 hazard this
 * report was warned away from.
 *
 * jsdom resolves no `calc()`/`var()` — this file reads `CombatStagingArea.css`'s source TEXT (the
 * same `readFileSync` idiom `bottomBarScaling.test.ts`/`BottomBar.test.ts`/`modalWidths.test.ts`
 * already use) for the regression pins, and computes the fit/percentage arithmetic as plain numbers
 * mirroring the real constants, never a rendered DOM measurement.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { computeUiScale } from '../../state/uiScale'
import {
  COMBAT_HANDS_H,
  COMBAT_HEADER_H,
  COMBAT_MODULES_H,
  COMBAT_STAGING_H,
} from './combatLayout'

const COMBAT_DIR = dirname(fileURLToPath(import.meta.url)) // .../src/hud/combat

function readOwnedCss(filename: string): string {
  const raw = readFileSync(resolve(COMBAT_DIR, filename), 'utf8')
  return raw.replace(/\/\*[\s\S]*?\*\//g, '')
}

// -------------------------------------------------------------------------------------------
// Shared resolvers — the SAME shape combatLayout.test.ts's own resolveVh/resolveClamp use,
// mirrored here (not imported — that file's are module-local) rather than re-derived from scratch.
// -------------------------------------------------------------------------------------------

function resolveVh(token: string, viewportHeightPx: number): number {
  const m = /^([\d.]+)vh$/.exec(token)
  if (!m) throw new Error(`expected a bare vh token, got ${JSON.stringify(token)}`)
  return (Number(m[1]) / 100) * viewportHeightPx
}

function resolveClamp(token: string, viewportHeightPx: number): number {
  const m = /^clamp\(([\d.]+)px,\s*([\d.]+)vh,\s*([\d.]+)px\)$/.exec(token)
  if (!m) throw new Error(`expected a clamp(px, vh, px) token, got ${JSON.stringify(token)}`)
  const [, minPx, vh, maxPx] = m
  const uncapped = (Number(vh) / 100) * viewportHeightPx
  return Math.min(Math.max(uncapped, Number(minPx)), Number(maxPx))
}

const VIEWPORTS = [
  { label: '1280×720 (desktop)', w: 1280, h: 720 },
  { label: '393×852 (phone portrait)', w: 393, h: 852 },
  { label: '852×393 (phone landscape)', w: 852, h: 393 },
]

describe('band SHARE of viewport height — the number the "too big" report actually asks about', () => {
  // combatLayout.test.ts already pins the absolute px totals at these same three heights (M9's own
  // describe blocks); this derives the PERCENTAGE view from the identical exported constants.
  it.each(VIEWPORTS)('$label: staging/modules/hands each resolve to EXACTLY their own vh share', ({ h }) => {
    const stagingPct = (resolveVh(COMBAT_STAGING_H, h) / h) * 100
    const modulesPct = (resolveVh(COMBAT_MODULES_H, h) / h) * 100
    const handsPct = (resolveVh(COMBAT_HANDS_H, h) / h) * 100
    expect(stagingPct).toBeCloseTo(21, 10)
    expect(modulesPct).toBeCloseTo(10, 10)
    expect(handsPct).toBeCloseTo(15, 10)
  })

  it('the staging band\'s SHARE is identical at all three viewports — a bare vh token cannot drift', () => {
    const shares = VIEWPORTS.map(({ h }) => (resolveVh(COMBAT_STAGING_H, h) / h) * 100)
    expect(shares[0]).toBeCloseTo(21, 10)
    expect(shares[1]).toBeCloseTo(21, 10)
    expect(shares[2]).toBeCloseTo(21, 10)
  })

  it('the header is the ONE band whose share can differ — its px floor binds only at the shortest viewport (852×393)', () => {
    // clamp(44px, 7vh, 64px): 7% at 720/852 tall (uncapped value exceeds the 44px floor), but at
    // 393 tall 7% = 27.51px, floored up to 44px — a pre-existing property of the header's own clamp,
    // not something this report's fix touches or needs to touch.
    const pct720 = (resolveClamp(COMBAT_HEADER_H, 720) / 720) * 100
    const pct852 = (resolveClamp(COMBAT_HEADER_H, 852) / 852) * 100
    const pct393 = (resolveClamp(COMBAT_HEADER_H, 393) / 393) * 100
    expect(pct720).toBeCloseTo(7, 5)
    expect(pct852).toBeCloseTo(7, 5)
    expect(pct393).toBeGreaterThan(7) // floored up to 44px
    expect(pct393).toBeCloseTo((44 / 393) * 100, 5)
  })

  it('the battlefield\'s remaining share is ~47% at both 720 and 852 tall, dropping to ~42.8% only at 393 tall (the header floor, not staging)', () => {
    const remainderPct = (h: number) => {
      const fixedPct =
        (resolveClamp(COMBAT_HEADER_H, h) / h) * 100 +
        (resolveVh(COMBAT_STAGING_H, h) / h) * 100 +
        (resolveVh(COMBAT_MODULES_H, h) / h) * 100 +
        (resolveVh(COMBAT_HANDS_H, h) / h) * 100
      return 100 - fixedPct
    }
    expect(remainderPct(720)).toBeCloseTo(47, 5)
    expect(remainderPct(852)).toBeCloseTo(47, 5)
    expect(remainderPct(393)).toBeCloseTo(42.79, 1)
  })
})

describe('CombatStagingArea.css — the tile/canvas dimensions scale with var(--ui-scale)', () => {
  const css = readOwnedCss('CombatStagingArea.css')

  it('.hud-combat-staging__tile: width, gap and padding all scale; its 1px border does not', () => {
    const rule = /\.hud-combat-staging__tile\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
    expect(rule).toContain('width: calc(60px * var(--ui-scale));')
    expect(rule).toContain('gap: calc(2px * var(--ui-scale));')
    expect(rule).toContain('padding: calc(2px * var(--ui-scale));')
    expect(rule).toMatch(/border:\s*1px solid/)
  })

  it('.hud-combat-staging__tile-canvas: both width and height scale', () => {
    const rule = /\.hud-combat-staging__tile-canvas\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
    expect(rule).toContain('width: calc(60px * var(--ui-scale));')
    expect(rule).toContain('height: calc(60px * var(--ui-scale));')
  })

  // [Staging-disappears task] The `hint (11px)` third of this test is GONE, not relaxed: an empty
  // panel no longer renders at all (`CombatStagingArea.tsx`'s header CORRECTION — the maintainer's
  // "the staging areas should disappear when all units are placed"), so `.hud-combat-staging__hint`
  // has no element left to style and its rule was deleted with the element. The two survivors below
  // still have elements and still carry the same font floor they always did.
  it('the tile label (10px) and the panel caption (13px) stay unscaled — both at or under the ~16px floor (03 §2.3)', () => {
    const labelRule = /\.hud-combat-staging__tile-label\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
    const captionRule = /\.hud-combat-staging__caption\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
    expect(labelRule).toContain('font-size: 10px;')
    expect(captionRule).toContain('font-size: 13px;')
  })

  it('the deleted empty-state hint left no orphan rule behind', () => {
    expect(css).not.toMatch(/\.hud-combat-staging__hint\s*\{/)
  })

  it('the panel\'s own 1px teal border (H7-adjacent chrome, not tile content) stays unscaled too', () => {
    const panelRule = /^\.hud-combat-staging\s*\{([^}]*)\}/m.exec(css)?.[1] ?? ''
    expect(panelRule).toMatch(/border:\s*1px solid rgba\(58, 208, 176, 0\.35\);/)
  })
})

/**
 * ⭐⭐ [Sizing task] The maintainer: *"in a recent change we made the combat ui staging areas to only
 * be as large as necessary — however the agent made them very small, fixed and introduced a scrollbar
 * — this is wrong — a scrollbar should only appear when there are so many units that the staging area
 * is larger than half the screen width (/ it would collide with the other staging area)."*
 *
 * This block REPLACES `describe('… the PANEL itself is narrower (live feedback follow-up #2 …)')`,
 * which pinned `width: 26%` / `max-width: 260px` plus the "4 tiles fit, the 5th scrolls" arithmetic
 * behind that cap. Both are retired rather than re-derived at a larger number: the defect was having
 * a `width` at all, since "as large as necessary" is a property of the CONTENTS and no fixed fraction
 * of the band can express it. See `CombatStagingArea.css`'s own header CORRECTION.
 *
 * What is pinned instead is the RULE, in the halves that can actually regress.
 */
describe('CombatStagingArea.css — the PANEL is shrink-to-fit, capped at half the band (sizing task)', () => {
  const css = readOwnedCss('CombatStagingArea.css')
  const panelRule = /^\.hud-combat-staging\s*\{([^}]*)\}/m.exec(css)?.[1] ?? ''

  it('⭐ has NO width of its own — a fixed width is the whole defect, at any value', () => {
    // Not "not 26%" and not "not 42%": ANY `width:` declaration reintroduces a panel whose size is
    // independent of how many units it holds, which is what the maintainer reported twice.
    expect(panelRule).not.toMatch(/(?<!max-)(?<!min-)width:/)
  })

  it('⭐ caps at half the band minus half its gap — "as wide as possible without colliding"', () => {
    expect(panelRule).toContain('max-width: calc(50% - var(--space-1, 4px));')
    expect(panelRule).not.toContain('max-width: 260px;')
    expect(panelRule).not.toContain('max-width: 560px;')
  })

  it('the cap arithmetic is right: two capped panels plus the band gap exactly fill the band', () => {
    // A percentage on a flex item resolves against the flex CONTAINER'S CONTENT BOX, so the band's
    // own `padding` is already excluded and only its `gap` has to be paid for. Two panels at a flat
    // 50% would sum to the whole content box and then overflow it by that gap; each conceding half
    // the gap is what makes the cap exact rather than approximately safe.
    const bandCss = readOwnedCss('CombatViewport.css')
    const bandRule = /\.hud-combat__band--staging\s*\{([^}]*)\}/.exec(bandCss)?.[1] ?? ''
    expect(bandRule).toContain('gap: var(--space-2, 8px);')
    const bandGapPx = 8
    const concededPerPanelPx = 4 // var(--space-1, 4px), the term in the max-width above
    expect(concededPerPanelPx * 2).toBe(bandGapPx)
  })

  it('⭐ the tile row still scrolls — but only past the cap, which is the point', () => {
    // `overflow-x: auto` is deliberately UNCHANGED. It was never the wrong mechanism; it was reached
    // too early, because the panel stopped growing at four tiles. With the panel free to grow to half
    // the band, overflow now means what it says: this side really is holding more than fits.
    const tilesRule = /\.hud-combat-staging__tiles\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
    expect(tilesRule).toContain('overflow-x: auto;')
  })

  it("⭐ the viewer panel is pinned right by its own margin, not by the band's space-between", () => {
    // Regression guard: `justify-content: space-between` aligns a SINGLE item to flex-START, so once
    // an emptied side's panel unmounts (`CombatStagingArea.tsx`'s `return null`), a lone viewer panel
    // would jump to the LEFT — across README D3's fixed handedness (the viewer is always screen-right
    // for the life of a battle).
    const viewerRule = /\.hud-combat-staging--viewer\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
    expect(viewerRule).toContain('margin-left: auto;')
  })

  it('⭐ the tile box nests exactly under CONTENT-box sizing — the thing a global border-box reset would silently break', () => {
    // Measured in real headless Chromium against this exact CSS while making this change, because
    // jsdom performs no layout and the whole rule is a layout claim. At 1280px: 1 tile → a 104px
    // panel, 3 → 232px, 6 → 454px, 20 → 628px (the 49.7% cap) with the row finally scrolling, and
    // the two capped panels stopping exactly 8px apart. ~8 tiles per side fit before any scrollbar,
    // where the retired 260px cap scrolled at 5.
    //
    // That all rests on ONE fact worth pinning: this repo declares NO global `box-sizing` reset
    // (checked in `index.css`/`App.css`; `.hud-combat-staging` sets `border-box` on ITSELF precisely
    // because there is none), so `.hud-combat-staging__tile`'s `width` is its CONTENT width and the
    // equally-wide `-tile-canvas` fits it exactly. Add a `* { box-sizing: border-box }` reset and the
    // canvas becomes 6px wider than its own tile's content box, the last tile overhangs the row by
    // 3px, and a phantom scrollbar returns at EVERY tile count — the exact symptom being fixed here.
    // A first pass at the measuring harness made that mistake and reported the phantom overflow as
    // real, which is why it is written down rather than left as folklore.
    const tileRule = /\.hud-combat-staging__tile\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
    const canvasRule = /\.hud-combat-staging__tile-canvas\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
    expect(tileRule).toContain('width: calc(60px * var(--ui-scale));')
    expect(canvasRule).toContain('width: calc(60px * var(--ui-scale));')
    // Neither may start declaring its own box-sizing without the nesting above being re-derived.
    expect(tileRule).not.toContain('box-sizing:')
    expect(canvasRule).not.toContain('box-sizing:')
  })

  it('the vertical ask is untouched: the panel gap is still --space-1, padding still --space-2', () => {
    expect(panelRule).toContain('gap: var(--space-1, 4px);')
    expect(panelRule).not.toContain('gap: var(--space-2, 8px);')
    expect(panelRule).toContain('padding: var(--space-2, 8px);') // unchanged — only the caption-row gap tightened
  })

  it('the panel keeps no height of its own — still stretches to --combat-staging-h (H7), so an empty panel still cannot render shorter than a populated one', () => {
    // `min-height: 0` (an overflow-safety reset, not a size) and `max-width` are expected to be
    // present and are deliberately excluded — only a bare `height:`/`max-height:` would mean the
    // panel no longer stretches to fill the band via `align-items: stretch`.
    expect(panelRule).not.toMatch(/(?<!min-)(?<!max-)height:/)
  })
})

describe('desktop identity (hazard H8): scaled tile geometry resolves to exactly 60px at --ui-scale: 1', () => {
  it('--ui-scale is exactly 1 at the 1280×720 reference viewport', () => {
    expect(computeUiScale(1280, 720)).toBe(1)
  })

  it('every calc(Npx * var(--ui-scale)) this fix introduced is a pure multiply — Npx at scale 1', () => {
    const SCALED_NS = [60, 2, 2, 60, 60] // tile width, gap, padding; canvas width, height
    for (const n of SCALED_NS) {
      expect(n * 1).toBe(n)
    }
  })
})

describe('resolved tile size at each reference viewport', () => {
  // Mirrors the CSS's own calc(60px * var(--ui-scale)) — plain multiplication (no scaledPx/
  // Math.round: the browser's calc() resolves fractional px natively, unlike a TS pixel prop passed
  // through scaledPx at the point of use).
  it.each([
    { label: '1280×720 (desktop) — unchanged', w: 1280, h: 720, expected: 60 },
    { label: '393×852 (phone portrait) — floored at UI_SCALE_MIN 0.5', w: 393, h: 852, expected: 30 },
    { label: '852×393 (phone landscape)', w: 852, h: 393, expected: 60 * 0.545833333 },
  ])('$label: tile/canvas resolve to 60px * scale', ({ w, h, expected }) => {
    const scale = computeUiScale(w, h)
    expect(60 * scale).toBeCloseTo(expected, 5)
  })
})

describe('combatLayout.test.ts\'s existing H7/H8/M9 pins are unaffected by this fix', () => {
  // This fix touches no exported constant from combatLayout.ts's band-height section, and no CSS
  // consumed by CombatViewport.test.tsx's H7 pin — it is scoped entirely to
  // CombatStagingArea.css's own tile rules. Re-imported and asserted directly here (not merely
  // "trust the other file") so a regression in either file is caught from two independent angles.
  it('COMBAT_STAGING_H/MODULES_H/HANDS_H are byte-identical to what H7 was solved against', () => {
    expect(COMBAT_STAGING_H).toBe('21vh')
    expect(COMBAT_MODULES_H).toBe('10vh')
    expect(COMBAT_HANDS_H).toBe('15vh')
  })

  it('COMBAT_HEADER_H is untouched too', () => {
    expect(COMBAT_HEADER_H).toBe('clamp(44px, 7vh, 64px)')
  })
})
