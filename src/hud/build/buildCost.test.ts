import { describe, it, expect } from 'vitest'
import { buildingCost, itemCost, moduleCost, totalCost, unitCostFromTracks } from './buildCost'
import type { BuildItem } from './buildCost'
import type { BuildingCatalogEntry, BuildingTrack, ModuleCatalogEntry, RaceBuildCosts } from '../../engine/types'
import { moduleCatalogKey, unitDefId } from '../../engine/types'

// A small, hand-built two-track fixture (deliberately independent of the mock/live catalogs —
// this module only cares about the `BuildingTrack[]`/`RaceBuildCosts` shape, not where the data
// came from).
const tracks: BuildingTrack[] = [
  {
    track: 'FIRST',
    buildingName: 'Barracks',
    units: [
      { unitDefId: unitDefId('marine'), name: 'Marine', cost: { crystal: 0, gas: 0 }, level: 1 },
      { unitDefId: unitDefId('firebat'), name: 'Firebat', cost: { crystal: 1, gas: 1 }, level: 2 },
    ],
  },
  {
    track: 'SECOND',
    buildingName: 'Factory',
    units: [{ unitDefId: unitDefId('siegetank'), name: 'Siege Tank', cost: { crystal: 1, gas: 1 }, level: 1 }],
  },
]

const raceCosts: RaceBuildCosts = {
  worker: { crystal: 1, gas: 0 },
  transport: { crystal: 1, gas: 0 },
  base: { crystal: 2, gas: 0 },
}

// Iteration 5, Stream 8 part C (doc 09 §5) — the two new catalog maps `itemCost`/`totalCost` now
// need for `kind: 'building'`/`'module'`.
const buildings: Record<string, BuildingCatalogEntry> = {
  terran_barracks_2: { id: 'terran_barracks_2', race: 'terran', printedName: 'Barracks', level: 2, cost: { crystal: 1, gas: 1 } },
}
const modules: Record<string, ModuleCatalogEntry> = {
  [moduleCatalogKey('terran', 'SUPPLY')]: { race: 'terran', type: 'SUPPLY', cost: { crystal: 1, gas: 0 } },
}

describe('unitCostFromTracks', () => {
  it('finds a unit cost across multiple tracks', () => {
    expect(unitCostFromTracks('firebat', tracks)).toEqual({ crystal: 1, gas: 1 })
    expect(unitCostFromTracks('siegetank', tracks)).toEqual({ crystal: 1, gas: 1 })
  })

  it('returns zero cost for a unit id present in no track (never throws)', () => {
    expect(unitCostFromTracks('nonexistentunit', tracks)).toEqual({ crystal: 0, gas: 0 })
  })

  it('returns zero cost when tracks is empty', () => {
    expect(unitCostFromTracks('marine', [])).toEqual({ crystal: 0, gas: 0 })
  })
})

describe('buildingCost', () => {
  it('resolves a known BuildingDefId to its catalog cost', () => {
    expect(buildingCost('terran_barracks_2', buildings)).toEqual({ crystal: 1, gas: 1 })
  })

  it('returns zero cost for an unrecognized/stale BuildingDefId (never throws)', () => {
    expect(buildingCost('nope', buildings)).toEqual({ crystal: 0, gas: 0 })
    expect(buildingCost('terran_barracks_2', {})).toEqual({ crystal: 0, gas: 0 })
  })
})

describe('moduleCost', () => {
  it('resolves a known ModuleDefId (race+type) to its catalog cost', () => {
    expect(moduleCost({ race: 'terran', type: 'SUPPLY' }, modules)).toEqual({ crystal: 1, gas: 0 })
  })

  it('returns zero cost for an unrecognized (race, type) pair — e.g. Zerg SUPPLY, MOD-BG-020', () => {
    expect(moduleCost({ race: 'zerg', type: 'SUPPLY' }, modules)).toEqual({ crystal: 0, gas: 0 })
    expect(moduleCost({ race: 'terran', type: 'AIR_SUPPORT' }, modules)).toEqual({ crystal: 0, gas: 0 })
  })
})

