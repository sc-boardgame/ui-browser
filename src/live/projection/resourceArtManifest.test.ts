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

  /* ⚠ THIS TEST USED TO ASSERT THE OPPOSITE for five of these ids.
     It read "excludes the known manifest-only station planets and excluded specials" and required
     `avernusstation`, `gehennastation`, `hydrax`, `paladinobelt` and `moria` to be ABSENT — a
     faithful pin of the gap the manifest's header described, back when it was one. The maintainer
     reported the consequence (*"the resource cards for the new planets are not properly hooked
     up"* / *"it does not show the correct assets for moria in resource overview"*): with no entry,
     `resourceCardArt` returns `undefined` and `projectView.ts` falls back to a generic blank card.
     Closing the gap necessarily inverts the assertion, so the row is rewritten rather than
     deleted — the ids that must still stay out are pinned right beside the ones that must now be
     in, which is the property a bare deletion would have lost. */
  it('records every Brood War planet that HAS resource areas, at the engine`s own area indices', () => {
    const byPlanet = new Map<string, number[]>()
    for (const e of RESOURCE_ART_ENTRIES) {
      byPlanet.set(e.uiPlanetId, [...(byPlanet.get(e.uiPlanetId) ?? []), e.areaIndex].sort())
    }
    // Straight from `GalaxyFixtures.resourceCards()` (rulesEngine) — the authoritative
    // `(planetId, areaIndex)` rows for the Brood War tiles. An area the engine gives a resource
    // card but this manifest does not name is exactly the reported defect, one planet later.
    expect(byPlanet.get('avernusstation')).toEqual([0, 2])
    expect(byPlanet.get('gehennastation')).toEqual([1, 2])
    expect(byPlanet.get('hydrax')).toEqual([0, 2])
    expect(byPlanet.get('moria')).toEqual([0, 1, 2, 3])
    expect(byPlanet.get('paladinobelt')).toEqual([0, 2])
  })

  it('still excludes the two ids that genuinely have nothing to record', () => {
    const ids = new Set(RESOURCE_ART_ENTRIES.map((e) => e.uiPlanetId))
    // `erebusstation`: a real, mapped BW planet, but `GalaxyFixtures.resourceCards()` emits no row
    // for it and there is no "Erebus Station *.jpg" on disk — the engine and the card set agree
    // that it has no resource areas. NOT an outstanding gap; see the manifest's own entry list.
    // `typhon`: not a galaxy tile in either ruleset.
    for (const excluded of ['erebusstation', 'typhon']) {
      expect(ids.has(excluded), `${excluded} should not appear`).toBe(false)
    }
  })

  it('assigns each Brood War planet a distinct source file — no accidental reuse', () => {
    // Every BW assignment is FORCED (within each planet the cards differ in type or capacity), so
    // unlike Dylar IV/Torus there is no benign tie here and a duplicate would be a real mistake.
    const bw = RESOURCE_ART_ENTRIES.filter((e) =>
      ['avernusstation', 'gehennastation', 'hydrax', 'moria', 'paladinobelt'].includes(e.uiPlanetId),
    )
    const files = bw.map((e) => e.sourceBaseName)
    expect(new Set(files).size).toBe(files.length)
    expect(files.length).toBe(12)
  })

  it('Moria`s file numbers are NOT its area indices — the trap this manifest exists to avoid', () => {
    // Kept as an explicit row because it is the sharpest counterexample in the whole table: read
    // the numbers as area indices and all four Moria cards get the wrong art, plausibly.
    const moria = RESOURCE_ART_ENTRIES.filter((e) => e.uiPlanetId === 'moria')
    const byArea = new Map(moria.map((e) => [e.areaIndex, e.sourceBaseName]))
    expect(byArea.get(0)).toBe('Moria 2') // GAS 1
    expect(byArea.get(1)).toBe('Moria 3') // MINERAL 1
    expect(byArea.get(2)).toBe('Moria 4') // GAS 2
    expect(byArea.get(3)).toBe('Moria 1') // MINERAL 2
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
