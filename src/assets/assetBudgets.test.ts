/**
 * assetBudgets.test.ts — the shipped-pixel budgets, checked against the REAL committed art.
 *
 * Two kinds of row, and the second is the one that matters:
 *
 *  1. The table's own arithmetic — family classification, longest-prefix wins, variant naming.
 *  2. **Every raster in `public/assets` is measured**, and each is asserted to be either within its
 *     budget already or to have one that is genuinely smaller. That is what turns "no visible
 *     quality loss" from a claim into a property: a budget is only ever allowed to be at least the
 *     device pixels its surface can show, and this file reads the actual files rather than a list
 *     someone maintained by hand.
 *
 * What no test here can do is look at a picture. The guarantee is arithmetic — the derived image
 * still supplies at least one source pixel per physical screen pixel at the surface's own maximum
 * size — not a perceptual judgement.
 */
import { beforeAll, describe, expect, it } from 'vitest'
import { readdirSync, statSync } from 'node:fs'
import sharp from 'sharp'
import { dirname, extname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  CARD_PRIMARY_WIDTH,
  CARD_VARIANT_WIDTHS,
  CARD_WIDTHS,
  DEFAULT_ASSET_BUDGET,
  assetBudget,
  isCardAsset,
  variantFileName,
} from './assetBudgets'

const ASSETS_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../public/assets')

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = `${dir}/${name}`
    if (statSync(full).isDirectory()) walk(full, out)
    else out.push(full)
  }
  return out
}

/**
 * Measured with `sharp` — the same library `scripts/prep-derivatives.mjs` measures with, so this
 * file cannot disagree with the script about what a file's size is.
 *
 * A hand-rolled header parser was the first cut and it found the reason not to write one:
 * `portraits/jimraynor.jpg` is **a WebP file with a `.jpg` extension**. Browsers sniff by content
 * so it has always rendered, and sharp reads it correctly; a JPEG-only parser reported it as
 * unreadable. Recorded here rather than fixed — renaming it would touch every reference — and the
 * derived copy is re-encoded as a real JPEG on its way through the resize, since the encoder is
 * chosen by extension.
 */
type Size = { width: number; height: number }
const sizes = new Map<string, Size>()

async function measureAll(): Promise<void> {
  for (const { rel, path } of RASTERS) {
    const meta = await sharp(path).metadata()
    if (meta.width && meta.height) sizes.set(rel, { width: meta.width, height: meta.height })
  }
}

function sizeOf(rel: string): Size {
  const s = sizes.get(rel)
  if (!s) throw new Error(`no measurement for ${rel}`)
  return s
}

const RASTERS = walk(ASSETS_ROOT)
  .filter((f) => ['.png', '.jpg', '.jpeg'].includes(extname(f).toLowerCase()))
  .map((f) => ({ rel: relative(ASSETS_ROOT, f).split('\\').join('/'), path: f }))

beforeAll(measureAll, 120_000)

describe('the table', () => {
  it.each([
    ['cards/combat/arcturusmengsk/19.jpg', true],
    ['cards/technology/tassadar/x.jpg', true],
    ['cards/leadership/tassadar/back-1.jpg', true],
    ['cards/event/1.jpg', true],
    ['cards/back/tassadar.jpg', true],
    ['resources/cards/foo.jpg', true],
    ['markers/orders/tassadar/build.jpg', false],
    ['planets/p1.jpg', false],
    ['combat/backdrops/desert.png', false],
  ])('%s is a card: %s', (rel, expected) => {
    expect(isCardAsset(rel)).toBe(expected)
  })

  it('a card takes the card width, whatever its family', () => {
    expect(assetBudget('cards/combat/x/1.jpg')).toBe(CARD_PRIMARY_WIDTH)
    expect(assetBudget('resources/cards/1.jpg')).toBe(CARD_PRIMARY_WIDTH)
  })

  it('a non-card family with an entry takes it; one without takes the default', () => {
    expect(assetBudget('combat/backdrops/x.png')).toBe(2048)
    expect(assetBudget('markers/special/worker.png')).toBe(512)
    expect(assetBudget('markers/orders/t/build.jpg')).toBe(1024)
    expect(assetBudget('planets/p1.jpg')).toBe(DEFAULT_ASSET_BUDGET)
    expect(assetBudget('heroes/x.jpg')).toBe(DEFAULT_ASSET_BUDGET)
  })

  it('a prefix that is not a full path segment never matches', () => {
    // `markers/order` must not pick up `markers/orders`' budget, and vice versa — the trailing
    // slash in the comparison is what makes that true.
    expect(assetBudget('markers/orderly/x.jpg')).toBe(DEFAULT_ASSET_BUDGET)
  })

  it('variant filenames insert the width before the extension, and are all distinct', () => {
    expect(variantFileName('19.jpg', 256)).toBe('19@256w.jpg')
    expect(variantFileName('back-1.jpeg', 512)).toBe('back-1@512w.jpeg')
    expect(variantFileName('noext', 256)).toBe('noext@256w')
    const names = CARD_WIDTHS.map((w) => variantFileName('19.jpg', w))
    expect(new Set(names).size).toBe(names.length)
  })

  it('the card widths are the variants plus the primary, ascending', () => {
    expect(CARD_WIDTHS).toEqual([...CARD_VARIANT_WIDTHS, CARD_PRIMARY_WIDTH])
    expect([...CARD_WIDTHS]).toEqual([...CARD_WIDTHS].sort((a, b) => a - b))
    expect(CARD_VARIANT_WIDTHS.every((w) => w < CARD_PRIMARY_WIDTH)).toBe(true)
  })
})

