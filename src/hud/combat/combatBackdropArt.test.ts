/**
 * combatBackdropArt.test.ts — cross-checks `COMBAT_BACKDROP_TABLE`/`COMBAT_BACKDROP_FILES` against
 * the REAL on-disk source tree (`../assets/main/shared/combatbg/`), mirroring
 * `planetManifest.test.ts`'s / `resourceArtManifest.test.ts`'s established precedent (same
 * `describe.skipIf(!HAS_ASSETS_SRC)` shape, so the suite degrades gracefully — not silently green —
 * when the art-source repo isn't checked out beside `ui-browser/`, e.g. in a worktree missing the
 * sibling `assets/` symlink).
 *
 * Acceptance this file proves (README/task acceptance list):
 *  - Every one of the 18 planets x its area indices resolves to a file that ACTUALLY EXISTS on
 *    disk — asserted against `readdirSync`, never a hardcoded expected-file list, so a typo (like
 *    the maintainer's own `desert:redish_minerals` one, already fixed in the table) or a genuinely
 *    missing asset fails here.
 *  - An unknown planet, and an area index beyond a planet's own row (including negative), both
 *    degrade to `null`.
 *  - The table is keyed on UI planet ids — spot-checked against the ids
 *    `src/engine/fixtures/playerView.ts` actually uses.
 */
import { existsSync, readdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  COMBAT_BACKDROP_FILES,
  COMBAT_BACKDROP_SOURCE_DIR,
  COMBAT_BACKDROP_TABLE,
  combatBackdropArt,
  combatBackdropSourceFile,
} from './combatBackdropArt'

const __dirname = dirname(fileURLToPath(import.meta.url))
// src/hud/combat -> ui-browser root is three levels up, then the repo-root `assets/` tree is a
// sibling of that (mirrors scripts/prep-assets.mjs's own ASSETS_SRC computation, and
// planetManifest.test.ts's/resourceArtManifest.test.ts's identical layout comment).
const UI_BROWSER_ROOT = resolve(__dirname, '..', '..', '..')
const COMBATBG_DIR = resolve(UI_BROWSER_ROOT, '..', 'assets', ...COMBAT_BACKDROP_SOURCE_DIR.split('/'))
const HAS_ASSETS_SRC = existsSync(COMBATBG_DIR)
if (!HAS_ASSETS_SRC) {
  console.warn(
    `::warning::art-source repo (${COMBATBG_DIR}) not checked out — skipping the on-disk `
    + 'cross-check in src/hud/combat/combatBackdropArt.test.ts (pure-lookup checks still run)',
  )
}

describe('combatBackdropArt / combatBackdropSourceFile — degrade to null, never throw', () => {
  it('an unknown planet id returns null from both resolvers', () => {
    expect(combatBackdropSourceFile('not-a-real-planet', 0)).toBeNull()
    expect(combatBackdropArt('not-a-real-planet', 0)).toBeNull()
  })

  it('a known planet with an area index past its own row returns null (not a wrapped/undefined index)', () => {
    // abaddon only lists 2 entries (a0, a1).
    expect(combatBackdropSourceFile('abaddon', 2)).toBeNull()
    expect(combatBackdropArt('abaddon', 99)).toBeNull()
  })

  it('a negative area index returns null (not the array\'s last entry via negative indexing)', () => {
    expect(combatBackdropSourceFile('abaddon', -1)).toBeNull()
    expect(combatBackdropArt('tarsonis', -1)).toBeNull()
  })

  it('the empty-string planet id (the documented not-a-real-planet sentinel elsewhere in this repo) returns null', () => {
    expect(combatBackdropArt('', 0)).toBeNull()
  })
})

describe('combatBackdropArt — resolves a real mapping to the expected public path shape', () => {
  it('a known (planet, areaIndex) resolves to /assets/combat/backdrops/<file>.png', () => {
    expect(combatBackdropArt('tarsonis', 0)).toBe('/assets/combat/backdrops/desert.png')
    expect(combatBackdropSourceFile('tarsonis', 0)).toBe('desert.png')
  })

  it('a planet that legitimately repeats the same file across two areas resolves both to that file', () => {
    expect(combatBackdropArt('bhekarro', 0)).toBe('/assets/combat/backdrops/desert_blueish_minerals.png')
    expect(combatBackdropArt('bhekarro', 2)).toBe('/assets/combat/backdrops/desert_blueish_minerals.png')
    // ...but a1 (in between) is a genuinely different file — not a repeat-everything bug.
    expect(combatBackdropArt('bhekarro', 1)).toBe('/assets/combat/backdrops/desert_blueish_gas.png')
  })

  it('the corrected chausara a2 entry resolves to the underscore filename, not the maintainer\'s colon typo', () => {
    expect(combatBackdropArt('chausara', 2)).toBe('/assets/combat/backdrops/desert_redish_minerals.png')
  })
})

