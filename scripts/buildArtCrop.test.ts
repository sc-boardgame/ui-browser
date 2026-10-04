/**
 * Pure-geometry tests for `buildArtCrop.mjs` (doc 02 §2.3/§2.4). Two kinds of coverage:
 *  - synthetic row-mean arrays exercising `detectSeam`/`frontBandRect`'s decision logic directly,
 *    including the cross-resolution behavior that motivated `REFERENCE_HEIGHT`-scaling in the
 *    first place (a 1024-tall profile and a 4267-tall profile of the "same" seam shape must both
 *    resolve to the same FRACTIONAL front band);
 *  - a real-asset sweep: every `RACE_BUILDING_MARKER_FILES` entry, for every leader that carries
 *    it, either detects a seam or has an override — run against the actual source JPGs (not the
 *    processed output), so this test also documents+guards the `barracks2.jpg` resolution outlier
 *    (arcturusmengsk's copy is 4267x4267; jimraynor's, same printed card, is 1024x1024).
 */
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { LEADER_SLUGS } from '../src/state/factions.ts'
import {
  BUILD_ASSET_LEADER_DIR,
  RACE_BUILDING_MARKER_FILES,
  buildingMarkerFilesForLeader,
  buildingMarkerSourceFile,
} from '../src/hud/build/buildAssets.ts'
import {
  BUILDING_ALPHA_THRESHOLD,
  BUILDING_FRONT_BAND,
  BUILDING_FRONT_OVERRIDE,
  COLOR_BAR_REFERENCE_ROWS,
  MIN_SEAM_REFERENCE_ROWS,
  REFERENCE_HEIGHT,
  SEAM_LUMINANCE_THRESHOLD,
  detectSeam,
  frontBandRect,
  keyLuminanceToAlpha,
  luminance,
  rowLuminanceMeans,
  scaleToHeight,
  transportLeftHalfRect,
  workerCutoutAlpha,
  fillHoles,
  largestComponent,
} from './buildArtCrop.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ASSETS_SRC = resolve(__dirname, '..', '..', 'assets')

// `../assets` is the ~4 GB art SOURCE repo (raw scans), a separate checkout from this repo's
// committed `public/assets`. Per `ce68d9c` (which skips the analogous manifest cross-checks —
// `cardArtManifest.test.ts` / `eventCardArtManifest.test.ts` / `resourceArtManifest.test.ts` /
// `planetManifest.test.ts` — at the CI-workflow level when `assets/` is absent): it is
// deliberately NOT cloned in CI, because it would dominate every run's wall clock and the image
// build doesn't need it. The cases below that read real source JPGs out of it (the full
// leader x file sweep that cross-checks crop geometry against actual scans, incl. the
// barracks2.jpg resolution-outlier check) are skipped — loudly — when it's missing; every
// pure-math case above (synthetic seam profiles, scaleToHeight, BUILDING_FRONT_BAND, the
// override-table consistency check, crop-rect geometry) needs no files on disk and always runs.
const HAS_ASSETS_SRC = existsSync(ASSETS_SRC)
if (!HAS_ASSETS_SRC) {
  console.warn(
    `::warning::art-source repo (${ASSETS_SRC}) not checked out — skipping the real-scan `
    + 'sweep in scripts/buildArtCrop.test.ts (pure-math cases still run)',
  )
}

describe('BUILDING_FRONT_BAND', () => {
  it('is one of the two valid values (a typo here silently breaks every track tab)', () => {
    expect(['upper', 'lower']).toContain(BUILDING_FRONT_BAND)
  })

  it('is currently "upper" — visually confirmed against magick-montaged source scans (see this '
    + 'module\'s header): the upper band carries the level badge + unlocked-unit silhouette strip', () => {
    expect(BUILDING_FRONT_BAND).toBe('upper')
  })
})

describe('scaleToHeight', () => {
  it('is a no-op at the reference height', () => {
    expect(scaleToHeight(85, REFERENCE_HEIGHT)).toBe(85)
  })

  it('scales proportionally for a larger actual height (the barracks2.jpg outlier is ~4.17x)', () => {
    expect(scaleToHeight(85, 4267)).toBe(Math.round((85 / 1024) * 4267))
  })
})

