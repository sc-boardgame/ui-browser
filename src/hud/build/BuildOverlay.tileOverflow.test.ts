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
    const sharedMin = /minmax\((\d+)px/.exec(ruleBody('.build-modal__unit-grid'))
    const buildingsMin = /minmax\((\d+)px/.exec(ruleBody('.build-modal__unit-grid--buildings'))
    expect(sharedMin).not.toBeNull()
    expect(buildingsMin).not.toBeNull()
    expect(Number(buildingsMin![1])).toBeGreaterThan(Number(sharedMin![1]))
  })

  it('.build-model-tile--building grows the canvas taller than the shared 64px tile canvas', () => {
    const sharedHeight = /height:\s*(\d+)px/.exec(ruleBody('.build-model-tile__canvas'))
    const buildingHeight = /height:\s*(\d+)px/.exec(ruleBody('.build-model-tile--building .build-model-tile__canvas'))
    expect(sharedHeight).not.toBeNull()
    expect(buildingHeight).not.toBeNull()
    expect(Number(buildingHeight![1])).toBeGreaterThan(Number(sharedHeight![1]))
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
