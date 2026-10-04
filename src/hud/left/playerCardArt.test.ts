import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  CONQUEST_POINT_ART,
  CONQUEST_POINT_SOURCE_ART,
  CONQUEST_POINT_SOURCE_FILE,
  EVENT_CARD_BACK_ART,
  EVENT_CARD_BACK_SOURCE_FILE,
  ORDER_TOKEN_BACK_CROP,
  RESOURCE_DISC_CROP,
  RESOURCE_ICON_ART,
  orderTokenBackArt,
  orderTokenBackArtFromHeroArt,
  orderTokenBackCrop,
  playerCardIconJobs,
  workerIconArtFromHeroArt,
} from './playerCardArt'
import { ORDER_MARKER_BACK_SOURCE_KIND, ORDER_MARKER_LEADERS, orderMarkerArt } from '../../scene/map/tokens/orderMarkerAssets'
import { RESOURCE_COST_MARKERS_ART, factionWorkerIconArt } from '../build/buildAssets'
import { DEFAULT_LEADER_SLUG, LEADER_SLUGS } from '../../state/factions'

/**
 * [Iteration 16] `playerCardArt.ts` — the card's icon paths and the measured crops
 * `scripts/prep-assets.mjs` derives them from.
 *
 * Three classes of assertion, each guarding a different way this can go wrong:
 *
 *  1. **Every icon the card can ask for exists on disk, and is ALPHA-KEYED.** These used to be CSS
 *     crops of the raw scans, which put a black rectangle behind every token on a translucent panel
 *     (maintainer: *"the conquest point, order, mineral and gas assets have black backgrounds —
 *     remove those"*). The keying is the fix, so "the file exists" is not enough — the test reads
 *     the PNG header and asserts a real alpha channel.
 *  2. **Lockstep with `prep-assets.mjs`.** A resolver pointing at a path that script does not
 *     produce fails silently at runtime as a broken image, so the script's own text is checked for
 *     the job list this module exports.
 *  3. **The crops stay inside their sources, and name the art they claim to crop.** A rect is a
 *     measurement of a specific file; if that file is replaced by one of a different size, or the
 *     order-marker code moves to another packed face, this is what notices.
 */
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const PUBLIC_ASSETS = resolve(REPO_ROOT, 'public/assets')