describe('itemCost', () => {
  it('resolves worker/transport straight from raceCosts', () => {
    expect(itemCost({ kind: 'worker' }, tracks, raceCosts, buildings, modules)).toEqual({ crystal: 1, gas: 0 })
    expect(itemCost({ kind: 'transport' }, tracks, raceCosts, buildings, modules)).toEqual({ crystal: 1, gas: 0 })
  })

  it('resolves a unit item via unitCostFromTracks', () => {
    expect(itemCost({ kind: 'unit', unitDefId: 'siegetank' }, tracks, raceCosts, buildings, modules)).toEqual({
      crystal: 1,
      gas: 1,
    })
  })

  it('resolves an unknown unit item to zero cost', () => {
    expect(itemCost({ kind: 'unit', unitDefId: 'nope' }, tracks, raceCosts, buildings, modules)).toEqual({
      crystal: 0,
      gas: 0,
    })
  })

  it('resolves a building item via the buildings catalog map', () => {
    expect(
      itemCost({ kind: 'building', buildingDefId: 'terran_barracks_2' }, tracks, raceCosts, buildings, modules),
    ).toEqual({ crystal: 1, gas: 1 })
  })

  it('resolves a module item via the modules catalog map', () => {
    expect(
      itemCost({ kind: 'module', moduleDefId: { race: 'terran', type: 'SUPPLY' } }, tracks, raceCosts, buildings, modules),
    ).toEqual({ crystal: 1, gas: 0 })
  })

  it('resolves a base item straight from raceCosts.base', () => {
    expect(itemCost({ kind: 'base' }, tracks, raceCosts, buildings, modules)).toEqual({ crystal: 2, gas: 0 })
  })
})

describe('totalCost', () => {
  it('sums to zero cost for an empty item list', () => {
    expect(totalCost([], tracks, raceCosts, buildings, modules)).toEqual({ crystal: 0, gas: 0 })
  })

  it('sums worker + transport + a known unit correctly', () => {
    const items: BuildItem[] = [{ kind: 'worker' }, { kind: 'transport' }, { kind: 'unit', unitDefId: 'firebat' }]
    // worker {1,0} + transport {1,0} + firebat {1,1} = {3,1}
    expect(totalCost(items, tracks, raceCosts, buildings, modules)).toEqual({ crystal: 3, gas: 1 })
  })

  it('counts a repeated unit once per occurrence (no implicit dedup)', () => {
    const items: BuildItem[] = [
      { kind: 'unit', unitDefId: 'siegetank' },
      { kind: 'unit', unitDefId: 'siegetank' },
      { kind: 'unit', unitDefId: 'siegetank' },
    ]
    // 3x siegetank {1,1} = {3,3}
    expect(totalCost(items, tracks, raceCosts, buildings, modules)).toEqual({ crystal: 3, gas: 3 })
  })

  it('mixing a known and an unknown unit only counts the known one', () => {
    const items: BuildItem[] = [
      { kind: 'unit', unitDefId: 'marine' }, // {0,0}
      { kind: 'unit', unitDefId: 'unknown' }, // {0,0}
    ]
    expect(totalCost(items, tracks, raceCosts, buildings, modules)).toEqual({ crystal: 0, gas: 0 })
  })

  it('sums a building + a module + a base together', () => {
    const items: BuildItem[] = [
      { kind: 'building', buildingDefId: 'terran_barracks_2' }, // {1,1}
      { kind: 'module', moduleDefId: { race: 'terran', type: 'SUPPLY' } }, // {1,0}
      { kind: 'base' }, // {2,0}
    ]
    expect(totalCost(items, tracks, raceCosts, buildings, modules)).toEqual({ crystal: 4, gas: 1 })
  })
})