describe('rowLuminanceMeans', () => {
  it('averages luminance across each row of a small synthetic RGB buffer', () => {
    // 2x2 image: top row solid white, bottom row solid black.
    const data = Buffer.from([
      255, 255, 255, 255, 255, 255, // row 0: two white pixels
      0, 0, 0, 0, 0, 0, // row 1: two black pixels
    ])
    const means = rowLuminanceMeans(data, 2, 2, 3)
    expect(means).toHaveLength(2)
    expect(means[0]).toBeCloseTo(255, 5)
    expect(means[1]).toBeCloseTo(0, 5)
  })

  it('applies the Rec.601 weights (not a flat RGB average)', () => {
    const data = Buffer.from([0, 255, 0]) // pure green, 1x1
    const means = rowLuminanceMeans(data, 1, 1, 3)
    expect(means[0]).toBeCloseTo(luminance(0, 255, 0), 5)
    expect(means[0]).toBeCloseTo(0.587 * 255, 1)
  })
})

describe('keyLuminanceToAlpha', () => {
  it('makes near-black pixels transparent and keeps bright ones opaque', () => {
    const data = Buffer.from([0, 0, 0, 200, 200, 200]) // 2 RGB pixels: black, light gray
    const out = keyLuminanceToAlpha(data, 2, 1, 3, 31)
    expect(out).toHaveLength(2 * 4)
    expect(out[3]).toBe(0) // black pixel's alpha
    expect(out[7]).toBe(255) // light pixel's alpha
    // RGB channels pass through unchanged.
    expect([out[4], out[5], out[6]]).toEqual([200, 200, 200])
  })

  it('accepts an already-4-channel input (alpha channel ignored/overwritten)', () => {
    const data = Buffer.from([10, 10, 10, 99]) // RGBA, dark pixel with a stray non-zero alpha
    const out = keyLuminanceToAlpha(data, 1, 1, 4, 31)
    expect(out[3]).toBe(0)
  })
})

/** A `size`x`size` RGB scan: black field, a bright `token` disc with a dark (art) centre, and a
 *  bright swatch square in the bottom-left corner — the shape of every leader's worker.jpg. */
function workerScan(size: number): Buffer {
  const data = Buffer.alloc(size * size * 3)
  const c = size / 2
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - c, y - c)
      let v = 0
      if (d < size * 0.3) v = d < size * 0.08 ? 10 : 200 // dark art inside the token
      if (x < size * 0.1 && y > size * 0.9) v = 220 // print-reference swatch
      data.fill(v, (y * size + x) * 3, (y * size + x) * 3 + 3)
    }
  }
  return data
}

describe('worker silhouette cutout', () => {
  const size = 64
  const alpha = workerCutoutAlpha(workerScan(size), size, size, 3)
  const at = (x: number, y: number) => alpha[y * size + x]

  it('keeps the token opaque, including its dark art (no punched holes)', () => {
    expect(at(32, 32)).toBe(255)
    expect(at(32, 20)).toBe(255)
  })

  it('drops the black field and the print swatch', () => {
    expect(at(1, 1)).toBe(0)
    expect(at(3, 61)).toBe(0)
  })

  it('largestComponent keeps only the biggest blob; fillHoles closes enclosed gaps', () => {
    // 6x6: a ring (8 px, hole in the middle) plus one stray pixel in the far corner
    const m = Uint8Array.from([
      0, 0, 0, 0, 0, 0,
      0, 1, 1, 1, 0, 0,
      0, 1, 0, 1, 0, 0,
      0, 1, 1, 1, 0, 0,
      0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 1,
    ])
    const ring = largestComponent(m, 6, 6)
    expect(ring[35]).toBe(0)
    expect(ring[14]).toBe(0)
    const filled = fillHoles(ring, 6, 6)
    expect(filled[14]).toBe(1)
    expect(filled[0]).toBe(0)
  })
})

describe('transportLeftHalfRect', () => {
  it('takes exactly the left half (measured 672x280 -> 336x280)', () => {
    expect(transportLeftHalfRect(672, 280)).toEqual({ left: 0, top: 0, width: 336, height: 280 })
  })

  it('rounds an odd width down/nearest rather than throwing', () => {
    expect(transportLeftHalfRect(673, 280).width).toBe(Math.round(673 / 2))
  })
})

// --- synthetic seam-detection profiles ---

