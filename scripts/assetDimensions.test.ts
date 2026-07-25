/**
 * Asserts the assets copied by prep-assets.mjs into public/assets/ actually match their
 * expected pixel dimensions/aspect ratio (see docs/agents/tasks/iteration2/01 §4.6).
 * New iteration-2 assets vary wildly (hero logos 382²..1126² px, the two resource
 * headers even differ in height: 592x208 vs 592x223) — guessing a layout number from
 * an assumed dimension leads to stretched art, so this test is the guardrail: run
 * `npm run prep-assets` first, then this catches a bad re-export before it ships.
 */
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

const __dirname = dirname(fileURLToPath(import.meta.url))
const PUBLIC_ASSETS = resolve(__dirname, '..', 'public', 'assets')

async function metadataOf(relPath: string) {
  const fsPath = resolve(PUBLIC_ASSETS, relPath)
  expect(existsSync(fsPath), `expected public/assets/${relPath} to exist (run npm run prep-assets)`)
    .toBe(true)
  return sharp(fsPath).metadata()
}

/** Existence-only check, deliberately NOT calling `sharp()` — building-modal task: unlike every
 *  other asset family in this file, the current source files under `assets/main/` are ASCII-text
 *  placeholders (tiny, not real JPGs), so `sharp().metadata()` throws `Input file contains
 *  unsupported image format` on them. Swap callers to `metadataOf` (and add real width/height/
 *  aspect assertions) once real art replaces the placeholders. */
function existsOnly(relPath: string) {
  const fsPath = resolve(PUBLIC_ASSETS, relPath)
  expect(existsSync(fsPath), `expected public/assets/${relPath} to exist (run npm run prep-assets)`).toBe(true)
}

// height/width — cards are portrait (taller than wide), so this ratio is ~1.55 for a
// card and ~1.0 for a near-square hero badge (see docs .../01 §4.6).
function aspect(width: number, height: number): number {
  return height / width
}

describe('planet markers — 1024x1024, no alpha', () => {
  for (const id of ['erebusstation', 'vyctorv', 'tarsonis', 'bhekarro']) {
    it(`planets/${id}.jpg is 1024x1024`, async () => {
      const meta = await metadataOf(`planets/${id}.jpg`)
      expect(meta.width).toBe(1024)
      expect(meta.height).toBe(1024)
    })
  }
})

describe('resource headers — wide strips, DIFFERENT heights, RGBA', () => {
  it('header-crystal.png is 592x208 with alpha', async () => {
    const meta = await metadataOf('resources/header-crystal.png')
    expect(meta.width).toBe(592)
    expect(meta.height).toBe(208)
    expect(meta.hasAlpha).toBe(true)
  })

  it('header-gas.png is 592x223 with alpha', async () => {
    const meta = await metadataOf('resources/header-gas.png')
    expect(meta.width).toBe(592)
    expect(meta.height).toBe(223)
    expect(meta.hasAlpha).toBe(true)
  })

  it('the two headers differ in height (do not assume a single header height)', async () => {
    const crystal = await metadataOf('resources/header-crystal.png')
    const gas = await metadataOf('resources/header-gas.png')
    expect(crystal.height).not.toBe(gas.height)
  })
})

describe('resource full cards — card aspect ≈1.55, RGB', () => {
  const RESOURCE_CARDS = [
    'bhekarro-1.jpg',
    'bhekarro-2.jpg',
    'bhekarro-3.jpg',
    'vyctorv-1.jpg',
    'tarsonis-1.jpg',
    'tarsonis-2.jpg',
  ]
  for (const file of RESOURCE_CARDS) {
    it(`resources/${file} has card aspect (~1.55 ± 0.05)`, async () => {
      const meta = await metadataOf(`resources/${file}`)
      const { width, height } = meta
      expect(width, `${file}: missing width`).toBeDefined()
      expect(height, `${file}: missing height`).toBeDefined()
      expect(Math.abs(aspect(width!, height!) - 1.55)).toBeLessThan(0.05)
    })
  }
})

