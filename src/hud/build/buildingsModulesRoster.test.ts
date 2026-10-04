import { describe, it, expect } from 'vitest'
import {
  buildBuildingRoster,
  buildModuleRoster,
  inventoryBuildingDraggability,
} from './buildingsModulesRoster'
import type { BuildingCatalogEntry, BuildingTrack, ModuleCatalogEntry } from '../../engine/types'

// A three-track fixture mirroring the real shape (`buildAvailability.test.ts`'s own convention):
// Barracks/Starport go to level 3, Queen's Nest is a short 2-level track — deliberately independent
// of the real catalog, this module only cares about the shapes it's handed.
const tracks: BuildingTrack[] = [
  { track: 'FIRST', buildingName: 'Barracks', units: [] },
  { track: 'SECOND', buildingName: "Queen's Nest", units: [] },
  { track: 'THIRD', buildingName: 'Starport', units: [] },
]

const building = (id: string, printedName: string, level: number, crystal: number): BuildingCatalogEntry => ({
  id,
  race: 'terran',
  printedName,
  level,
  cost: { crystal, gas: 0 },
})

const buildings: Record<string, BuildingCatalogEntry> = {
  barracks1: building('barracks1', 'Barracks', 1, 0),
  barracks2: building('barracks2', 'Barracks', 2, 2),
  barracks3: building('barracks3', 'Barracks', 3, 3),
  queensnest1: building('queensnest1', "Queen's Nest", 1, 1),
  queensnest2: building('queensnest2', "Queen's Nest", 2, 2),
  starport1: building('starport1', 'Starport', 1, 1),
  starport2: building('starport2', 'Starport', 2, 2),
  starport3: building('starport3', 'Starport', 3, 3),
}

describe('buildBuildingRoster (doc 12 §4, milestone M22)', () => {
  it('one tile per track, showing the NEXT purchasable level and its cost', () => {
    const roster = buildBuildingRoster(buildings, tracks, { FIRST: 1, SECOND: 0, THIRD: 2 }, 'terran')
    expect(roster).toEqual([
      { printedName: 'Barracks', buildingDefId: 'barracks2', level: 2, cost: { crystal: 2, gas: 0 }, maxed: false },
      {
        printedName: "Queen's Nest",
        buildingDefId: 'queensnest1',
        level: 1,
        cost: { crystal: 1, gas: 0 },
        maxed: false,
      },
      { printedName: 'Starport', buildingDefId: 'starport3', level: 3, cost: { crystal: 3, gas: 0 }, maxed: false },
    ])
  })

  it('an unbuilt track (absent from buildingLevels) shows the level-1 tile, never treated as maxed', () => {
    const roster = buildBuildingRoster(buildings, tracks, {}, 'terran')
    expect(roster.find((b) => b.printedName === 'Barracks')).toEqual({
      printedName: 'Barracks',
      buildingDefId: 'barracks1',
      level: 1,
      cost: { crystal: 0, gas: 0 },
      maxed: false,
    })
  })

  it('"Max Level" — a track at its highest catalog level renders NO cost, `maxed: true`', () => {
    const roster = buildBuildingRoster(buildings, tracks, { FIRST: 3 }, 'terran')
    const barracks = roster.find((b) => b.printedName === 'Barracks')!
    expect(barracks.maxed).toBe(true)
    expect(barracks.cost).toBeUndefined()
    expect(barracks.buildingDefId).toBe('barracks3') // still the highest level's id, for its art
    expect(barracks.level).toBe(3)
  })

  it("the max level is whatever the catalog actually carries — Queen's Nest maxes at 2, NOT a hard-coded 3", () => {
    const roster = buildBuildingRoster(buildings, tracks, { SECOND: 2 }, 'terran')
    const queensNest = roster.find((b) => b.printedName === "Queen's Nest")!
    expect(queensNest.maxed).toBe(true)
    expect(queensNest.level).toBe(2)
  })

  it('a built level already past the highest known catalog level degrades to maxed, never throws', () => {
    const roster = buildBuildingRoster(buildings, tracks, { SECOND: 99 }, 'terran')
    const queensNest = roster.find((b) => b.printedName === "Queen's Nest")!
    expect(queensNest.maxed).toBe(true)
    expect(queensNest.level).toBe(2)
  })

  it('omits a track whose building has no catalog entries at all yet, rather than guessing', () => {
    const roster = buildBuildingRoster({}, tracks, { FIRST: 1 }, 'terran')
    expect(roster).toEqual([])
  })

  it('is scoped by race: a same-named building for another race is not mistaken for this one', () => {
    const wrongRace: Record<string, BuildingCatalogEntry> = {
      barracks1: { ...building('barracks1', 'Barracks', 1, 0), race: 'protoss' },
    }
    const roster = buildBuildingRoster(wrongRace, tracks, {}, 'terran')
    expect(roster.find((b) => b.printedName === 'Barracks')).toBeUndefined()
  })
})

describe('inventoryBuildingDraggability (doc 12 §1.1.1/§4)', () => {
  it('an unmaxed building is draggable', () => {
    expect(inventoryBuildingDraggability({ maxed: false }).draggable).toBe(true)
  })

  it('a maxed building is NOT draggable — the structural, catalog-derived lock', () => {
    expect(inventoryBuildingDraggability({ maxed: true }).draggable).toBe(false)
  })

  it('takes exactly one argument key — no `legal`/`buildableNow` parameter to widen into a gate', () => {
    expect(inventoryBuildingDraggability.length).toBe(1)
  })
})

