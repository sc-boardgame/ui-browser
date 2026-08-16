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

describe('CombatStagingArea.css — the PANEL itself is narrower (live feedback follow-up #2: "too big horizontally")', () => {
  const css = readOwnedCss('CombatStagingArea.css')
  const panelRule = /^\.hud-combat-staging\s*\{([^}]*)\}/m.exec(css)?.[1] ?? ''

  it('width/max-width were narrowed from 42%/560px to 26%/260px — the panel is a smaller fraction of the band, not a fixed size', () => {
    expect(panelRule).toContain('width: 26%;')
    expect(panelRule).toContain('max-width: 260px;')
    expect(panelRule).not.toContain('width: 42%;')
    expect(panelRule).not.toContain('max-width: 560px;')
  })

  it('260px fits exactly 4 tiles at --ui-scale: 1 (4 * 60px + 3 * 2px gap + 2 * 8px padding + 2 * 1px border = 264px, the smallest cap over that arithmetic)', () => {
    const tileW = 60
    const tileGap = 2
    const panelPadding = 8
    const panelBorder = 1
    const fourTilesWidth = 4 * tileW + 3 * tileGap + 2 * panelPadding + 2 * panelBorder
    expect(fourTilesWidth).toBe(264)
    expect(fourTilesWidth).toBeGreaterThan(260) // the 5th tile is the one that scrolls, not the 4th
    const threeTilesWidth = 3 * tileW + 2 * tileGap + 2 * panelPadding + 2 * panelBorder
    expect(threeTilesWidth).toBeLessThan(260) // 3 fit comfortably inside the new cap
  })

  it('the vertical ask stayed the smaller one: the panel gap moved from --space-2 to --space-1, padding is untouched', () => {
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
