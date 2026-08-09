/**
 * [fix(hud): unit/module tile overlap] Pins the CSS *mechanism* that guarantees Inventory tiles
 * never overlap — not a magic pixel number, which is exactly what the maintainer's two related
 * reports ("unit tiles are often too large and overlapping" / "module names sometimes long ...
 * overlapping tiles, same issue as with units") need pinned so they cannot silently return.
 *
 * `BuildOverlay.css` isn't processed by vitest's default `environment: 'node'` (no `css: true` in
 * `vite.config.ts`'s `test` block, and this repo has no jsdom render test that asserts on
 * `getComputedStyle` either — jsdom performs no real layout, so `getBoundingClientRect()` on a
 * rendered tile always returns an all-zero rect regardless of the CSS actually shipped, and cannot
 * catch this class of bug at all). So — mirroring `buildLayout.test.ts`'s own precedent of pinning
 * `ModalPlacement` literals as SOURCE FACTS rather than rendering anything — this file reads the
 * real, shipped `BuildOverlay.css` text and asserts the exact chain of CSS properties that, TAKEN
 * TOGETHER, make tile overflow structurally impossible:
 *
 *  1. `.build-purchase-tile` (the `<InPlayCount> + tile + <CostReadout>` wrapper every Inventory
 *     tile is composed inside) must stretch its child to its OWN width — not `center`, which sizes
 *     the child to its own preferred/content width and lets it overflow the wrapper visibly (the
 *     actual bug: a `<ModelTile>`'s R3F `<canvas>` has a ~300px intrinsic min-content width, and a
 *     long module label has no width to `text-overflow: ellipsis` against once its ancestor chain
 *     is only ever "auto"-sized — see `BuildOverlay.css`'s own comment on this rule for the full
 *     chain).
 *  2. `.build-model-tile` must keep `min-width: 0` — the OTHER half: even a stretched parent can't
 *     shrink a flex/grid child below its content's min-content size unless this is set.
 *  3. `.build-modal__unit-grid` must keep a non-zero `gap` between grid tracks — the actual
 *     separation between neighbouring tiles once neither overflows its own track. CSS Grid's `gap`
 *     is a hard guarantee: unlike margins, two grid tracks can never overlap through it, so a
 *     nonzero gap here is sufficient (combined with 1-2 above) for "always a little space between
 *     tiles" at any panel width the re-tile produces (`13-build-modal.md` §13.20) — this file does
 *     not re-derive the re-tile's own width math (`buildLayout.test.ts` already owns that), only
 *     that grid tracks are never asked to sit flush against each other.
 *
 * If a future edit reintroduces `align-items: center` on `.build-purchase-tile`, drops
 * `.build-model-tile`'s `min-width: 0`, or removes the grid gap, this test fails — independent of
 * screenshot pixels, and independent of which specific tile kind (unit/building/module) is used to
 * notice it on screen.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const __dirname = dirname(fileURLToPath(import.meta.url))
const CSS_PATH = resolve(__dirname, 'BuildOverlay.css')
const css = readFileSync(CSS_PATH, 'utf8')

/** The full declaration block for CSS selector `selector` (e.g. `.build-purchase-tile {`) — the
 *  first `{ ... }` run after the selector's own opening brace. Throws (a loud test failure, not a
 *  silent `undefined`) if the selector is missing entirely — a rename this test should catch, not
 *  swallow. */
function ruleBody(selector: string): string {
  const needle = `${selector} {`
  const start = css.indexOf(needle)
  if (start === -1) throw new Error(`BuildOverlay.css: no rule found for ${JSON.stringify(selector)}`)
  const bodyStart = start + needle.length
  const bodyEnd = css.indexOf('}', bodyStart)
  return css.slice(bodyStart, bodyEnd)
}

