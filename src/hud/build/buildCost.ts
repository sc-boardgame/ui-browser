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
 *
 * 1. **The offered command's own payment** — `technologies`, the `techName → ResourceCost` map
 *    derived from the OFFERED `PurchaseTechnology` commands (`live/technologyCost.ts`, threaded in
 *    by `live/liveReact.ts`'s `useTechnologyCosts()`). Consulted FIRST: while a purchase really is
 *    on offer, the engine's own published price for it is the authoritative one.
 * 2. **The catalog, keyed by this copy's exact `CardId`** — `cardCosts`, `Catalog.cards`. Used when
 *    (1) has nothing to say.
 *
 * `{0, 0}` when neither source can answer, never a throw — this module's house rule.
 *
 * **Why a catalog lookup at all, when doc 10 §5 was emphatic that pricing a technology by NAME is
 * wrong?** Because this one isn't by name. A technology's name genuinely does not determine its
 * price (the shipped catalog carries two distinct `Cloaking Field` designs at different costs), but
 * a `CardId` names one physical printed design, so `Catalog.cards[cardId].cost` is exact — the same
 * argument `hud/build/technologyInventory.ts` already runs for the Inventory's own readouts, now
 * that `Player.technologyDeck` is un-redacted and the client actually HAS the `CardId`s.
 *
 * **Why it was needed** (reported live: *"technology cards do not seem to have their correct cost
 * when placed into the staging area"*): source (1) only ever holds what `legal` is offering RIGHT
 * NOW. A technology dragged into Staging from the Inventory's Technology page — browsable at any
 * time, with no Research order open at all — has no offer behind it, so the map was empty and the
 * staged card priced at a flat `{0, 0}`, both in the Requested total and in the per-item hover chip.
 * With the `CardId` travelling along on the drag, that case now prices exactly.
 *
 * There is still **no discount to model here**: `PurchaseTechnology` carries no
 * `useSpecialDiscount` field at all, and `ResearchDecider` prices it through the no-discount
 * `classifyPayment` overload, so `SPO-BG-060` never applies (doc 10 §5.0). Nothing in this file
 * subtracts from a technology's cost, and nothing should.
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
 *
 * [Iteration 11, M6b — doc `.../iteration11/03-resolution-kinds/09-purchaseBuildingOrModule.md`]
 * `cardFundedBuildings`/`cardFundedModules`, two TRAILING OPTIONAL parameters (defaulting to `{}`,
 * so every pre-existing call site compiles and behaves unchanged — the same convention
 * `technologies`/`cardCosts` were added under). Consulted FIRST for `'building'`/`'module'`: while
 * an Event card really is offering to fund this exact upgrade, the server's own published price
 * (which may be discounted, or genuinely `{0,0}` for Brilliant Engineering) is the honest one —
 * the catalog price is a fallback for every OTHER building/module, never a second opinion on this
 * one. Mirrors `technologyCost`'s own "offered payment first" rule; unlike that one there is no
 * catalog-by-id fallback to chain to, because the ordinary purchase path has never priced itself
 * off anything but the catalog.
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