describe('COMBAT_BACKDROP_TABLE — keyed on UI planet ids (verified against a real fixture, not assumed)', () => {
  it('covers every UI planet id src/engine/fixtures/playerView.ts actually uses', () => {
    // Mirrors this repo's own cross-check convention (e.g. resourceArtManifest.test.ts) rather than
    // importing the fixture module itself, which would pull in the whole fixture-building graph for
    // a one-line spelling check; the ids are copied from that file's own planetId('...') calls.
    for (const id of ['erebusstation', 'vyctorv', 'tarsonis', 'bhekarro']) {
      expect(Object.prototype.hasOwnProperty.call(COMBAT_BACKDROP_TABLE, id)).toBe(true)
    }
  })

  it('covers exactly the 18 planets the maintainer listed', () => {
    expect(Object.keys(COMBAT_BACKDROP_TABLE).sort()).toEqual(
      [
        'abaddon',
        'antigaprime',
        'avernusstation',
        'bhekarro',
        'braken',
        'chausara',
        'dylariv',
        'erebusstation',
        'gehennastation',
        'halcyon',
        'helios',
        'hydrax',
        'paladinobelt',
        'pridewater',
        'tarsonis',
        'torus',
        'typhon',
        'vyctorv',
      ].sort(),
    )
  })
})

describe.skipIf(!HAS_ASSETS_SRC)(
  'COMBAT_BACKDROP_TABLE matches the on-disk combatbg directory (requires ../assets)',
  () => {
    // Lazily computed (and memoized), not at describe-body scope: `describe.skipIf` still calls
    // this callback during collection to register its skipped children, so a `readdirSync` here
    // would throw even when assets are absent — planetManifest.test.ts's own established reason.
    let onDiskFilesCache: string[] | undefined
    function onDiskFiles(): string[] {
      if (!onDiskFilesCache) onDiskFilesCache = readdirSync(COMBATBG_DIR)
      return onDiskFilesCache
    }

    it('finds files on disk (sanity — catches a bad path silently returning empty)', () => {
      expect(onDiskFiles().length).toBeGreaterThan(0)
    })

    it('every (planet, areaIndex) pair in the table names a file that exists on disk — the core acceptance line', () => {
      const onDisk = new Set(onDiskFiles())
      for (const [planetId, files] of Object.entries(COMBAT_BACKDROP_TABLE)) {
        files.forEach((base, areaIndex) => {
          const file = combatBackdropSourceFile(planetId, areaIndex)
          expect(file, `${planetId} a${areaIndex}`).toBe(`${base}.png`)
          expect(onDisk.has(file!), `${planetId} a${areaIndex} -> missing on-disk file "${file}"`).toBe(
            true,
          )
        })
      }
    })

    it('COMBAT_BACKDROP_FILES (the prep-assets copy list) is exactly the on-disk directory contents', () => {
      // Every file this module says to copy really exists...
      const onDisk = new Set(onDiskFiles())
      for (const file of COMBAT_BACKDROP_FILES) {
        expect(onDisk.has(file), `COMBAT_BACKDROP_FILES references missing file "${file}"`).toBe(true)
      }
      // ...and the on-disk directory has no untracked-by-the-table extra/leftover file either, so a
      // future asset drop that isn't wired into any planet's row is caught here, not silently
      // skipped by prep-assets.
      expect(new Set(COMBAT_BACKDROP_FILES)).toEqual(onDisk)
    })

    it('COMBAT_BACKDROP_FILES has no duplicate entries (one copy per distinct file)', () => {
      expect(new Set(COMBAT_BACKDROP_FILES).size).toBe(COMBAT_BACKDROP_FILES.length)
    })
  },
)
