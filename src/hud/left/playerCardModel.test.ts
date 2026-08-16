import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mockCatalog } from '../../engine/fixtures/catalog'
import { playerId } from '../../engine/types'
import type { Catalog, PlayerSummary } from '../../engine/types'
import { builtBuildings, moduleFields, moduleSpaceLimitFor } from './playerCardModel'

/**
 * [Iteration 16] `playerCardModel.ts` — the two derivations `hud/left/PlayerCard.tsx` does NOT do
 * in JSX: the module-space grid and the buildings column.
 *
 * The four behaviours worth pinning, all of them things a plausible naive implementation gets wrong:
 *  1. A module type bought TWICE occupies TWO fields. `moduleCounts` is a count map, and the obvious
 *     `MODULE_TYPES.map(...)` over it silently renders one icon per TYPE — which is the shipped
 *     behaviour of the old `moduleSlots` boolean grid this replaces, and is exactly what the
 *     maintainer's spec calls out ("if same module is bought twice each take a separate field").
 *  2. The number of fields is the RACE's printed cap, not a constant 5 — Zerg print 3.
 *  3. An unbuilt track is omitted from the buildings column entirely; and a FIRST-track level 1 (the
 *     free starting building) is INCLUDED but has no marker art on disk, so it must resolve to `''`
 *     and get a text tile rather than a broken `<img>`.
 *  4. Every non-empty art path this module produces must actually exist in `public/assets` — the
 *     same on-disk cross-check `buildTrackIcons.test.ts` makes, because a resolver that composes a
 *     plausible-looking path is indistinguishable from a correct one until it is rendered.
 */
const PUBLIC_ASSETS = resolve(dirname(fileURLToPath(import.meta.url)), '../../../public/assets')