/**
 * [Iteration 13, M8 continued — docs .../iteration13/03-scaling-and-fit.md §6.2, `ModelTile`/
 * `ImageTile`: "the ~300px intrinsic min-width becomes `calc(300px * var(--ui-scale))`; the grid
 * gets `overflow: auto`."] The bare `/minmax\((\d+)px/` regex this file used to use matches ANY
 * `minmax(<digits>px, …)`, including a `calc(...)` wrapper's own inner literal by accident — it
 * would have kept "passing" even if a future edit silently dropped the `* var(--ui-scale))`
 * suffix, because `(\d+)` stops at the first non-digit and never looks further. This tightened
 * form requires the exact scaled shape the grid tracks now ship (`minmax(calc(Npx *
 * var(--ui-scale)), 1fr)`) — a plain `minmax(150px, 1fr)` (the scaling silently reverted) or a
 * `minmax(calc(150px), 1fr)` (the scale factor silently dropped) both fail to match, not just
 * fail a numeric comparison. */
const SCALED_TRACK_MIN_RE = /minmax\(calc\((\d+)px \* var\(--ui-scale\)\), 1fr\)/

/** The three fixed-px numbers doc 03 §6.2 asks to become `calc(Npx * var(--ui-scale))` — the
 *  shared unit/module track, the wider buildings track, and the technology card track. Pinned as
 *  literals (not just relative comparisons) so an edit that scales the RIGHT shape but the WRONG
 *  number (e.g. `150` silently drifting to `120`) still fails, per the milestone's own standard:
 *  "pin the base px value, not just the presence of scaling." */
const SCALED_TRACKS: ReadonlyArray<readonly [selector: string, basePx: number]> = [
  ['.build-modal__unit-grid', 78],
  ['.build-modal__unit-grid--buildings', 150],
  ['.build-modal__unit-grid--cards', 100],
]

/** Reads `selector`'s real, shipped track-minimum out of `BuildOverlay.css` and resolves it at
 *  `scale` — e.g. `calc(150px * var(--ui-scale))` at `scale: 0.5` returns `75`. Throws (loud
 *  failure) if the rule is missing or not in the exact scaled shape, same discipline as
 *  `ruleBody`. Deliberately reads the FILE each time rather than trusting `SCALED_TRACKS`' own
 *  `basePx` blindly — a test that computed against its own expectation instead of the shipped
 *  text couldn't tell scaling being silently dropped from scaling never having existed. */
function resolveTrackPx(selector: string, scale: number): number {
  const m = SCALED_TRACK_MIN_RE.exec(ruleBody(selector))
  if (!m) throw new Error(`${selector}: no minmax(calc(Npx * var(--ui-scale)), 1fr) track found`)
  return Number(m[1]) * scale
}

/** [live device defect] The height counterpart of `SCALED_TRACK_MIN_RE` — the tile art box's own
 *  `height: calc(Npx * var(--ui-scale))`. Same tightness argument: a bare `(\d+)px` would go on
 *  matching if the `* var(--ui-scale)` were dropped. */
const SCALED_HEIGHT_RE = /height:\s*calc\((\d+)px \* var\(--ui-scale\)\)/

/** The two tile art-box heights doc 03 §6.2's `ModelTile`/`ImageTile` row covers. Pinned as base
 *  literals so a scaled-but-wrong number still fails, matching `SCALED_TRACKS`' own standard. */
const SCALED_TILE_HEIGHTS: ReadonlyArray<readonly [selector: string, basePx: number]> = [
  ['.build-model-tile__canvas', 64],
  ['.build-model-tile--building .build-model-tile__canvas', 92],
]

/** Reads a rule's real, shipped scaled height base out of `BuildOverlay.css`. Throws loudly (not
 *  `undefined`) if the rule is missing or not in the scaled shape — same discipline as
 *  `resolveTrackPx`. */
function scaledHeightBasePx(selector: string): number {
  const m = SCALED_HEIGHT_RE.exec(ruleBody(selector))
  if (!m) throw new Error(`${selector}: no height: calc(Npx * var(--ui-scale)) found`)
  return Number(m[1])
}

