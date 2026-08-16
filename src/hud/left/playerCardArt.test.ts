import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  CONQUEST_POINT_ART,
  CONQUEST_POINT_SOURCE_FILE,
  EVENT_CARD_BACK_ART,
  EVENT_CARD_BACK_SOURCE_FILE,
  ORDER_TOKEN_BACK_RECT,
  RESOURCE_MARKER_RECT,
  WORKER_ICON_RECT,
  orderTokenBackRect,
  spriteAspect,
  spriteStyle,
} from './playerCardArt'
import { ORDER_MARKER_BACK_SOURCE_KIND, ORDER_MARKER_LEADERS, orderMarkerArt } from '../../scene/map/tokens/orderMarkerAssets'
import { RESOURCE_COST_MARKERS_ART } from '../build/buildAssets'

/**
 * [Iteration 16] `playerCardArt.ts` — the card's asset paths and its three measured sprite rects.
 *
 * Three classes of assertion, each guarding a different way this can go wrong:
 *
 *  1. **Lockstep with `scripts/prep-assets.mjs`.** Two new whole files are copied into
 *     `public/assets` by that script. A resolver that points at a path the script does not produce
 *     fails silently at runtime as a broken image, so the public path is checked on disk AND both
 *     halves of the pair are checked to appear in the script's own text — the same lockstep
 *     `buildAssets.test.ts` keeps for its own families.
 *  2. **The sprite arithmetic.** `spriteStyle`'s `background-position` percentages use the CSS
 *     sprite formula, whose denominator is `image - rect`, not `image` — the classic off-by-a-lot.
 *     Pinned against hand-computed values, plus the two degenerate cases (a rect spanning the whole
 *     axis, which would divide by zero).
 *  3. **The rects stay inside their images, and match the art they claim to crop.** A rect is a
 *     measurement of a specific file; if the file is replaced by one of a different size, or the
 *     order-marker code moves to another packed face, this is what notices.
 */
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const PUBLIC_ASSETS = resolve(REPO_ROOT, 'public/assets')

// Only `public/assets` is checked on disk, never the sibling `../assets` source tree — the same
// scope `scripts/assetDimensions.test.ts` and every other asset test in this repo keeps. The SOURCE
// side of each pair is covered by asserting that `scripts/prep-assets.mjs` names exactly the
// constant this module exports, which is the half that can actually drift.

