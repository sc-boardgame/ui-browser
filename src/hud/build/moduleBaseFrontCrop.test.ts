/**
 * Cross-checks `moduleBaseFrontCrop.ts`'s hand-authored table two ways, mirroring
 * `scripts/buildArtCrop.test.ts` / `resourceArtManifest.test.ts`'s precedent:
 *  - completeness: exactly one entry per (leader, file) this codebase actually ships art for
 *    (`moduleMarkerFilesForLeader` + `'base.jpg'`, all six leaders) — no missing, no stale/extra;
 *  - a REAL-ASSET sweep (skipped, loudly, when `../assets` isn't checked out — same
 *    `HAS_ASSETS_SRC` gate `buildArtCrop.test.ts` uses) that reads actual pixels and verifies each
 *    entry's recorded crop is still geometrically sound: the real file's height matches
 *    `sourceHeight`, and the row-band just above `top` reads the same flat border luminance as the
 *    row-band just below `top + height` (this family's seam — see `moduleBaseFrontCrop.ts`'s
 *    header for why that's the right signal). This is the table's on-disk guard: if a source asset
 *    is ever replaced/re-scanned, this test catches the drift instead of the table silently
 *    describing a crop that no longer matches reality.
 */
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { LEADER_SLUGS } from '../../state/factions.ts'
import { moduleMarkerFilesForLeader, moduleMarkerSourceFile } from './buildAssets.ts'
import { baseMarkerArtSourceFile } from '../../scene/map/tokens/baseMarkerAssets.ts'
import { MODULE_BASE_FRONT_CROP, moduleBaseFrontCropRect } from './moduleBaseFrontCrop.ts'

const __dirname = dirname(fileURLToPath(import.meta.url))
const UI_BROWSER_ROOT = resolve(__dirname, '..', '..', '..')
const ASSETS_SRC = resolve(UI_BROWSER_ROOT, '..', 'assets')
const HAS_ASSETS_SRC = existsSync(ASSETS_SRC)
if (!HAS_ASSETS_SRC) {
  console.warn(
    `::warning::art-source repo (${ASSETS_SRC}) not checked out — skipping the real-scan sweep `
    + 'in src/hud/build/moduleBaseFrontCrop.test.ts (table-shape checks still run)',
  )
}

// Re-stated from `scripts/buildArtCrop.mjs` (same Rec.601 luma weights / per-row-mean transform)
// rather than imported — see `moduleBaseFrontCrop.ts`'s header for why this file deliberately
// avoids importing that untyped `.mjs` (outside every tsconfig's `include`) into this test's own
// tsc project. Used here ONLY to verify the hand-recorded table against real pixels, never to
// derive a crop live.
function luminance(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b
}
function rowLuminanceMeans(data: Buffer, width: number, height: number, channels: number): number[] {
  const means = new Array(height)
  for (let y = 0; y < height; y++) {
    let sum = 0
    const rowBase = y * width * channels
    for (let x = 0; x < width; x++) {
      const idx = rowBase + x * channels
      sum += luminance(data[idx], data[idx + 1], data[idx + 2])
    }
    means[y] = sum / width
  }
  return means
}

/** Every (leader, file) this codebase actually ships module/base marker art for — the set
 *  `MODULE_BASE_FRONT_CROP` must cover exactly, no more, no less. */
function expectedKeys(): Set<string> {
  const keys = new Set<string>()
  for (const leader of LEADER_SLUGS) {
    for (const file of moduleMarkerFilesForLeader(leader)) keys.add(`${leader}|${file}`)
    keys.add(`${leader}|base.jpg`)
  }
  return keys
}

