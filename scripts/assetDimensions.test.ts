/**
 * Asserts the assets copied by prep-assets.mjs into public/assets/ actually match their expected
 * pixel dimensions/aspect ratio. New iteration-2 assets vary wildly — guessing a layout number
 * from an assumed dimension leads to stretched art, so this test is the guardrail: run `npm run
 * prep-assets` first, then this catches a bad re-export before it ships.
 */
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { LEADER_SLUGS } from '../src/state/factions.ts'
import { moduleMarkerFilesForLeader, moduleMarkerFrontArt } from '../src/hud/build/buildAssets.ts'
import { baseMarkerFrontArt } from '../src/scene/map/tokens/baseMarkerAssets.ts'

const __dirname = dirname(fileURLToPath(import.meta.url))
const PUBLIC_ASSETS = resolve(__dirname, '..', 'public', 'assets')

async function metadataOf(relPath: string) {
  const fsPath = resolve(PUBLIC_ASSETS, relPath)
  expect(
    existsSync(fsPath),
    `expected public/assets/${relPath} to exist (run npm run prep-assets)`,
  ).toBe(true)
  return sharp(fsPath).metadata()
}

/**
 * Existence-only check — for the couple of asset families this file doesn't otherwise pin a
 * dimension for (the base marker, the shared resource-cost strip). NOT because the source is a
 * placeholder: every `assets/main/` source this suite touches is a real, decodable JPG/PNG.
 */
function existsOnly(relPath: string) {
  const fsPath = resolve(PUBLIC_ASSETS, relPath)
  expect(
    existsSync(fsPath),
    `expected public/assets/${relPath} to exist (run npm run prep-assets)`,
  ).toBe(true)
}

// height/width — cards are portrait (taller than wide), so this ratio is ~1.55 for a card and
// ~1.0 for a near-square hero badge.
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

// Building-modal task: base/worker/building/resource-cost markers.
describe('building-modal markers — existence only', () => {
  const LEADERS = [
    'arcturusmengsk',
    'jimraynor',
    'aldaris',
    'tassadar',
    'queenofblades',
    'theovermind',
  ]

  for (const leader of LEADERS) {
    it(`markers/bases/${leader}.jpg exists`, () => {
      existsOnly(`markers/bases/${leader}.jpg`)
    })
  }

  it('markers/planetary/resources/resourcemarkers.jpg exists', () => {
    existsOnly('markers/planetary/resources/resourcemarkers.jpg')
  })
})

describe('building-modal RAW marker scans — real dimensions (iteration 4, Stream A)', () => {
  const LEADERS = [
    'arcturusmengsk',
    'jimraynor',
    'aldaris',
    'tassadar',
    'queenofblades',
    'theovermind',
  ]

  for (const leader of LEADERS) {
    it(`markers/workers/${leader}.jpg is 1024x1024, no alpha (a real progressive scan, not a placeholder)`, async () => {
      const meta = await metadataOf(`markers/workers/${leader}.jpg`)
      expect(meta.width).toBe(1024)
      expect(meta.height).toBe(1024)
      expect(meta.hasAlpha).toBe(false)
    })
  }

  const RACE_BUILDING_FILES: Record<string, string[]> = {
    arcturusmengsk: ['barracks3.jpg', 'factory1.jpg', 'starport3.jpg'],
    jimraynor: ['barracks2.jpg', 'factory1.jpg', 'starport3.jpg'],
    aldaris: ['gate2.jpg', 'robo1.jpg', 'stargate3.jpg'],
    tassadar: ['gate2.jpg', 'robo1.jpg', 'stargate3.jpg'],
    queenofblades: ['queensnest1.jpg', 'spawningpool2.jpg', 'spire2.jpg'],
    theovermind: ['queensnest1.jpg', 'spawningpool2.jpg', 'spire2.jpg'],
  }

  for (const [leader, files] of Object.entries(RACE_BUILDING_FILES)) {
    for (const file of files) {
      it(`markers/buildings/${leader}/${file} is 1024x1024, no alpha`, async () => {
        const meta = await metadataOf(`markers/buildings/${leader}/${file}`)
        expect(meta.width).toBe(1024)
        expect(meta.height).toBe(1024)
        expect(meta.hasAlpha).toBe(false)
      })
    }
  }

  // arcturusmengsk's OWN barracks2.jpg is the one real-asset resolution outlier this test suite
  // has found (see scripts/buildArtCrop.mjs's header) — same printed card as jimraynor's 1024
  // copy above, but scanned at 4267x4267. Asserted explicitly (not folded into the table above)
  // so a future re-export that "fixes" this back down to 1024 doesn't silently pass unnoticed.
  it('markers/buildings/arcturusmengsk/barracks2.jpg is the 4267x4267 resolution outlier, no alpha', async () => {
    const meta = await metadataOf('markers/buildings/arcturusmengsk/barracks2.jpg')
    expect(meta.width).toBe(4267)
    expect(meta.height).toBe(4267)
    expect(meta.hasAlpha).toBe(false)
  })
})

