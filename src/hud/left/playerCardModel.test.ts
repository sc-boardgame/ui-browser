import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mockCatalog } from '../../engine/fixtures/catalog'
import { playerId } from '../../engine/types'
import type { Catalog, PlayerSummary } from '../../engine/types'
import { buildingRows, moduleFields, moduleSpaceLimitFor } from './playerCardModel'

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
 *  3. The buildings column is a FIXED three-slot readout — one row per track the race prints,
 *     whether built or not. Filtering to built tracks was the first contract and it was wrong in a
 *     way only live play shows: a player opens with just the free FIRST-track building, so the
 *     column rendered one row for most of a real game. Separately, that free building has no marker
 *     art on disk at level 1, so it must come back `built: true` with `art: ''` — "occupied but
 *     nothing to draw", which is a third state, not the same as unbuilt.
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

describe('buildingRows — one row per building track, always', () => {
  it('renders a row for EVERY track the race prints, in catalog order, even with nothing built', () => {
    const rows = buildingRows(player({}), mockCatalog)
    expect(rows.map((b) => [b.track, b.name, b.level, b.built])).toEqual([
      ['FIRST', 'Barracks', 0, false],
      ['SECOND', 'Factory', 0, false],
      ['THIRD', 'Starport', 0, false],
    ])
  })

  // The regression this function was rewritten for. A live player starts with only the free
  // FIRST-track building (`SetupApplier.applyFactionChosen` seeds `FIRST: 1`; SECOND/THIRD stay
  // absent until purchased), so the previous "only built tracks" contract rendered ONE row for most
  // of a real game — reported by the maintainer as "only one of the buildings is shown".
  it("a live player's opening state — FIRST: 1 and nothing else — still shows all three tracks", () => {
    const rows = buildingRows(player({ buildingLevels: { FIRST: 1 } }), mockCatalog)
    expect(rows).toHaveLength(3)
    expect(rows.map((b) => b.built)).toEqual([true, false, false])
  })

  it('carries the printed name and the level actually built, per track', () => {
    const rows = buildingRows(player({ buildingLevels: { FIRST: 3, SECOND: 2, THIRD: 1 } }), mockCatalog)
    expect(rows.map((b) => [b.name, b.level])).toEqual([
      ['Barracks', 3],
      ['Factory', 2],
      ['Starport', 1],
    ])
    expect(rows.every((b) => b.built)).toBe(true)
  })

  it('an absent track and an explicit level 0 both read as level 0, not built', () => {
    const rows = buildingRows(player({ buildingLevels: { FIRST: 0, SECOND: 1 } }), mockCatalog)
    expect(rows.map((b) => b.built)).toEqual([false, true, false])
    expect(rows[0]!.level).toBe(0)
  })

  it("the hover label is the maintainer's ask: name plus stage number", () => {
    const rows = buildingRows(player({ buildingLevels: { FIRST: 2 } }), mockCatalog)
    expect(rows[0]!.label).toBe('Barracks (stage 2)')
  })

  it('an unbuilt track says so rather than claiming a stage it does not have', () => {
    const rows = buildingRows(player({}), mockCatalog)
    expect(rows[1]!.label).toBe('Factory (not built)')
  })

  // The maintainer's ask: "when the first stage of a building is not built yet, show stage 1 greyed
  // out". So an unbuilt track is NOT an empty box — it draws that building's own stage-1 art, and
  // the card greys it (`PlayerCard.css`). `built` is the only thing that differs.
  it("an unbuilt track still carries art — its own STAGE 1, which the card greys out", () => {
    const rows = buildingRows(player({}), mockCatalog)
    expect(rows.every((b) => b.built)).toBe(false)
    expect(rows.every((b) => b.art !== '')).toBe(true)
    for (const b of rows) {
      expect(assetExists(b.art), `${b.art} is missing from public/assets`).toBe(true)
    }
  })

  it('an unbuilt track shows stage 1, NOT the level it would be if built — the art is the building at its first stage', () => {
    const unbuilt = buildingRows(player({}), mockCatalog)
    const builtAt1 = buildingRows(player({ buildingLevels: { FIRST: 1, SECOND: 1, THIRD: 1 } }), mockCatalog)
    expect(unbuilt.map((b) => b.art)).toEqual(builtAt1.map((b) => b.art))
  })

  // Every race's FIRST track is the free starting building, and the BOX prints no marker for its
  // level 1 (no barracks1 / gate1 / spawningpool1 anywhere in the asset tree). That art exists only
  // as the first bay drawn on the faction sheet, which `firstBuildingCrop.ts` crops out into the
  // same `<stem>1-front.png` name every other building tile uses. This is the assertion that says
  // the crop actually reached the tile — it is the maintainer's report ("Barracks / Gateway only
  // show the name — we ALWAYS want to show the correct asset") turned into a test.
  it('a FIRST-track level 1 resolves to REAL art — the faction-sheet crop, present on disk for all three races', () => {
    for (const [race, hero] of [['terran', 'jimraynor'], ['protoss', 'aldaris'], ['zerg', 'queenofblades']] as const) {
      const rows = buildingRows(
        player({ race, heroArt: `/assets/heroes/${hero}.png`, buildingLevels: { FIRST: 1 } }),
        mockCatalog,
      )
      expect(rows[0]!.built, `${race} FIRST lvl 1 should read as built`).toBe(true)
      expect(rows[0]!.art, `${race} FIRST lvl 1 should resolve to art`).not.toBe('')
      expect(rows[0]!.art).toMatch(/1-front\.png$/)
      expect(assetExists(rows[0]!.art), `${rows[0]!.art} is missing from public/assets`).toBe(true)
    }
  })

  // The headline guarantee: across every race, every track, and every level that track can actually
  // reach, the tile resolves to art that exists on disk. No combination of real game state produces
  // a blank building tile. Levels are bounded by the CATALOG's own roster per track (protoss'
  // Robotics Bay stops at 2, for instance) rather than a flat 0..3 — a level a track can never be at
  // is not a case the card has to cover, and asserting it would be asserting a fiction.
  it('EVERY (race, track) has tile art at every level that track can actually reach — no blank tile is reachable', () => {
    for (const [race, hero] of [['terran', 'jimraynor'], ['protoss', 'aldaris'], ['zerg', 'queenofblades']] as const) {
      for (const track of mockCatalog.buildTracks[race]) {
        const maxLevel = Math.max(...track.units.map((u) => u.level))
        for (let level = 0; level <= maxLevel; level += 1) {
          const rows = buildingRows(
            player({ race, heroArt: `/assets/heroes/${hero}.png`, buildingLevels: { [track.track]: level } }),
            mockCatalog,
          )
          const row = rows.find((r) => r.track === track.track)!
          expect(row.art, `${race}/${row.name} at level ${level} resolved to no art`).not.toBe('')
          expect(assetExists(row.art), `${row.art} is missing from public/assets`).toBe(true)
        }
      }
    }
  })

  it('every other (track, level) resolves to a front-face PNG that exists on disk', () => {
    const CASES = [
      { race: 'terran' as const, hero: 'jimraynor', levels: { FIRST: 3, SECOND: 2, THIRD: 1 } },
      { race: 'protoss' as const, hero: 'aldaris', levels: { FIRST: 2, SECOND: 1, THIRD: 3 } },
      { race: 'zerg' as const, hero: 'queenofblades', levels: { FIRST: 2, SECOND: 1, THIRD: 2 } },
    ]
    for (const { race, hero, levels } of CASES) {
      const rows = buildingRows(player({ race, heroArt: `/assets/heroes/${hero}.png`, buildingLevels: levels }), mockCatalog)
      expect(rows).toHaveLength(3)
      for (const b of rows) {
        expect(b.art, `${race}/${b.name} lvl ${b.level} resolved to no art`).not.toBe('')
        expect(assetExists(b.art), `${b.art} is missing from public/assets`).toBe(true)
      }
    }
  })

  it('a catalog with no track roster for the race yields [] rather than raw FIRST/SECOND ids as names', () => {
    const noTracks: Catalog = { ...mockCatalog, buildTracks: { ...mockCatalog.buildTracks, terran: [] } }
    expect(buildingRows(player({ buildingLevels: { FIRST: 3 } }), noTracks)).toEqual([])
  })
})
