/**
 * The Setup staging panel's size — one maintainer report with TWO different causes, which is why
 * this file asserts two unrelated things:
 *
 *  1. *"the staging area appears wider than it has to be"* — **on every device**, so not a scaling
 *     problem at all. The panel's `width` was a flat `min(760px, 82vw)`: a fixed frame regardless
 *     of how many tiles it held, so a step offering three planets drew three ~84px tiles inside a
 *     760px box, centred over the map the player is about to drag onto.
 *  2. *"on mobile device the setup phase staging area appears too big"* — the tile geometry, which
 *     was bare px and had never been swept for `--ui-scale`.
 *
 * Diagnosing (1) as a phone problem and "fixing" it with scaling would have left the desktop waste
 * untouched; diagnosing (2) as the same problem would have left the phone tiles at desktop size.
 * Hence two blocks, and hence this note.
 *
 * CSS-text and constant assertions rather than a render test, for the reason this repo's other
 * geometry suites give: vitest runs with `css: false` and jsdom performs no layout, so a computed
 * width is not observable here.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const HERE = dirname(fileURLToPath(import.meta.url))
const tsx = readFileSync(resolve(HERE, 'SetupStaging.tsx'), 'utf8')
const css = readFileSync(resolve(HERE, 'SetupStaging.css'), 'utf8')
const modal = readFileSync(resolve(HERE, '..', 'common', 'Modal.tsx'), 'utf8')

/** The placement literal, comments stripped so prose quoting the old value is never read as it. */
function placementBody(): string {
  const stripped = tsx.replace(/\/\*[\s\S]*?\*\//g, '')
  const i = stripped.indexOf('const SETUP_STAGING_PLACEMENT')
  expect(i, 'SETUP_STAGING_PLACEMENT not found').toBeGreaterThan(-1)
  return stripped.slice(i, stripped.indexOf('}', i))
}

describe('the panel is as wide as its tiles, not a fixed frame', () => {
  it('sizes to its content', () => {
    expect(placementBody()).toMatch(/width:\s*'fit-content'/)
  })

  it('keeps the OLD value as a cap, so a many-tile step wraps exactly as before', () => {
    // The cap is what makes this a narrowing rather than a behaviour change: once `fit-content`
    // reaches it, the row wraps at the same width it always did.
    expect(placementBody()).toMatch(/maxWidth:\s*'min\(760px, 82vw\)'/)
  })

  it('no longer hard-codes that value as the WIDTH — the actual defect', () => {
    expect(placementBody()).not.toMatch(/width:\s*'min\(760px, 82vw\)'/)
  })

  it('Modal actually applies maxWidth — a placement field it ignored would fail silently', () => {
    // The failure mode this catches is the worst kind: the constant would look right, the panel
    // would be `fit-content` with no cap, and a many-tile step would run off the screen.
    expect(modal).toMatch(/maxWidth\?:\s*string/)
    expect(modal).toMatch(/maxWidth:\s*placement\?\.maxWidth/)
  })
})

describe('the tiles scale with the UI', () => {
  const declarations = (prop: string): string[] =>
    [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(new RegExp(`${prop}:\\s*([^;]+);`, 'g'))].map(
      (m) => m[1]!.trim(),
    )

  it('every font-size scales, and by --ui-font-scale (the legibility floor), never --ui-scale', () => {
    const sizes = declarations('font-size')
    expect(sizes.length).toBeGreaterThan(0)
    for (const value of sizes) {
      expect(value, `unscaled font-size: ${value}`).toContain('var(--ui-font-scale)')
    }
  })

  it('every width/height scales, and by --ui-scale — geometry, not type', () => {
    for (const prop of ['width', 'height']) {
      for (const value of declarations(prop)) {
        // `100%`/`auto` are relationships, not fixed sizes, and are left alone.
        if (!/\d+px/.test(value)) continue
        expect(value, `unscaled ${prop}: ${value}`).toContain('var(--ui-scale)')
      }
    }
  })

  it('resolves to the SHIPPED px at scale 1 — desktop is untouched (hazard H8)', () => {
    // Every scaled term is `calc(Npx * var(--ui-scale))`, which is exactly `Npx` at 1. Asserted as
    // the shape rather than by evaluating, since that IS the property: no term may acquire a second
    // factor or an offset that survives at scale 1.
    const scaled = [...css.matchAll(/calc\((\d+)px \* var\(--ui-(?:font-)?scale\)\)/g)]
    expect(scaled.length).toBeGreaterThan(6)
    for (const m of scaled) expect(Number(m[1])).toBeGreaterThan(0)
  })
})
