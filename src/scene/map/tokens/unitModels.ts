/**
 * Per-unit-type model registry — the full per-race roster of `.obj` models (35 units, copied
 * by `scripts/prep-assets.mjs`'s `UNIT_MODEL_FILES` into `public/assets/models/units/<id>.obj`,
 * one file per key below), so each `UnitGroup` can render ITS OWN unit's model instead of just
 * its race's one representative model.
 *
 * `UNIT_MODEL_DEFS` is the single source of truth for "which def ids exist and what race each
 * belongs to" — `prep-assets.mjs` and this file's own test (`unitModels.test.ts`) both derive
 * from / are checked against it, so the registry and the copied files can never silently drift
 * apart (the test asserts every key here has a real, non-empty `.obj` on disk).
 *
 * `unitModelUrl` never throws: an absent or unrecognized `unitDefId` (e.g. live mode, which
 * does not send one yet — see `UnitGroup.unitDefId`'s doc comment in `engine/types.ts`) falls
 * back to `UNIT_MODEL_BY_RACE[race]` (the race's representative model: marine/zealot/zergling),
 * exactly the behavior this codebase already had before per-unit-type models existed.
 *
 * Kept in the `scene/` layer (not `state/` or `engine/`) — it is pure presentation (mapping a
 * unit type to a render asset url) and must NOT import from `sc-console` or any live/projection
 * module.
 */
import type { Race } from '../../../engine/types'
import { UNIT_MODEL_BY_RACE } from '../../../state/factions'
import { UNIT_FOOTPRINT_BASE_RADIUS } from '../../sceneConstants'

/** Every unit def id this app can render its own model for, mapped to its race. Filenames on
 *  disk are `public/assets/models/units/<key>.obj` (lowercase == the def id, matching the
 *  buildable-unit ids already used by `fixtures/playerView.ts`'s `localPlayer.buildableUnits`,
 *  e.g. `'siegetank'`, `'firebat'`). */
export const UNIT_MODEL_DEFS: Record<string, Race> = {
  // terran
  marine: 'terran',
  firebat: 'terran',
  medic: 'terran',
  ghost: 'terran',
  vulture: 'terran',
  goliath: 'terran',
  siegetank: 'terran',
  wraith: 'terran',
  sciencevessel: 'terran',
  valkyrie: 'terran',
  battlecruiser: 'terran',
  scv: 'terran',
  // protoss
  zealot: 'protoss',
  dragoon: 'protoss',
  hightemplar: 'protoss',
  darktemplar: 'protoss',
  darkarchon: 'protoss',
  // ⚠ Reported from real use: *"archons are always rendered as [another unit] on the map."* They
  // were — `archon` was simply missing from this table, so `unitModelUrl` below fell through to
  // `UNIT_MODEL_BY_RACE[race]` and every Archon drew its owner's race-representative model. It is
  // the ONLY unit in the engine's catalog (`rulesEngine/docs/data/units.csv`) that this table did
  // not cover; `unitModels.test.ts` now asserts that coverage as a set, so the next unit the engine
  // adds fails a test instead of quietly drawing the wrong model.
  //
  // The `.obj` on disk is a DARK ARCHON — see `scripts/prep-assets.mjs`'s note beside the copy for
  // why (no Archon model exists in `../assets`) and why it is the Zeratul variant specifically.
  archon: 'protoss',
  reaver: 'protoss',
  scout: 'protoss',
  carrier: 'protoss',
  arbiter: 'protoss',
  corsair: 'protoss',
  probe: 'protoss',
  // zerg
  zergling: 'zerg',
  hydralisk: 'zerg',
  mutalisk: 'zerg',
  ultralisk: 'zerg',
  defiler: 'zerg',
  devourer: 'zerg',
  lurker: 'zerg',
  scourge: 'zerg',
  queen: 'zerg',
  guardian: 'zerg',
  drone: 'zerg',
  infestedterran: 'zerg',
}

export const KNOWN_UNIT_MODEL_DEFS: ReadonlySet<string> = new Set(Object.keys(UNIT_MODEL_DEFS))

/** `unitDefId` (a `UnitGroup.unitDefId`, or the bare string it brands) -> the public url of
 *  that unit's own model, or the owner's race-representative model when `unitDefId` is
 *  absent/unrecognized. `race` is the OWNER's race (from `makeOwnerVisuals`/`RACE_BY_SLUG`),
 *  used only for the fallback — never throws. */
export function unitModelUrl(unitDefId: string | undefined, race: Race): string {
  if (unitDefId && KNOWN_UNIT_MODEL_DEFS.has(unitDefId)) {
    return `/assets/models/units/${unitDefId}.obj`
  }
  return UNIT_MODEL_BY_RACE[race]
}

/**
 * Per-unit-type size multiplier, applied ON TOP OF `unitModelTransform`'s uniform
 * `UNIT_MODEL_HEIGHT` normalization (`useUnitModel.ts`) so units render at their correct
 * RELATIVE size (a battlecruiser dwarfs a marine) instead of all sharing one height. Keyed by
 * the same lowercase def id as `UNIT_MODEL_DEFS`; any id absent here (including every def id
 * not listed) is unscaled (`1.0`) — see `unitModelScale`.
 */
export const UNIT_MODEL_SCALE: Record<string, number> = {
  defiler: 1 / 3,
  vulture: 0.5,
  zergling: 0.5,
  dragoon: 0.85,
  wraith: 1.5,
  guardian: 1.5,
  queen: 1.5,
  corsair: 1.5,
  scout: 1.5,
  goliath: 1.5,
  valkyrie: 1.5,
  sciencevessel: 1.5,
  carrier: 1.7,
  battlecruiser: 2.0,
  devourer: 2.0,
  ultralisk: 2.0,
  arbiter: 2.0,
}

/** `unitDefId` -> its size multiplier, or `1` (no change) when absent/unrecognized/`undefined`
 *  — never throws. Applied as a uniform `scale` on `UnitModel`'s mesh (see its doc comment). */
export function unitModelScale(unitDefId: string | undefined): number {
  if (unitDefId && Object.prototype.hasOwnProperty.call(UNIT_MODEL_SCALE, unitDefId)) {
    return UNIT_MODEL_SCALE[unitDefId]
  }
  return 1
}

/**
 * `unitDefId` -> its on-board FOOTPRINT radius (world units), for `tokens/unitLayout.ts`'s
 * `relaxUnitLayout` (`LayoutUnit.radius`). `UNIT_FOOTPRINT_BASE_RADIUS` (the scale-1 footprint)
 * scaled by this unit's own `unitModelScale` — a battlecruiser (scale 2) gets twice the radius
 * of a marine (scale 1), so the relaxation pass pushes bigger units correspondingly further
 * apart from their neighbors. Never throws (delegates to `unitModelScale`, which never throws).
 */
export function unitFootprintRadius(unitDefId: string | undefined): number {
  return UNIT_FOOTPRINT_BASE_RADIUS * unitModelScale(unitDefId)
}
