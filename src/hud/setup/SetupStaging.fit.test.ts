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

  it('resolves to its authored px at scale 1 — every term is calc(Npx * var(--ui-scale)) (hazard H8)', () => {
    // Every scaled term is `calc(Npx * var(--ui-scale))`, which is exactly `Npx` at 1. Asserted as
    // the shape rather than by evaluating, since that IS the property: no term may acquire a second
    // factor or an offset that survives at scale 1.
    const scaled = [...css.matchAll(/calc\((\d+)px \* var\(--ui-(?:font-)?scale\)\)/g)]
    expect(scaled.length).toBeGreaterThan(6)
    for (const m of scaled) expect(Number(m[1])).toBeGreaterThan(0)
  })
})

/**
 * The PIECE-TILE SIZE block — *"On both mobile and desktop, the setup staging area and the planets
 * & z-axis & base tiles inside of it are too small - make them larger. For starting unit placement
 * everything is fine."*
 *
 * A third block in this file rather than a fourth file, because this is the same question the two
 * above ask (how big is this panel, and does it fit) — just answered per tile KIND. The two halves
 * of the report are two assertions here: the named kinds grew, and the roster kinds did not.
 *
 * Numbers are PARSED out of the stylesheet rather than restated, so a future re-tune moves one
 * value and these keep checking the relationships that actually matter (the art fits its tile; the
 * row fits the panel) instead of failing as stale literals.
 */
describe('planet / base / z-axis tiles are larger — and the roster tiles are untouched', () => {
  const body = (selector: string): string => {
    const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '')
    const i = stripped.indexOf(selector)
    expect(i, `rule not found: ${selector}`).toBeGreaterThan(-1)
    return stripped.slice(i, stripped.indexOf('}', i))
  }

  /** The authored (scale-1) px of `prop` in the rule that starts at `selector`. */
  const px = (selector: string, prop: string): number => {
    const m = body(selector).match(new RegExp(`${prop}:\\s*calc\\((\\d+)px \\* var\\(--ui-scale\\)\\)`))
    expect(m, `no scaled ${prop} in ${selector}`).not.toBeNull()
    return Number(m![1])
  }

  const SHARED_TILE = px('.setup-staging__tile {', 'width')
  const SHARED_CANVAS = px('.setup-staging__tile-canvas {', 'width')
  const PIECE_TILE = px('.setup-staging__tile.setup-staging__tile--planet,', 'width')
  const PIECE_CANVAS = px('.setup-staging__tile--planet .setup-staging__tile-canvas,', 'width')

  it('gives the three named kinds a bigger tile than the shared default', () => {
    expect(PIECE_TILE).toBeGreaterThan(SHARED_TILE)
  })

  it('grows the ART even more than the tile — that is where the report is pointing', () => {
    expect(PIECE_CANVAS).toBeGreaterThan(SHARED_CANVAS)
    // Proportionally more, not merely absolutely more: the tile's padding and label type are
    // unchanged, so the extra width should land on the 3D piece rather than on chrome.
    expect(PIECE_CANVAS / PIECE_TILE).toBeGreaterThan(SHARED_CANVAS / SHARED_TILE)
  })

  it('covers all three named kinds, and ONLY those — unit/transport keep the shared size', () => {
    for (const kind of ['planet', 'base', 'zaxis']) {
      expect(body('.setup-staging__tile.setup-staging__tile--planet,')).toContain(`--${kind}`)
      expect(body('.setup-staging__tile--planet .setup-staging__tile-canvas,')).toContain(`--${kind}`)
    }
    // *"For starting unit placement everything is fine"* — the half of the report that asks for no
    // change at all, which is only checkable as an absence.
    for (const kind of ['unit', 'transport']) {
      expect(css).not.toMatch(new RegExp(`setup-staging__tile--${kind}[^{]*\\{[^}]*width:`))
    }
  })

  it('keeps the square art inside the tile\'s content box', () => {
    // `padding: var(--space-1)` on each side, and `--space-1` is 4px at scale 1 (src/index.css).
    const SPACE_1 = 4
    expect(PIECE_CANVAS).toBeLessThanOrEqual(PIECE_TILE - 2 * SPACE_1)
    // Square, or the flat pieces' top-down framing stretches.
    expect(px('.setup-staging__tile--planet .setup-staging__tile-canvas,', 'height')).toBe(PIECE_CANVAS)
  })

  it('keeps the [PLACEHOLDER] planet square with its real siblings', () => {
    // It has no canvas to derive a height from, so a stale value here would leave it visibly squat.
    expect(px('.setup-staging__tile--placeholder {', 'height')).toBe(PIECE_TILE)
  })

  /**
   * The headroom argument the size was chosen from, made executable. `SetupDecider.drawPlanets`
   * deals each player exactly two planets, and `pendingBaseDecisionForMe` may add the base token,
   * so these kinds peak at three tiles at once. If a future re-tune pushes past the panel's cap,
   * this fails rather than silently introducing a wrapped row on the maintainer's desktop.
   */
  describe('three tiles — the real maximum — still fit the panel, on both devices', () => {
    const PEAK_TILES = 3
    const GAP = 8 // `--space-2`, src/index.css
    const rowWidth = (scale: number) => PEAK_TILES * PIECE_TILE * scale + (PEAK_TILES - 1) * GAP * scale

    it('fits the 760px desktop cap', () => {
      expect(rowWidth(1)).toBeLessThanOrEqual(760)
    })

    it('fits 82vw of a 393px-wide phone at the 0.5 --ui-scale floor', () => {
      // `UI_SCALE_MIN = 0.5` (state/uiScale.ts); a portrait phone sits exactly on that floor.
      expect(rowWidth(0.5)).toBeLessThanOrEqual(0.82 * 393)
    })
  })
})
