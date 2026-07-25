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
 */
import type { BuildingTrack, RaceBuildCosts, ResourceCost } from '../../engine/types'

/** One buildable thing the modal's cart/order can contain: the two flat (non-track) purchases,
 *  or a specific buildable unit by its `BuildableUnitDef.unitDefId` — the wire-contract id (e.g.
 *  `'terran_siege_tank'` in live mode), not a model-registry id; see that field's own doc comment
 *  in `engine/types.ts`. */
export type BuildItem = { kind: 'worker' } | { kind: 'transport' } | { kind: 'unit'; unitDefId: string }

const ZERO_COST: ResourceCost = { crystal: 0, gas: 0 }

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
export function itemCost(item: BuildItem, tracks: BuildingTrack[], raceCosts: RaceBuildCosts): ResourceCost {
  switch (item.kind) {
    case 'worker':
      return raceCosts.worker
    case 'transport':
      return raceCosts.transport
    case 'unit':
      return unitCostFromTracks(item.unitDefId, tracks)
  }
}

/**
 * Sum the cost of a list of `BuildItem`s (e.g. the modal's in-progress "cart" for one Build
 * order) — a repeated item is counted once per occurrence in `items`, so callers wanting "3x
 * Marine" should push the item three times rather than expecting a `count` field here. Empty
 * `items` sums to `{crystal: 0, gas: 0}`.
 */
export function totalCost(items: BuildItem[], tracks: BuildingTrack[], raceCosts: RaceBuildCosts): ResourceCost {
  let crystal = 0
  let gas = 0
  for (const item of items) {
    const cost = itemCost(item, tracks, raceCosts)
    crystal += cost.crystal
    gas += cost.gas
  }
  return { crystal, gas }
}