describe('MODULE_BASE_FRONT_CROP table shape', () => {
  it('has no duplicate (leader, fileName) keys', () => {
    const keys = MODULE_BASE_FRONT_CROP.map((e) => `${e.leader}|${e.fileName}`)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('covers exactly the (leader, file) pairs this codebase ships module/base art for — no '
    + 'missing entry (a silent raw-scan fallback) and no stale one (naming a file nothing '
    + 'references any more)', () => {
    const expected = expectedKeys()
    const actual = new Set(MODULE_BASE_FRONT_CROP.map((e) => `${e.leader}|${e.fileName}`))
    for (const key of expected) {
      expect(actual.has(key), `missing MODULE_BASE_FRONT_CROP entry for "${key}"`).toBe(true)
    }
    for (const key of actual) {
      expect(expected.has(key), `stale MODULE_BASE_FRONT_CROP entry "${key}" — not shipped any more`).toBe(true)
    }
  })

  it('every entry\'s front band is non-empty and well inside its recorded sourceHeight', () => {
    for (const e of MODULE_BASE_FRONT_CROP) {
      expect(e.height, `${e.leader}/${e.fileName}: non-positive front height`).toBeGreaterThan(0)
      expect(e.top, `${e.leader}/${e.fileName}: negative top`).toBeGreaterThanOrEqual(0)
      expect(
        e.top + e.height,
        `${e.leader}/${e.fileName}: front band runs past sourceHeight`,
      ).toBeLessThanOrEqual(e.sourceHeight)
    }
  })

  it('moduleBaseFrontCropRect resolves a real entry and degrades to undefined for an unknown pair', () => {
    expect(moduleBaseFrontCropRect('jimraynor', 'base.jpg')).toEqual(
      MODULE_BASE_FRONT_CROP.find((e) => e.leader === 'jimraynor' && e.fileName === 'base.jpg'),
    )
    expect(moduleBaseFrontCropRect('jimraynor', 'supplymodule.jpg')).toBeDefined()
    expect(moduleBaseFrontCropRect('queenofblades', 'supplymodule.jpg')).toBeUndefined() // MOD-BG-020
    expect(moduleBaseFrontCropRect('arcturusmengsk', 'not-a-real-file.jpg')).toBeUndefined()
  })

  it('flags the one non-1024 real outlier explicitly (jimraynor/airsupportmodule.jpg, 2048 — '
    + 'same class of finding as buildArtCrop.mjs\'s barracks2.jpg note)', () => {
    const outlier = MODULE_BASE_FRONT_CROP.find(
      (e) => e.leader === 'jimraynor' && e.fileName === 'airsupportmodule.jpg',
    )
    expect(outlier?.sourceHeight).toBe(2048)
    const everyOtherHeight = MODULE_BASE_FRONT_CROP.filter((e) => e !== outlier).map((e) => e.sourceHeight)
    expect(everyOtherHeight.every((h) => h === 1024)).toBe(true)
  })
})

describe.skipIf(!HAS_ASSETS_SRC)('MODULE_BASE_FRONT_CROP against the real source scans (requires ../assets)', () => {
  function sourceFileFor(leader: string, fileName: string): string {
    return fileName === 'base.jpg'
      ? baseMarkerArtSourceFile(leader as (typeof LEADER_SLUGS)[number])
      : moduleMarkerSourceFile(leader as (typeof LEADER_SLUGS)[number], fileName)
  }

  for (const entry of MODULE_BASE_FRONT_CROP) {
    it(`${entry.leader}/${entry.fileName}: real height matches, and top/seam borders match in `
      + 'luminance (the two-sided scan\'s shared print-colour band, see header)', async () => {
      const fsPath = resolve(ASSETS_SRC, sourceFileFor(entry.leader, entry.fileName))
      const meta = await sharp(fsPath).metadata()
      expect(meta.height, `${entry.leader}/${entry.fileName}: source height changed — re-measure this entry`).toBe(
        entry.sourceHeight,
      )

      const { data, info } = await sharp(fsPath)
        .resize({ width: 64, height: meta.height, fit: 'fill' })
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true })
      const rowMeans = rowLuminanceMeans(data, info.width, info.height, info.channels)

      const bandRows = Math.max(4, Math.round(8 * meta.height! / 1024))
      const aboveStart = Math.max(0, entry.top - bandRows)
      const above = rowMeans.slice(aboveStart, entry.top)
      const seamTop = entry.top + entry.height
      const below = rowMeans.slice(seamTop, seamTop + bandRows)
      const meanOf = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

      expect(above.length, `${entry.leader}/${entry.fileName}: empty above-band sample`).toBeGreaterThan(0)
      expect(below.length, `${entry.leader}/${entry.fileName}: empty below-band sample`).toBeGreaterThan(0)
      // The two border bands bounding the front face are the SAME printed colour — matching
      // luminance within a few units confirms `top`/`height` still bound a real front face, not
      // stale numbers from a since-replaced scan.
      expect(
        Math.abs(meanOf(above) - meanOf(below)),
        `${entry.leader}/${entry.fileName}: border luminance above top (${meanOf(above).toFixed(2)}) vs `
        + `below seam (${meanOf(below).toFixed(2)}) diverged — crop may no longer be accurate`,
      ).toBeLessThan(5)
    })
  }
})
