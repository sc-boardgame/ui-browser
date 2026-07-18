/**
 * Tests for the planet-marker filename parser and, more importantly, that the
 * hand-authored `PLANET_MANIFEST` (planetManifest.ts) actually matches the on-disk
 * filenames under assets/main/shared/marker/planetary/planets/ — so a future rename
 * of the source directory is caught here instead of silently producing a stale
 * manifest that render code trusts. See docs/agents/tasks/iteration2/01 §1.
 */
import { readdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  EXCLUDED_SPECIAL_PLANET_FILES,
  PLANET_MANIFEST,
  parsePlanetFilename,
} from './planetManifest'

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

describe('PLANET_MANIFEST matches the on-disk planet marker directory', () => {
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

  const onDiskFiles = readdirSync(PLANETS_DIR)

  it('finds files on disk (sanity — catches a bad path silently returning empty)', () => {
    expect(onDiskFiles.length).toBeGreaterThan(0)
  })

  it('every non-special on-disk file parses to an entry present in PLANET_MANIFEST', () => {
    const manifestByFile = new Map(PLANET_MANIFEST.map((e) => [e.sourceFile, e]))
    for (const file of onDiskFiles) {
      const parsed = parsePlanetFilename(file)
      if ('special' in parsed) {
        // Special planets (moria) are recorded as excluded, not in the manifest.
        expect(
          EXCLUDED_SPECIAL_PLANET_FILES.includes(file as never),
          `special file ${file} not in EXCLUDED_SPECIAL_PLANET_FILES`,
        ).toBe(true)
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
    const onDiskSet = new Set(onDiskFiles)
    for (const entry of PLANET_MANIFEST) {
      expect(
        onDiskSet.has(entry.sourceFile),
        `PLANET_MANIFEST entry ${entry.id} references missing file ${entry.sourceFile}`,
      ).toBe(true)
    }
  })

  it('excludes moria and typhon entirely from the manifest', () => {
    const ids = new Set(PLANET_MANIFEST.map((e) => e.id))
    expect(ids.has('moria')).toBe(false)
    expect(ids.has('typhon')).toBe(false)
  })

  it('manifest count matches on-disk count minus the two excluded specials', () => {
    expect(PLANET_MANIFEST.length).toBe(onDiskFiles.length - EXCLUDED_SPECIAL_PLANET_FILES.length)
  })
})
