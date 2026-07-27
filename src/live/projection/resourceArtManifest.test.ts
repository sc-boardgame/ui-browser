/**
 * Cross-checks `resourceArtManifest.ts`'s hand-authored table against the actual on-disk source
 * tree (`../assets/main/shared/cards/Resources/`) and the copied public tree
 * (`public/assets/resources/cards/`), mirroring `planetManifest.test.ts`'s precedent.
 */
import { existsSync, readdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { PLANET_MANIFEST } from '../../engine/fixtures/planetManifest'
import {
  RESOURCE_ART_ENTRIES,
  resourceArtPath,
  resourceArtSlug,
  resourceCardArt,
} from './resourceArtManifest'

const __dirname = dirname(fileURLToPath(import.meta.url))
const UI_BROWSER_ROOT = resolve(__dirname, '..', '..', '..')
const RESOURCES_DIR = resolve(UI_BROWSER_ROOT, '..', 'assets', 'main', 'shared', 'cards', 'Resources')
const PUBLIC_ASSETS = resolve(UI_BROWSER_ROOT, 'public', 'assets')
const HAS_ASSETS_SRC = existsSync(RESOURCES_DIR)
if (!HAS_ASSETS_SRC) {
  console.warn(
    `::warning::art-source repo (${RESOURCES_DIR}) not checked out — skipping the on-disk `
    + 'source-file cross-check in src/live/projection/resourceArtManifest.test.ts (manifest-shape '
    + 'and public-path checks still run)',
  )
}

describe('resourceArtSlug', () => {
  it('lowercases and hyphenates spaces', () => {
    expect(resourceArtSlug('Antiga Prime 1')).toBe('antiga-prime-1')
    expect(resourceArtSlug('Abaddon')).toBe('abaddon')
    expect(resourceArtSlug('Vyctor V')).toBe('vyctor-v')
  })
})

describe('resourceArtPath', () => {
  it('appends -depleted before the extension when depleted', () => {
    expect(resourceArtPath('Antiga Prime 1', false)).toBe('/assets/resources/cards/antiga-prime-1.jpg')
    expect(resourceArtPath('Antiga Prime 1', true)).toBe(
      '/assets/resources/cards/antiga-prime-1-depleted.jpg',
    )
  })
})

describe('resourceCardArt', () => {
  it('resolves a verified (planet, area) pair, honoring depleted', () => {
    expect(resourceCardArt('bhekarro', 1, false)).toBe('/assets/resources/cards/bhekar-ro-3.jpg')
    expect(resourceCardArt('bhekarro', 1, true)).toBe('/assets/resources/cards/bhekar-ro-3-depleted.jpg')
  })

  it('degrades to undefined for an unmapped (planet, area) pair', () => {
    expect(resourceCardArt('bhekarro', 99, false)).toBeUndefined()
    expect(resourceCardArt('notaplanet', 0, false)).toBeUndefined()
  })
})

describe('RESOURCE_ART_ENTRIES', () => {
  it('has no duplicate (uiPlanetId, areaIndex) keys', () => {
    const keys = RESOURCE_ART_ENTRIES.map((e) => `${e.uiPlanetId}|${e.areaIndex}`)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('every uiPlanetId is a real PLANET_MANIFEST entry (no station/manifest-only extras)', () => {
    const manifestIds = new Set(PLANET_MANIFEST.map((p) => p.id))
    for (const e of RESOURCE_ART_ENTRIES) {
      expect(manifestIds.has(e.uiPlanetId), `${e.uiPlanetId} not in PLANET_MANIFEST`).toBe(true)
    }
  })

  it('excludes the known manifest-only station planets and excluded specials', () => {
    const ids = new Set(RESOURCE_ART_ENTRIES.map((e) => e.uiPlanetId))
    for (const excluded of [
      'avernusstation',
      'gehennastation',
      'hydrax',
      'paladinobelt',
      'moria',
      'typhon',
    ]) {
      expect(ids.has(excluded), `${excluded} should not appear (manifest-only/excluded)`).toBe(false)
    }
  })
})

describe.skipIf(!HAS_ASSETS_SRC)('RESOURCE_ART_ENTRIES source files exist on disk (requires ../assets)', () => {
  // Lazily computed (and memoized) rather than at describe-body scope: `describe.skipIf` still
  // calls this callback during collection to register its skipped children, so a `readdirSync`
  // here would throw even when assets are absent. Deferring it into `it()` bodies means it only
  // ever runs when the suite is actually going to execute.
  let onDiskFilesCache: Set<string> | undefined
  function onDiskFiles(): Set<string> {
    if (!onDiskFilesCache) onDiskFilesCache = new Set(readdirSync(RESOURCES_DIR))
    return onDiskFilesCache
  }

  it('finds files on disk (sanity — catches a bad path silently returning empty)', () => {
    expect(onDiskFiles().size).toBeGreaterThan(0)
  })

  for (const entry of RESOURCE_ART_ENTRIES) {
    it(`${entry.uiPlanetId} area${entry.areaIndex}: "${entry.sourceBaseName}.jpg" (+ _depleted) exist`, () => {
      expect(onDiskFiles().has(`${entry.sourceBaseName}.jpg`), `missing ${entry.sourceBaseName}.jpg`).toBe(
        true,
      )
      expect(
        onDiskFiles().has(`${entry.sourceBaseName}_depleted.jpg`),
        `missing ${entry.sourceBaseName}_depleted.jpg`,
      ).toBe(true)
    })
  }
})

describe('RESOURCE_ART_ENTRIES public paths exist (run npm run prep-assets)', () => {
  for (const entry of RESOURCE_ART_ENTRIES) {
    it(`${entry.uiPlanetId} area${entry.areaIndex}: both public variants exist`, () => {
      for (const depleted of [false, true]) {
        const relPath = resourceArtPath(entry.sourceBaseName, depleted).replace(/^\/assets\//, '')
        const fsPath = resolve(PUBLIC_ASSETS, relPath)
        expect(existsSync(fsPath), `expected public/assets/${relPath} to exist`).toBe(true)
      }
    })
  }
})
