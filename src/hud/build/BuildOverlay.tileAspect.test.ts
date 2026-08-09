/**
 * [live device defect, reported from a real phone] *"All tiles (units, buildings, bases, event
 * cards) in the inventory ui appear very stretched vertically and thin horizontally."*
 *
 * ## The established cause
 *
 * Iteration 13's M8 scaled the Inventory grids' TRACK MINIMUMS — `.build-modal__unit-grid`,
 * `--buildings` and `--cards` all became `minmax(calc(Npx * var(--ui-scale)), 1fr)` — and left the
 * tile art box's HEIGHT as a bare `64px`/`92px`. A tile's width therefore halved with the UI while
 * its height did not, and the authored box aspect inverted:
 *
 * | tile        | authored box | @ --ui-scale 1 | @ 0.5 (shipped) |
 * |-------------|--------------|----------------|-----------------|
 * | unit/module | 78 × 64      | 1.22 (wide)    | 39 × 64 = 0.61  |
 * | building    | 150 × 92     | 1.63 (wide)    | 75 × 92 = 0.82  |
 * | technology  | 92 × 142     | 0.65 (a card)  | 50 × 142 = 0.35 |
 *
 * The last row is the worst and is a different mechanism worth naming: the technology tile's width
 * came from a TypeScript number (`TechnologyTile.tsx`'s `<Card width={92}>`) that did not scale at
 * all, so the card did not merely mis-shape — it overhung its own 50px grid track by 84%.
 *
 * ## What this file asserts, and what it cannot
 *
 * It asserts that the AUTHORED aspect of every Inventory tile art box is **invariant under
 * `--ui-scale`**, by reading the real, shipped `BuildOverlay.css` text and the real
 * `TechnologyTile.tsx` source. That is the precise property the report is about and the precise
 * property the shipped CSS lacked, and it is checkable without a browser.
 *
 * It does **not** assert the rendered aspect of a tile on screen. The rendered width is a
 * `minmax(_, 1fr)` track's stretch, which depends on how many columns CSS Grid's `auto-fill`
 * packs into the panel — real layout, which vitest's `node` environment cannot do and jsdom does
 * not implement (see `BuildOverlay.tileOverflow.test.ts`'s header for the full argument about why
 * every CSS claim in this directory is pinned as source text). A tile in a panel too narrow for two
 * columns still renders wider than its authored minimum; that is `1fr` working as intended, and it
 * is not what "stretched vertically" was describing.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { CARD_ASPECT } from '../common/cardGeometry'
import { computeUiScale, scaledPx } from '../../state/uiScale'

const __dirname = dirname(fileURLToPath(import.meta.url))
const css = readFileSync(resolve(__dirname, 'BuildOverlay.css'), 'utf8')
const technologyTileSource = readFileSync(resolve(__dirname, 'TechnologyTile.tsx'), 'utf8')

function ruleBody(selector: string): string {
  const needle = `${selector} {`
  const start = css.indexOf(needle)
  if (start === -1) throw new Error(`BuildOverlay.css: no rule found for ${JSON.stringify(selector)}`)
  const bodyStart = start + needle.length
  return css.slice(bodyStart, css.indexOf('}', bodyStart))
}

/** The `N` in `<property>: calc(Npx * var(--ui-scale))` — throws loudly if the declaration is
 *  missing or has lost its scale factor, so a silent revert fails here rather than passing. */
function scaledPxDeclaration(selector: string, property: string): number {
  const re = new RegExp(`${property}:\\s*calc\\((\\d+)px \\* var\\(--ui-scale\\)\\)`)
  const m = re.exec(ruleBody(selector))
  if (!m) throw new Error(`${selector}: no ${property}: calc(Npx * var(--ui-scale))`)
  return Number(m[1])
}

/** The `N` in `minmax(calc(Npx * var(--ui-scale)), 1fr)` — the grid track's authored minimum. */
function scaledTrackMinPx(selector: string): number {
  const m = /minmax\(calc\((\d+)px \* var\(--ui-scale\)\), 1fr\)/.exec(ruleBody(selector))
  if (!m) throw new Error(`${selector}: no minmax(calc(Npx * var(--ui-scale)), 1fr) track`)
  return Number(m[1])
}

/** Every viewport the report could have come from, plus the two desktop anchors H8 protects. */
const SCALES: [number, number, string][] = [
  [393, 852, 'phone portrait'],
  [852, 393, 'phone landscape'],
  [820, 1180, 'tablet portrait'],
  [1280, 720, 'desktop minimum'],
  [1920, 1080, 'desktop typical'],
]

/** The three marker-tile families, as `(name, track-selector, height-selector)`. Each pairs the
 *  grid track that sets a tile's authored WIDTH with the rule that sets its art box HEIGHT. */
const MARKER_TILES: ReadonlyArray<readonly [string, string, string]> = [
  ['unit / module / base', '.build-modal__unit-grid', '.build-model-tile__canvas'],
  ['building', '.build-modal__unit-grid--buildings', '.build-model-tile--building .build-model-tile__canvas'],
]

