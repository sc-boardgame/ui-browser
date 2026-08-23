/**
 * Cross-checks `technologyArtManifest.ts`'s hand-authored table against the actual on-disk source
 * tree (`../assets/main/<race>/<leader>/cards/technology/`) and the copied public tree
 * (`public/assets/cards/technology/<leader>/`), mirroring `cardArtManifest.test.ts`'s and
 * `eventCardArtManifest.test.ts`'s precedent: a future rename/removal upstream is caught here
 * rather than silently producing a stale manifest `projectCatalog.ts` would trust.
 *
 * Reworked post-iteration-6 alongside the manifest itself (art is now per FACTION and per printed
 * COPY — see that file's header for both corrections). The on-disk check is correspondingly
 * stronger: as well as "every listed file exists", it now asserts **exhaustiveness in the other
 * direction** — every file in each of the six real directories is either claimed by an entry or
 * listed in `TECHNOLOGY_EXCLUDED_SOURCE_FILES`, so a newly-added scan upstream can't be silently
 * ignored the way `arcturusmengsk`'s whole directory was.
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
import { COMBAT_CARD_LEADERS } from './cardArtManifest'
import type { CombatCardLeader } from './cardArtManifest'
import {
  TECHNOLOGY_ART_ENTRIES,
  TECHNOLOGY_EXCLUDED_SOURCE_FILES,
  assignTechnologyArtVariants,
  technologyArt,
  technologyArtPath,
  technologyArtPrintedValues,
  technologyArtSlug,
  technologyBaseSourceDir,
  technologySourceDir,
  technologySourceFiles,
} from './technologyArtManifest'

const __dirname = dirname(fileURLToPath(import.meta.url))
// src/live/projection -> ui-browser (or worktree) root is three levels up, then the repo-root
// `assets/` tree is a sibling of that (mirrors scripts/prep-assets.mjs's own ASSETS_SRC).
const UI_BROWSER_ROOT = resolve(__dirname, '..', '..', '..')
const ASSETS_SRC = resolve(UI_BROWSER_ROOT, '..', 'assets', 'main')
/** The replaced-base printings live OUTSIDE `main/` — see `technologyBaseSourceDir`. */
const ASSETS_ROOT = resolve(UI_BROWSER_ROOT, '..', 'assets')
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

describe('technologyArtPath — leader-keyed and copy-numbered', () => {
  it('keys on the FACTION, not the race — the two leaders of a race never share a file', () => {
    expect(technologyArtPath('aldaris', 'Recall', 0)).toBe('/assets/cards/technology/aldaris/recall-1.jpg')
    expect(technologyArtPath('tassadar', 'Recall', 0)).toBe('/assets/cards/technology/tassadar/recall-1.jpg')
  })

  it('numbers every copy from 1, including a single-copy design', () => {
    expect(technologyArtPath('jimraynor', 'Yamato Gun', 1)).toBe(
      '/assets/cards/technology/jimraynor/yamato-gun-2.jpg',
    )
    expect(technologyArtPath('jimraynor', 'Nuke', 0)).toBe('/assets/cards/technology/jimraynor/nuke-1.jpg')
  })
})

