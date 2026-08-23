/**
 * Tests for the planet-marker filename parser and, more importantly, that the
 * hand-authored `PLANET_MANIFEST` (planetManifest.ts) actually matches the on-disk
 * filenames under assets/main/shared/marker/planetary/planets/ — so a future rename
 * of the source directory is caught here instead of silently producing a stale
 * manifest that render code trusts. See docs/agents/tasks/iteration2/01 §1.
 */
import { existsSync, readdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  EXCLUDED_SPECIAL_PLANET_FILES,
  PLANET_MANIFEST,
  parsePlanetFilename,
} from './planetManifest'

const __dirname = dirname(fileURLToPath(import.meta.url))
// src/engine/fixtures -> ui-browser (or worktree) root is three levels up, then the
// repo-root `assets/` tree is a sibling of that (see scripts/prep-assets.mjs's own
// ASSETS_SRC computation, which this mirrors).
const UI_BROWSER_ROOT = resolve(__dirname, '..', '..', '..')
const PLANETS_DIR = resolve(
  UI_BROWSER_ROOT,
  '..',
  'assets',
  'main',
  'shared',
  'marker',
  'planetary',
  'planets',
)
const HAS_ASSETS_SRC = existsSync(PLANETS_DIR)
if (!HAS_ASSETS_SRC) {
  console.warn(
    `::warning::art-source repo (${PLANETS_DIR}) not checked out — skipping the on-disk `
    + 'cross-check in src/engine/fixtures/planetManifest.test.ts (parser checks still run)',
  )
}

describe('parsePlanetFilename', () => {
  it('parses a dashed name (name-DIRS-N)', () => {
    expect(parsePlanetFilename('bhekarro-UD-3.jpg')).toEqual({
      id: 'bhekarro',
      directions: ['U', 'D'],
      areaCount: 3,
    })
  })

  it('parses a dash-omitted name (nameDIRS-N)', () => {
    expect(parsePlanetFilename('dylarivULRD-4.jpg')).toEqual({
      id: 'dylariv',
      directions: ['U', 'L', 'R', 'D'],
      areaCount: 4,
    })
  })

  it('parses another dash-omitted name (pridewaterULD-3)', () => {
    expect(parsePlanetFilename('pridewaterULD-3.jpg')).toEqual({
      id: 'pridewater',
      directions: ['U', 'L', 'D'],
      areaCount: 3,
    })
  })

  it('parses the special name (moria-special-5)', () => {
    expect(parsePlanetFilename('moria-special-5.jpg')).toEqual({
      id: 'moria',
      special: true,
    })
  })

  it('parses a .png extension the same as .jpg (typhon-L-2.png)', () => {
    expect(parsePlanetFilename('typhon-L-2.png')).toEqual({
      id: 'typhon',
      directions: ['L'],
      areaCount: 2,
    })
  })

  it('parses a 2-direction dashed name (vyctorv-LRD-2)', () => {
    expect(parsePlanetFilename('vyctorv-LRD-2.jpg')).toEqual({
      id: 'vyctorv',
      directions: ['L', 'R', 'D'],
      areaCount: 2,
    })
  })
})

describe.skipIf(!HAS_ASSETS_SRC)('PLANET_MANIFEST matches the on-disk planet marker directory (requires ../assets)', () => {
  // Lazily computed (and memoized) rather than at describe-body scope: `describe.skipIf` still
  // calls this callback during collection to register its skipped children, so a `readdirSync`
  // here would throw even when assets are absent. Deferring it into `it()` bodies means it only
  // ever runs when the suite is actually going to execute.
  let onDiskFilesCache: string[] | undefined
  function onDiskFiles(): string[] {
    if (!onDiskFilesCache) onDiskFilesCache = readdirSync(PLANETS_DIR)
    return onDiskFilesCache
  }

  it('finds files on disk (sanity — catches a bad path silently returning empty)', () => {
    expect(onDiskFiles().length).toBeGreaterThan(0)
  })

  it('every non-special on-disk file parses to an entry present in PLANET_MANIFEST', () => {
    const manifestByFile = new Map(PLANET_MANIFEST.map((e) => [e.sourceFile, e]))
    for (const file of onDiskFiles()) {
      const parsed = parsePlanetFilename(file)
      if ('special' in parsed) {
        // A `-special-<N>` name encodes NO geometry, so it cannot be cross-checked against the
        // manifest the way every other filename is. Two outcomes are legitimate:
        //   - excluded outright (typhon — not a galaxy tile in either ruleset, so nothing
        //     supplies the numbers its name omits);
        //   - present in the manifest with `directions`/`areaCount` taken from the engine's
        //     `PlanetDef` instead of from the filename (moria) — those values are pinned
        //     against a real catalog export in `live/projection/planetIdMap.test.ts`, which is
        //     the only place that comparison is meaningful.
        const special = manifestByFile.get(file)
        if (special) {
          expect(special.id).toBe(parsed.id)
        } else {
          expect(
            EXCLUDED_SPECIAL_PLANET_FILES.includes(file as never),
            `special file ${file} is in neither PLANET_MANIFEST nor EXCLUDED_SPECIAL_PLANET_FILES`,
          ).toBe(true)
        }
        continue
      }
      // typhon is excluded despite not being "special" in the filename sense.
      if (parsed.id === 'typhon') {
        expect(EXCLUDED_SPECIAL_PLANET_FILES.includes(file as never)).toBe(true)
        continue
      }
      const entry = manifestByFile.get(file)
      expect(entry, `on-disk file ${file} (parsed id "${parsed.id}") has no PLANET_MANIFEST entry`)
        .toBeDefined()
      expect(entry!.id).toBe(parsed.id)
      expect(entry!.directions).toEqual(parsed.directions)
      expect(entry!.areaCount).toBe(parsed.areaCount)
    }
  })

  it('every PLANET_MANIFEST entry corresponds to a real on-disk file', () => {
    const onDiskSet = new Set(onDiskFiles())
    for (const entry of PLANET_MANIFEST) {
      expect(
        onDiskSet.has(entry.sourceFile),
        `PLANET_MANIFEST entry ${entry.id} references missing file ${entry.sourceFile}`,
      ).toBe(true)
    }
  })

  it('includes moria (geometry from the engine, not the filename) and still excludes typhon', () => {
    const ids = new Set(PLANET_MANIFEST.map((e) => e.id))
    expect(ids.has('moria')).toBe(true)
    expect(ids.has('typhon')).toBe(false)
  })

  it('manifest count matches on-disk count minus the excluded specials', () => {
    expect(PLANET_MANIFEST.length).toBe(onDiskFiles().length - EXCLUDED_SPECIAL_PLANET_FILES.length)
  })
})
