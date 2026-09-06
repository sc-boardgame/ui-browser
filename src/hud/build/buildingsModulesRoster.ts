/**
 * The Inventory's page 2 (Buildings, Modules) rostering (Iteration 6, Stream J5, doc
 * `.../iteration6/12-inventory-overlay.md` §4, milestone M22) — pure, colocated-tested, and the
 * SAME reversal doc 12 §1.1 already performed for page 1 (`buildAvailability.buildUnitRoster`),
 * applied here to the Buildings and Modules areas: **the roster comes from the catalog, never
 * `legal`.** Iteration 5 doc 09 §3.1's rule — "the tile list is `legal`'s currently-offered
 * `PurchaseBuildingOrModule`s, NEVER the catalog" — is reversed on purpose so a maxed building and
 * every module type the race can ever field are always on the page, not just what's purchasable
 * this instant. `useBuildingsOnOffer`/`useModulesOnOffer` (`live/liveReact.ts`) stop being read by
 * `BuildingModal.tsx` as of this milestone; the submit boundary they used to gate is untouched —
 * `placementDrag.ts`'s `matchPurchaseBuildingOrModule` already resolves straight against
 * `liveStore.legal`, not through either hook, so nothing about submission changes here.
 *
 * **Neither function is a client-side rulebook** (hookup guide §3.1). Both are display
 * classifications over facts the server printed: `Catalog.buildings`/`Catalog.modules` and the
 * player's own real `LocalPlayerState.buildingLevels`. Nothing here decides whether a command may
 * be SENT, and nothing here compares `inPlay` to `total` either (doc 12 §5.2's hard rule) — that
 * pairing stays entirely inside `inPlayCount.ts`; this module only ever answers "what tiles exist"
 * and "what's the next building level", never "how many do I have".
 *
 * **Those two maps carry ONE printing per component, and this module depends on it.**
 * `projectCatalog.ts` filters both by the running game's `ruleset.broodWar` (`availableUnder`),
 * which is what lets {@link buildBuildingRoster} identify a track's next level by
 * `(race, printedName, level)` — under Brood War the unfiltered catalog holds two entries for that
 * triple, a `BASE_ONLY` printing and the `BROOD_WAR_ONLY` one that replaces it (`SET-BW-007`), and
 * this search has no way to tell them apart. Picking the wrong one produced a Buildings tile whose
 * `buildingDefId` no legal `PurchaseBuildingOrModule` would ever name (issue #65).
 */
import type { BuildingCatalogEntry, BuildingLevels, BuildingTrack, ModuleCatalogEntry, Race, ResourceCost } from '../../engine/types'
import { MODULE_TYPES } from './moduleMarkerIcons'
import type { ModuleType } from './moduleMarkerIcons'

/** One Buildings-page tile (doc 12 §4's first bullet): "one tile per building type showing the
 *  NEXT purchasable level, cost below. A maxed track shows 'Max Level' … instead of the cost." */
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
  /** The next level's printed cost. Absent exactly when `maxed` — never a fabricated `0/0`; an
   *  invented cost for a track with nothing left to buy would read as fact. */
  cost?: ResourceCost
  /** `true` when `builtLevel` has already reached the highest level `Catalog.buildings` carries
   *  for this building — "the max level is the highest `level` present for that building, not a
   *  hard-coded 3" (doc 12 §4), so a 2-level building (Robotics Bay, Queen's Nest, Spire) maxes at
   *  2, not 3. This is page 2's own structural non-draggable state, the doc's own "page-2
   *  equivalent of page 1's locked" — never a `legal` read. */
  maxed: boolean
}

/**
 * The Buildings area's roster: one `RosteredBuilding` per track the race's catalog carries a
 * matching printed-name run of levels for. `tracks` supplies the per-race track shape (which
 * building, and — via `buildingLevels`'s own key space — which `BuildingTrackId` to read the
 * player's built level from); `buildings` supplies every level's own id/cost, grouped here by
 * `(race, printedName)`.
 *
 * Total, never throws: a track whose building has no matching entries at all in `buildings` yet
 * (the catalog hasn't loaded, or a stale/partial snapshot) is simply omitted from the result — a
 * building tile with no known cost/id would be worse than no tile, and this is the same
 * degrade-gracefully shape every other resolver in this codebase already has. A `builtLevel` that
 * is at or past the highest catalog level (should not happen for a real catalog, but never assumed)
 * degrades to `maxed: true` against that highest level, rather than throwing or guessing a next id.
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
      cost: maxed ? undefined : shown.cost,
      maxed,
    })
  }

  return roster
}

/** What a Buildings-page tile may do, as a pure predicate — mirrors
 *  `buildAvailability.inventoryUnitDraggability` exactly, including WHY it takes one argument key
 *  rather than a `legal`/`buildableNow` parameter: doc 12 §1.1.1's "always allow the drag start and
 *  the staging" rule extends to this page too, so the only thing that ever withholds the affordance
 *  is the structural "there is no next level to buy" fact, never a `legal` read. Whether a staged
 *  building can actually be paid and submitted is still resolved against `legal` at drag-OUT time,
 *  by `placementDrag.ts`, exactly as before this milestone. */
export function inventoryBuildingDraggability(args: { maxed: boolean }): { draggable: boolean } {
  return { draggable: !args.maxed }
}

const KNOWN_MODULE_TYPES: ReadonlySet<string> = new Set(MODULE_TYPES)

/** One Modules-page tile (doc 12 §4's second bullet): "one tile per module type … `Catalog.modules`
 *  … carries `{race, type, cost}` — no count or cap" (the `<inPlay>/<total>` pairing is
 *  `inPlayCount.moduleInPlayTotal`'s job, not this module's). */
export interface RosteredModule {
  race: Race
  type: ModuleType
  cost: ResourceCost
}

/**
 * The Modules area's roster: every `Catalog.modules` entry for `race`, narrowed from the map's
 * deliberately-bare `type: string` (see `ModuleCatalogEntry`'s own doc comment) to the validated
 * `ModuleType` union `moduleMarkerFile`/`MODULE_DISPLAY_NAME` require — an entry whose `type` isn't
 * one of the three base-game members is skipped rather than rendered with broken art or a blank
 * label (never observed on a real catalog; degrade-gracefully all the same).
 *
 * **Zerg's absent Supply module (`MOD-BG-020`) needs no special case here at all** — it simply
 * never appears in `catalog.modules` in the first place (`projectModuleCatalog` re-keys
 * `catalog.raw.modules` verbatim, and the real catalog never defines a Zerg Supply module), so
 * filtering by `race` alone already produces the right, shorter roster for Zerg. Inventing a
 * client-side "skip Zerg Supply" rule would be exactly the client-side-special-case doc 12 §4 rules
 * out.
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
