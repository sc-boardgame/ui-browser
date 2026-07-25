/**
 * Pure helper (three-independent, unit-tested) resolving a unit's human-readable NAME for the
 * hover tooltip (`UnitGroupTokens`'s `onPointerOver` handler / `UnitModel`'s tooltip prop).
 *
 * [Bug fix: race-label fallback firing for most units] The original version resolved names from
 * `Catalog.units`, with a per-race generic fallback (`'Terran unit'`) for a miss. That fallback
 * fired far more than intended: in MOCK mode `catalog.units` (`engine/fixtures/catalog.ts`) only
 * ever carried the 11 terran units, so every protoss/zerg group missed; in LIVE mode
 * `catalog.units` is keyed by the RAW wire id (`'terran_marine'`) while `UnitGroup.unitDefId` is
 * the BARE model-registry id (`'marine'`, via `wireUnitTypeToDefId` in `projectView`) — so
 * EVERY lookup missed, in both modes, for most units. The user explicitly does not want a
 * generic race label standing in for a real name.
 *
 * The fix resolves from `Catalog.buildTracks` instead (`engine/types.ts`'s `BuildingTrack`/
 * `BuildableUnitDef`): it is deliberately keyed on the SAME bare id space `UnitGroup.unitDefId`
 * already uses, in BOTH mock and live mode (see `BuildableUnitDef`'s own doc comment — this was
 * the exact reason it carries its name self-contained rather than a bare id needing a second
 * cross-look-up), and covers all three races' full rosters, not just terran's 11. `catalogUnits`
 * (`Catalog.units`) is kept only as a secondary source (still keyed differently in live mode, but
 * harmless to try) for any id `buildTracks` doesn't carry (e.g. non-buildable/starting units a
 * build track never lists). A unitDefId present in neither is PRETTIFIED into a name-shaped
 * string (capitalize the first letter) rather than falling back to a race label — always more
 * informative than a generic "Terran unit" even when it isn't the exact printed name. Only a
 * genuinely absent `unitDefId` (live mode not yet sending one at all) falls back to the neutral
 * `'Unit'` — never race-based.
 */
import type { BuildingTrack, Race } from '../../../engine/types'

/**
 * Flattens every race's build tracks into one bare-`unitDefId` -> printed-name lookup, built
 * ONCE per catalog (by the caller, typically via `useMemo` keyed on `catalog.buildTracks`) and
 * reused across every unit instance's `unitDisplayName` call in a render — avoids re-scanning
 * all three races' tracks per on-board unit. A later race's track never overwrites an id an
 * earlier race's track already claimed (ids are expected to be globally unique across races
 * anyway; `has` guards against surprises if that ever isn't true).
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
 * `unitDefId` -> its display name, resolved in order: `nameMap` (built from `Catalog.buildTracks`
 * by `buildUnitNameMap`, the primary/correct source — see this file's header) -> `catalogUnits`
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
