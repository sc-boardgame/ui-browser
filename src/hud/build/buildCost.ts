/**
 * Pure resource-cost aggregation for the upcoming building/construction modal. Consumes the
 * `Catalog.buildTracks`/`Catalog.raceBuildCosts` data `src/live/projection/projectCatalog.ts`
 * projects LIVE from the rulesEngine catalog (mirrored for mock/dev mode by
 * `src/engine/fixtures/catalog.ts`) — this module does no catalog lookups of its own beyond
 * searching the `BuildingTrack[]`/`RaceBuildCosts` it's handed, so it stays agnostic to whether
 * that data came from the live projection or the mock fixture.
 *
 * Mirrors `buildAssets.ts`'s house style: total, pure functions that never throw — an unknown
 * unit id degrades to a zero cost (`{crystal: 0, gas: 0}`) rather than throwing, matching every
 * other degrade-gracefully resolver in this codebase.
 *
 * [Iteration 5, Stream 8 part C — doc 09 §5] `BuildItem`/`itemCost`/`totalCost` gained the two new
 * kinds: `building`/`module` cost lookups read `Catalog.buildings`/`Catalog.modules`
 * (`engine/types.ts`'s new `BuildingCatalogEntry`/`ModuleCatalogEntry` maps, live-projected by
 * `projectCatalog.ts`) rather than `tracks`/`raceCosts` — so `itemCost`/`totalCost` now take those
 * two maps as extra parameters. `base`'s cost was ALREADY modeled (`RaceBuildCosts.base`), so it
 * needs no new lookup at all.
 *
 * [Iteration 6, Stream H2 — doc `.../iteration6/10-technology-purchase.md` §5] A seventh kind,
 * `technology`, with the one cost source in this file that is NOT catalog data: it reads a
 * `techName → ResourceCost` map derived from the OFFERED `PurchaseTechnology` commands' own
 * payments. See {@link technologyCost} for why a catalog-by-name lookup would be wrong here rather
 * than merely indirect. The map is a TRAILING OPTIONAL parameter on `itemCost`/`totalCost`
 * (defaulting to `{}`), so every pre-existing call site and test compiles and behaves unchanged.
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

/** One buildable thing the modal's cart/order can contain: the two flat (non-track) purchases, a
 *  specific buildable unit by its `BuildableUnitDef.unitDefId` — the wire-contract id (e.g.
 *  `'terran_siege_tank'` in live mode), not a model-registry id; see that field's own doc comment
 *  in `engine/types.ts` — a building purchase by its `BuildingDefId`, a module purchase by its
 *  composite `ModuleDefId` (`type` kept a bare `string` here, matching `ModuleCatalogEntry`'s own
 *  reasoning — this module has no need to narrow it further than a lookup key), or the single Base
 *  tile (no id — one purchasable base per order, doc 09 §4). */
export type BuildItem =
  | { kind: 'worker' }
  | { kind: 'transport' }
  | { kind: 'unit'; unitDefId: string }
  | { kind: 'building'; buildingDefId: string }
  | { kind: 'module'; moduleDefId: { race: Race; type: string } }
  | { kind: 'base' }
  | { kind: 'technology'; technologyId: string }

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
 * A technology's cost — read out of `technologies`, the `techName → ResourceCost` map derived from
 * the OFFERED `PurchaseTechnology` commands' own payments (`live/technologyCost.ts`, threaded in by
 * `live/liveReact.ts`'s `useTechnologyCosts()`). `{0, 0}` for a name not currently on offer (or one
 * whose offered payment couldn't be typed), never a throw — this module's house rule.
 *
 * **This is deliberately NOT a catalog lookup by name, and that is the single most
 * counter-intuitive fact in the stream** (doc 10 §5). A technology's NAME does not determine its
 * price: the shipped catalog contains two distinct `Cloaking Field` designs at different costs, and
 * the engine prices from the lowest-`CardId` copy in the player's own — redacted — deck. A
 * `techName → cost` catalog lookup would therefore be *wrong*, not merely indirect. The map handed
 * in here holds the engine's own published answer for each offer; see `live/technologyCost.ts`'s
 * header for the full argument and the `{mineral} → {crystal}` naming bridge.
 *
 * There is also **no discount to model here**: `PurchaseTechnology` carries no `useSpecialDiscount`
 * field at all, and `ResearchDecider` prices it through the no-discount `classifyPayment` overload,
 * so `SPO-BG-060` never applies (doc 10 §5.0). Nothing in this file subtracts from a technology's
 * cost, and nothing should.
 */
export function technologyCost(
  technologyId: string,
  technologies: Readonly<Record<string, ResourceCost>>,
): ResourceCost {
  return technologies[technologyId] ?? ZERO_COST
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
): ResourceCost {
  switch (item.kind) {
    case 'worker':
      return raceCosts.worker
    case 'transport':
      return raceCosts.transport
    case 'unit':
      return unitCostFromTracks(item.unitDefId, tracks)
    case 'building':
      return buildingCost(item.buildingDefId, buildings)
    case 'module':
      return moduleCost(item.moduleDefId, modules)
    case 'base':
      return raceCosts.base
    case 'technology':
      return technologyCost(item.technologyId, technologies)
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
): ResourceCost {
  let crystal = 0
  let gas = 0
  for (const item of items) {
    const cost = itemCost(item, tracks, raceCosts, buildings, modules, technologies)
    crystal += cost.crystal
    gas += cost.gas
  }
  return { crystal, gas }
}