describe('Inventory tile art boxes keep their shape at every --ui-scale (live device defect)', () => {
  it.each(MARKER_TILES)('%s: the authored aspect is identical at every reference viewport', (_name, track, box) => {
    const baseAspect = scaledTrackMinPx(track) / scaledPxDeclaration(box, 'height')
    for (const [w, h, label] of SCALES) {
      const s = computeUiScale(w, h)
      const aspect = (scaledTrackMinPx(track) * s) / (scaledPxDeclaration(box, 'height') * s)
      expect(aspect, `${label} ${w}x${h}`).toBeCloseTo(baseAspect, 9)
    }
  })

  it.each(MARKER_TILES)('%s: and that aspect is WIDER than tall, as authored', (_name, track, box) => {
    expect(scaledTrackMinPx(track) / scaledPxDeclaration(box, 'height')).toBeGreaterThan(1)
  })

  // The regression, stated as the number the shipped CSS produced. Before this fix the height was a
  // bare literal, so the aspect at `--ui-scale: 0.5` was HALF the authored one — a tile taller than
  // it is wide, which is the maintainer's "stretched vertically and thin horizontally" exactly.
  it.each(MARKER_TILES)('%s: the pre-fix aspect at --ui-scale 0.5 really was inverted', (_name, track, box) => {
    const authored = scaledTrackMinPx(track) / scaledPxDeclaration(box, 'height')
    const shipped = (scaledTrackMinPx(track) * 0.5) / scaledPxDeclaration(box, 'height') // height unscaled
    expect(shipped).toBeCloseTo(authored / 2, 9)
    expect(shipped).toBeLessThan(1) // taller than wide — the reported symptom
  })

  it('unit 78×64 and building 150×92 still resolve to exactly those px at --ui-scale: 1 (H8)', () => {
    expect(scaledTrackMinPx('.build-modal__unit-grid') * 1).toBe(78)
    expect(scaledPxDeclaration('.build-model-tile__canvas', 'height') * 1).toBe(64)
    expect(scaledTrackMinPx('.build-modal__unit-grid--buildings') * 1).toBe(150)
    expect(scaledPxDeclaration('.build-model-tile--building .build-model-tile__canvas', 'height') * 1).toBe(92)
  })
})

describe('the technology / event-card tile — a card, so its aspect is the CARD aspect', () => {
  /** `TechnologyTile.tsx`'s `<Card width>` — read out of the source, not re-declared here, so a
   *  future edit that unscales it fails this file rather than sailing past it. */
  function technologyCardWidthAt(scale: number): number {
    expect(technologyTileSource, 'TechnologyTile must scale its <Card width> at the point of use').toMatch(
      /width=\{scaledPx\(TECHNOLOGY_CARD_WIDTH, uiScale\)\}/,
    )
    const m = /const TECHNOLOGY_CARD_WIDTH = (\d+)/.exec(technologyTileSource)
    if (!m) throw new Error('TechnologyTile.tsx: TECHNOLOGY_CARD_WIDTH not found')
    return scaledPx(Number(m[1]), scale)
  }

  it('renders 92px wide on desktop, exactly as it shipped (H8)', () => {
    for (const [w, h] of SCALES.filter(([, , label]) => label.startsWith('desktop'))) {
      expect(technologyCardWidthAt(computeUiScale(w, h))).toBe(92)
    }
  })

  it('shrinks with the UI instead of overhanging its own grid track', () => {
    // The `--cards` track at 393×852 is 50px; the card used to be a hard 92px inside it (+84%).
    const scale = computeUiScale(393, 852)
    const trackPx = scaledTrackMinPx('.build-modal__unit-grid--cards') * scale
    expect(trackPx).toBeCloseTo(50, 9)
    expect(technologyCardWidthAt(scale)).toBe(46)
    expect(technologyCardWidthAt(scale)).toBeLessThanOrEqual(trackPx)
    // …and it used to not:
    expect(92).toBeGreaterThan(trackPx)
  })

  it('keeps the printed card aspect at every scale — height derives from CARD_ASPECT', () => {
    // `<Card>` computes `height = Math.round(width * CARD_ASPECT)`, so scaling the width alone is
    // what keeps the shape. Asserted against the shared constant so a change there is felt here.
    for (const [w, h, label] of SCALES) {
      const width = technologyCardWidthAt(computeUiScale(w, h))
      const height = Math.round(width * CARD_ASPECT)
      expect(width / height, `${label}`).toBeCloseTo(1 / CARD_ASPECT, 1)
    }
  })

  it('the no-card PLACEHOLDER holds the same shape, via aspect-ratio rather than a px pair', () => {
    const body = ruleBody('.build-technology-tile__no-card')
    expect(body).toMatch(/width:\s*calc\(92px \* var\(--ui-scale\)\)/)
    const ratio = /aspect-ratio:\s*(\d+) \/ (\d+)/.exec(body)
    expect(ratio, 'the placeholder must state its shape as a ratio').not.toBeNull()
    const [wNum, hNum] = [Number(ratio![1]), Number(ratio![2])]
    // The SHIPPED pair, preserved exactly — at `--ui-scale: 1` this box is still 92×129px (H8).
    expect([wNum, hNum]).toEqual([92, 129])

    // ⚠️ Recorded, not fixed. `129 / 92 = 1.402`, but `CARD_ASPECT` is `2089 / 1354 = 1.543`: the
    // shipped placeholder is ~9% SHORTER than a real card of the same width (142px would be the
    // matching height), despite its CSS comment claiming it is "the standard card aspect". That is
    // a pre-existing discrepancy, unrelated to the scale defect this file is about, and correcting
    // it would change the box's height on DESKTOP, which hazard H8 forbids. It is asserted here so
    // the claim and the number can never quietly disagree again — a future maintainer who wants the
    // true aspect changes this expectation deliberately, with the desktop change stated.
    expect(hNum / wNum).toBeCloseTo(1.402, 3)
    expect(hNum / wNum).not.toBeCloseTo(CARD_ASPECT, 2)
    expect(Math.round(wNum * CARD_ASPECT)).toBe(142)
  })
})

