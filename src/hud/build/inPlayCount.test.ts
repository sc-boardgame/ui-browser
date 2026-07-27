import { describe, it, expect } from 'vitest'
import {
  moduleInPlayTotal,
  moduleRaceInPlayTotal,
  raceBuildInPlayTotal,
  unitInPlayTotal,
} from './inPlayCount'
import type { Catalog, LocalPlayerState } from '../../engine/types'
import { unitDefId } from '../../engine/types'

// A minimal, hand-built `Catalog`/`LocalPlayerState` pair — deliberately independent of the mock/
// live catalogs (this module only cares about the shapes doc 12 §5.2 names, not where the data
// came from). Several PRE-EXISTING tests elsewhere hand-build a whole `Catalog` literal with NONE
// of the Iteration-6 `unitComponentCounts`/`moduleComponentCounts`/`moduleSpaceLimit`/
// `raceBuildComponentCounts` fields (doc 12 §5.2's own note) — this fixture starts from that same
// "everything optional, absent by default" baseline and adds fields back in per test, so the
// absent-total tests below are exercising the REAL shape those pre-existing literals have, not a
// contrived one.
function baseCatalog(): Catalog {
  return {
    units: {},
    cards: {},
    cardBackArt: '',
    planetsMeta: {},
    resourceHeaders: { crystal: '', gas: '' },
    buildTracks: { terran: [], protoss: [], zerg: [] },
    raceBuildCosts: {
      terran: { worker: { crystal: 0, gas: 0 }, transport: { crystal: 0, gas: 0 }, base: { crystal: 0, gas: 0 } },
      protoss: { worker: { crystal: 0, gas: 0 }, transport: { crystal: 0, gas: 0 }, base: { crystal: 0, gas: 0 } },
      zerg: { worker: { crystal: 0, gas: 0 }, transport: { crystal: 0, gas: 0 }, base: { crystal: 0, gas: 0 } },
    },
    buildings: {},
    modules: {},
  }
}

function baseLocalPlayer(): LocalPlayerState {
  return {
    buildableUnits: [],
    moduleSlots: [],
    resourceCards: [],
    hand: [],
    eventCardsInPlay: [],
    playAreaTechnologies: [],
    drawCount: 0,
    discardCount: 0,
    workers: { available: 0, unavailable: 0 },
    resourceSummary: { crystal: { value: 0, workers: 0 }, gas: { value: 0, workers: 0 } },
    buildingLevels: {},
  }
}

const MARINE = unitDefId('terran_marine')

describe('unitInPlayTotal', () => {
  it('pairs the catalog max with the projected in-play count', () => {
    const catalog = { ...baseCatalog(), unitComponentCounts: { [MARINE]: 6 } }
    const localPlayer = { ...baseLocalPlayer(), unitCounts: { [MARINE]: 2 } }
    expect(unitInPlayTotal(catalog, localPlayer, MARINE)).toEqual({ inPlay: 2, total: 6 })
  })

  // doc 12 §5.2's own acceptance line: several pre-existing tests hand-build a whole `Catalog`
  // literal without these fields — a total the catalog doesn't carry must render NOTHING, never a
  // fabricated maximum (or a fabricated 0-of-something).
  it('renders nothing (undefined) when the catalog carries no total for this unit', () => {
    const catalog = baseCatalog() // no unitComponentCounts at all
    const localPlayer = { ...baseLocalPlayer(), unitCounts: { [MARINE]: 2 } }
    expect(unitInPlayTotal(catalog, localPlayer, MARINE)).toBeUndefined()
  })

  // Mock mode never projects `unitCounts` (doc 12 §8 — "ignore mock mode"), yet the mock catalog
  // fixture DOES carry real `unitComponentCounts` (they're static rule constants, not gated on any
  // per-game `legal` list). Showing "0/6" there would be a fabricated number that visibly
  // contradicts the mock map's own real unit tokens — so absence of the WHOLE map, not just this
  // entry, also renders nothing.
  it('renders nothing when the in-play map itself was never projected (e.g. mock mode)', () => {
    const catalog = { ...baseCatalog(), unitComponentCounts: { [MARINE]: 6 } }
    const localPlayer = baseLocalPlayer() // no unitCounts field at all
    expect(unitInPlayTotal(catalog, localPlayer, MARINE)).toBeUndefined()
  })

  it('reads a genuine zero (owns none) as 0, not absent, once the map IS present', () => {
    const catalog = { ...baseCatalog(), unitComponentCounts: { [MARINE]: 6 } }
    const localPlayer = { ...baseLocalPlayer(), unitCounts: {} }
    expect(unitInPlayTotal(catalog, localPlayer, MARINE)).toEqual({ inPlay: 0, total: 6 })
  })
})