const module_ = (race: 'terran' | 'protoss' | 'zerg', type: string, crystal: number): ModuleCatalogEntry => ({
  race,
  type,
  cost: { crystal, gas: 0 },
})

describe('buildModuleRoster (doc 12 §4/§9)', () => {
  it('lists every module the race carries, race-scoped', () => {
    const modules: Record<string, ModuleCatalogEntry> = {
      'terran:SUPPLY': module_('terran', 'SUPPLY', 1),
      'terran:AIR_SUPPORT': module_('terran', 'AIR_SUPPORT', 2),
      'protoss:SUPPLY': module_('protoss', 'SUPPLY', 1),
    }
    const roster = buildModuleRoster(modules, 'terran')
    expect(roster).toEqual([
      { race: 'terran', type: 'SUPPLY', cost: { crystal: 1, gas: 0 } },
      { race: 'terran', type: 'AIR_SUPPORT', cost: { crystal: 2, gas: 0 } },
    ])
  })

  it("Zerg's absent Supply module needs no special case: it simply isn't in the roster", () => {
    const modules: Record<string, ModuleCatalogEntry> = {
      'zerg:AIR_SUPPORT': module_('zerg', 'AIR_SUPPORT', 2),
      'zerg:RESEARCH_AND_DEVELOPMENT': module_('zerg', 'RESEARCH_AND_DEVELOPMENT', 3),
    }
    const roster = buildModuleRoster(modules, 'zerg')
    expect(roster.map((m) => m.type)).toEqual(['AIR_SUPPORT', 'RESEARCH_AND_DEVELOPMENT'])
    expect(roster.some((m) => m.type === 'SUPPLY')).toBe(false)
  })

  it('renders an empty roster, never a throw, when the catalog carries no modules at all (mock mode)', () => {
    expect(buildModuleRoster({}, 'terran')).toEqual([])
  })

  it('skips an entry whose type is not a known ModuleType, rather than rendering it broken', () => {
    const modules: Record<string, ModuleCatalogEntry> = {
      'terran:SUPPLY': module_('terran', 'SUPPLY', 1),
      'terran:WARP': module_('terran', 'WARP', 9),
    }
    const roster = buildModuleRoster(modules, 'terran')
    expect(roster.map((m) => m.type)).toEqual(['SUPPLY'])
  })

  it("rosters Brood War's Defensive, Assist and Offensive modules (issue #103)", () => {
    const modules: Record<string, ModuleCatalogEntry> = {
      'terran:SUPPLY': module_('terran', 'SUPPLY', 1),
      'terran:DEFENSIVE': module_('terran', 'DEFENSIVE', 2),
      'terran:ASSIST': module_('terran', 'ASSIST', 1),
      'terran:OFFENSIVE': module_('terran', 'OFFENSIVE', 2),
    }
    const roster = buildModuleRoster(modules, 'terran')
    expect(roster.map((m) => m.type)).toEqual(['SUPPLY', 'DEFENSIVE', 'ASSIST', 'OFFENSIVE'])
  })
})

/**
 * Issue #65 — *"Cannot build a starport via ui right now — no legal command offers it — works via
 * console though."* This module identifies a track's next level by `(race, printedName, level)`,
 * and the unfiltered catalog holds TWO entries for that triple under Brood War: the `BASE_ONLY`
 * printing and the `BROOD_WAR_ONLY` one that replaces it (`SET-BW-007`). The roster took whichever
 * came first — the base one — so the tile carried a `buildingDefId` the server never offers.
 *
 * The filter is `projectCatalog.ts`'s (`availableUnder`, pinned in its own test); what is pinned
 * HERE is the consequence: given a map with one printing per level, the roster names the id that
 * ruleset's legal `PurchaseBuildingOrModule` actually carries — and given one with two, it cannot.
 */
describe('buildBuildingRoster — one printing per level is a precondition, not a nicety (#65)', () => {
  const broodWarStarports: Record<string, BuildingCatalogEntry> = {
    starport1: building('terran_starport_1', 'Starport', 1, 1),
    starport2bw: building('terran_starport_2_bw', 'Starport', 2, 2),
    starport3bw: building('terran_starport_3_bw', 'Starport', 3, 3),
  }

  it("names the ruleset's own next-level id — a Brood War Starport I upgrades to the _bw level 2", () => {
    const roster = buildBuildingRoster(broodWarStarports, tracks, { THIRD: 1 }, 'terran')
    expect(roster.find((b) => b.printedName === 'Starport')).toEqual({
      printedName: 'Starport',
      buildingDefId: 'terran_starport_2_bw',
      level: 2,
      cost: { crystal: 2, gas: 0 },
      maxed: false,
    })
  })

  it('is ambiguous — and picks wrong — if both printings ever reach it, which is why the projection filters', () => {
    const bothPrintings: Record<string, BuildingCatalogEntry> = {
      ...broodWarStarports,
      starport2: building('terran_starport_2', 'Starport', 2, 2),
    }
    const roster = buildBuildingRoster(bothPrintings, tracks, { THIRD: 1 }, 'terran')
    // Not an assertion about which id is "right" — there is no right answer from this map alone.
    // It documents the failure mode: the level-2 candidates are two, and only one of them is ever
    // offered, so whichever this returns is a coin toss the player pays for.
    expect(
      Object.values(bothPrintings).filter((b) => b.printedName === 'Starport' && b.level === 2),
    ).toHaveLength(2)
    expect(roster.find((b) => b.printedName === 'Starport')!.level).toBe(2)
  })
})
