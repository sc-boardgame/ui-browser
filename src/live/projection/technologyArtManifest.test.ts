/**
 * Cross-checks `technologyArtManifest.ts`'s hand-authored table against the actual on-disk source
 * tree (`../assets/main/<race source leader>/cards/technology/`) and the copied public tree
 * (`public/assets/cards/technology/<race>/`), mirroring `cardArtManifest.test.ts`'s and
 * `eventCardArtManifest.test.ts`'s precedent: a future rename/removal upstream is caught here
 * rather than silently producing a stale manifest a future `projectCatalog.ts` consumer would
 * trust.
 *
 * The on-disk SOURCE cross-check self-skips when `../assets` isn't checked out (commit
 * `5faa30f`'s established convention — CI's verify job has no asset tree, and a test that fails
 * there is worse than no test). The PUBLIC-path check does NOT self-skip: `public/assets/` is
 * tracked in git in this repo (deliberately — see `scripts/prep-assets.mjs`'s header), so once
 * `npm run prep-assets` has been run and its output committed, those files are always present,
 * checkout or no checkout.
 */
import { existsSync, readdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { Race } from '../../engine/types'
import {
  TECHNOLOGY_ART_ENTRIES,
  TECHNOLOGY_RACES,
  TECHNOLOGY_SOURCE_LEADER,
  technologyArt,
  technologyArtByRace,
  technologyArtPath,
  technologyArtSlug,
  technologySourceDir,
  technologySourceFile,
} from './technologyArtManifest'

const __dirname = dirname(fileURLToPath(import.meta.url))
// src/live/projection -> ui-browser (or worktree) root is three levels up, then the repo-root
// `assets/` tree is a sibling of that (mirrors scripts/prep-assets.mjs's own ASSETS_SRC).
const UI_BROWSER_ROOT = resolve(__dirname, '..', '..', '..')
const ASSETS_SRC = resolve(UI_BROWSER_ROOT, '..', 'assets', 'main')
const PUBLIC_ASSETS = resolve(UI_BROWSER_ROOT, 'public', 'assets')
const HAS_ASSETS_SRC = existsSync(ASSETS_SRC)
if (!HAS_ASSETS_SRC) {
  console.warn(
    `::warning::art-source repo (${ASSETS_SRC}) not checked out — skipping the on-disk source-dir `
    + 'cross-check in src/live/projection/technologyArtManifest.test.ts (manifest-shape and '
    + 'public-path checks still run)',
  )
}

describe('technologyArtSlug', () => {
  it('lowercases and hyphenates spaces', () => {
    expect(technologyArtSlug('Increased Carrier Capacity')).toBe('increased-carrier-capacity')
  })

  it('trims leading/trailing punctuation', () => {
    expect(technologyArtSlug('EMP Shockwave')).toBe('emp-shockwave')
  })
})

describe('technologyArtPath', () => {
  it('is race-keyed, not leader-keyed', () => {
    expect(technologyArtPath('protoss', 'Cloaking Field')).toBe(
      '/assets/cards/technology/protoss/cloaking-field.jpg',
    )
    expect(technologyArtPath('terran', 'Cloaking Field')).toBe(
      '/assets/cards/technology/terran/cloaking-field.jpg',
    )
  })
})

describe('technologyArtByRace', () => {
  it('resolves a real base-game technology to its race-scoped art path', () => {
    expect(technologyArtByRace('protoss', 'Recall')).toBe('/assets/cards/technology/protoss/recall.jpg')
    expect(technologyArtByRace('zerg', 'Burrow')).toBe('/assets/cards/technology/zerg/burrow.jpg')
  })

  it('the SAME printed name resolves to DIFFERENT paths across races (the two Cloaking Fields)', () => {
    const protossPath = technologyArtByRace('protoss', 'Cloaking Field')
    const terranPath = technologyArtByRace('terran', 'Cloaking Field')
    expect(protossPath).toBeDefined()
    expect(terranPath).toBeDefined()
    expect(protossPath).not.toBe(terranPath)
  })

  it('degrades to undefined for a name not in that race (e.g. a Terran-only name asked of Protoss)', () => {
    expect(technologyArtByRace('protoss', 'Bunker')).toBeUndefined()
  })

  it('degrades to undefined for a combat/event printed name', () => {
    expect(technologyArtByRace('terran', 'Terran Combat 1')).toBeUndefined()
    expect(technologyArtByRace('terran', 'Aggressive Strategy')).toBeUndefined()
  })
})

describe('technologyArt (leader-keyed lookup — the tile-renderer API)', () => {
  it('resolves via either of a race\'s two leaders to the SAME race-scoped path', () => {
    expect(technologyArt('aldaris', 'Recall')).toBe('/assets/cards/technology/protoss/recall.jpg')
    expect(technologyArt('tassadar', 'Recall')).toBe('/assets/cards/technology/protoss/recall.jpg')
  })

  it("resolves arcturusmengsk (no technology/ directory of its own) via jimraynor's race art", () => {
    expect(technologyArt('arcturusmengsk', 'Bunker')).toBe('/assets/cards/technology/terran/bunker.jpg')
    expect(technologyArt('jimraynor', 'Bunker')).toBe('/assets/cards/technology/terran/bunker.jpg')
  })

  it('degrades to undefined for an unrecognized printed name', () => {
    expect(technologyArt('jimraynor', 'Not A Real Technology')).toBeUndefined()
  })
})

describe('TECHNOLOGY_ART_ENTRIES', () => {
  it('has exactly 36 entries: 11 protoss + 12 terran + 13 zerg', () => {
    expect(TECHNOLOGY_ART_ENTRIES.length).toBe(36)
    const byRace = { terran: 0, protoss: 0, zerg: 0 } as Record<Race, number>
    for (const e of TECHNOLOGY_ART_ENTRIES) byRace[e.race]++
    expect(byRace).toEqual({ terran: 12, protoss: 11, zerg: 13 })
  })

  it('every (race, printedName) pair is unique — no duplicate manifest rows', () => {
    const seen = new Set<string>()
    for (const e of TECHNOLOGY_ART_ENTRIES) {
      const key = `${e.race}|${e.printedName}`
      expect(seen.has(key), `duplicate manifest row for ${key}`).toBe(false)
      seen.add(key)
    }
  })

  it('every entry resolves through technologyArtByRace to its own computed path', () => {
    for (const e of TECHNOLOGY_ART_ENTRIES) {
      expect(technologyArtByRace(e.race, e.printedName)).toBe(technologyArtPath(e.race, e.printedName))
    }
  })
})

describe('TECHNOLOGY_SOURCE_LEADER / technologySourceDir', () => {
  it('picks exactly one leader per race, matching the header\'s documented choice', () => {
    expect(TECHNOLOGY_SOURCE_LEADER).toEqual({
      protoss: 'aldaris',
      terran: 'jimraynor',
      zerg: 'theovermind',
    })
  })

  it('every race has a resolvable source directory', () => {
    for (const race of TECHNOLOGY_RACES) {
      expect(technologySourceDir(race)).toMatch(/cards\/technology$/)
    }
  })

  it("terran's source dir is jimraynor's, never arcturusmengsk's (which has none)", () => {
    expect(technologySourceDir('terran')).toBe('terran/jimraynor/cards/technology')
  })
})

describe.skipIf(!HAS_ASSETS_SRC)(
  'TECHNOLOGY_ART_ENTRIES matches the on-disk source directories (requires ../assets)',
  () => {
    // Lazily computed (and memoized) rather than at describe-body scope: `describe.skipIf` still
    // calls this callback during collection to register its skipped children, so a `readdirSync`
    // here would throw even when assets are absent. Deferring it into `it()` bodies means it only
    // ever runs when the suite is actually going to execute (5faa30f's established fix).
    const onDiskCache = new Map<Race, Set<string>>()
    function onDiskFiles(race: Race): Set<string> {
      let files = onDiskCache.get(race)
      if (!files) {
        const dir = resolve(ASSETS_SRC, technologySourceDir(race))
        files = new Set(readdirSync(dir))
        onDiskCache.set(race, files)
      }
      return files
    }

    it('finds files on disk for every race (sanity — catches a bad path silently returning empty)', () => {
      for (const race of TECHNOLOGY_RACES) expect(onDiskFiles(race).size).toBeGreaterThan(0)
    })

    for (const entry of TECHNOLOGY_ART_ENTRIES) {
      it(`${entry.race}/${entry.printedName}: "${entry.sourceFile}" exists in ${technologySourceDir(entry.race)}/`, () => {
        expect(
          onDiskFiles(entry.race).has(entry.sourceFile),
          `missing ${technologySourceDir(entry.race)}/${entry.sourceFile}`,
        ).toBe(true)
      })
    }

    it('every entry\'s sourceFile matches technologySourceFile(race, printedName)', () => {
      for (const entry of TECHNOLOGY_ART_ENTRIES) {
        expect(technologySourceFile(entry.race, entry.printedName)).toBe(entry.sourceFile)
      }
    })
  },
)

describe('TECHNOLOGY_ART_ENTRIES paths exist under public/assets (run npm run prep-assets)', () => {
  for (const entry of TECHNOLOGY_ART_ENTRIES) {
    it(`${entry.race}/${entry.printedName}: copied file exists`, () => {
      const relPath = technologyArtPath(entry.race, entry.printedName).replace(/^\/assets\//, '')
      const fsPath = resolve(PUBLIC_ASSETS, relPath)
      expect(existsSync(fsPath), `expected public/assets/${relPath} to exist`).toBe(true)
    })
  }
})