describe('technologyArt', () => {
  it('resolves a real base-game technology to its own faction-scoped, copy-numbered path', () => {
    expect(technologyArt('aldaris', 'Recall')).toBe('/assets/cards/technology/aldaris/recall-1.jpg')
    expect(technologyArt('theovermind', 'Burrow', 1)).toBe('/assets/cards/technology/theovermind/burrow-2.jpg')
  })

  it('resolves arcturusmengsk from its OWN directory, not jimraynor\'s (correction 1)', () => {
    expect(technologyArt('arcturusmengsk', 'Bunker')).toBe(
      '/assets/cards/technology/arcturusmengsk/bunker-1.jpg',
    )
    expect(technologyArt('jimraynor', 'Bunker')).toBe('/assets/cards/technology/jimraynor/bunker-1.jpg')
  })

  it('the SAME printed name resolves to DIFFERENT paths across races (the two Cloaking Fields)', () => {
    expect(technologyArt('aldaris', 'Cloaking Field')).not.toBe(technologyArt('jimraynor', 'Cloaking Field'))
  })

  it('degrades to undefined for a name that faction does not print', () => {
    expect(technologyArt('aldaris', 'Bunker')).toBeUndefined()
  })

  it('degrades to undefined for a combat/event printed name', () => {
    expect(technologyArt('jimraynor', 'Terran Combat 1')).toBeUndefined()
    expect(technologyArt('jimraynor', 'Aggressive Strategy')).toBeUndefined()
  })

  it('degrades to undefined for a copy index past that design\'s last scanned copy', () => {
    expect(technologyArt('jimraynor', 'Nuke', 1)).toBeUndefined()
    expect(technologyArt('jimraynor', 'Nuke', -1)).toBeUndefined()
  })
})

describe('technologyArtPrintedValues', () => {
  it('reads the printed attack-health pair a filename carries', () => {
    expect(technologyArtPrintedValues('Yamato Gun 10-9.jpg')).toEqual({ attack: 10, health: 9 })
    expect(technologyArtPrintedValues('increasedcarriercapacity9-8.jpg')).toEqual({ attack: 9, health: 8 })
  })

  it('tolerates a trailing copy number after the pair (the upstream duplicate-name convention)', () => {
    expect(technologyArtPrintedValues('Improved Flyer Attack 9-8 2.jpg')).toEqual({ attack: 9, health: 8 })
  })

  it('is undefined for a filename with no value pair — a plain copy number is not one', () => {
    expect(technologyArtPrintedValues('Nuke.jpg')).toBeUndefined()
    expect(technologyArtPrintedValues('Bunker 2.jpg')).toBeUndefined()
  })
})

describe('assignTechnologyArtVariants — one file per printed copy (correction 2)', () => {
  it('matches each copy to the file printing ITS OWN values, regardless of catalog order', () => {
    // jimraynor's Yamato Gun files are ['... 9-9.jpg', '... 10-9.jpg']; ask in the other order.
    const paths = assignTechnologyArtVariants('jimraynor', 'Yamato Gun', [
      { major: { attack: 10, health: 9 } },
      { major: { attack: 9, health: 9 } },
    ])
    expect(paths).toEqual([
      '/assets/cards/technology/jimraynor/yamato-gun-2.jpg',
      '/assets/cards/technology/jimraynor/yamato-gun-1.jpg',
    ])
  })

  it('gives all three Increased Carrier Capacity copies distinct, value-matched faces', () => {
    const paths = assignTechnologyArtVariants('aldaris', 'Increased Carrier Capacity', [
      { major: { attack: 9, health: 8 } },
      { major: { attack: 9, health: 9 } },
      { major: { attack: 10, health: 9 } },
    ])
    expect(paths).toEqual([
      '/assets/cards/technology/aldaris/increased-carrier-capacity-1.jpg',
      '/assets/cards/technology/aldaris/increased-carrier-capacity-2.jpg',
      '/assets/cards/technology/aldaris/increased-carrier-capacity-3.jpg',
    ])
    expect(new Set(paths).size).toBe(3)
  })

  it('falls back to fill-in-order for a copy whose values no filename carries (the Siege Mode case)', () => {
    // Catalog prints 8/8 and 9/8; the files are named `8-9` and `9-8`. The 9/8 copy value-matches
    // its own file, and the 8/8 copy takes the leftover rather than rendering nothing at all.
    const paths = assignTechnologyArtVariants('jimraynor', 'Siege Mode', [
      { major: { attack: 8, health: 8 } },
      { major: { attack: 9, health: 8 } },
    ])
    expect(paths).toEqual([
      '/assets/cards/technology/jimraynor/siege-mode-1.jpg',
      '/assets/cards/technology/jimraynor/siege-mode-2.jpg',
    ])
  })

  it('fills valueless copies (reinforcement / play-area designs) in order', () => {
    expect(assignTechnologyArtVariants('jimraynor', 'Bunker', [{}, {}])).toEqual([
      '/assets/cards/technology/jimraynor/bunker-1.jpg',
      '/assets/cards/technology/jimraynor/bunker-2.jpg',
    ])
  })

  it('shares the last file when the catalog has more copies than the directory has scans', () => {
    // arcturusmengsk ships one Bunker scan for two identical printed copies — see the manifest
    // header: sharing is honest here, because nothing but the CardId distinguishes them.
    expect(assignTechnologyArtVariants('arcturusmengsk', 'Bunker', [{}, {}])).toEqual([
      '/assets/cards/technology/arcturusmengsk/bunker-1.jpg',
      '/assets/cards/technology/arcturusmengsk/bunker-1.jpg',
    ])
  })

  it('degrades to undefined for a design the manifest does not carry — never a guessed path', () => {
    expect(assignTechnologyArtVariants('jimraynor', 'Not A Real Technology', [{}, {}])).toEqual([
      undefined,
      undefined,
    ])
  })

  it('returns exactly one entry per input copy, in the same order', () => {
    expect(assignTechnologyArtVariants('theovermind', 'Burrow', [{}, {}, {}]).length).toBe(3)
    expect(assignTechnologyArtVariants('theovermind', 'Burrow', []).length).toBe(0)
  })
})