describe('moduleInPlayTotal', () => {
  it('pairs the per-type catalog max with LocalPlayerState.moduleCounts, keyed by moduleCatalogKey', () => {
    const catalog = { ...baseCatalog(), moduleComponentCounts: { 'terran:SUPPLY': 4 } }
    const localPlayer = { ...baseLocalPlayer(), moduleCounts: { SUPPLY: 1 } }
    expect(moduleInPlayTotal(catalog, localPlayer, 'terran', 'SUPPLY')).toEqual({ inPlay: 1, total: 4 })
  })

  it('renders nothing when the catalog carries no per-type max for this (race, type)', () => {
    const catalog = baseCatalog()
    const localPlayer = { ...baseLocalPlayer(), moduleCounts: { SUPPLY: 1 } }
    expect(moduleInPlayTotal(catalog, localPlayer, 'terran', 'SUPPLY')).toBeUndefined()
  })

  // Unlike unitCounts/raceBuildCounts, moduleCounts is an ALREADY-SHIPPED (Stream U2) field that
  // both live and mock always populate (mock as a real, honest `{}` — see that field's own doc
  // comment) — an entry simply missing from a present map is a real zero, not "no data".
  it('treats a missing entry in a PRESENT moduleCounts map as a real zero', () => {
    const catalog = { ...baseCatalog(), moduleComponentCounts: { 'terran:SUPPLY': 4 } }
    const localPlayer = { ...baseLocalPlayer(), moduleCounts: {} }
    expect(moduleInPlayTotal(catalog, localPlayer, 'terran', 'SUPPLY')).toEqual({ inPlay: 0, total: 4 })
  })
})

describe('moduleRaceInPlayTotal', () => {
  it('sums moduleCounts against the race-wide moduleSpaceLimit', () => {
    const catalog = { ...baseCatalog(), moduleSpaceLimit: { zerg: 3 } }
    const localPlayer = { ...baseLocalPlayer(), moduleCounts: { SUPPLY: 0, RESEARCH_AND_DEVELOPMENT: 2, AIR_SUPPORT: 1 } }
    expect(moduleRaceInPlayTotal(catalog, localPlayer, 'zerg')).toEqual({ inPlay: 3, total: 3 })
  })

  it('renders nothing when the catalog carries no moduleSpaceLimit for this race', () => {
    const catalog = baseCatalog()
    const localPlayer = { ...baseLocalPlayer(), moduleCounts: { SUPPLY: 1 } }
    expect(moduleRaceInPlayTotal(catalog, localPlayer, 'zerg')).toBeUndefined()
  })

  it('sums to 0 when moduleCounts is entirely absent but the limit is known', () => {
    const catalog = { ...baseCatalog(), moduleSpaceLimit: { terran: 5 } }
    const localPlayer = baseLocalPlayer()
    expect(moduleRaceInPlayTotal(catalog, localPlayer, 'terran')).toEqual({ inPlay: 0, total: 5 })
  })
})

describe('raceBuildInPlayTotal', () => {
  it('pairs each of worker/transport/base with its own catalog maximum', () => {
    const catalog = {
      ...baseCatalog(),
      raceBuildComponentCounts: { terran: { worker: 15, transport: 7, base: 6 }, protoss: { worker: 15, transport: 7, base: 6 }, zerg: { worker: 15, transport: 7, base: 6 } },
    }
    const localPlayer = { ...baseLocalPlayer(), raceBuildCounts: { worker: 9, transport: 2, base: 1 } }
    expect(raceBuildInPlayTotal(catalog, localPlayer, 'terran', 'worker')).toEqual({ inPlay: 9, total: 15 })
    expect(raceBuildInPlayTotal(catalog, localPlayer, 'terran', 'transport')).toEqual({ inPlay: 2, total: 7 })
    expect(raceBuildInPlayTotal(catalog, localPlayer, 'terran', 'base')).toEqual({ inPlay: 1, total: 6 })
  })

  it('renders nothing when the catalog carries no raceBuildComponentCounts at all', () => {
    const catalog = baseCatalog()
    const localPlayer = { ...baseLocalPlayer(), raceBuildCounts: { worker: 9, transport: 2, base: 1 } }
    expect(raceBuildInPlayTotal(catalog, localPlayer, 'terran', 'worker')).toBeUndefined()
  })

  it('renders nothing when raceBuildCounts was never projected (e.g. mock mode)', () => {
    const catalog = {
      ...baseCatalog(),
      raceBuildComponentCounts: { terran: { worker: 15, transport: 7, base: 6 }, protoss: { worker: 15, transport: 7, base: 6 }, zerg: { worker: 15, transport: 7, base: 6 } },
    }
    const localPlayer = baseLocalPlayer() // no raceBuildCounts field
    expect(raceBuildInPlayTotal(catalog, localPlayer, 'terran', 'worker')).toBeUndefined()
  })
})