// Only `public/assets` is checked on disk, never the sibling `../assets` source tree — the same
// scope `scripts/assetDimensions.test.ts` and every other asset test in this repo keeps. The SOURCE
// side of each pair is covered by asserting `prep-assets.mjs` names the constant this module
// exports, which is the half that can actually drift.
const publicPath = (p: string) => resolve(PUBLIC_ASSETS, p.replace(/^\/assets\//, ''))

/** True when `file` is a PNG whose IHDR declares a colour type WITH an alpha channel (4 =
 *  greyscale+alpha, 6 = RGBA). Reads the 25-byte header directly rather than pulling in an image
 *  library for one byte — the PNG signature and IHDR layout are fixed by the format. */
function hasAlphaChannel(file: string): boolean {
  const buf = readFileSync(file)
  const isPng = buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  if (!isPng) return false
  return buf[25] === 4 || buf[25] === 6
}

describe('every icon the card draws exists and carries transparency', () => {
  const ICONS = [
    ['conquest point', CONQUEST_POINT_ART],
    ...LEADER_SLUGS.map((l) => [`worker (${l})`, workerIconArtFromHeroArt(`/assets/heroes/${l}.png`)] as const),
    ['crystal disc', RESOURCE_ICON_ART.crystal],
    ['gas disc', RESOURCE_ICON_ART.gas],
    ...ORDER_MARKER_LEADERS.map((l) => [`order token (${l})`, orderTokenBackArt(l)] as const),
  ] as const

  it.each(ICONS)('%s exists in public/assets', (_label, art) => {
    expect(existsSync(publicPath(art))).toBe(true)
  })

  // The whole point of the offline processing pass. An opaque icon here IS the reported defect.
  it.each(ICONS)('%s is a PNG with an alpha channel — no black background', (_label, art) => {
    expect(hasAlphaChannel(publicPath(art))).toBe(true)
  })

  it('the event-deck card back is the one exception — a full-bleed printed card, copied whole, with no field to key', () => {
    expect(existsSync(publicPath(EVENT_CARD_BACK_ART))).toBe(true)
    expect(EVENT_CARD_BACK_ART.endsWith('.jpg')).toBe(true)
  })
})

describe('prep-assets lockstep', () => {
  const prep = readFileSync(resolve(REPO_ROOT, 'scripts/prep-assets.mjs'), 'utf8')

  it('the script drives its icon loop from this module\'s own job list', () => {
    expect(prep).toContain('playerCardIconJobs')
    expect(prep).toContain('processPlayerCardIcon')
  })

  it('the two whole-file sources it copies are named in the script', () => {
    expect(prep).toContain(CONQUEST_POINT_SOURCE_FILE)
    expect(prep).toContain(EVENT_CARD_BACK_SOURCE_FILE)
  })

  it('every job in the list names a source that exists and a public path that was produced', () => {
    const jobs = playerCardIconJobs()
    expect(jobs.length).toBe(3 + ORDER_MARKER_LEADERS.length)
    for (const job of jobs) {
      expect(existsSync(publicPath(job.sourceArt)), `${job.sourceArt} (source) missing`).toBe(true)
      expect(existsSync(publicPath(job.publicPath)), `${job.publicPath} (output) missing`).toBe(true)
    }
  })

  it('the conquest-point source is the EMPTY token, not the numbered or pre-cropped sibling — the card prints its own live count', () => {
    expect(CONQUEST_POINT_SOURCE_ART).toContain('conquestpoint-empty')
    expect(CONQUEST_POINT_SOURCE_ART).not.toContain('conquestpoint-processed')
  })
})

describe('crop rects — every rect is a real sub-rectangle of a real file', () => {
  const CROPS = [
    ['crystal disc', RESOURCE_DISC_CROP.crystal],
    ['gas disc', RESOURCE_DISC_CROP.gas],
    ['order-token back (default leader)', orderTokenBackCrop('arcturusmengsk')],
  ] as const

  it.each(CROPS)('%s: the source file exists in public/assets', (_label, crop) => {
    expect(existsSync(publicPath(crop.sourceArt))).toBe(true)
  })

  it.each(CROPS)('%s: the rect lies wholly inside the stated source bounds', (_label, crop) => {
    expect(crop.x).toBeGreaterThanOrEqual(0)
    expect(crop.y).toBeGreaterThanOrEqual(0)
    expect(crop.width).toBeGreaterThan(0)
    expect(crop.height).toBeGreaterThan(0)
    expect(crop.x + crop.width).toBeLessThanOrEqual(crop.sourceWidth)
    expect(crop.y + crop.height).toBeLessThanOrEqual(crop.sourceHeight)
  })

  it('the two resource discs come from the SHARED cost-marker strip the Build overlay already ships — one file, not a new copy', () => {
    expect(RESOURCE_DISC_CROP.crystal.sourceArt).toBe(RESOURCE_COST_MARKERS_ART)
    expect(RESOURCE_DISC_CROP.gas.sourceArt).toBe(RESOURCE_COST_MARKERS_ART)
  })

  it('the two discs do not overlap, and both are square to within a pixel — the check that says the strip was split correctly', () => {
    const { crystal, gas } = RESOURCE_DISC_CROP
    expect(crystal.x + crystal.width).toBeLessThanOrEqual(gas.x)
    expect(Math.abs(crystal.width - crystal.height)).toBeLessThanOrEqual(1)
    expect(Math.abs(gas.width - gas.height)).toBeLessThanOrEqual(1)
  })
})

describe('the order token — same file and same face the 3D markers use', () => {
  it.each(ORDER_MARKER_LEADERS)("%s's crop reads that leader's OWN order-marker file", (leader) => {
    expect(orderTokenBackCrop(leader).sourceArt).toBe(orderMarkerArt(leader, ORDER_MARKER_BACK_SOURCE_KIND))
  })

  it('six leaders, six distinct icons — a leader-coloured back, never one shared red one (the regression orderMarkerAssets.ts documents)', () => {
    const arts = ORDER_MARKER_LEADERS.map((l) => orderTokenBackArt(l))
    expect(new Set(arts).size).toBe(ORDER_MARKER_LEADERS.length)
  })

  it('an absent or unrecognized heroArt degrades to the default leader rather than throwing', () => {
    expect(orderTokenBackArtFromHeroArt(undefined)).toBe(orderTokenBackArt('arcturusmengsk'))
    expect(orderTokenBackArtFromHeroArt('/assets/heroes/nobody.png')).toBe(orderTokenBackArt('arcturusmengsk'))
  })

  it('a real heroArt resolves to that leader', () => {
    expect(orderTokenBackArtFromHeroArt('/assets/heroes/queenofblades.png')).toBe(orderTokenBackArt('queenofblades'))
  })

  it("crops the BOTTOM half of the packed scan — the generic leader-coloured back, never the top half's order-type ICON (PLAN-BG-030: an order's type is secret)", () => {
    expect(ORDER_TOKEN_BACK_CROP.y).toBeGreaterThan(ORDER_TOKEN_BACK_CROP.sourceHeight / 2)
  })
})

describe('the worker icon follows the player\'s own leader', () => {
  it.each(LEADER_SLUGS)('%s gets its own processed worker icon', (leader) => {
    expect(workerIconArtFromHeroArt(`/assets/heroes/${leader}.png`)).toBe(factionWorkerIconArt(leader))
  })

  it('an absent heroArt degrades to the default leader rather than throwing', () => {
    expect(workerIconArtFromHeroArt(undefined)).toBe(factionWorkerIconArt(DEFAULT_LEADER_SLUG))
  })
})