describe('TECHNOLOGY_ART_ENTRIES', () => {
  it('covers all six factions, with that race\'s printed design count each', () => {
    const byLeader = new Map<CombatCardLeader, number>()
    for (const e of TECHNOLOGY_ART_ENTRIES) byLeader.set(e.leader, (byLeader.get(e.leader) ?? 0) + 1)
    // Protoss and Zerg gained one row each: Brood War RENAMED one of their designs, so the base
    // printing and the expansion's replacement are two entries rather than one design with two
    // variants (`Summon Archon` / `Summon Archon and Dark Archon`, `Guardian Aspect` /
    // `Guardian And Devourer Aspect`). Terran's two reprints kept their names and so stayed one
    // row apiece, carrying `baseSourceFiles`.
    // Now covers BOTH rulesets' designs, not just the base game's. Terran +5 Brood War-only,
    // Protoss +6, Zerg +5 (+1 more for queenofblades, whose `Psionic Storm and Cloaking` the
    // catalog gives to KERRIGAN alone).
    expect(Object.fromEntries(byLeader)).toEqual({
      arcturusmengsk: 17,
      jimraynor: 17,
      aldaris: 18,
      tassadar: 18,
      queenofblades: 20,
      theovermind: 19,
    })
  })

  it('every (leader, printedName) pair is unique — no duplicate manifest rows', () => {
    const seen = new Set<string>()
    for (const e of TECHNOLOGY_ART_ENTRIES) {
      const key = `${e.leader}|${e.printedName}`
      expect(seen.has(key), `duplicate manifest row for ${key}`).toBe(false)
      seen.add(key)
    }
  })

  it('every entry lists at least one source file, and no file twice within an entry', () => {
    for (const e of TECHNOLOGY_ART_ENTRIES) {
      // A design Brood War renamed away has no CURRENT printing at all — its only face is the
      // base-game one — so the claim is "at least one file across both printings", not "at least
      // one `sourceFiles`". An entry with neither would be a row that can never resolve art.
      const all = [...e.sourceFiles, ...(e.baseSourceFiles ?? [])]
      expect(all.length, `${e.leader}/${e.printedName} lists no source file at all`).toBeGreaterThan(0)
      expect(new Set(e.sourceFiles).size, `${e.leader}/${e.printedName} repeats a source file`).toBe(
        e.sourceFiles.length,
      )
      expect(
        new Set(e.baseSourceFiles ?? []).size,
        `${e.leader}/${e.printedName} repeats a base source file`,
      ).toBe((e.baseSourceFiles ?? []).length)
    }
  })

  it('only the designs Brood War renamed have an empty sourceFiles', () => {
    const renamed = TECHNOLOGY_ART_ENTRIES.filter((e) => e.sourceFiles.length === 0)
    // `Improved Flyer Attack` joins them: Brood War's reprint is spelled with a lowercase 'a'
    // in the catalog, which makes it a separate design with its own entry.
    expect(renamed.map((e) => `${e.leader}/${e.printedName}`).sort()).toEqual([
      'aldaris/Summon Archon',
      'queenofblades/Guardian Aspect',
      'queenofblades/Improved Flyer Attack',
      'tassadar/Summon Archon',
      'theovermind/Guardian Aspect',
      'theovermind/Improved Flyer Attack',
    ])
    // ...and each of them still has a base printing to fall back on, or it renders nothing.
    for (const e of renamed) expect(e.baseSourceFiles?.length ?? 0).toBeGreaterThan(0)
  })

  it('no source file is claimed by two different entries of the same leader', () => {
    const seen = new Set<string>()
    for (const e of TECHNOLOGY_ART_ENTRIES) {
      for (const f of e.sourceFiles) {
        const key = `${e.leader}|${f}`
        expect(seen.has(key), `${key} is claimed twice`).toBe(false)
        seen.add(key)
      }
    }
  })

  it('every entry resolves through technologySourceFiles/technologyArt to its own computed path', () => {
    for (const e of TECHNOLOGY_ART_ENTRIES) {
      expect(technologySourceFiles(e.leader, e.printedName)).toEqual(e.sourceFiles)
      e.sourceFiles.forEach((_, i) => {
        expect(technologyArt(e.leader, e.printedName, i)).toBe(technologyArtPath(e.leader, e.printedName, i))
      })
    }
  })
})