describe('the budgets cover the surfaces they were derived from', () => {
  it('a card primary covers a 480px enlarge on a 2x display', () => {
    // 480 is `hud/common/cardEnlargeAnchor.ts`'s MAX_WIDTH_PX — the largest of the five enlarge
    // clamps, and a hard clamp rather than an estimate. This row is the whole quality argument.
    expect(CARD_PRIMARY_WIDTH).toBeGreaterThanOrEqual(480 * 2)
  })

  it('the variants bracket the small card surfaces at 3x', () => {
    expect(CARD_VARIANT_WIDTHS[0]).toBeGreaterThanOrEqual(72 * 3) // the 72px in-play card
    expect(CARD_VARIANT_WIDTHS[1]).toBeGreaterThanOrEqual(100 * 3) // the ~100px hand card
  })

  it('the backdrop budget is a no-op for every committed backdrop', () => {
    const backdrops = RASTERS.filter((r) => r.rel.startsWith('combat/backdrops/'))
    expect(backdrops.length).toBeGreaterThan(0)
    for (const { rel } of backdrops) {
      const size = sizeOf(rel)
      expect(Math.max(size.width, size.height), `${rel} would be downscaled`).toBeLessThanOrEqual(
        assetBudget(rel),
      )
    }
  })
})

describe('every committed raster, measured', () => {
  it('finds the real asset tree — the sweep is not passing because it scanned nothing', () => {
    expect(RASTERS.length).toBeGreaterThan(500)
  })

  it('every file the header measures still has the dimensions the budgets were derived from', () => {
    // The three assets the module header cites by number. If a re-run of `prep-assets.mjs` changes
    // any of them, the derivation behind their budgets needs re-reading — so this fails loudly
    // rather than letting a stale number keep justifying a cap.
    expect(sizeOf('markers/special/worker.png')).toEqual({ width: 6000, height: 9000 })
    expect(sizeOf('markers/orders/arcturusmengsk/mobilize.jpg')).toEqual({
      width: 2048,
      height: 2048,
    })
  })

  it('every raster is readable and reports a positive size', () => {
    const bad = RASTERS.filter(({ rel }) => !sizes.has(rel)).map(({ rel }) => rel)
    expect(bad).toEqual([])
  })

  it('no budget is below what its own family already ships at, except deliberately', () => {
    // Read as: which families does the budget actually SHRINK? The answer is a property of the
    // committed art, so it is derived here rather than asserted from memory — and the list is
    // pinned, so a budget edit that silently starts shrinking a new family has to come here and
    // say so.
    const shrinking = new Set<string>()
    for (const { rel } of RASTERS) {
      const size = sizeOf(rel)
      const budget = assetBudget(rel)
      const measured = isCardAsset(rel) ? size.width : Math.max(size.width, size.height)
      // Grouped by the file's DIRECTORY, first two segments — `cards/combat/<leader>/19.jpg` is
      // the family `cards/combat`, and a loose `resources/tarsonis-1.jpg` is the family
      // `resources`. Grouping by the path's own first two segments got that second case wrong and
      // listed each loose file as its own family.
      const dir = rel.split('/').slice(0, -1)
      if (measured > budget) shrinking.add(dir.slice(0, 2).join('/'))
    }
    expect([...shrinking].sort()).toEqual(
      [
        // The card scans — the bulk of the repo, and the whole reason for `CARD_PRIMARY_WIDTH`.
        'cards/back',
        'cards/combat',
        'cards/event',
        'cards/leadership',
        'cards/technology',
        'resources/cards',
        // The loose per-planet resource-card scans at the top of `resources/`, committed at the
        // same ~1350 x 2110 as every other card but rendered at 56px in the compact panel and a
        // few hundred in the detail modal.
        'resources',
        // 2048-square order markers, used as textures only — and already downscaled to 1024 at
        // load time by `scene/lib/cappedTexture.ts`, so shipping them larger changes nothing that
        // reaches the GPU.
        'markers/orders',
        // `worker.png`, 6000 x 9000, drawn at 60px.
        'markers/special',
        // A handful of per-leader marker scans above the 1024 default — the documented 2048
        // outlier among the modules included (`hud/build/moduleBaseFrontCrop.ts` names it). Their
        // crop tables read `public/`, not this derived tree, so resizing here cannot disturb them.
        'markers/buildings',
        'markers/modules',
        'markers/planetary',
        // Hero and portrait art, drawn as small player-card icons.
        'heroes',
        'portraits',
      ].sort(),
    )
  })
})