describe('the Worker / Transport flat tiles — the "WAY too big" half of the same defect', () => {
  /**
   * These two live in `.build-modal__flat`, a fixed `1fr 1fr` grid, so each is HALF the Inventory
   * panel's content box — far wider than a unit track at any viewport. Their content is an
   * `<img object-fit: contain>` of a ~1:1 icon (250×256 worker, 256×213 transport), so in a box
   * that wide the fit is HEIGHT-bound: the icon renders at exactly the art box's height, whatever
   * the panel does. With a bare `64px` that was 64 CSS px on a 393px-wide phone and 64 CSS px on a
   * 1920px desktop — identical absolute size in a UI scaled to 0.5, i.e. ~2× oversized relative to
   * everything around it, and wider than a whole neighbouring unit tile (45.6px at 852×393).
   */
  const WORKER_ART = { w: 250, h: 256 }

  function iconHeightPx(scale: number): number {
    return scaledPxDeclaration('.build-model-tile__canvas', 'height') * scale
  }

  it('the icon now shrinks with the UI — 64px at scale 1, 32px at 0.5, 34.93px at 0.5458', () => {
    expect(iconHeightPx(1)).toBe(64)
    expect(iconHeightPx(computeUiScale(393, 852))).toBeCloseTo(32, 9)
    expect(iconHeightPx(computeUiScale(852, 393))).toBeCloseTo(34.933, 3)
  })

  it('at 852×393 it is no longer wider than an entire neighbouring unit tile', () => {
    // The unit tile's authored width at that scale; the icon's rendered width is height × aspect.
    const scale = computeUiScale(852, 393)
    const unitTrackPx = scaledTrackMinPx('.build-modal__unit-grid') * scale
    const iconWidthPx = iconHeightPx(scale) * (WORKER_ART.w / WORKER_ART.h)
    expect(iconWidthPx).toBeLessThan(unitTrackPx)
    // Before the fix the icon was height-bound at a flat 64px, i.e. 62.5px wide against a 42.6px
    // authored unit track — the reported "WAY too big".
    expect(64 * (WORKER_ART.w / WORKER_ART.h)).toBeGreaterThan(unitTrackPx)
  })

  it('the tile BOX now takes the unit grid\'s own track, not half the panel', () => {
    // > **CORRECTION — overturned by a second report on the same two tiles.** This row used to
    // > assert the opposite: *".build-modal__flat is still a two-column 1fr grid — the tile BOX
    // > geometry is untouched"*, reasoning that widening these columns "would move DESKTOP
    // > (230.8px → ~87px per tile at 1280×720), which hazard H8 forbids and **which no report asked
    // > for**." The maintainer then reported, from a device, *"worker and transport tiles STILL
    // > appear way too large on mobile"* — so a report did ask for it, and the earlier scope call
    // > was simply wrong about where the defect was: the ART was fixed (the rows above still pin
    // > that, unchanged) while the BOX kept each tile at half the Inventory panel, several times
    // > the width of the unit tiles right below them.
    // >
    // > Desktop moves as that comment predicted, deliberately and on the record — see the rule's
    // > own note in BuildOverlay.css and the commit message.
    const flat = ruleBody('.build-modal__flat')
    expect(flat).not.toMatch(/grid-template-columns:\s*1fr 1fr/)
    // Referenced, not restated: the two grids must resolve identically or the tiles drift apart
    // again at some viewport nobody tested.
    expect(scaledTrackMinPx('.build-modal__flat')).toBe(scaledTrackMinPx('.build-modal__unit-grid'))
  })

  it('a worker tile is therefore exactly a unit tile\'s size at every scale', () => {
    // The property the report was actually about — relative size — asserted as a relation rather
    // than as two numbers somebody has to keep in agreement by hand.
    for (const [w, h] of [
      [1920, 1080],
      [1280, 720],
      [393, 852],
      [852, 393],
    ] as const) {
      const scale = computeUiScale(w, h)
      expect(scaledTrackMinPx('.build-modal__flat') * scale).toBeCloseTo(
        scaledTrackMinPx('.build-modal__unit-grid') * scale,
        9,
      )
    }
  })
})
