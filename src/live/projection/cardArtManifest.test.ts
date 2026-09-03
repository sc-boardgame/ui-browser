/**
 * Cross-checks `cardArtManifest.ts`'s hand-authored table against the actual on-disk source tree
 * (`../assets/main/<race>/<leader>/cards/combat/`) and the copied public tree
 * (`public/assets/cards/combat/<leader>/`), mirroring `planetManifest.test.ts`'s precedent: a
 * future rename/removal upstream is caught here rather than silently producing a stale manifest
 * that `projectCatalog.ts` trusts.
 */
import { existsSync, readdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { FACTION_COLOR_BY_SLUG, RACE_BY_SLUG } from '../../state/factions'
import { PLAYER_COLORS } from '../../state/palette'
import {
  COMBAT_CARD_ART_MANIFEST,
  COMBAT_CARD_LEADERS,
  COMBAT_CARDS_PER_RACE,
  COMBAT_BASE_REPLACED_ORDINALS,
  COMBAT_BROOD_WAR_ONLY_ORDINALS,
  COMBAT_CARD_BASE_SOURCE_DIR,
  COMBAT_CARD_SOURCE_DIR,
  baseReplacedOrdinals,
  combatCardArt,
  combatCardBaseSourceFile,
  combatCardArtPath,
  combatCardPrintedName,
  combatCardSourceFile,
  isCombatCardLeader,
} from './cardArtManifest'

const __dirname = dirname(fileURLToPath(import.meta.url))
// src/live/projection -> ui-browser (or worktree) root is three levels up, then the repo-root
// `assets/` tree is a sibling of that (mirrors scripts/prep-assets.mjs's own ASSETS_SRC).
const UI_BROWSER_ROOT = resolve(__dirname, '..', '..', '..')
const ASSETS_SRC = resolve(UI_BROWSER_ROOT, '..', 'assets', 'main')
/** The replaced-base printings live OUTSIDE `main/` — see COMBAT_CARD_BASE_SOURCE_DIR. */
const ASSETS_ROOT = resolve(UI_BROWSER_ROOT, '..', 'assets')
const PUBLIC_ASSETS = resolve(UI_BROWSER_ROOT, 'public', 'assets')
/** Every ordinal the current-printing table covers: the base game's 18 plus Brood War's 19/20. */
const ALL_ORDINALS = [
  ...Array.from({ length: COMBAT_CARDS_PER_RACE }, (_, i) => i + 1),
  ...COMBAT_BROOD_WAR_ONLY_ORDINALS,
]
const HAS_ASSETS_SRC = existsSync(ASSETS_SRC)
if (!HAS_ASSETS_SRC) {
  console.warn(
    `::warning::art-source repo (${ASSETS_SRC}) not checked out — skipping the on-disk source-dir `
    + 'cross-check in src/live/projection/cardArtManifest.test.ts (manifest-shape and public-path '
    + 'checks still run)',
  )
}

describe('isCombatCardLeader', () => {
  it('accepts every real leader slug', () => {
    for (const leader of COMBAT_CARD_LEADERS) expect(isCombatCardLeader(leader)).toBe(true)
  })

  it('rejects an unrecognized slug', () => {
    expect(isCombatCardLeader('notaleader')).toBe(false)
  })
})

describe('combatCardArt', () => {
  it('resolves a real ordinal to its art path', () => {
    expect(combatCardArt('jimraynor', 'Terran Combat 1')).toBe('/assets/cards/combat/jimraynor/1.jpg')
    expect(combatCardArt('theovermind', 'Zerg Combat 18')).toBe('/assets/cards/combat/theovermind/18.jpg')
  })

  it('degrades to undefined for a non-combat printed name (Technology/Event cards)', () => {
    expect(combatCardArt('jimraynor', 'Bunker')).toBeUndefined()
    expect(combatCardArt('jimraynor', 'Terran Combat 21')).toBeUndefined() // ordinal out of range
  })

  it('resolves the Brood War-only ordinals 19 and 20', () => {
    // These used to be "out of range" — the range was the base game's 18. Brood War's deck is
    // 20 (`SET-BW-006`) and the catalog carries both as BROOD_WAR_ONLY, so they must resolve.
    expect(combatCardArt('jimraynor', 'Terran Combat 19', 'BROOD_WAR_ONLY')).toBe(
      '/assets/cards/combat/jimraynor/19.jpg',
    )
    expect(combatCardArt('jimraynor', 'Terran Combat 20', 'BROOD_WAR_ONLY')).toBe(
      '/assets/cards/combat/jimraynor/20.jpg',
    )
    // ...and they have no base printing, because a base game has no such card.
    expect(combatCardArt('jimraynor', 'Terran Combat 19', 'BASE_ONLY')).toBeUndefined()
  })
})

describe.skipIf(!HAS_ASSETS_SRC)('COMBAT_CARD_ART_MANIFEST matches the on-disk source directory (requires ../assets)', () => {
  for (const leader of COMBAT_CARD_LEADERS) {
    const dir = resolve(ASSETS_SRC, ...COMBAT_CARD_SOURCE_DIR[leader].split('/'), 'cards', 'combat')
    // Lazily computed (and memoized) rather than at describe-body scope: `describe.skipIf` still
    // calls this callback during collection to register its skipped children, so a `readdirSync`
    // here would throw even when assets are absent. Deferring it into the `it()` body means it
    // only ever runs when the suite is actually going to execute.
    let onDiskFilesCache: Set<string> | undefined
    const onDiskFiles = () => (onDiskFilesCache ??= new Set(readdirSync(dir)))

    it(`${leader}: source dir has every mapped ordinal on disk, including 19/20`, () => {
      for (const n of ALL_ORDINALS) {
        const file = combatCardSourceFile(leader, n)
        expect(onDiskFiles().has(file), `${leader}: missing source file ${file}`).toBe(true)
      }
    })

    it(`${leader}: manifest has exactly ${ALL_ORDINALS.length} entries (18 + Brood War's 19/20)`, () => {
      expect(COMBAT_CARD_ART_MANIFEST[leader].size).toBe(ALL_ORDINALS.length)
    })

    it(`${leader}: every manifest entry's printedName/path follows the ordinal convention`, () => {
      for (const n of ALL_ORDINALS) {
        expect(COMBAT_CARD_ART_MANIFEST[leader].get(combatCardPrintedName(leader, n))).toBe(
          combatCardArtPath(leader, n),
        )
      }
    })
  }
})

describe('COMBAT_CARD_ART_MANIFEST paths exist under public/assets (run npm run prep-assets)', () => {
  for (const leader of COMBAT_CARD_LEADERS) {
    it(`${leader}: every copied combat-card file exists on disk`, () => {
      for (let n = 1; n <= COMBAT_CARDS_PER_RACE; n++) {
        const relPath = combatCardArtPath(leader, n).replace(/^\/assets\//, '')
        const fsPath = resolve(PUBLIC_ASSETS, relPath)
        expect(existsSync(fsPath), `expected public/assets/${relPath} to exist`).toBe(true)
      }
    })
  }
})

/**
 * The Brood War reprint split. These are the checks that would have caught the reported gap — a
 * base game showing Brood War faces — so they assert the two halves of the mapping against each
 * other rather than restating the table.
 */
describe('base (pre-Brood-War) printings', () => {
  it('resolves a reprinted ordinal to a DIFFERENT file per availability', () => {
    // The whole point: one printed name, two faces. If these ever collapse to one path the bug is
    // back, whichever direction it collapsed in.
    const bw = combatCardArt('aldaris', 'Protoss Combat 1', 'BROOD_WAR_ONLY')
    const base = combatCardArt('aldaris', 'Protoss Combat 1', 'BASE_ONLY')
    expect(bw).toBe('/assets/cards/combat/aldaris/1.jpg')
    expect(base).toBe('/assets/cards/combat/aldaris/1-base.jpg')
    expect(base).not.toBe(bw)
  })

  it('treats BOTH, an unknown availability and an absent one as the current printing', () => {
    for (const availability of ['BOTH', undefined, 'SOMETHING_ELSE']) {
      expect(combatCardArt('aldaris', 'Protoss Combat 3', availability)).toBe(
        '/assets/cards/combat/aldaris/3.jpg',
      )
    }
  })

  it('has no base printing for an ordinal Brood War left alone', () => {
    // Protoss reprints are 1/2/9 only — asking for a base face for 3 must degrade to undefined
    // rather than invent `3-base.jpg`, which prep-assets never copies.
    expect(combatCardArt('aldaris', 'Protoss Combat 3', 'BASE_ONLY')).toBeUndefined()
  })

  it('gives both leaders of a race the same ordinals from their own colour directory', () => {
    expect(baseReplacedOrdinals('aldaris')).toEqual(COMBAT_BASE_REPLACED_ORDINALS.Protoss)
    expect(baseReplacedOrdinals('tassadar')).toEqual(COMBAT_BASE_REPLACED_ORDINALS.Protoss)
    expect(COMBAT_CARD_BASE_SOURCE_DIR.aldaris).not.toBe(COMBAT_CARD_BASE_SOURCE_DIR.tassadar)
  })

  it.runIf(HAS_ASSETS_SRC)(
    'every replaced ordinal exists on disk, and the directory holds no numbered file the table misses',
    () => {
      for (const leader of COMBAT_CARD_LEADERS) {
        const dir = resolve(ASSETS_ROOT, COMBAT_CARD_BASE_SOURCE_DIR[leader])
        expect(existsSync(dir), `missing replaced-base directory for ${leader}: ${dir}`).toBe(true)

        for (const n of baseReplacedOrdinals(leader)) {
          const file = resolve(dir, combatCardBaseSourceFile(n))
          expect(existsSync(file), `${leader} base ordinal ${n} missing on disk: ${file}`).toBe(true)
        }

        // ...and the other direction, which is what makes this a cross-check rather than a
        // spot-check: a numbered file on disk that the table does NOT list means the catalog and
        // the art tree disagree about which cards the expansion replaced.
        const onDisk = readdirSync(dir)
          .filter((f) => /^\d+\.jpg$/i.test(f))
          .map((f) => Number(f.replace(/\.jpg$/i, '')))
          .sort((a, b) => a - b)
        expect(onDisk, `${leader}'s replaced-base directory disagrees with the table`).toEqual(
          [...baseReplacedOrdinals(leader)].sort((a, b) => a - b),
        )
      }
    },
  )

  it.runIf(HAS_ASSETS_SRC)('copies every base printing into the public tree', () => {
    for (const leader of COMBAT_CARD_LEADERS) {
      for (const n of baseReplacedOrdinals(leader)) {
        const publicPath = resolve(
          PUBLIC_ASSETS,
          combatCardArtPath(leader, n, 'base').replace('/assets/', ''),
        )
        expect(existsSync(publicPath), `not copied: ${publicPath} (run npm run prep-assets)`).toBe(true)
      }
    }
  })
})

/**
 * No-drift guard for the leader-to-colour mapping, mirroring `factions.test.ts`'s own pattern for
 * `FACTION_COLOR_BY_FACTION`/`FACTION_COLOR_BY_SLUG`.
 *
 * `COMBAT_CARD_BASE_SOURCE_DIR` has to spell the on-disk folder names ("Protoss Orange") as
 * strings, so it cannot be derived from `FACTION_COLOR_BY_SLUG` — but that table is where a
 * leader's colour is actually recorded, and the two must never disagree. Deriving the expected
 * folder here from `RACE_BY_SLUG` + the palette index is what turns "I checked once" into
 * something that stays true.
 */
describe('COMBAT_CARD_BASE_SOURCE_DIR agrees with FACTION_COLOR_BY_SLUG', () => {
  // Index-aligned with PLAYER_COLORS, whose own entries name these in trailing comments.
  const COLOUR_NAME_BY_HEX = new Map<string, string>([
    [PLAYER_COLORS[0], 'Red'],
    [PLAYER_COLORS[1], 'Blue'],
    [PLAYER_COLORS[2], 'Green'],
    [PLAYER_COLORS[3], 'Yellow'],
    [PLAYER_COLORS[4], 'Orange'],
    [PLAYER_COLORS[5], 'Purple'],
  ])

  it.each(COMBAT_CARD_LEADERS)('%s: folder name matches its recorded race and colour', (leader) => {
    const race = RACE_BY_SLUG[leader]
    const raceName = race.charAt(0).toUpperCase() + race.slice(1)
    const colour = COLOUR_NAME_BY_HEX.get(FACTION_COLOR_BY_SLUG[leader])
    expect(colour, `${leader}'s colour is not one of PLAYER_COLORS`).toBeDefined()
    expect(COMBAT_CARD_BASE_SOURCE_DIR[leader]).toBe(
      `!New/Cards processed/${raceName} ${colour}/Base (replaced by BW)`,
    )
  })

  it('uses a distinct colour directory per leader', () => {
    const dirs = COMBAT_CARD_LEADERS.map((l) => COMBAT_CARD_BASE_SOURCE_DIR[l])
    expect(new Set(dirs).size).toBe(dirs.length)
  })
})
