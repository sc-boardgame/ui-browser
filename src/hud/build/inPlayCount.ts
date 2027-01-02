/**
 * The `<inPlay>/<total>` annotation — pure, total, no React. Pairs a REAL in-play count off
 * `LocalPlayerState` with a REAL maximum off `Catalog` and hands back one small `{inPlay,
 * total}` shape every Inventory page annotates a tile with, via the sibling `InPlayCount`
 * component (`InventoryReadout.tsx`).
 *
 * **This is a projection readout, never a legality check**: nothing here compares `inPlay` to
 * `total` to decide anything. The one caller that does is the Inventory's module tile, greyed out
 * when every token is built (`buildingsModulesRoster.inventoryModuleDraggability`).
 * - `total` absent from the catalog → render NOTHING, never a fabricated maximum.
 * - `inPlay`'s SOURCE MAP absent from `LocalPlayerState` entirely → ALSO render nothing, rather
 *   than a fabricated `0` that would visibly contradict other real data on screen (mock's map
 *   already shows real unit tokens).
 */
import type { Catalog, LocalPlayerState, Race, UnitDefId } from '../../engine/types'
import { moduleCatalogKey } from '../../engine/types'

export interface InPlayTotal {
  inPlay: number
  total: number
}

/**
 * One unit type's `<inPlay>/<total>`. `total` is `Catalog.unitComponentCounts[id]` — the stock
 * cap ("how many figures exist in the box"), deliberately NOT the per-Build-order
 * `UnitBuildLimitExceeded` allowance.
 */
export function unitInPlayTotal(
  catalog: Catalog,
  localPlayer: LocalPlayerState,
  id: UnitDefId,
): InPlayTotal | undefined {
  const total = catalog.unitComponentCounts?.[id]
  if (total === undefined) return undefined
  if (localPlayer.unitCounts === undefined) return undefined
  return {
    inPlay: localPlayer.unitCounts[id] ?? 0,
    total: total * (localPlayer.pieceSets?.figures ?? 1),
  }
}

/** One module type's `<inPlay>/<total>`. */
export function moduleInPlayTotal(
  catalog: Catalog,
  localPlayer: LocalPlayerState,
  race: Race,
  type: string,
): InPlayTotal | undefined {
  const total = catalog.moduleComponentCounts?.[moduleCatalogKey(race, type)]
  if (total === undefined) return undefined
  return { inPlay: localPlayer.moduleCounts?.[type] ?? 0, total }
}

/**
 * The race-wide "Modules" headline: Σ `moduleCounts` against `Catalog.moduleSpaceLimit[race]`
 * (Protoss 5, Terran 5, Zerg 3 — `MOD-BG-010`).
 */
export function moduleRaceInPlayTotal(
  catalog: Catalog,
  localPlayer: LocalPlayerState,
  race: Race,
): InPlayTotal | undefined {
  const total = catalog.moduleSpaceLimit?.[race]
  if (total === undefined) return undefined
  const counts = localPlayer.moduleCounts
  const inPlay = counts ? Object.values(counts).reduce((sum, n) => sum + n, 0) : 0
  return { inPlay, total }
}

/**
 * Worker/transport/base share one catalog maximum shape and one in-play shape — see
 * `projectView.ts`'s `raceBuildCounts` derivation for exactly what each of the three counts.
 */
export type RaceBuildKind = 'worker' | 'transport' | 'base'

export function raceBuildInPlayTotal(
  catalog: Catalog,
  localPlayer: LocalPlayerState,
  race: Race,
  kind: RaceBuildKind,
): InPlayTotal | undefined {
  const printed = catalog.raceBuildComponentCounts?.[race]?.[kind]
  const total = kind === 'base' ? (localPlayer.baseLimit ?? printed) : printed
  if (total === undefined) return undefined
  if (localPlayer.raceBuildCounts === undefined) return undefined
  const sets = kind === 'base' ? 1 : (localPlayer.pieceSets?.others ?? 1)
  return { inPlay: localPlayer.raceBuildCounts[kind], total: total * sets }
}
