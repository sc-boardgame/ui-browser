/**
 * Pure resource-cost aggregation for the upcoming building/construction modal. Consumes the
 * `Catalog.buildTracks`/`Catalog.raceBuildCosts` data `src/live/projection/projectCatalog.ts`
 * projects LIVE from the rulesEngine catalog (mirrored for mock/dev mode by
 * `src/engine/fixtures/catalog.ts`) — this module does no catalog lookups of its own beyond
 * searching the `BuildingTrack[]`/`RaceBuildCosts` it's handed, so it stays agnostic to whether
 * that data came from the live projection or the mock fixture.
 */
import type {
  BuildingCatalogEntry,
  BuildingTrack,
  ModuleCatalogEntry,
  Race,
  RaceBuildCosts,
  ResourceCost,
} from '../../engine/types'
import { moduleCatalogKey } from '../../engine/types'

/**
 * One buildable thing the modal's cart/order can contain: the two flat (non-track) purchases, a
 * specific buildable unit by its `BuildableUnitDef.unitDefId` — the wire-contract id (e.g.
 * `'terran_siege_tank'` in live mode), not a model-registry id; see that field's own doc comment
 * in `engine/types.ts` — a building purchase by its `BuildingDefId`, a module purchase by its
 * composite `ModuleDefId` (`type` kept a bare `string` here, matching `ModuleCatalogEntry`'s own
 * reasoning — this module has no need to narrow it further than a lookup key), or the single
 * Base tile.
 */
export type BuildItem =
  | { kind: 'worker' }
  | { kind: 'transport' }
  | { kind: 'unit'; unitDefId: string }
  | { kind: 'building'; buildingDefId: string }
  | { kind: 'module'; moduleDefId: { race: Race; type: string } }
  | { kind: 'base' }
  /** `technologyCardId` (post-iteration-6) is the EXACT `CardId` this staged copy came from, when
   *  the drag source had one — the Inventory's Technology page always does, the offer-driven
   *  Technology page never does. See {@link technologyCost} for the two-source pricing rule. */
  | { kind: 'technology'; technologyId: string; technologyCardId?: number }

const ZERO_COST: ResourceCost = { crystal: 0, gas: 0 }

/** `buildingDefId`'s printed cost from the live-projected catalog, or `{0, 0}` when unrecognized
 *  (never held by any current `legal` offer, or a stale id after a re-seed) — never throws. */
export function buildingCost(
  buildingDefId: string,
  buildings: Readonly<Record<string, BuildingCatalogEntry>>,
): ResourceCost {
  return buildings[buildingDefId]?.cost ?? ZERO_COST
}

/** `moduleDefId`'s printed cost from the live-projected catalog, keyed via `moduleCatalogKey` —
 *  `{0, 0}` for an unrecognized `(race, type)` pair (never throws). */
export function moduleCost(
  moduleDefId: { race: Race; type: string },
  modules: Readonly<Record<string, ModuleCatalogEntry>>,
): ResourceCost {
  return modules[moduleCatalogKey(moduleDefId.race, moduleDefId.type)]?.cost ?? ZERO_COST
}

/**
 * A technology's cost, from whichever of the two honest sources can answer.
 * 1. **The offered command's own payment** — `technologies`, the `techName → ResourceCost` map
 *   derived from the OFFERED `PurchaseTechnology` commands (`live/technologyCost.ts`, threaded
 *   in by `live/liveReact.ts`'s `useTechnologyCosts`).
 * 2. **The catalog, keyed by this copy's exact `CardId`** — `cardCosts`, `Catalog.cards`.
 *
 * `{0, 0}` when neither source can answer, never a throw — this module's house rule.
 */
export function technologyCost(
  technologyId: string,
  technologies: Readonly<Record<string, ResourceCost>>,
  technologyCardId?: number,
  cardCosts: Readonly<Record<number, { cost?: ResourceCost }>> = {},
): ResourceCost {
  const offered = technologies[technologyId]
  if (offered) return offered
  if (technologyCardId !== undefined) return cardCosts[technologyCardId]?.cost ?? ZERO_COST
  return ZERO_COST
}

/**
 * Look up `unitDefId`'s printed cost across every track's every unit. Returns `{crystal: 0, gas:
 * 0}` for a unit id that appears in no track (never held by this race's tracks, or simply
 * unrecognized) — never throws, matching this module's degrade-gracefully convention.
 */
export function unitCostFromTracks(unitDefId: string, tracks: BuildingTrack[]): ResourceCost {
  for (const track of tracks) {
    for (const unit of track.units) {
      if (unit.unitDefId === unitDefId) return unit.cost
    }
  }
  return ZERO_COST
}

/**
 * Resolve one `BuildItem`'s cost: `worker`/`transport` read straight off `raceCosts`; `unit`
 * defers to `unitCostFromTracks`. Total — every `BuildItem` variant resolves to a real
 * `ResourceCost` (possibly `{0, 0}` for an unrecognized unit id).
 */
export function itemCost(
  item: BuildItem,
  tracks: BuildingTrack[],
  raceCosts: RaceBuildCosts,
  buildings: Readonly<Record<string, BuildingCatalogEntry>>,
  modules: Readonly<Record<string, ModuleCatalogEntry>>,
  technologies: Readonly<Record<string, ResourceCost>> = {},
  cardCosts: Readonly<Record<number, { cost?: ResourceCost }>> = {},
  cardFundedBuildings: Readonly<Record<string, ResourceCost>> = {},
  cardFundedModules: Readonly<Record<string, ResourceCost>> = {},
): ResourceCost {
  switch (item.kind) {
    case 'worker':
      return raceCosts.worker
    case 'transport':
      return raceCosts.transport
    case 'unit':
      return unitCostFromTracks(item.unitDefId, tracks)
    case 'building':
      return cardFundedBuildings[item.buildingDefId] ?? buildingCost(item.buildingDefId, buildings)
    case 'module':
      return (
        cardFundedModules[moduleCatalogKey(item.moduleDefId.race, item.moduleDefId.type)] ??
        moduleCost(item.moduleDefId, modules)
      )
    case 'base':
      return raceCosts.base
    case 'technology':
      return technologyCost(item.technologyId, technologies, item.technologyCardId, cardCosts)
  }
}

/**
 * Sum the cost of a list of `BuildItem`s (e.g. the modal's in-progress "cart" for one Build
 * order) — a repeated item is counted once per occurrence in `items`, so callers wanting "3x
 * Marine" should push the item three times rather than expecting a `count` field here. Empty
 * `items` sums to `{crystal: 0, gas: 0}`.
 */
export function totalCost(
  items: BuildItem[],
  tracks: BuildingTrack[],
  raceCosts: RaceBuildCosts,
  buildings: Readonly<Record<string, BuildingCatalogEntry>>,
  modules: Readonly<Record<string, ModuleCatalogEntry>>,
  technologies: Readonly<Record<string, ResourceCost>> = {},
  cardCosts: Readonly<Record<number, { cost?: ResourceCost }>> = {},
  cardFundedBuildings: Readonly<Record<string, ResourceCost>> = {},
  cardFundedModules: Readonly<Record<string, ResourceCost>> = {},
): ResourceCost {
  let crystal = 0
  let gas = 0
  for (const item of items) {
    const cost = itemCost(
      item,
      tracks,
      raceCosts,
      buildings,
      modules,
      technologies,
      cardCosts,
      cardFundedBuildings,
      cardFundedModules,
    )
    crystal += cost.crystal
    gas += cost.gas
  }
  return { crystal, gas }
}
