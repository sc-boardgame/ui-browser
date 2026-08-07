import { describe, it, expect } from 'vitest'
import { buildingCost, itemCost, moduleCost, technologyCost, totalCost, unitCostFromTracks } from './buildCost'
import type { BuildItem } from './buildCost'
import type {
  BuildingCatalogEntry,
  BuildingTrack,
  ModuleCatalogEntry,
  RaceBuildCosts,
  ResourceCost,
} from '../../engine/types'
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

// ── Iteration 6, Stream H2 (doc `.../iteration6/10-technology-purchase.md` §5) ──────────────────
//
// The one cost in this module that is NOT catalog data. `technologies` is a `techName ->
// ResourceCost` map derived from the OFFERED `PurchaseTechnology` commands' own payments
// (`live/technologyCost.ts`) — deliberately handed IN rather than looked up, because a technology's
// NAME does not determine its price.

/** Two DIFFERENT seats' offered-cost maps for the same printed name — doc 10 §5's shipped
 *  `Cloaking Field` case (two distinct designs at 0m/1g and 0m/2g). */
const cheapSeatTechnologies: Record<string, ResourceCost> = { 'Cloaking Field': { crystal: 0, gas: 1 } }
const dearSeatTechnologies: Record<string, ResourceCost> = { 'Cloaking Field': { crystal: 0, gas: 2 } }

const technologies: Record<string, ResourceCost> = {
  'Stim Packs': { crystal: 1, gas: 1 },
  Burrow: { crystal: 0, gas: 2 },
}

describe('technologyCost', () => {
  it('reads the offered cost for a technology currently on offer', () => {
    expect(technologyCost('Stim Packs', technologies)).toEqual({ crystal: 1, gas: 1 })
  })

  it('degrades to {0,0} for a name not on offer (never throws — this module house rule)', () => {
    expect(technologyCost('Yamato Gun', technologies)).toEqual({ crystal: 0, gas: 0 })
    expect(technologyCost('Stim Packs', {})).toEqual({ crystal: 0, gas: 0 })
  })

  /**
   * The regression this test exists to catch is someone "simplifying" the offered-cost map into a
   * catalog lookup by name. The same name resolves to two different costs here — which is only
   * possible because the answer comes from the offer, not from the name.
   */
  it('resolves two same-named technologies to their OWN offered costs (the Cloaking Field case)', () => {
    expect(technologyCost('Cloaking Field', cheapSeatTechnologies)).toEqual({ crystal: 0, gas: 1 })
    expect(technologyCost('Cloaking Field', dearSeatTechnologies)).toEqual({ crystal: 0, gas: 2 })
  })
})

/**
 * The SECOND pricing source (reported live: *"technology cards do not seem to have their correct
 * cost when placed into the staging area"*). A technology staged from the Inventory has no `legal`
 * offer behind it — that page is browsable with no Research order open at all — so the offered map
 * above is empty for it and the staged card used to price at a flat `{0, 0}`. With the copy's exact
 * `CardId` carried along on the drag, the catalog can answer instead.
 *
 * This is NOT the by-name catalog lookup doc 10 §5 rules out: a `CardId` names ONE physical printed
 * design, so its cost is exact — the same argument `technologyInventory.ts` already makes for the
 * Inventory's own readouts.
 */
const cardCosts: Record<number, { cost?: ResourceCost }> = {
  42: { cost: { crystal: 0, gas: 1 } }, // the cheap Cloaking Field design
  77: { cost: { crystal: 0, gas: 2 } }, // the dear one, same printed name
  50: {}, // a card the catalog carries but prices nowhere
}