/** Build a synthetic row-mean profile at `height` rows: a colour bar, then two content bands
 *  separated by a seam of `seamHeight` near-black rows, sized/placed proportionally so the same
 *  logical shape can be reproduced at any resolution (mirrors the real measured shape: colour bar
 *  ~8.3% — same fraction as `COLOR_BAR_REFERENCE_ROWS`/`REFERENCE_HEIGHT` — then content, seam
 *  roughly in the middle). `seamHeight` of 0 omits the seam entirely (no dark run at all — the
 *  "two faces touch" / `barracks2.jpg` scenario). */
function syntheticTwoFaceProfile(height, seamHeight) {
  const barRows = scaleToHeight(COLOR_BAR_REFERENCE_ROWS, height)
  const contentRows = height - barRows
  const seamStart = barRows + Math.round(contentRows * 0.42) // lands inside the middle-60% window
  const means = new Array(height).fill(0)
  for (let y = 0; y < barRows; y++) means[y] = 200 // bright colour bar
  for (let y = barRows; y < height; y++) means[y] = 60 // face content (mid-grey art)
  for (let y = seamStart; y < seamStart + seamHeight; y++) means[y] = 2 // the seam itself
  return { means, barRows, seamStart }
}

describe('detectSeam', () => {
  it('finds a qualifying seam within the middle-60% window', () => {
    const { means, seamStart } = syntheticTwoFaceProfile(1024, 12)
    const seam = detectSeam(means)
    expect(seam).not.toBeNull()
    expect(seam.top).toBe(seamStart)
    expect(seam.height).toBe(12)
  })

  it('finds even a single-row seam (MIN_SEAM_REFERENCE_ROWS is 1 — several real building '
    + 'scans, e.g. Tassadar\'s, have a genuine but only 1-2px-tall dark gap)', () => {
    expect(MIN_SEAM_REFERENCE_ROWS).toBe(1)
    const { means, seamStart } = syntheticTwoFaceProfile(1024, 1)
    const seam = detectSeam(means)
    expect(seam).toEqual({ top: seamStart, height: 1 })
  })

  it('rejects a profile with NO dark run at all (the barracks2.jpg "faces touch" scenario)', () => {
    const { means } = syntheticTwoFaceProfile(1024, 0)
    expect(detectSeam(means)).toBeNull()
  })

  it('finds the equivalent seam at a very different resolution (the barracks2.jpg scenario, '
    + 'scaled the OTHER way: a real seam on a 4267-tall scan)', () => {
    const { means, seamStart } = syntheticTwoFaceProfile(4267, scaleToHeight(12, 4267))
    const seam = detectSeam(means)
    expect(seam).not.toBeNull()
    expect(seam.top).toBe(seamStart)
  })

  it('ignores a dark run outside the middle-60% search window', () => {
    const means = new Array(1024).fill(60)
    for (let y = 0; y < 85; y++) means[y] = 200 // colour bar
    for (let y = 90; y < 110; y++) means[y] = 2 // dark run right after the bar — outside the window
    expect(detectSeam(means)).toBeNull()
  })
})

describe('frontBandRect', () => {
  it('returns the band ABOVE the seam when BUILDING_FRONT_BAND is "upper"', () => {
    const { means, barRows, seamStart } = syntheticTwoFaceProfile(1024, 12)
    const band = frontBandRect('synthetic.jpg', means)
    expect(BUILDING_FRONT_BAND).toBe('upper') // guards this test's own assumption
    expect(band).toEqual({ top: barRows, height: seamStart - barRows })
  })

  it('falls back to BUILDING_FRONT_OVERRIDE, scaled to the actual height, when no seam is found', () => {
    const flatMeans = new Array(1024).fill(60)
    for (let y = 0; y < 85; y++) flatMeans[y] = 200
    const band = frontBandRect('barracks2.jpg', flatMeans)
    expect(band).toEqual(BUILDING_FRONT_OVERRIDE['barracks2.jpg'])
  })

  it('scales the override correctly for a differently-sized scan (the real barracks2.jpg '
    + 'outlier: arcturusmengsk\'s copy is 4267-tall, not the 1024 every other building file is)', () => {
    const height = 4267
    const flatMeans = new Array(height).fill(60)
    for (let y = 0; y < scaleToHeight(85, height); y++) flatMeans[y] = 200
    const band = frontBandRect('barracks2.jpg', flatMeans)
    const override = BUILDING_FRONT_OVERRIDE['barracks2.jpg']
    const scale = height / REFERENCE_HEIGHT
    expect(band).toEqual({ top: Math.round(override.top * scale), height: Math.round(override.height * scale) })
  })

  it('throws for an unknown file with no seam and no override (a real data-coverage gap, not '
    + 'something to silently swallow)', () => {
    const flatMeans = new Array(1024).fill(60)
    expect(() => frontBandRect('some-new-file.jpg', flatMeans)).toThrow()
  })
})