describe('BuildOverlay.css — the Inventory tile grid tracks scale with --ui-scale (Iteration 13, M8 / doc 03 §6.2)', () => {
  it.each(SCALED_TRACKS)('%s keeps a calc(%dpx * var(--ui-scale)) track floor, not a bare px one', (selector, basePx) => {
    const body = ruleBody(selector)
    const m = SCALED_TRACK_MIN_RE.exec(body)
    expect(m, `${selector}: expected minmax(calc(${basePx}px * var(--ui-scale)), 1fr); got: ${body.trim()}`).not.toBeNull()
    expect(Number(m![1])).toBe(basePx)
  })

  // [hazard H8 — "desktop is untouched" is the whole iteration's safety argument] At
  // `--ui-scale: 1` — every desktop viewport ≥1280×720 — the track shipped in `BuildOverlay.css`
  // must resolve to exactly its pre-M8 px value. Computed from the REAL rule text via
  // `resolveTrackPx`, not asserted as `N * 1 === N` in the abstract, so this fails the same way a
  // dropped/renamed rule fails the pin test above, not vacuously.
  it.each(SCALED_TRACKS)('%s resolves to exactly %dpx at --ui-scale: 1 (hazard H8, desktop unchanged)', (selector, basePx) => {
    expect(resolveTrackPx(selector, 1)).toBe(basePx)
  })

  // The measured consequence this milestone exists to fix (task background, and
  // `BuildOverlay.overflow.test.ts`'s own header): at 393×852 the live `--ui-scale` is 0.5, and
  // the Inventory panel's own content box there is ≈85.8px (`buildLayout.ts`'s
  // `buildPanelEdgesPx(393, 0.5).inventory` resolved width, minus `.hud-modal`'s two 1px borders
  // and two `--space-2` paddings). Before this milestone the buildings (150px) and cards (100px)
  // tracks both exceeded that box unscaled — the "must be swiped" defect this task exists to fix.
  // Scaled by 0.5 here, straight from the shipped rule text, all three now fit under it.
  it.each(SCALED_TRACKS)('%s scaled to --ui-scale: 0.5 is <= the ~85.8px Inventory content box at 393x852', (selector) => {
    const INVENTORY_CONTENT_BOX_393_PX = 85.8
    expect(resolveTrackPx(selector, 0.5)).toBeLessThanOrEqual(INVENTORY_CONTENT_BOX_393_PX)
  })
})

describe('BuildOverlay.css — the Inventory tile grid never overlaps (fix(hud): unit/module tile overlap)', () => {
  it('.build-purchase-tile stretches its child to the grid track width, not center-shrinks to content', () => {
    const body = ruleBody('.build-purchase-tile')
    expect(body).toMatch(/align-items:\s*stretch/)
    expect(body).not.toMatch(/align-items:\s*center/)
  })

  it('.build-model-tile keeps min-width: 0 — the other half of the overflow fix', () => {
    const body = ruleBody('.build-model-tile')
    expect(body).toMatch(/min-width:\s*0/)
  })

  it('.build-modal__unit-grid separates every column with a real, non-zero gap', () => {
    const body = ruleBody('.build-modal__unit-grid')
    expect(body).toMatch(/gap:\s*var\(--space-2\)/)
  })

  it('.build-modal__flat (the Worker/Transport row) also separates its two columns with a real gap', () => {
    const body = ruleBody('.build-modal__flat')
    expect(body).toMatch(/gap:\s*var\(--space-2\)/)
  })

  it('the label still clips a long name instead of growing the tile — ellipsis, not wrap-and-grow', () => {
    const body = ruleBody('.build-model-tile__label')
    expect(body).toMatch(/white-space:\s*nowrap/)
    expect(body).toMatch(/overflow:\s*hidden/)
    expect(body).toMatch(/text-overflow:\s*ellipsis/)
    expect(body).toMatch(/max-width:\s*100%/)
  })
})

