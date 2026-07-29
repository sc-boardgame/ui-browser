/**
 * The `<inPlay>/<total>` annotation (Iteration 6, Stream J4, doc `.../iteration6/12-inventory-
 * overlay.md` §5.2) — pure, total, no React. Pairs a REAL in-play count off `LocalPlayerState`
 * (projected per-game data, doc 13 §4/§1) with a REAL maximum off `Catalog` (static rule data,
 * same doc) and hands back one small `{inPlay, total}` shape every Inventory page annotates a
 * tile with, via the sibling `InPlayCount` component (`InventoryReadout.tsx`).
 *
 * **This is a projection readout, never a legality check** (doc 12 §5.2's hard rule, doc 05's
 * acceptance grep): nothing here compares `inPlay` to `total` to decide anything, and no caller
 * may do so either — draggability stays a presence-check over `legal`, entirely untouched by this
 * module.
 *
 * **Honesty rule, twice over:**
 *  - `total` absent from the catalog (several pre-existing tests hand-build a whole `Catalog`
 *    literal without these Iteration-6 fields, and doc 05 forbids editing them) → render NOTHING,
 *    never a fabricated maximum.
 *  - `inPlay`'s SOURCE MAP absent from `LocalPlayerState` entirely (mock mode: doc 12 §8 says
 *    "ignore mock mode" and these two fields are deliberately never populated there — see
 *    `engine/types.ts`'s `unitCounts`/`raceBuildCounts` doc comments) → ALSO render nothing,
 *    rather than a fabricated `0` that would visibly contradict other real data on screen (mock's
 *    map already shows real unit tokens). This is stricter than `moduleCounts`, an
 *    already-shipped (Stream U2) sibling field that mock populates as a real, honest `{}` — an
 *    entry absent from a PRESENT map still means a genuine, server-sourced zero and is rendered as
 *    such; only a wholly ABSENT map is treated as "no data", never a present-but-incomplete one.
 */
import type { Catalog, LocalPlayerState, Race, UnitDefId } from '../../engine/types'
import { moduleCatalogKey } from '../../engine/types'

export interface InPlayTotal {
  inPlay: number
  total: number
}

/** One unit type's `<inPlay>/<total>` (doc 12 §5.2's first table row). `total` is
 *  `Catalog.unitComponentCounts[id]` — the stock cap ("how many figures exist in the box"),
 *  deliberately NOT the per-Build-order `UnitBuildLimitExceeded` allowance (see that field's own
 *  doc comment in `engine/types.ts` for the conflation trap this pins against). */
export function unitInPlayTotal(
  catalog: Catalog,
  localPlayer: LocalPlayerState,
  id: UnitDefId,
): InPlayTotal | undefined {
  const total = catalog.unitComponentCounts?.[id]
  if (total === undefined) return undefined
  if (localPlayer.unitCounts === undefined) return undefined
  return { inPlay: localPlayer.unitCounts[id] ?? 0, total }
}

/** One module type's `<inPlay>/<total>` (doc 12 §4/§5.2's second table row — "so yes, several of
 *  one type are legal"). `total` is `Catalog.moduleComponentCounts[moduleCatalogKey(race, type)]`;
 *  `inPlay` is the ALREADY-SHIPPED `LocalPlayerState.moduleCounts[type]` (Stream U2) — present
 *  (possibly `{}`) in both live and mock, so an entry simply absent from that map is a real zero,
 *  unlike `unitInPlayTotal`/`raceBuildInPlayTotal`'s stricter whole-map-absence rule above. */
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

/** The race-wide "Modules" headline (doc 12 §4/§5.2's third table row): Σ `moduleCounts` against
 *  `Catalog.moduleSpaceLimit[race]` (Protoss 5, Terran 5, Zerg 3 — `MOD-BG-010`). Summed here, in
 *  the shared derivation layer, per doc 12 §5.2 ("never in a component"). */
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

/** Worker/transport/base share one catalog maximum shape (`RaceBuildComponentCounts`, doc 13 §4)
 *  and one in-play shape (`LocalPlayerState.raceBuildCounts`, doc 12 §5.2's fourth table row) —
 *  see `projectView.ts`'s `raceBuildCounts` derivation for exactly what each of the three counts. */
export type RaceBuildKind = 'worker' | 'transport' | 'base'

export function raceBuildInPlayTotal(
  catalog: Catalog,
  localPlayer: LocalPlayerState,
  race: Race,
  kind: RaceBuildKind,
): InPlayTotal | undefined {
  const total = catalog.raceBuildComponentCounts?.[race]?.[kind]
  if (total === undefined) return undefined
  if (localPlayer.raceBuildCounts === undefined) return undefined
  return { inPlay: localPlayer.raceBuildCounts[kind], total }
}
