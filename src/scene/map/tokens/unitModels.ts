/**
 * Per-unit-type model registry — the full per-race roster of `.obj` models, so each `UnitGroup`
 * can render ITS OWN unit's model instead of just its race's one representative model.
 *
 * `UNIT_MODEL_DEFS` is the single source of truth for "which def ids exist and what race each
 * belongs to" — `prep-assets.mjs` and this file's own test (`unitModels.test.ts`) both derive
 * from / are checked against it, so the registry and the copied files can never silently drift
 * apart (the test asserts every key here has a real, non-empty `.obj` on disk).
 */
import { unitFigure } from '../../../engine/customPieces'
import type { Race } from '../../../engine/types'
import { UNIT_MODEL_BY_RACE } from '../../../state/factions'
import { UNIT_MODEL_HEIGHT } from '../../sceneConstants'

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
  // `UNIT_MODEL_BY_RACE[race]` and every Archon drew its owner's race-representative model.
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
  const figure = unitDefId && unitFigure(unitDefId)
  if (figure && KNOWN_UNIT_MODEL_DEFS.has(figure)) {
    return `/assets/models/units/${figure}.obj`
  }
  return UNIT_MODEL_BY_RACE[race]
}

/**
 * Per-unit-type size multiplier, applied ON TOP OF `unitModelTransform`'s uniform
 * `UNIT_MODEL_HEIGHT` normalization (`useUnitModel.ts`) so units render at their correct
 * RELATIVE size (a battlecruiser dwarfs a marine) instead of all sharing one height.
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
  const figure = unitDefId && unitFigure(unitDefId)
  if (figure && Object.prototype.hasOwnProperty.call(UNIT_MODEL_SCALE, figure)) {
    return UNIT_MODEL_SCALE[figure]
  }
  return 1
}

/**
 * How far each model reaches sideways, as a multiple of its height. A tank is far wider than its
 * height suggests and a ghost much slimmer, so spacing by height alone lets models overlap.
 * `unitModels.test.ts` measures the models and fails when a number here no longer fits.
 */
export const UNIT_MODEL_REACH: Record<string, number> = {
  arbiter: 0.37,
  archon: 0.44,
  battlecruiser: 0.52,
  carrier: 0.67,
  corsair: 0.37,
  darkarchon: 0.46,
  darktemplar: 0.46,
  defiler: 1.73,
  devourer: 0.31,
  dragoon: 0.7,
  firebat: 0.45,
  ghost: 0.32,
  goliath: 0.37,
  guardian: 0.52,
  hightemplar: 0.44,
  hydralisk: 0.6,
  infestedterran: 0.45,
  lurker: 0.75,
  marine: 0.48,
  medic: 0.47,
  mutalisk: 0.67,
  queen: 0.42,
  reaver: 0.87,
  sciencevessel: 0.29,
  scourge: 0.44,
  scout: 0.4,
  siegetank: 0.86,
  ultralisk: 0.66,
  valkyrie: 0.37,
  vulture: 1.08,
  wraith: 0.38,
  zealot: 0.47,
  zergling: 0.88,
}
const DEFAULT_REACH = 0.5

/** Radius of the circle a unit needs on the map at full size. */
export function unitFootprintRadius(unitDefId: string | undefined): number {
  const reach = (unitDefId && UNIT_MODEL_REACH[unitFigure(unitDefId)]) || DEFAULT_REACH
  return UNIT_MODEL_HEIGHT * unitModelScale(unitDefId) * reach
}
