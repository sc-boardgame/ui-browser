/**
 * The build modal's unit-AVAILABILITY decision — pure, colocated-tested, and the fix for a live
 * defect: the Building modal used to render `Catalog.buildTracks[race]` directly (see
 * `BuildOverlay.tsx`'s old `const tracks = catalog.buildTracks[race] ?? []`), which is the
 * STATIC, catalog-wide roster of every unit every level of a track ever unlocks — the same for
 * every player of that race, regardless of what any one player has actually built.
 */
import type {
  BuildableUnitDef,
  BuildingLevels,
  BuildingTrack,
  BuildingTrackId,
  ResourceCost,
  UnitDef,
  UnitDefId,
} from '../../engine/types'

/**
 * `tracks` (the STATIC per-race roster) filtered down to `buildingLevels` (one player's REAL
 * per-track progress) — each returned track keeps its `track`/`buildingName`, but `units` is cut
 * to only the entries whose unlocking level is `<=` that track's built level.
 */
export function availableBuildTracks(
  tracks: readonly BuildingTrack[],
  buildingLevels: BuildingLevels,
): BuildingTrack[] {
  return tracks.map((track) => {
    const builtLevel = buildingLevels[track.track] ?? 0
    return { ...track, units: track.units.filter((unit) => unit.level <= builtLevel) }
  })
}

// the Inventory Units page's roster classification.

/** The group key for units that no BUILDING unlocks — see `buildUnitRoster`'s own doc comment.
 *  Deliberately outside `BuildingTrackId`'s FIRST/SECOND/THIRD space: it is not a fourth track,
 *  it is "the units whose unlock did not come from a track at all". */
export const TECHNOLOGY_UNLOCK_GROUP = 'TECHNOLOGY'

/**
 * One unit as the Inventory renders it: the catalog's own printed facts, plus the two display
 * states doc 12 §3.3 defines (and nothing else — there is deliberately no third "unlocked but
 * not right now" state; whether a submit will succeed is decided at drop-out time by `legal`).
 */
export interface RosteredUnit {
  unitDefId: UnitDefId
  name: string
  /** The catalog's printed cost. OPTIONAL: a technology-unlocked unit (below) has no
   *  `BuildableUnitDef` anywhere in `Catalog.buildTracks` to carry one, and an invented `0/0`
   *  would read as fact. Absent means "no cost is known", which the readout renders as nothing —
   *  the same honest-absence policy `TechnologyPage` already applies to an untypable price. */
  cost?: ResourceCost
  /** The unlocking building's level (1-based, straight from the catalog). Absent for a
   *  technology-unlocked unit, which has no unlocking building. */
  level?: number
  /** Doc 12 §3.3. `true` ⇒ normal tile, draggable. */
  unlocked: boolean
  /**
   * The printed-catalog explanation for a LOCKED tile, e.g. `'Requires Barracks 2'`. Present
   * only when `unlocked` is `false`, and only ever built from catalog facts — NEVER from
   * `legal`'s absence.
   */
  requires?: string
}

/** One labelled section of the Units page — a building track, or the technology group. */
export interface RosteredUnitGroup {
  /** `BuildingTrackId` for a real track, `TECHNOLOGY_UNLOCK_GROUP` for the technology group. */
  key: BuildingTrackId | typeof TECHNOLOGY_UNLOCK_GROUP
  /** The section heading — the track's own building's printed name ('Barracks'), or
   *  `'Technology'` for the group below. */
  heading: string
  units: RosteredUnit[]
}

/** The heading the technology group renders under. */
const TECHNOLOGY_GROUP_HEADING = 'Technology'

/**
 * The Inventory Units page's roster: every unit the race's catalog roster carries, grouped by
 * its unlocking building, each carrying an `unlocked` flag — NOT a filtered list. Same inputs
 * and same comparison as `availableBuildTracks`; only the shape of the answer differs.
 * 1. **The building path** — `buildingLevels[track] >= unit.level`, the comparison
 *   `availableBuildTracks` has always performed.
 * 2. **The technology path** — membership of `technologyUnlockedUnits`, the projection of the
 *   engine's OWN second check (`ConstructionQuery.unitTypeUnlocked` falls through to
 *   `technologyUnlockFor` over `Player.playAreaTechnologies`; see `projectView.ts`).
 *
 * Total: never throws.
 */
export function buildUnitRoster(
  tracks: readonly BuildingTrack[],
  buildingLevels: BuildingLevels,
  technologyUnlockedUnits?: readonly UnitDefId[],
  unitNames?: Readonly<Record<string, UnitDef>>,
): RosteredUnitGroup[] {
  const techUnlocked = new Set<string>(technologyUnlockedUnits ?? [])
  const seen = new Set<string>()

  const groups: RosteredUnitGroup[] = tracks.map((track) => {
    const builtLevel = buildingLevels[track.track] ?? 0
    return {
      key: track.track,
      heading: track.buildingName,
      units: track.units.map((unit) => {
        seen.add(unit.unitDefId)
        return rosteredTrackUnit(unit, builtLevel, track.buildingName, techUnlocked)
      }),
    }
  })

  const orphans = [...techUnlocked].filter((id) => !seen.has(id))
  if (orphans.length > 0) {
    groups.push({
      key: TECHNOLOGY_UNLOCK_GROUP,
      heading: TECHNOLOGY_GROUP_HEADING,
      units: orphans.map((id) => ({
        unitDefId: id as UnitDefId,
        name: unitNames?.[id]?.name ?? id,
        unlocked: true,
      })),
    })
  }

  return groups
}

/** One track unit's classification — the two-path unlock rule of `buildUnitRoster`'s header,
 *  applied to a single `BuildableUnitDef`. */
function rosteredTrackUnit(
  unit: BuildableUnitDef,
  builtLevel: number,
  buildingName: string,
  techUnlocked: ReadonlySet<string>,
): RosteredUnit {
  // Path 1 OR path 2 — see `buildUnitRoster`'s header. The `||` is the whole trap: dropping the
  // right-hand side is what marks Guardian/Archon permanently locked.
  const unlocked = unit.level <= builtLevel || techUnlocked.has(unit.unitDefId)
  return {
    unitDefId: unit.unitDefId,
    name: unit.name,
    cost: unit.cost,
    level: unit.level,
    unlocked,
    // Printed catalog information ("this unit hangs off level 2 of Barracks"), never a legality
    // verdict — see `RosteredUnit.requires`.
    ...(unlocked ? {} : { requires: `Requires ${buildingName} ${unit.level}` }),
  }
}

/**
 * What an Inventory unit tile may do, as a pure predicate — extracted rather than left as inline
 * boolean algebra inside `BuildingModal` precisely so doc 12's most re-`fix`-able decision is
 * pinned by a test (`buildAvailability.test.ts`).
 *
 * **This function cannot see `legal`, and that is the point**.
 */
export function inventoryUnitDraggability(args: { unlocked: boolean }): { draggable: boolean } {
  return { draggable: args.unlocked }
}
