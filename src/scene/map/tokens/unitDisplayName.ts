/**
 * Pure helper (three-independent, unit-tested) resolving a unit's human-readable NAME for the
 * hover tooltip (`UnitGroupTokens`'s `onPointerOver` handler / `UnitModel`'s tooltip prop).
 *
 * The fix resolves from `Catalog.buildTracks` instead (`engine/types.ts`'s `BuildingTrack`/
 * `BuildableUnitDef`): it is deliberately keyed on the SAME bare id space `UnitGroup.unitDefId`
 * already uses, in BOTH mock and live mode, and covers all three races' full rosters, not just
 * terran's 11.
 */
import type { BuildingTrack, Race } from '../../../engine/types'

/**
 * Flattens every race's build tracks into one bare-`unitDefId` -> printed-name lookup, built
 * ONCE per catalog (by the caller, typically via `useMemo` keyed on `catalog.buildTracks`) and
 * reused across every unit instance's `unitDisplayName` call in a render — avoids re-scanning
 * all three races' tracks per on-board unit.
 */
export function buildUnitNameMap(buildTracks: Record<Race, BuildingTrack[]>): Map<string, string> {
  const map = new Map<string, string>()
  for (const tracks of Object.values(buildTracks)) {
    for (const track of tracks) {
      for (const unit of track.units) {
        if (!map.has(unit.unitDefId)) map.set(unit.unitDefId, unit.name)
      }
    }
  }
  return map
}

/** Capitalizes a bare unitDefId into a name-shaped string (`'darktemplar'` -> `'Darktemplar'`)
 *  — the last-resort display when a unitDefId is real but absent from both `buildTracks` and
 *  `catalogUnits`. Never throws; an empty string round-trips to itself. */
export function prettifyUnitDefId(unitDefId: string): string {
  if (unitDefId.length === 0) return unitDefId
  return unitDefId.charAt(0).toUpperCase() + unitDefId.slice(1)
}

/**
 * `unitDefId` -> its display name, resolved in order: `nameMap` -> `catalogUnits`
 * (`Catalog.units`, a secondary source for any id `buildTracks` doesn't list) -> a prettified
 * version of `unitDefId` itself -> the neutral `'Unit'` only when `unitDefId` is genuinely
 * `undefined`. Never race-based, never throws.
 */
export function unitDisplayName(
  unitDefId: string | undefined,
  nameMap: Map<string, string>,
  catalogUnits?: Record<string, { name: string }>,
): string {
  if (!unitDefId) return 'Unit'
  const fromTracks = nameMap.get(unitDefId)
  if (fromTracks) return fromTracks
  if (catalogUnits && Object.prototype.hasOwnProperty.call(catalogUnits, unitDefId)) {
    return catalogUnits[unitDefId].name
  }
  return prettifyUnitDefId(unitDefId)
}