describe('technologySourceDir', () => {
  it('points at each leader\'s OWN directory', () => {
    expect(technologySourceDir('arcturusmengsk')).toBe('terran/arcturusmengsk/cards/technology')
    expect(technologySourceDir('tassadar')).toBe('protoss/tassadar/cards/technology')
    for (const leader of COMBAT_CARD_LEADERS) {
      expect(technologySourceDir(leader)).toMatch(/cards\/technology$/)
    }
  })
})

describe.skipIf(!HAS_ASSETS_SRC)(
  'TECHNOLOGY_ART_ENTRIES matches the on-disk source directories (requires ../assets)',
  () => {
    // Lazily computed (and memoized) rather than at describe-body scope: `describe.skipIf` still
    // calls this callback during collection to register its skipped children, so a `readdirSync`
    // here would throw even when assets are absent. Deferring it into `it()` bodies means it only
    // ever runs when the suite is actually going to execute (5faa30f's established fix).
    const onDiskCache = new Map<CombatCardLeader, Set<string>>()
    function onDiskFiles(leader: CombatCardLeader): Set<string> {
      let files = onDiskCache.get(leader)
      if (!files) {
        files = new Set(readdirSync(resolve(ASSETS_SRC, technologySourceDir(leader))))
        onDiskCache.set(leader, files)
      }
      return files
    }

    it('finds files on disk for every leader — including arcturusmengsk, which now has its own', () => {
      for (const leader of COMBAT_CARD_LEADERS) expect(onDiskFiles(leader).size).toBeGreaterThan(0)
    })

    for (const entry of TECHNOLOGY_ART_ENTRIES) {
      it(`${entry.leader}/${entry.printedName}: every listed source file exists`, () => {
        for (const file of entry.sourceFiles) {
          expect(
            onDiskFiles(entry.leader).has(file),
            `missing ${technologySourceDir(entry.leader)}/${file}`,
          ).toBe(true)
        }
      })
    }

    it('every file on disk is either claimed by an entry or explicitly excluded (exhaustiveness)', () => {
      for (const leader of COMBAT_CARD_LEADERS) {
        const claimed = new Set<string>()
        for (const e of TECHNOLOGY_ART_ENTRIES) {
          if (e.leader === leader) for (const f of e.sourceFiles) claimed.add(f)
        }
        for (const f of TECHNOLOGY_EXCLUDED_SOURCE_FILES[leader]) claimed.add(f)
        const unaccounted = [...onDiskFiles(leader)].filter((f) => !claimed.has(f))
        expect(unaccounted, `unaccounted files in ${technologySourceDir(leader)}`).toEqual([])
      }
    })

    it('every explicitly-excluded file really is on disk (a stale exclusion is also drift)', () => {
      for (const leader of COMBAT_CARD_LEADERS) {
        for (const f of TECHNOLOGY_EXCLUDED_SOURCE_FILES[leader]) {
          expect(onDiskFiles(leader).has(f), `stale exclusion ${technologySourceDir(leader)}/${f}`).toBe(true)
        }
      }
    })
  },
)