function assetExists(publicPath: string): boolean {
  return existsSync(resolve(PUBLIC_ASSETS, publicPath.replace(/^\/assets\//, '')))
}

function player(over: Partial<PlayerSummary>): PlayerSummary {
  return {
    id: playerId('p'),
    name: 'P',
    leader: 'P',
    race: 'terran',
    colorIndex: 0,
    conquestPoints: 0,
    isActive: false,
    heroArt: '/assets/heroes/arcturusmengsk.png',
    ...over,
  }
}

describe('moduleFields — one field per printed module SPACE', () => {
  it('terran gets 5 fields, zerg 3 — the race\'s printed cap (MOD-BG-010), not a constant', () => {
    expect(moduleFields(player({ race: 'terran' }), mockCatalog)).toHaveLength(5)
    expect(moduleFields(player({ race: 'protoss', heroArt: '/assets/heroes/aldaris.png' }), mockCatalog)).toHaveLength(5)
    expect(moduleFields(player({ race: 'zerg', heroArt: '/assets/heroes/queenofblades.png' }), mockCatalog)).toHaveLength(3)
  })

  it('a type bought TWICE takes TWO fields — the whole reason this is a flat list, not a per-type map', () => {
    const fields = moduleFields(player({ moduleCounts: { SUPPLY: 2, AIR_SUPPORT: 1 } }), mockCatalog)
    expect(fields.map((f) => f.type)).toEqual(['SUPPLY', 'SUPPLY', 'AIR_SUPPORT', null, null])
  })

  it('the two SUPPLY fields carry the SAME art — two copies of one module, not two different ones', () => {
    const [a, b] = moduleFields(player({ moduleCounts: { SUPPLY: 2 } }), mockCatalog)
    expect(a!.art).not.toBe('')
    expect(b!.art).toBe(a!.art)
  })

  it('occupied fields come first, in MODULE_TYPES order, then empties — a stable grid, never a hole', () => {
    const fields = moduleFields(player({ moduleCounts: { AIR_SUPPORT: 1, SUPPLY: 1 } }), mockCatalog)
    expect(fields.map((f) => f.type)).toEqual(['SUPPLY', 'AIR_SUPPORT', null, null, null])
  })

  it('an empty field carries no art and says so — the caller draws its frame, never an <img> with an empty src', () => {
    const empty = moduleFields(player({}), mockCatalog)[0]!
    expect(empty.type).toBeNull()
    expect(empty.art).toBe('')
    expect(empty.label).toBe('Empty module space')
  })

  it("a filled field's label is the module's printed display name (the hover text)", () => {
    const filled = moduleFields(player({ moduleCounts: { RESEARCH_AND_DEVELOPMENT: 1 } }), mockCatalog)[0]!
    expect(filled.label).toBe('Research & Development Module')
  })

  it('keys are positional and unique — a module bought into an empty field must not remount the row', () => {
    const before = moduleFields(player({ moduleCounts: { SUPPLY: 1 } }), mockCatalog).map((f) => f.key)
    const after = moduleFields(player({ moduleCounts: { SUPPLY: 2 } }), mockCatalog).map((f) => f.key)
    expect(new Set(before).size).toBe(before.length)
    expect(after).toEqual(before)
  })

  // `MOD-BG-020`: Zerg print no Supply module, so `moduleMarkerFile` returns '' for it. A Zerg
  // player can never own one, but the resolver must degrade rather than compose a path to a file
  // that was never printed — the same "'' means no art, not a fallback guess" contract
  // `buildingMarkerFileForLevel` has.
  it('zerg + SUPPLY resolves to no art rather than a guessed filename (MOD-BG-020)', () => {
    const zerg = player({ race: 'zerg', heroArt: '/assets/heroes/queenofblades.png', moduleCounts: { SUPPLY: 1 } })
    const fields = moduleFields(zerg, mockCatalog)
    expect(fields[0]!.type).toBe('SUPPLY')
    expect(fields[0]!.art).toBe('')
  })

  it('every non-empty module art path exists on disk', () => {
    for (const race of ['terran', 'protoss', 'zerg'] as const) {
      const heroArt = { terran: 'arcturusmengsk', protoss: 'tassadar', zerg: 'theovermind' }[race]
      const fields = moduleFields(
        player({ race, heroArt: `/assets/heroes/${heroArt}.png`, moduleCounts: { SUPPLY: 1, AIR_SUPPORT: 1, RESEARCH_AND_DEVELOPMENT: 1 } }),
        mockCatalog,
      )
      for (const field of fields) {
        if (field.art === '') continue
        expect(assetExists(field.art), `${field.art} (${race}) is missing from public/assets`).toBe(true)
      }
    }
  })

  describe('a catalog with no printed cap', () => {
    const noLimit: Catalog = { ...mockCatalog, moduleSpaceLimit: undefined }

    it('falls back to exactly the modules owned — every real one still renders, no capacity is invented', () => {
      expect(moduleFields(player({ moduleCounts: { SUPPLY: 2 } }), noLimit)).toHaveLength(2)
      expect(moduleFields(player({}), noLimit)).toHaveLength(0)
      expect(moduleSpaceLimitFor(player({}), noLimit)).toBeUndefined()
    })
  })

  it('a player owning MORE modules than the printed cap gets a grid long enough to show them all — the client never enforces a rule', () => {
    const zerg = player({ race: 'zerg', heroArt: '/assets/heroes/queenofblades.png' })
    expect(moduleSpaceLimitFor(zerg, mockCatalog)).toBe(3)
    const fields = moduleFields({ ...zerg, moduleCounts: { AIR_SUPPORT: 4 } }, mockCatalog)
    expect(fields).toHaveLength(4)
    expect(fields.every((f) => f.type === 'AIR_SUPPORT')).toBe(true)
  })
})

describe('builtBuildings — what this player has actually built', () => {
  it('one entry per built track, in catalog order, with the printed name and the level', () => {
    const built = builtBuildings(player({ buildingLevels: { FIRST: 3, SECOND: 2, THIRD: 1 } }), mockCatalog)
    expect(built.map((b) => [b.track, b.name, b.level])).toEqual([
      ['FIRST', 'Barracks', 3],
      ['SECOND', 'Factory', 2],
      ['THIRD', 'Starport', 1],
    ])
  })

  it('an unbuilt track is OMITTED — absent and level 0 alike; the column shows what exists, not a slot per track', () => {
    expect(builtBuildings(player({ buildingLevels: { SECOND: 1 } }), mockCatalog).map((b) => b.track)).toEqual(['SECOND'])
    expect(builtBuildings(player({ buildingLevels: { FIRST: 0, SECOND: 1 } }), mockCatalog).map((b) => b.track)).toEqual([
      'SECOND',
    ])
    expect(builtBuildings(player({}), mockCatalog)).toEqual([])
  })

  it('the hover label is the maintainer\'s ask verbatim — name plus stage number', () => {
    const [barracks] = builtBuildings(player({ buildingLevels: { FIRST: 2 } }), mockCatalog)
    expect(barracks!.label).toBe('Barracks (stage 2)')
  })

  it('a FIRST-track level 1 is INCLUDED but has no printed marker art — art is \'\', for the text tile', () => {
    const [barracks] = builtBuildings(player({ buildingLevels: { FIRST: 1 } }), mockCatalog)
    expect(barracks!.level).toBe(1)
    expect(barracks!.art).toBe('')
  })

  it('every other (track, level) resolves to a front-face PNG that exists on disk', () => {
    const CASES = [
      { race: 'terran' as const, hero: 'jimraynor', levels: { FIRST: 3, SECOND: 2, THIRD: 1 } },
      { race: 'protoss' as const, hero: 'aldaris', levels: { FIRST: 2, SECOND: 1, THIRD: 3 } },
      { race: 'zerg' as const, hero: 'queenofblades', levels: { FIRST: 2, SECOND: 1, THIRD: 2 } },
    ]
    for (const { race, hero, levels } of CASES) {
      const built = builtBuildings(player({ race, heroArt: `/assets/heroes/${hero}.png`, buildingLevels: levels }), mockCatalog)
      expect(built).toHaveLength(3)
      for (const b of built) {
        expect(b.art, `${race}/${b.name} lvl ${b.level} resolved to no art`).not.toBe('')
        expect(assetExists(b.art), `${b.art} is missing from public/assets`).toBe(true)
      }
    }
  })

  it('a catalog with no track roster for the race yields [] rather than raw FIRST/SECOND ids as names', () => {
    const noTracks: Catalog = { ...mockCatalog, buildTracks: { ...mockCatalog.buildTracks, terran: [] } }
    expect(builtBuildings(player({ buildingLevels: { FIRST: 3 } }), noTracks)).toEqual([])
  })
})