describe('BuildOverlay.css — building tiles are deliberately larger, without touching the shared grid', () => {
  it('.build-modal__unit-grid--buildings widens columns beyond the shared .build-modal__unit-grid minimum', () => {
    const sharedMin = SCALED_TRACK_MIN_RE.exec(ruleBody('.build-modal__unit-grid'))
    const buildingsMin = SCALED_TRACK_MIN_RE.exec(ruleBody('.build-modal__unit-grid--buildings'))
    expect(sharedMin).not.toBeNull()
    expect(buildingsMin).not.toBeNull()
    expect(Number(buildingsMin![1])).toBeGreaterThan(Number(sharedMin![1]))
  })

  // [live device defect — "all tiles ... appear very stretched vertically and thin horizontally"]
  // The regex was `/height:\s*(\d+)px/`, which pinned a BARE px height and therefore had to change
  // when the heights became `calc(Npx * var(--ui-scale))`. It is tightened rather than loosened, in
  // exactly the way `SCALED_TRACK_MIN_RE` above already was and for the same stated reason: a bare
  // `(\d+)px` would keep matching the literal INSIDE a `calc(...)` even if the `* var(--ui-scale)`
  // were silently dropped, so it could not tell "scaled" from "reverted". `SCALED_HEIGHT_RE`
  // requires the whole scaled shape.
  it('.build-model-tile--building grows the canvas taller than the shared tile canvas', () => {
    expect(scaledHeightBasePx('.build-model-tile--building .build-model-tile__canvas')).toBeGreaterThan(
      scaledHeightBasePx('.build-model-tile__canvas'),
    )
  })

  it.each(SCALED_TILE_HEIGHTS)('%s keeps a calc(%dpx * var(--ui-scale)) height, not a bare px one', (selector, basePx) => {
    expect(scaledHeightBasePx(selector)).toBe(basePx)
  })

  it.each(SCALED_TILE_HEIGHTS)('%s resolves to exactly %dpx at --ui-scale: 1 (hazard H8)', (selector, basePx) => {
    expect(scaledHeightBasePx(selector) * 1).toBe(basePx)
  })

  it('the technology placeholder keeps the card aspect as a RATIO, not a second px literal', () => {
    // The one box here whose shape is intrinsic and whose width is definite, so `aspect-ratio` is
    // the right tool (see the rule's own comment). Pinned as the exact shipped pair so the scaled
    // width and the ratio cannot drift apart, and so `92 × 129` at `--ui-scale: 1` survives (H8).
    const body = ruleBody('.build-technology-tile__no-card')
    expect(body).toMatch(/width:\s*calc\(92px \* var\(--ui-scale\)\)/)
    expect(body).toMatch(/aspect-ratio:\s*92 \/ 129/)
    // A leftover `height: 129px` beside the ratio would silently win and reinstate the drift.
    expect(body).not.toMatch(/height:\s*\d+px/)
  })
})

describe('BuildOverlay.css — the "requires X" hint is hover-only, not permanent in-flow text (fix(hud))', () => {
  it('.build-model-tile__hint is taken out of normal flow and hidden by default', () => {
    const body = ruleBody('.build-model-tile__hint')
    expect(body).toMatch(/position:\s*absolute/)
    expect(body).toMatch(/opacity:\s*0/)
  })

  it('the hint becomes visible only under :hover on the locked tile', () => {
    const body = ruleBody('.build-model-tile--locked:hover .build-model-tile__hint')
    expect(body).toMatch(/opacity:\s*1/)
  })

  it('.build-model-tile establishes the positioning context the hint tooltip anchors to', () => {
    const body = ruleBody('.build-model-tile')
    expect(body).toMatch(/position:\s*relative/)
  })
})
