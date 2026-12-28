/**
 * The Inventory's page 2 (Buildings, Modules) rostering — pure, colocated-tested, and the SAME
 * reversal doc 12 §1.1 already performed for page 1 (`buildAvailability.buildUnitRoster`),
 * applied here to the Buildings and Modules areas: **the roster comes from the catalog, never
 * `legal`.**
 */
import type {
  BuildingCatalogEntry,
  BuildingLevels,
  BuildingTrack,
  ModuleCatalogEntry,
  Race,
  ResourceCost,
} from '../../engine/types'
import { MODULE_TYPES } from './moduleMarkerIcons'
import type { ModuleType } from './moduleMarkerIcons'
import type { InPlayTotal } from './inPlayCount'

/**
 * One Buildings-page tile: "one tile per building type showing the NEXT purchasable level, cost
 * below.
 */
export interface RosteredBuilding {
  /** The track's own building's printed name ('Barracks') — also this roster's stable key, since
   *  a race never repeats a building name across its three tracks. */
  printedName: string
  /** The `BuildingDefId` this tile represents — the NEXT level to buy, or (when `maxed`) the
   *  highest level the catalog carries for this building. Used only for the drag payload; a
   *  `maxed` tile never actually starts a drag (see `inventoryBuildingDraggability` below), so this
   *  id is inert in that case, kept only so the tile can still show that level's own marker art. */
  buildingDefId: string
  /** The level this tile depicts — `builtLevel + 1` normally, the highest catalog level when
   *  `maxed`. NOT a UI-computed guess: both are read straight off `Catalog.buildings`. */
  level: number
  /** The level the player has built, 0 for none. */
  builtLevel: number
  /** The highest level this building has. */
  maxLevel: number
  /** The next level's printed cost. Absent exactly when `maxed` — never a fabricated `0/0`; an
   *  invented cost for a track with nothing left to buy would read as fact. */
  cost?: ResourceCost
  /**
   * `true` when `builtLevel` has already reached the highest level `Catalog.buildings` carries
   * for this building — "the max level is the highest `level` present for that building, not a
   * hard-coded 3", so a 2-level building (Robotics Bay, Queen's Nest, Spire) maxes at 2, not 3.
   */
  maxed: boolean
}

/**
 * The Buildings area's roster: one `RosteredBuilding` per track the race's catalog carries a
 * matching printed-name run of levels for.
 */
export function buildBuildingRoster(
  buildings: Readonly<Record<string, BuildingCatalogEntry>>,
  tracks: readonly BuildingTrack[],
  buildingLevels: BuildingLevels,
  race: Race,
): RosteredBuilding[] {
  const allBuildings = Object.values(buildings)
  const roster: RosteredBuilding[] = []

  for (const track of tracks) {
    const levels = allBuildings
      .filter((b) => b.race === race && b.printedName === track.buildingName)
      .slice()
      .sort((a, b) => a.level - b.level)
    if (levels.length === 0) continue

    const builtLevel = buildingLevels[track.track] ?? 0
    const next = levels.find((b) => b.level === builtLevel + 1)
    const maxed = next === undefined
    const shown = next ?? levels[levels.length - 1]!

    roster.push({
      printedName: track.buildingName,
      buildingDefId: shown.id,
      level: shown.level,
      builtLevel,
      maxLevel: levels[levels.length - 1]!.level,
      cost: maxed ? undefined : shown.cost,
      maxed,
    })
  }

  return roster
}

/** The highest level the catalog has for `building`. */
export function maxBuildingLevel(
  buildings: Readonly<Record<string, BuildingCatalogEntry>>,
  building: BuildingCatalogEntry,
): number {
  return Math.max(
    ...Object.values(buildings)
      .filter((b) => b.race === building.race && b.printedName === building.printedName)
      .map((b) => b.level),
  )
}

/**
 * What a Buildings-page tile may do, as a pure predicate — mirrors
 * `buildAvailability.inventoryUnitDraggability` exactly, including WHY it takes one argument key
 * rather than a `legal`/`buildableNow` parameter: doc 12 §1.1.1's "always allow the drag start
 * and the staging" rule extends to this page too, so the only thing that ever withholds the
 * affordance is the structural "there is no next level to buy" fact, never a `legal` read.
 */
export function inventoryBuildingDraggability(args: { maxed: boolean }): { draggable: boolean } {
  return { draggable: !args.maxed }
}

/**
 * The same for a module: locked once every token of its type is built. Built modules never leave
 * the Faction Sheet, so there is nothing left to stage. An unknown count locks nothing.
 */
export function inventoryModuleDraggability(count: InPlayTotal | undefined): {
  draggable: boolean
} {
  return { draggable: count === undefined || count.inPlay < count.total }
}

const KNOWN_MODULE_TYPES: ReadonlySet<string> = new Set(MODULE_TYPES)

/**
 * One Modules-page tile: "one tile per module type … `Catalog.modules` … carries `{race, type,
 * cost}` — no count or cap" (the `<inPlay>/<total>` pairing is `inPlayCount.moduleInPlayTotal`'s
 * job, not this module's).
 */
export interface RosteredModule {
  race: Race
  type: ModuleType
  cost: ResourceCost
}

/**
 * The Modules area's roster: every `Catalog.modules` entry for `race`, narrowed from the map's
 * deliberately-bare `type: string` to the validated `ModuleType` union
 * `moduleMarkerFile`/`MODULE_DISPLAY_NAME` require — an entry whose `type` isn't one of the
 * three base-game members is skipped rather than rendered with broken art or a blank label
 * (never observed on a real catalog; degrade-gracefully all the same).
 */
export function buildModuleRoster(
  modules: Readonly<Record<string, ModuleCatalogEntry>>,
  race: Race,
): RosteredModule[] {
  const roster: RosteredModule[] = []
  for (const entry of Object.values(modules)) {
    if (entry.race !== race) continue
    if (!KNOWN_MODULE_TYPES.has(entry.type)) continue
    roster.push({ race: entry.race, type: entry.type as ModuleType, cost: entry.cost })
  }
  return roster
}