describe('TECHNOLOGY_ART_ENTRIES paths exist under public/assets (run npm run prep-assets)', () => {
  for (const entry of TECHNOLOGY_ART_ENTRIES) {
    it(`${entry.leader}/${entry.printedName}: every copied file exists`, () => {
      entry.sourceFiles.forEach((_, i) => {
        const relPath = technologyArtPath(entry.leader, entry.printedName, i).replace(/^\/assets\//, '')
        expect(existsSync(resolve(PUBLIC_ASSETS, relPath)), `expected public/assets/${relPath} to exist`).toBe(
          true,
        )
      })
    })
  }
})

/**
 * The Brood War reprint split. `assignTechnologyArtVariants` now partitions a design's copies on
 * `availability` before matching them to files, because a reprinted design's BASE and BROOD WAR
 * copies arrive in ONE group and draw from two different directories.
 */
describe('base (pre-Brood-War) printings', () => {
  it('gives a reprinted design base and Brood War copies different faces', () => {
    // Terran Siege Mode: catalog carries BASE 8/8 + 9/8 and BROOD_WAR 8/9 + 9/8, in that order.
    const paths = assignTechnologyArtVariants('arcturusmengsk', 'Siege Mode', [
      { major: { attack: 8, health: 8 }, availability: 'BASE_ONLY' },
      { major: { attack: 9, health: 8 }, availability: 'BASE_ONLY' },
      { major: { attack: 8, health: 9 }, availability: 'BROOD_WAR_ONLY' },
      { major: { attack: 9, health: 8 }, availability: 'BROOD_WAR_ONLY' },
    ])
    expect(paths).toEqual([
      '/assets/cards/technology/arcturusmengsk/siege-mode-base-1.jpg',
      '/assets/cards/technology/arcturusmengsk/siege-mode-base-2.jpg',
      '/assets/cards/technology/arcturusmengsk/siege-mode-1.jpg',
      '/assets/cards/technology/arcturusmengsk/siege-mode-2.jpg',
    ])
    // No file is served to both printings.
    expect(new Set(paths).size).toBe(4)
  })

  it('value-matches every base copy exactly - the old "upstream misnaming" was this bug', () => {
    // Against the BASE files, 8/8 takes `Siege Mode 8-8.jpg` outright instead of falling through
    // to a leftover. Order-independence is the proof: reverse the copies and each still gets its
    // own file rather than being filled positionally.
    const reversed = assignTechnologyArtVariants('arcturusmengsk', 'Siege Mode', [
      { major: { attack: 9, health: 8 }, availability: 'BASE_ONLY' },
      { major: { attack: 8, health: 8 }, availability: 'BASE_ONLY' },
    ])
    expect(reversed).toEqual([
      '/assets/cards/technology/arcturusmengsk/siege-mode-base-2.jpg',
      '/assets/cards/technology/arcturusmengsk/siege-mode-base-1.jpg',
    ])
  })

  it('resolves all three Increased Reaver Capacity base copies to their own files', () => {
    const paths = assignTechnologyArtVariants('aldaris', 'Increased Reaver Capacity', [
      { major: { attack: 9, health: 7 }, availability: 'BASE_ONLY' },
      { major: { attack: 9, health: 8 }, availability: 'BASE_ONLY' },
      { major: { attack: 10, health: 8 }, availability: 'BASE_ONLY' },
    ])
    expect(new Set(paths).size).toBe(3)
    expect(paths.every((p) => p?.includes('-base-'))).toBe(true)
  })

  it('gives a BASE_ONLY copy of a never-reprinted design no art, not the Brood War one', () => {
    // `Yamato Gun` was never reprinted, so it has no baseSourceFiles. A BASE_ONLY copy of it
    // cannot exist in a real catalog, but if one appeared it must degrade rather than silently
    // borrow the expansion's face - that borrowing is precisely the reported defect.
    expect(
      assignTechnologyArtVariants('arcturusmengsk', 'Yamato Gun', [
        { major: { attack: 9, health: 9 }, availability: 'BASE_ONLY' },
      ]),
    ).toEqual([undefined])
  })

  it('treats an absent availability as the current printing (pre-schema-65 catalog)', () => {
    const [path] = assignTechnologyArtVariants('arcturusmengsk', 'Siege Mode', [
      { major: { attack: 9, health: 8 } },
    ])
    expect(path).toBe('/assets/cards/technology/arcturusmengsk/siege-mode-2.jpg')
  })

  it('serves the renamed designs from their own entries, not each other', () => {
    // The exact pairing that was wrong before: base `Summon Archon` pointed at the expansion's
    // combined `Summon Archon and Dark Archon` scan.
    expect(technologyArt('aldaris', 'Summon Archon', 0, 'base')).toBe(
      '/assets/cards/technology/aldaris/summon-archon-base-1.jpg',
    )
    expect(technologyArt('aldaris', 'Summon Archon', 0)).toBeUndefined()
    expect(technologyArt('aldaris', 'Summon Archon and Dark Archon', 0)).toBe(
      '/assets/cards/technology/aldaris/summon-archon-and-dark-archon-1.jpg',
    )
  })

  it.runIf(HAS_ASSETS_SRC)('every baseSourceFiles entry exists on disk', () => {
    for (const entry of TECHNOLOGY_ART_ENTRIES) {
      for (const file of entry.baseSourceFiles ?? []) {
        const path = resolve(ASSETS_ROOT, technologyBaseSourceDir(entry.leader), file)
        expect(existsSync(path), `${entry.leader}/${entry.printedName}: missing ${path}`).toBe(true)
      }
    }
  })

  it.runIf(HAS_ASSETS_SRC)('claims every non-combat file in each replaced-base directory', () => {
    // The other direction. A replaced-base directory holds exactly the combat ordinals (plain
    // `<n>.jpg`, cross-checked in cardArtManifest.test.ts) plus the technology scans - so any
    // non-numeric file no entry claims means the catalog and the art tree disagree.
    for (const leader of COMBAT_CARD_LEADERS) {
      const dir = resolve(ASSETS_ROOT, technologyBaseSourceDir(leader))
      const claimed = new Set(
        TECHNOLOGY_ART_ENTRIES.filter((e) => e.leader === leader).flatMap((e) => e.baseSourceFiles ?? []),
      )
      const onDisk = readdirSync(dir).filter((f) => !/^\d+\.jpg$/i.test(f))
      expect(onDisk.filter((f) => !claimed.has(f)).sort(), `unclaimed in ${leader} base dir`).toEqual([])
    }
  })

  it('copies every base printing into the public tree', () => {
    for (const entry of TECHNOLOGY_ART_ENTRIES) {
      const files = entry.baseSourceFiles ?? []
      files.forEach((_, copyIndex) => {
        const publicPath = resolve(
          PUBLIC_ASSETS,
          technologyArtPath(entry.leader, entry.printedName, copyIndex, 'base').replace('/assets/', ''),
        )
        expect(existsSync(publicPath), `not copied: ${publicPath} (run npm run prep-assets)`).toBe(true)
      })
    }
  })
})
