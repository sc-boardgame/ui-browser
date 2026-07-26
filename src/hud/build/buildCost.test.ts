import { describe, it, expect } from 'vitest'
import { itemCost, totalCost, unitCostFromTracks } from './buildCost'
import type { BuildItem } from './buildCost'
import type { BuildingTrack, RaceBuildCosts } from '../../engine/types'
import { unitDefId } from '../../engine/types'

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

describe('itemCost', () => {
  it('resolves worker/transport straight from raceCosts', () => {
    expect(itemCost({ kind: 'worker' }, tracks, raceCosts)).toEqual({ crystal: 1, gas: 0 })
    expect(itemCost({ kind: 'transport' }, tracks, raceCosts)).toEqual({ crystal: 1, gas: 0 })
  })

  it('resolves a unit item via unitCostFromTracks', () => {
    expect(itemCost({ kind: 'unit', unitDefId: 'siegetank' }, tracks, raceCosts)).toEqual({ crystal: 1, gas: 1 })
  })

  it('resolves an unknown unit item to zero cost', () => {
    expect(itemCost({ kind: 'unit', unitDefId: 'nope' }, tracks, raceCosts)).toEqual({ crystal: 0, gas: 0 })
  })
})

describe('totalCost', () => {
  it('sums to zero cost for an empty item list', () => {
    expect(totalCost([], tracks, raceCosts)).toEqual({ crystal: 0, gas: 0 })
  })

  it('sums worker + transport + a known unit correctly', () => {
    const items: BuildItem[] = [{ kind: 'worker' }, { kind: 'transport' }, { kind: 'unit', unitDefId: 'firebat' }]
    // worker {1,0} + transport {1,0} + firebat {1,1} = {3,1}
    expect(totalCost(items, tracks, raceCosts)).toEqual({ crystal: 3, gas: 1 })
  })

  it('counts a repeated unit once per occurrence (no implicit dedup)', () => {
    const items: BuildItem[] = [
      { kind: 'unit', unitDefId: 'siegetank' },
      { kind: 'unit', unitDefId: 'siegetank' },
      { kind: 'unit', unitDefId: 'siegetank' },
    ]
    // 3x siegetank {1,1} = {3,3}
    expect(totalCost(items, tracks, raceCosts)).toEqual({ crystal: 3, gas: 3 })
  })

  it('mixing a known and an unknown unit only counts the known one', () => {
    const items: BuildItem[] = [
      { kind: 'unit', unitDefId: 'marine' }, // {0,0}
      { kind: 'unit', unitDefId: 'unknown' }, // {0,0}
    ]
    expect(totalCost(items, tracks, raceCosts)).toEqual({ crystal: 0, gas: 0 })
  })
})
