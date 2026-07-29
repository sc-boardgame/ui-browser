import { describe, expect, it } from 'vitest'
import {
  BUILDING_PLACEMENT,
  INVENTORY_PLACEMENT,
  RESOURCE_BUILD_PLACEMENT,
  STAGING_PLACEMENT,
  inventoryLeftEdgePx,
  mapDropBandPx,
  stagingRectPx,
} from './buildLayout'

// Iteration 6, Stream D (docs .../iteration6/06 §2.3): a placement that sets `bottom` but leaves
// `height` unset is a SILENT no-op — `.hud-modal` hard-codes `height: var(--modal-h)` in CSS, so
// without an explicit `height: 'auto'` override the CSS height wins and `bottom` is simply
// ignored. These pin the two fixed-side-panel placements against that trap. [Iteration 6, Stream
// J2] `INVENTORY_PLACEMENT` (renamed from `BUILDING_PLACEMENT`, see below) also now sets `left`,
// which carries the SAME trap on `width` — see its own describe block further down.
describe('buildLayout: bar-aware bottom edge (doc 06 §2.2)', () => {
  it('RESOURCE_BUILD_PLACEMENT anchors its bottom edge to --hud-safe-bottom with height: auto', () => {
    expect(RESOURCE_BUILD_PLACEMENT.bottom).toBe('var(--hud-safe-bottom)')
    expect(RESOURCE_BUILD_PLACEMENT.height).toBe('auto')
  })

  it('INVENTORY_PLACEMENT anchors its bottom edge to --hud-safe-bottom with height: auto', () => {
    expect(INVENTORY_PLACEMENT.bottom).toBe('var(--hud-safe-bottom)')
    expect(INVENTORY_PLACEMENT.height).toBe('auto')
  })

  it('RESOURCE_BUILD_PLACEMENT/INVENTORY_PLACEMENT keep top: 2.5vh unchanged (only the bottom was wrong)', () => {
    expect(RESOURCE_BUILD_PLACEMENT.top).toBe('2.5vh')
    expect(INVENTORY_PLACEMENT.top).toBe('2.5vh')
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
// Iteration 6, Stream J2 (docs .../iteration6/12-inventory-overlay.md §2) — the re-tile.
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe('RESOURCE_BUILD_PLACEMENT: narrower, derived from real two-column content (doc 12 §2.1)', () => {
  it('width is the two Minerals/Gas detail columns + gaps + modal padding/border — not a guessed vw', () => {
    // 234px = 2 * DETAIL_CARD_WIDTH_PX(116) + 2 * MODAL_BORDER_PX(1); 3 * var(--space-2) = one
    // inter-column gap + two modal side paddings. At the shipped --space-2: 8px this is 258px —
    // far narrower than the old flat 27vw (≈518px at 1920).
    expect(RESOURCE_BUILD_PLACEMENT.width).toBe('calc(234px + 3 * var(--space-2))')
  })

  it('left/right are unchanged (1vw / auto) — only the width was a guess', () => {
    expect(RESOURCE_BUILD_PLACEMENT.left).toBe('1vw')
    expect(RESOURCE_BUILD_PLACEMENT.right).toBe('auto')
  })
})

describe('STAGING_PLACEMENT: renamed, shorter, moved left (doc 12 §2.2)', () => {
  // [Iteration 6, Stream D2 (M6) added the negative pin this replaces — deliberately.]
  // D2's own test here (`buildLayout.test.ts`, "STAGING_PLACEMENT is untouched") asserted this
  // placement's height/left were UNCHANGED, on purpose — D2's job was only the bottom edge, and
  // Stream J was explicitly the one told to re-tile Staging later (doc 12 §2.2: "D2 before J2.
  // Get the bottom edge right in the two-constant fix, then re-tile on top of it."). Stream J2
  // (this milestone) is that re-tile, so THIS is the deliberate change D2's negative test was
  // deferring to — pinned here with the same rigour, not merely deleted, so a future accidental
  // drift is still caught, just against the NEW value.
  it('height is now 30vh (was 42vh, unchanged by D2 on purpose) — a deliberate ~29% reduction', () => {
    expect(STAGING_PLACEMENT.height).toBe('30vh')
  })

  it('left now sits flush against Resources instead of the old flat 30vw', () => {
    // 1vw (Resources' own left) + 234px (Resources' fixed content) + 4 * var(--space-2)
    // (Resources' own 3 gaps + one Resources↔Staging panel gap) = calc(1vw + 266px) at
    // --space-2: 8px, replacing the old flat '30vw'.
    expect(STAGING_PLACEMENT.left).toBe('calc(1vw + 234px + 4 * var(--space-2))')
  })

  it('width and top are UNCHANGED — the doc asks only for a shorter height and a leftward move', () => {
    expect(STAGING_PLACEMENT.width).toBe('38vw')
    expect(STAGING_PLACEMENT.top).toBe('2.5vh')
    expect(STAGING_PLACEMENT.right).toBe('auto')
  })
})

describe('INVENTORY_PLACEMENT: wider, taking the remaining width (doc 12 §2.3)', () => {
  it('is the renamed BUILDING_PLACEMENT — a byte-identical alias for the one pre-existing consumer', () => {
    // buildComposition.test.ts (pre-existing, must pass unmodified) still imports the old name.
    expect(BUILDING_PLACEMENT).toBe(INVENTORY_PLACEMENT)
  })

  it("left sits exactly one panel-gap past Staging's own right edge — the calc(...) form, verbatim", () => {
    expect(INVENTORY_PLACEMENT.left).toBe('calc(39vw + 234px + 5 * var(--space-2))')
  })

  it('width is auto — REQUIRED alongside left+right so the browser computes "remaining width" itself', () => {
    expect(INVENTORY_PLACEMENT.width).toBe('auto')
  })

  it("right/top/bottom are unchanged from Stream D's fix — only left/width are the deliberate change", () => {
    expect(INVENTORY_PLACEMENT.right).toBe('1.5vw')
    expect(INVENTORY_PLACEMENT.top).toBe('2.5vh')
    expect(INVENTORY_PLACEMENT.bottom).toBe('var(--hud-safe-bottom)')
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
// The map drop band (doc 12 §2.2's caution: "check the map band before committing the numbers" /
// M19's own row in doc 05: "verify the map drop band survives"). Resolved at real viewport sizes
// rather than asserted "looks fine" — a 16:9 reference (1920×1080) and the same narrow-window
// reference iteration4's own tiling was checked against
// (docs/agents/tasks/iteration4/iter4-streamB-three-panels-narrow.png, ≈1280×800).
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe('the map drop band survives the re-tile, with real numbers (doc 12 §2.2)', () => {
  // Pre-J2 baseline, hand-computed from the values these placements carried on `main` before this
  // milestone (Staging: top 2.5vh, left 30vw, width 38vw, height 42vh — unaffected by D2) — NOT
  // read from buildLayout.ts (which now carries the NEW numbers), so this is a genuine before/
  // after comparison rather than the module comparing itself.
  function oldBandHeightPx(viewportHeightPx: number): number {
    const oldStagingBottomPx = 0.445 * viewportHeightPx // 2.5vh + 42vh
    const barHeightPx = Math.min(Math.max(viewportHeightPx * 0.165, 120), 200) // --bottom-h
    const barTopPx = viewportHeightPx - barHeightPx
    return barTopPx - oldStagingBottomPx
  }

  it("at 16:9 (1920×1080): band width is unchanged (38vw, Staging's own width) and height grew", () => {
    const band = mapDropBandPx(1920, 1080)
    expect(band.right - band.left).toBeCloseTo(729.6, 5) // 38vw of 1920 — Staging's width, untouched
    const newHeight = band.bottom - band.top
    const oldHeight = oldBandHeightPx(1080)
    expect(oldHeight).toBeCloseTo(421.2, 5)
    expect(newHeight).toBeCloseTo(550.8, 5)
    expect(newHeight).toBeGreaterThan(oldHeight) // the band survives — it GROWS, doesn't shrink
    expect((newHeight - oldHeight) / oldHeight).toBeCloseTo(0.3077, 3) // ~+30.8%
  })

  it('at a narrow window (≈1280×800, matching the iteration4 tiling screenshot): band also grows', () => {
    const band = mapDropBandPx(1280, 800)
    expect(band.right - band.left).toBeCloseTo(486.4, 5) // 38vw of 1280, still unchanged
    const newHeight = band.bottom - band.top
    const oldHeight = oldBandHeightPx(800)
    expect(oldHeight).toBeCloseTo(312, 5)
    expect(newHeight).toBeCloseTo(408, 5)
    expect(newHeight).toBeGreaterThan(oldHeight)
  })

  it('the band is non-empty at both reference sizes (a real, usable drop surface, not a sliver)', () => {
    for (const [w, h] of [
      [1920, 1080],
      [1280, 800],
    ] as const) {
      const band = mapDropBandPx(w, h)
      expect(band.right).toBeGreaterThan(band.left)
      expect(band.bottom).toBeGreaterThan(band.top)
    }
  })
})

describe('Inventory never overlaps Staging, by construction, at any viewport width', () => {
  // Widening Inventory risks eating into the band "from the right" (doc 12 §2.2's own caution).
  // Checked structurally, not just at one screenshot size: INVENTORY_PLACEMENT's `left` is built
  // by ADDING one more panel-gap to Staging's own resolved right edge (see buildLayout.ts's
  // `INVENTORY_SPACE2_COUNT`/`INVENTORY_LEFT_BASE_VW`), so the two can never cross — verified here
  // across a wide spread of viewport widths, including well below any realistic play window.
  it.each([1920, 1600, 1366, 1280, 1024, 800])(
    'at %dpx wide, Inventory starts exactly one panel-gap past Staging',
    (w) => {
      const staging = stagingRectPx(w, 900)
      const inventoryLeft = inventoryLeftEdgePx(w)
      expect(inventoryLeft).toBeGreaterThan(staging.right)
      expect(inventoryLeft - staging.right).toBeCloseTo(8, 5) // exactly one var(--space-2) gap
    },
  )
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
// [Iteration 6 test audit] The seam between the two halves of this module.
//
// `STAGING_PLACEMENT` is the CSS the browser actually lays the Staging modal out with;
// `stagingRectPx`/`mapDropBandPx` are a SECOND, independent model of the same rectangle in
// pixels, and the map drop band is derived from the second one. Every test above pins one half
// or the other — the placement against its own strings, the band against hand-computed numbers —
// and nothing joined them. So `STAGING_PLACEMENT.height` could be changed to `'50vh'` and the
// whole file would stay green apart from one string echo, while `mapDropBandPx` went on claiming
// a band that the taller modal now covers: a placement release aimed at the map would land on the
// Staging modal and snap back with no message at all (`isSubmitRelease`'s "released over another
// modal" arm). That is exactly doc 12 §2.2's "verify the map drop band survives" caution, and it
// is the failure mode this iteration's re-tile most invites.
//
// These tests bind the two models together: the vh/vw numbers in the shipped CSS must be the
// numbers `stagingRectPx` resolves. They fail if either half moves without the other.
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe("stagingRectPx resolves STAGING_PLACEMENT's own CSS, not a parallel copy of it", () => {
  /** The numeric part of a `<n>vh`/`<n>vw` placement value. Throws on any other form, so a
   *  placement that switches to `calc(...)` fails loudly here rather than silently skipping. */
  function viewportUnits(value: string, unit: 'vh' | 'vw'): number {
    const m = new RegExp(`^(\\d+(?:\\.\\d+)?)${unit}$`).exec(value)
    if (!m) throw new Error(`expected a plain <n>${unit} value, got: ${value}`)
    return Number(m[1])
  }

  it.each([
    [1920, 1080],
    [1280, 800],
    [1366, 768],
  ])('at %d×%d the resolved rect matches top/height/width from the CSS', (w, h) => {
    const rect = stagingRectPx(w, h)
    expect(rect.top).toBeCloseTo((viewportUnits(STAGING_PLACEMENT.top!, 'vh') / 100) * h, 5)
    expect(rect.bottom - rect.top).toBeCloseTo((viewportUnits(STAGING_PLACEMENT.height!, 'vh') / 100) * h, 5)
    expect(rect.right - rect.left).toBeCloseTo((viewportUnits(STAGING_PLACEMENT.width!, 'vw') / 100) * w, 5)
  })

  // The `left` edge is a `calc(<n>vw + <px>px + <n> * var(--space-2))`, so it is checked by its
  // parts rather than by a single unit parse — same binding, one level down.
  it.each([
    [1920, 1080],
    [1280, 800],
  ])("at %d×%d the resolved left edge matches the CSS calc()'s own three terms", (w, h) => {
    const m = /^calc\((\d+(?:\.\d+)?)vw \+ (\d+)px \+ (\d+) \* var\(--space-2\)\)$/.exec(
      STAGING_PLACEMENT.left!,
    )
    expect(m, `STAGING_PLACEMENT.left changed shape: ${STAGING_PLACEMENT.left}`).not.toBeNull()
    const [vw, px, gaps] = [Number(m![1]), Number(m![2]), Number(m![3])]
    // `--space-2: 8px` (index.css) — the same literal buildLayout.ts mirrors as SPACE_2_PX.
    expect(stagingRectPx(w, h).left).toBeCloseTo((vw / 100) * w + px + gaps * 8, 5)
  })

  // The band's top edge IS the modal's bottom edge, so the same binding protects the band itself.
  it('the map drop band starts exactly where the CSS puts the bottom of the Staging modal', () => {
    const bandTop = mapDropBandPx(1920, 1080).top
    const cssBottomVh =
      viewportUnits(STAGING_PLACEMENT.top!, 'vh') + viewportUnits(STAGING_PLACEMENT.height!, 'vh')
    expect(bandTop).toBeCloseTo((cssBottomVh / 100) * 1080, 5)
  })
})