// Processed marker icons — the offline-processed, front-face-only / background-keyed PNGs
// `scripts/prep-assets.mjs` derives from the raw scans above via `scripts/buildArtCrop.mjs`.
describe('processed marker icons — real dimensions/alpha/aspect (doc 02 §4)', () => {
  const LEADERS = [
    'arcturusmengsk',
    'jimraynor',
    'aldaris',
    'tassadar',
    'queenofblades',
    'theovermind',
  ]

  describe('worker icons — alpha-keyed, both dims in (64, 256]', () => {
    for (const leader of LEADERS) {
      it(`markers/workers/${leader}-icon.png`, async () => {
        const meta = await metadataOf(`markers/workers/${leader}-icon.png`)
        expect(meta.hasAlpha).toBe(true)
        expect(meta.width!).toBeLessThanOrEqual(256)
        expect(meta.height!).toBeLessThanOrEqual(256)
        expect(meta.width!).toBeGreaterThan(64)
        expect(meta.height!).toBeGreaterThan(64)
      })
    }
  })

  describe('transport icons — one round coin, no holes', () => {
    for (const leader of LEADERS) {
      it(`markers/special/transport/${leader}-icon.png`, async () => {
        const { data, info } = await sharp(
          resolve(PUBLIC_ASSETS, `markers/special/transport/${leader}-icon.png`),
        )
          .raw()
          .toBuffer({ resolveWithObject: true })
        expect([info.width, info.height, info.channels]).toEqual([256, 256, 4])
        for (let y = 0; y < 256; y += 5) {
          for (let x = 0; x < 256; x += 5) {
            const fromCenter = Math.hypot(x - 127.5, y - 127.5)
            const alpha = data[(y * 256 + x) * 4 + 3]
            if (fromCenter < 126) expect(alpha, `hole at ${x},${y}`).toBe(255)
            if (fromCenter > 130) expect(alpha, `leftover at ${x},${y}`).toBe(0)
          }
        }
      })
    }
  })

  describe('building tiles — one whole face, no holes', () => {
    const RACE_BUILDING_FILES: Record<string, string[]> = {
      arcturusmengsk: [
        'barracks2.jpg',
        'barracks3.jpg',
        'factory1.jpg',
        'factory2.jpg',
        'factory3.jpg',
        'starport1.jpg',
        'starport2.jpg',
        'starport3.jpg',
      ],
      jimraynor: [
        'barracks2.jpg',
        'barracks3.jpg',
        'factory1.jpg',
        'factory2.jpg',
        'factory3.jpg',
        'starport1.jpg',
        'starport2.jpg',
        'starport3.jpg',
      ],
      aldaris: [
        'gate2.jpg',
        'gate3.jpg',
        'robo1.jpg',
        'robo2.jpg',
        'stargate1.jpg',
        'stargate2.jpg',
        'stargate3.jpg',
      ],
      tassadar: [
        'gate2.jpg',
        'gate3.jpg',
        'robo1.jpg',
        'robo2.jpg',
        'stargate1.jpg',
        'stargate2.jpg',
        'stargate3.jpg',
      ],
      queenofblades: [
        'queensnest1.jpg',
        'queensnest2.jpg',
        'spawningpool2.jpg',
        'spawningpool3.jpg',
        'spire1.jpg',
        'spire2.jpg',
      ],
      theovermind: [
        'queensnest1.jpg',
        'queensnest2.jpg',
        'spawningpool2.jpg',
        'spawningpool3.jpg',
        'spire1.jpg',
        'spire2.jpg',
      ],
    }

    for (const [leader, files] of Object.entries(RACE_BUILDING_FILES)) {
      // Stage 1 of the first building comes from the faction sheet, not from a marker.
      const first = files.find((f) => /^(barracks|gate|spawningpool)2/.test(f))!
      for (const file of [first.replace('2', '1'), ...files]) {
        const stem = file.replace(/\.jpg$/, '')
        it(`markers/buildings/${leader}/${stem}-front.png`, async () => {
          const { data, info } = await sharp(
            resolve(PUBLIC_ASSETS, `markers/buildings/${leader}/${stem}-front.png`),
          )
            .raw()
            .toBuffer({ resolveWithObject: true })
          expect([info.width, info.height, info.channels]).toEqual([512, 256, 4])
          const alpha = (x: number, y: number) => data[(y * info.width + x) * 4 + 3]!
          for (let y = 2; y < 254; y += 6) {
            // The top corners sit a quarter in, the bottom ones in the picture's corners.
            const side = 128 * (1 - (y + 0.5) / 256)
            for (let x = Math.ceil(side) + 2; x < 512 - side - 3; x += 5) {
              if (alpha(x, y) !== 255) throw new Error(`hole at ${x},${y}`)
            }
            if (side > 4) {
              expect(alpha(Math.floor(side) - 3, y)).toBe(0)
              expect(alpha(511 - (Math.floor(side) - 3), y)).toBe(0)
            }
          }
        })
      }
    }
  })

  it('module and base tiles are the whole square face, no holes and no coloured flaps', async () => {
    const files = LEADER_SLUGS.flatMap((leader) => [
      ...moduleMarkerFilesForLeader(leader).map((file) => moduleMarkerFrontArt(leader, file)),
      baseMarkerFrontArt(leader),
    ])
    expect(files.length).toBeGreaterThan(30)
    for (const file of files) {
      const { data, info } = await sharp(resolve(PUBLIC_ASSETS, file.replace('/assets/', '')))
        .raw()
        .toBuffer({ resolveWithObject: true })
      expect([info.width, info.height], file).toEqual([512, 512])
      if (info.channels === 4) {
        for (let i = 3; i < data.length; i += 4 * 97) expect(data[i], file).toBe(255)
      }
      // A flap is one flat colour; the printed face never is.
      for (const x of [6, 505]) {
        const column = Array.from({ length: 512 }, (_unused, y) => {
          const i = (y * 512 + x) * info.channels
          return data[i]! + data[i + 1]! + data[i + 2]!
        })
        expect(Math.max(...column) - Math.min(...column), `${file} column ${x}`).toBeGreaterThan(60)
      }
    }
  })
})