const publicPath = (p: string) => resolve(PUBLIC_ASSETS, p.replace(/^\/assets\//, ''))

describe('whole-file assets — prep-assets lockstep', () => {
  const prep = readFileSync(resolve(REPO_ROOT, 'scripts/prep-assets.mjs'), 'utf8')

  it('the conquest-point token: the public copy exists, and prep-assets copies exactly this source/public pair', () => {
    expect(existsSync(publicPath(CONQUEST_POINT_ART))).toBe(true)
    expect(prep).toContain(CONQUEST_POINT_SOURCE_FILE)
    expect(prep).toContain(CONQUEST_POINT_ART.replace(/^\/assets\//, ''))
  })

  it('the event-deck card back: the public copy exists, and prep-assets copies exactly this source/public pair', () => {
    expect(existsSync(publicPath(EVENT_CARD_BACK_ART))).toBe(true)
    expect(prep).toContain(EVENT_CARD_BACK_SOURCE_FILE)
    expect(prep).toContain(EVENT_CARD_BACK_ART.replace(/^\/assets\//, ''))
  })

  it('the conquest-point art is the EMPTY token, not the numbered or pre-cropped sibling — the card prints its own live count', () => {
    expect(CONQUEST_POINT_ART).toContain('conquestpoint-empty')
    expect(CONQUEST_POINT_ART).not.toContain('conquestpoint-processed')
  })
})

describe('sprite rects — every rect is a real sub-rectangle of a real file', () => {
  const RECTS = [
    ['crystal marker', RESOURCE_MARKER_RECT.crystal],
    ['gas marker', RESOURCE_MARKER_RECT.gas],
    ['worker icon', WORKER_ICON_RECT],
    ['order-token back (default leader)', orderTokenBackRect(undefined)],
  ] as const

  it.each(RECTS)('%s: the source file exists in public/assets', (_label, rect) => {
    expect(existsSync(publicPath(rect.imageUrl))).toBe(true)
  })

  it.each(RECTS)('%s: the rect lies wholly inside the stated image bounds', (_label, rect) => {
    expect(rect.x).toBeGreaterThanOrEqual(0)
    expect(rect.y).toBeGreaterThanOrEqual(0)
    expect(rect.width).toBeGreaterThan(0)
    expect(rect.height).toBeGreaterThan(0)
    expect(rect.x + rect.width).toBeLessThanOrEqual(rect.imageWidth)
    expect(rect.y + rect.height).toBeLessThanOrEqual(rect.imageHeight)
  })

  it('the two resource discs come from the SHARED cost-marker strip the Build overlay already ships — one file, not a new copy', () => {
    expect(RESOURCE_MARKER_RECT.crystal.imageUrl).toBe(RESOURCE_COST_MARKERS_ART)
    expect(RESOURCE_MARKER_RECT.gas.imageUrl).toBe(RESOURCE_COST_MARKERS_ART)
  })

  it('the two discs do not overlap, and both are square to within a pixel — the check that says the strip was split correctly', () => {
    const { crystal, gas } = RESOURCE_MARKER_RECT
    expect(crystal.x + crystal.width).toBeLessThanOrEqual(gas.x)
    expect(Math.abs(crystal.width - crystal.height)).toBeLessThanOrEqual(1)
    expect(Math.abs(gas.width - gas.height)).toBeLessThanOrEqual(1)
  })
})

describe('orderTokenBackRect — the same file and face the 3D order markers use', () => {
  it.each(ORDER_MARKER_LEADERS)("%s's rect points at that leader's OWN order-marker file", (leader) => {
    const rect = orderTokenBackRect(`/assets/heroes/${leader}.png`)
    expect(rect.imageUrl).toBe(orderMarkerArt(leader, ORDER_MARKER_BACK_SOURCE_KIND))
    expect(existsSync(publicPath(rect.imageUrl))).toBe(true)
  })

  it('six leaders, six distinct files — a leader-colored back, never one shared red one (the regression orderMarkerAssets.ts documents)', () => {
    const urls = ORDER_MARKER_LEADERS.map((l) => orderTokenBackRect(`/assets/heroes/${l}.png`).imageUrl)
    expect(new Set(urls).size).toBe(ORDER_MARKER_LEADERS.length)
  })

  it('an absent or unrecognized heroArt degrades to the default leader rather than throwing', () => {
    expect(orderTokenBackRect(undefined).imageUrl).toBe(orderMarkerArt('arcturusmengsk', ORDER_MARKER_BACK_SOURCE_KIND))
    expect(orderTokenBackRect('/assets/heroes/nobody.png').imageUrl).toBe(
      orderMarkerArt('arcturusmengsk', ORDER_MARKER_BACK_SOURCE_KIND),
    )
  })

  it('crops the BOTTOM half of the packed scan — the generic leader-colored back, never the top half\'s order-type ICON (PLAN-BG-030: an order\'s type is secret)', () => {
    expect(ORDER_TOKEN_BACK_RECT.y).toBeGreaterThan(ORDER_TOKEN_BACK_RECT.imageHeight / 2)
  })
})

describe('spriteStyle / spriteAspect — the CSS sprite arithmetic', () => {
  it('scales the image so the rect fills the box, and offsets by the (image − rect) denominator, not by image', () => {
    const style = spriteStyle({ imageUrl: '/x.png', imageWidth: 672, imageHeight: 280, x: 37, y: 18, width: 250, height: 250 })
    expect(style.backgroundImage).toBe('url(/x.png)')
    // 672/250 = 268.8%, 280/250 = 112%
    expect(style.backgroundSize).toBe('268.8% 112%') // rounded — see `pct`'s own comment
    // x: 37/(672−250) = 8.7677…%, y: 18/(280−250) = 60%
    const [px, py] = style.backgroundPosition.split(' ')
    expect(Number.parseFloat(px!)).toBeCloseTo(8.768, 3)
    expect(Number.parseFloat(py!)).toBeCloseTo(60, 6)
    expect(style.backgroundRepeat).toBe('no-repeat')
  })

  it('a rect spanning a whole axis positions at 0% on that axis instead of dividing by zero', () => {
    const style = spriteStyle({ imageUrl: '/x.png', imageWidth: 100, imageHeight: 400, x: 0, y: 100, width: 100, height: 200 })
    expect(style.backgroundPosition).toBe('0% 50%')
    expect(Number.isFinite(Number.parseFloat(style.backgroundPosition))).toBe(true)
  })

  it('the whole image is a 100%/0% no-op — the identity case', () => {
    const style = spriteStyle({ imageUrl: '/x.png', imageWidth: 64, imageHeight: 64, x: 0, y: 0, width: 64, height: 64 })
    expect(style.backgroundSize).toBe('100% 100%')
    expect(style.backgroundPosition).toBe('0% 0%')
  })

  it('spriteAspect is the rect\'s own width/height — what the caller sets as the crop box\'s aspect-ratio', () => {
    expect(spriteAspect({ width: 250, height: 250 })).toBe(1)
    expect(spriteAspect(ORDER_TOKEN_BACK_RECT)).toBeCloseTo(1129 / 963, 10)
  })
})