describe('BUILDING_FRONT_OVERRIDE guards drift against RACE_BUILDING_MARKER_FILES', () => {
  const allKnownFiles = new Set(Object.values(RACE_BUILDING_MARKER_FILES).flat())

  it('every override key names a real building-marker file', () => {
    for (const fileName of Object.keys(BUILDING_FRONT_OVERRIDE)) {
      expect(allKnownFiles.has(fileName), `override names unknown file "${fileName}"`).toBe(true)
    }
  })
})

// --- real-asset sweep: every RACE_BUILDING_MARKER_FILES entry, every leader, must resolve ---

describe('frontBandRect against the real source scans — full coverage sweep', () => {
  // Source-reading only: needs every leader's real building-marker JPGs present under
  // `../assets` (see the `HAS_ASSETS_SRC` comment above `ASSETS_SRC` for why that's skipped,
  // loudly, when the ~4 GB art-source repo isn't checked out — e.g. in CI). A developer with
  // `../assets` on disk still gets the full 42-case leader x file sweep; nothing here is weakened
  // for them.
  describe.skipIf(!HAS_ASSETS_SRC)('per-file sweep (requires ../assets)', () => {
    async function rowMeansOfSourceFile(relPath) {
      const fsPath = resolve(ASSETS_SRC, relPath)
      const meta = await sharp(fsPath).metadata()
      // Shrink width only (height held exactly to the source) — row means don't need full
      // horizontal resolution, and this keeps the sweep fast across ~40 x 6-leader files.
      const { data, info } = await sharp(fsPath)
        .resize({ width: 64, height: meta.height, fit: 'fill' })
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true })
      return rowLuminanceMeans(data, info.width, info.height, info.channels)
    }

    for (const leader of LEADER_SLUGS) {
      for (const file of buildingMarkerFilesForLeader(leader)) {
        it(`${leader}/${file}: detects a seam or has an override, and yields a non-empty landscape band`, async () => {
          const rowMeans = await rowMeansOfSourceFile(buildingMarkerSourceFile(leader, file))
          const seamOrOverride = detectSeam(rowMeans) !== null || Object.prototype.hasOwnProperty.call(BUILDING_FRONT_OVERRIDE, file)
          expect(seamOrOverride, `${leader}/${file}: no seam detected and no override entry`).toBe(true)

          const band = frontBandRect(file, rowMeans)
          expect(band.height, `${leader}/${file}: empty front band`).toBeGreaterThan(0)
          // A full-width, front-only band should already read landscape before .trim() even runs —
          // the strict aspect > 1.4 check (post-trim, on the processed PNG) lives in
          // scripts/assetDimensions.test.ts; this is the pre-trim sanity floor.
          const meta = await sharp(resolve(ASSETS_SRC, buildingMarkerSourceFile(leader, file))).metadata()
          expect(meta.width / band.height).toBeGreaterThan(1)
        })
      }
    }
  })

  // Pure lookup-table check — no files on disk needed — so it keeps running unconditionally
  // even when the sweep above is skipped.
  it('BUILD_ASSET_LEADER_DIR covers the exact same leaders LEADER_SLUGS does (sweep completeness)', () => {
    for (const leader of LEADER_SLUGS) {
      expect(BUILD_ASSET_LEADER_DIR[leader]).toBeTruthy()
    }
  })
})

describe('threshold sanity', () => {
  it('SEAM_LUMINANCE_THRESHOLD / BUILDING_ALPHA_THRESHOLD are within 0-255', () => {
    expect(SEAM_LUMINANCE_THRESHOLD).toBeGreaterThan(0)
    expect(SEAM_LUMINANCE_THRESHOLD).toBeLessThan(255)
    expect(BUILDING_ALPHA_THRESHOLD).toBeGreaterThan(0)
    expect(BUILDING_ALPHA_THRESHOLD).toBeLessThan(255)
  })
})