describe('worker/resource blanks (iteration 3) — measured dimensions + alpha', () => {
  // The worker-pool strip packs BOTH labelled halves (Unavailable Workers | Worker Pool)
  // into one wide RGBA image; the compact panel overlays a number centered in each half,
  // so its width/aspect drives the half-center geometry (resourceLayout.ts).
  it('resources/workerpool.png is 1415x501 with alpha', async () => {
    const meta = await metadataOf('resources/workerpool.png')
    expect(meta.width).toBe(1415)
    expect(meta.height).toBe(501)
    expect(meta.hasAlpha).toBe(true)
  })

  // The two blank cards share the WIDTH of their processed-header siblings but their own
  // heights (crystal 208, gas 223 — same split the headers show), so the per-type field
  // aspect must be derived per type, never assumed to be one value.
  it('resources/crystal-blank.png is 592x208 with alpha', async () => {
    const meta = await metadataOf('resources/crystal-blank.png')
    expect(meta.width).toBe(592)
    expect(meta.height).toBe(208)
    expect(meta.hasAlpha).toBe(true)
  })

  it('resources/gas-blank.png is 592x223 with alpha', async () => {
    const meta = await metadataOf('resources/gas-blank.png')
    expect(meta.width).toBe(592)
    expect(meta.height).toBe(223)
    expect(meta.hasAlpha).toBe(true)
  })

  it('the two resource blanks differ in height (do not assume a single blank height)', async () => {
    const crystal = await metadataOf('resources/crystal-blank.png')
    const gas = await metadataOf('resources/gas-blank.png')
    expect(crystal.height).not.toBe(gas.height)
  })

  // The worker symbol is a large portrait RGBA sprite (drawn small in the panel + as the
  // draggable modal token). Its native size drives nothing layout-critical, but the test
  // guards against a re-export silently changing the asset the panel/token point at.
  it('markers/special/worker.png is 6000x9000 with alpha', async () => {
    const meta = await metadataOf('markers/special/worker.png')
    expect(meta.width).toBe(6000)
    expect(meta.height).toBe(9000)
    expect(meta.hasAlpha).toBe(true)
  })
})

describe('hero logos — near-square, RGBA, wildly different resolutions', () => {
  const HEROES = ['arcturusmengsk', 'aldaris', 'queenofblades', 'jimraynor']
  for (const id of HEROES) {
    it(`heroes/${id}.png is near-square (|w/h - 1| < 0.05) with alpha`, async () => {
      const meta = await metadataOf(`heroes/${id}.png`)
      const { width, height } = meta
      expect(width, `${id}: missing width`).toBeDefined()
      expect(height, `${id}: missing height`).toBeDefined()
      expect(Math.abs(aspect(width!, height!) - 1)).toBeLessThan(0.05)
      expect(meta.hasAlpha).toBe(true)
    })
  }

  it('hero resolutions are NOT all the same (guards against assuming a fixed size)', async () => {
    const widths = await Promise.all(HEROES.map((id) => metadataOf(`heroes/${id}.png`)))
    const distinctWidths = new Set(widths.map((m) => m.width))
    expect(distinctWidths.size).toBeGreaterThan(1)
  })
})

describe('event cards — card aspect ≈1.55, RGB', () => {
  const EVENT_CARDS = ['101.jpg', '102.jpg', '103.jpg']
  for (const file of EVENT_CARDS) {
    it(`cards/event/${file} has card aspect (~1.55 ± 0.05)`, async () => {
      const meta = await metadataOf(`cards/event/${file}`)
      const { width, height } = meta
      expect(width, `${file}: missing width`).toBeDefined()
      expect(height, `${file}: missing height`).toBeDefined()
      expect(Math.abs(aspect(width!, height!) - 1.55)).toBeLessThan(0.05)
    })
  }
})

// Building-modal task: base/worker/building/resource-cost markers. Source files under
// assets/main/ are currently ASCII-text placeholders (tiny, not real JPGs) — sharp can't read
// real pixel dimensions from them yet, so (unlike the describe blocks above) these only assert
// the copy step actually landed each file (`existsOnly`, NOT `metadataOf` — see its own doc
// comment for why). Swap in real width/height/aspect assertions once real art replaces the
// placeholders.
describe('building-modal markers — existence only (placeholder source art, no real dimensions yet)', () => {
  const LEADERS = ['arcturusmengsk', 'jimraynor', 'aldaris', 'tassadar', 'queenofblades', 'theovermind']

  for (const leader of LEADERS) {
    it(`markers/bases/${leader}.jpg exists`, () => {
      existsOnly(`markers/bases/${leader}.jpg`)
    })

    it(`markers/workers/${leader}.jpg exists`, () => {
      existsOnly(`markers/workers/${leader}.jpg`)
    })
  }

  const RACE_BUILDING_FILES: Record<string, string[]> = {
    arcturusmengsk: ['barracks2.jpg', 'factory1.jpg', 'starport3.jpg'],
    jimraynor: ['barracks2.jpg', 'factory1.jpg', 'starport3.jpg'],
    aldaris: ['gate2.jpg', 'robo1.jpg', 'stargate3.jpg'],
    tassadar: ['gate2.jpg', 'robo1.jpg', 'stargate3.jpg'],
    queenofblades: ['queensnest1.jpg', 'spawningpool2.jpg', 'spire2.jpg'],
    theovermind: ['queensnest1.jpg', 'spawningpool2.jpg', 'spire2.jpg'],
  }

  for (const [leader, files] of Object.entries(RACE_BUILDING_FILES)) {
    for (const file of files) {
      it(`markers/buildings/${leader}/${file} exists`, () => {
        existsOnly(`markers/buildings/${leader}/${file}`)
      })
    }
  }

  it('markers/planetary/resources/resourcemarkers.jpg exists', () => {
    existsOnly('markers/planetary/resources/resourcemarkers.jpg')
  })
})