describe('technologyCost — the CardId fallback', () => {
  it('prices by CardId when no offer exists for the name', () => {
    expect(technologyCost('Cloaking Field', {}, 42, cardCosts)).toEqual({ crystal: 0, gas: 1 })
    expect(technologyCost('Cloaking Field', {}, 77, cardCosts)).toEqual({ crystal: 0, gas: 2 })
  })

  it('prefers the OFFERED payment when one exists — the engine`s own published answer wins', () => {
    // Same CardId, but an offer is open at a different price: the offer is authoritative.
    expect(technologyCost('Cloaking Field', dearSeatTechnologies, 42, cardCosts)).toEqual({ crystal: 0, gas: 2 })
  })

  it('degrades to {0,0} for an unknown CardId, or one the catalog prices nowhere', () => {
    expect(technologyCost('Cloaking Field', {}, 999, cardCosts)).toEqual({ crystal: 0, gas: 0 })
    expect(technologyCost('Nuke', {}, 50, cardCosts)).toEqual({ crystal: 0, gas: 0 })
  })

  it('is unchanged when no CardId travels with the item (the offer-driven Technology page)', () => {
    expect(technologyCost('Cloaking Field', {}, undefined, cardCosts)).toEqual({ crystal: 0, gas: 0 })
  })
})

describe('itemCost / totalCost — a technology priced by its own CardId', () => {
  it('prices a staged Inventory technology with no offer open at all', () => {
    const item: BuildItem = { kind: 'technology', technologyId: 'Cloaking Field', technologyCardId: 77 }
    expect(itemCost(item, tracks, raceCosts, buildings, modules, {}, cardCosts)).toEqual({ crystal: 0, gas: 2 })
    expect(totalCost([item], tracks, raceCosts, buildings, modules, {}, cardCosts)).toEqual({ crystal: 0, gas: 2 })
  })

  it('still reports {0,0} without the card map — the pre-fix behaviour, now only when nothing can answer', () => {
    const item: BuildItem = { kind: 'technology', technologyId: 'Cloaking Field', technologyCardId: 77 }
    expect(itemCost(item, tracks, raceCosts, buildings, modules)).toEqual({ crystal: 0, gas: 0 })
  })
})

describe('itemCost / totalCost — kind: technology', () => {
  it('prices a parked technology from the offered-cost map', () => {
    const item: BuildItem = { kind: 'technology', technologyId: 'Stim Packs' }
    expect(itemCost(item, tracks, raceCosts, buildings, modules, technologies)).toEqual({ crystal: 1, gas: 1 })
  })

  it('the two same-named designs price differently through itemCost too', () => {
    const item: BuildItem = { kind: 'technology', technologyId: 'Cloaking Field' }
    expect(itemCost(item, tracks, raceCosts, buildings, modules, cheapSeatTechnologies)).toEqual({ crystal: 0, gas: 1 })
    expect(itemCost(item, tracks, raceCosts, buildings, modules, dearSeatTechnologies)).toEqual({ crystal: 0, gas: 2 })
  })

  // The trailing parameter is optional so every pre-existing call site compiles and behaves
  // unchanged; omitting it is exactly the "no offer known" case, which degrades to zero.
  it('omitting the technologies map degrades a technology to {0,0} and leaves every other kind alone', () => {
    expect(itemCost({ kind: 'technology', technologyId: 'Stim Packs' }, tracks, raceCosts, buildings, modules)).toEqual({
      crystal: 0,
      gas: 0,
    })
    expect(itemCost({ kind: 'base' }, tracks, raceCosts, buildings, modules)).toEqual({ crystal: 2, gas: 0 })
  })

  it('sums a technology alongside the other kinds', () => {
    const items: BuildItem[] = [
      { kind: 'technology', technologyId: 'Burrow' }, // {0,2}
      { kind: 'worker' }, // {1,0}
    ]
    expect(totalCost(items, tracks, raceCosts, buildings, modules, technologies)).toEqual({ crystal: 1, gas: 2 })
  })

  /**
   * Doc 10 §5.0: `PurchaseTechnology` carries no `useSpecialDiscount` field at all, and
   * `ResearchDecider` prices it through the no-discount `classifyPayment` overload — so nothing
   * here may ever subtract from a technology's cost. Pinned as an equality rather than left as a
   * review note.
   */
  it('never discounts: the cost out is exactly the cost the offer named', () => {
    const item: BuildItem = { kind: 'technology', technologyId: 'Stim Packs' }
    expect(itemCost(item, tracks, raceCosts, buildings, modules, technologies)).toEqual(technologies['Stim Packs'])
  })
})

// ── Iteration 11, M6b (doc `.../iteration11/03-resolution-kinds/09-purchaseBuildingOrModule.md`) ──
//
// `itemCost`/`totalCost` gain TWO more trailing optional parameters, `cardFundedBuildings`/
// `cardFundedModules` — the `technologies` override's exact shape, one command over, kept as two
// maps (not merged into one) because `buildingCost`/`moduleCost` are themselves two catalog maps
// with no shared key space. APPEND-ONLY from here.

const cardFundedBuildings: Record<string, ResourceCost> = { terran_barracks_2: { crystal: 0, gas: 1 } }
const cardFundedModules: Record<string, ResourceCost> = {
  [moduleCatalogKey('terran', 'SUPPLY')]: { crystal: 0, gas: 0 },
}

describe('itemCost / totalCost — kind: building/module, card-funded override (Iteration 11, M6b)', () => {
  it('prices a card-funded building/module from the OFFERED map, not the catalog', () => {
    expect(
      itemCost(
        { kind: 'building', buildingDefId: 'terran_barracks_2' },
        tracks,
        raceCosts,
        buildings,
        modules,
        {},
        {},
        cardFundedBuildings,
      ),
    ).toEqual({ crystal: 0, gas: 1 })
    // The catalog price for the same id, for contrast: {1, 1} — genuinely discounted, not the
    // same number by coincidence.
    expect(buildingCost('terran_barracks_2', buildings)).toEqual({ crystal: 1, gas: 1 })
  })

  /** Brilliant Engineering, at its sharpest: the offered map may legitimately hold `{0,0}` — a
   *  real free price — and it must win over the catalog's non-zero cost with no branch. */
  it('a genuinely FREE card-funded module reads {0,0}, not the catalog cost', () => {
    expect(
      itemCost(
        { kind: 'module', moduleDefId: { race: 'terran', type: 'SUPPLY' } },
        tracks,
        raceCosts,
        buildings,
        modules,
        {},
        {},
        {},
        cardFundedModules,
      ),
    ).toEqual({ crystal: 0, gas: 0 })
    expect(moduleCost({ race: 'terran', type: 'SUPPLY' }, modules)).toEqual({ crystal: 1, gas: 0 })
  })

  it('omitting the card-funded maps degrades to the catalog cost — the pre-M6b shape, unchanged', () => {
    expect(
      itemCost({ kind: 'building', buildingDefId: 'terran_barracks_2' }, tracks, raceCosts, buildings, modules),
    ).toEqual({ crystal: 1, gas: 1 })
    expect(
      itemCost({ kind: 'module', moduleDefId: { race: 'terran', type: 'SUPPLY' } }, tracks, raceCosts, buildings, modules),
    ).toEqual({ crystal: 1, gas: 0 })
  })

  it('an upgrade the card-funded map has no entry for still falls back to the catalog', () => {
    expect(
      itemCost(
        { kind: 'building', buildingDefId: 'terran_barracks_2' },
        tracks,
        raceCosts,
        buildings,
        modules,
        {},
        {},
        {}, // no entry for terran_barracks_2
      ),
    ).toEqual({ crystal: 1, gas: 1 })
  })

  it('sums a card-funded building alongside the other kinds through totalCost', () => {
    const items: BuildItem[] = [
      { kind: 'building', buildingDefId: 'terran_barracks_2' }, // {0,1} card-funded
      { kind: 'worker' }, // {1,0}
    ]
    expect(
      totalCost(items, tracks, raceCosts, buildings, modules, {}, {}, cardFundedBuildings),
    ).toEqual({ crystal: 1, gas: 1 })
  })
})
