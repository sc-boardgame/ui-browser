/**
 * The build modal's unit-AVAILABILITY decision — pure, colocated-tested, and the fix for a live
 * defect: the Building modal used to render `Catalog.buildTracks[race]` directly (see
 * `BuildOverlay.tsx`'s old `const tracks = catalog.buildTracks[race] ?? []`), which is the
 * STATIC, catalog-wide roster of every unit every level of a track ever unlocks — the same for
 * every player of that race, regardless of what any one player has actually built. In live play
 * this meant every track showed every unit, always, as though every building were already at its
 * max level (typically 3) — reported from live use as "the available units are not correct, it
 * always shows ALL units and all buildings at level 3."
 *
 * The real per-player state (which level each of the player's three building tracks has reached)
 * genuinely IS on the wire — the engine's own `Player.buildingLevels` (`PMap<BuildingType,
 * Integer>`) is present verbatim on your own player record in every `PlayerView`
 * (`rulesEngine/docs/api-reference.md` §7/§8.3 — nothing about your own player is redacted except
 * hands/decks). `projectView.ts`'s `projectLocalPlayer` now projects it onto
 * `LocalPlayerState.buildingLevels`; this module is the ONE place that combines it with the
 * static `BuildingTrack[]` roster to answer "what can THIS player currently build" — never a
 * client-side rule about resources/legality (hookup guide §3.1), purely a display filter over
 * real server-provided facts, the same category of thing as `resourceSummary`'s aggregation
 * (hookup guide §2.5, option 1).
 *
 * A track whose building hasn't been purchased AT ALL (no entry in `buildingLevels`, or an
 * explicit 0) is NOT dropped from the result — its tab still needs to render (the building's name
 * is always known, per `BuildingTrack.buildingName`) — only its `units` empties out, which
 * `BuildingModal`'s existing "This track builds no units" fallback already renders correctly.
 *
 * **Iteration 6, Stream J3 (doc `.../iteration6/12-inventory-overlay.md` §3, milestone M20) —
 * this module FILTERS for the Staging area's cost lookup and CLASSIFIES for the Inventory page.**
 * The Inventory's Units page is a browsable CATALOGUE of everything the player could ever build,
 * so it must show a unit the player has not unlocked yet (greyed, with the printed "requires
 * Barracks 2" hint) rather than dropping it. `buildUnitRoster` below is that second answer: the
 * SAME inputs and the SAME comparison as `availableBuildTracks`, only the shape of the result
 * changes — a full roster carrying a per-unit `unlocked` flag instead of a cut-down list.
 *
 * `availableBuildTracks` is kept, unchanged and still exercised by its own pre-existing tests,
 * because it still has a real caller: `BuildOverlay` threads it into `StagingModal` purely as the
 * unit→cost lookup table `buildCost.unitCostFromTracks` reads. That is a different question from
 * "what does the Inventory show", and conflating the two would have made the roster change reach
 * into the staging cost readout for no reason.
 *
 * **Neither function is a client-side rulebook** (hookup guide §3.1). Both are display
 * classifications over facts the server printed: the catalog's own `BuildableUnitDef.level`, the
 * player's own real `Player.buildingLevels`, and the projection's own
 * `LocalPlayerState.technologyUnlockedUnits`. Nothing here decides whether a command may be SENT —
 * that is still, and only, a presence check over `liveStore.legal` at submit time.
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

/** `tracks` (the STATIC per-race roster) filtered down to `buildingLevels` (one player's REAL
 *  per-track progress) — each returned track keeps its `track`/`buildingName`, but `units` is cut
 *  to only the entries whose unlocking level is `<=` that track's built level. A track with no
 *  entry in `buildingLevels` (never purchased) built-levels to 0, so every one of its units is
 *  filtered out — never "as if built to max level," the bug this closes. Total: never throws,
 *  degrades an out-of-range/negative level to "no units" rather than guessing.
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

// ─────────────────────────────────────────────────────────────────────────────────────────────
// Iteration 6, Stream J3 (doc 12 §3) — the Inventory Units page's roster classification.
// ─────────────────────────────────────────────────────────────────────────────────────────────

/** The group key for units that no BUILDING unlocks — see `buildUnitRoster`'s own doc comment.
 *  Deliberately outside `BuildingTrackId`'s FIRST/SECOND/THIRD space: it is not a fourth track,
 *  it is "the units whose unlock did not come from a track at all". */
export const TECHNOLOGY_UNLOCK_GROUP = 'TECHNOLOGY'

/** One unit as the Inventory renders it: the catalog's own printed facts, plus the two display
 *  states doc 12 §3.3 defines (and nothing else — there is deliberately no third "unlocked but
 *  not right now" state; whether a submit will succeed is decided at drop-out time by `legal`). */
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
  /** Doc 12 §3.3. `true` ⇒ normal tile, draggable. `false` ⇒ greyed, non-draggable, `requires`
   *  hint shown. Never a legality verdict — see this module's header. */
  unlocked: boolean
  /** The printed-catalog explanation for a LOCKED tile, e.g. `'Requires Barracks 2'`. Present
   *  only when `unlocked` is `false`, and only ever built from catalog facts — NEVER from
   *  `legal`'s absence (doc 12 §3.3: "you can't afford this" / "it isn't your turn" are rules the
   *  server declined to explain, so neither do we). */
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
 * The Inventory Units page's roster (doc 12 §3.2/§3.3, milestone M20): every unit the race's
 * catalog roster carries, grouped by its unlocking building, each carrying an `unlocked` flag —
 * NOT a filtered list. Same inputs and same comparison as `availableBuildTracks`; only the shape
 * of the answer differs.
 *
 * **The unlock rule has TWO independent paths, and both are required.** This is doc 12 §3.3's
 * documented correctness trap, and it is invisible on screen if you get it wrong:
 *
 *  1. **The building path** — `buildingLevels[track] >= unit.level`, the comparison
 *     `availableBuildTracks` has always performed. Covers every unit any `BuildingDef.unlocksUnit`
 *     names, which is all but two of them.
 *  2. **The technology path** — membership of `technologyUnlockedUnits`, the projection of the
 *     engine's OWN second check (`ConstructionQuery.unitTypeUnlocked` falls through to
 *     `technologyUnlockFor` over `Player.playAreaTechnologies`; see `projectView.ts`). **Zerg
 *     Guardian and Protoss Archon appear in NO `BuildingDef.unlocksUnit` at all** (`BLG-BG-070`/
 *     `080`) — they are unlocked by a technology sitting in the play area. A rule that compares
 *     only building levels marks both units permanently locked, in every Zerg and Protoss game,
 *     and looks entirely plausible while doing it.
 *
 * Path 2 also has a ROSTER consequence, not just a flag one: because those two units hang off no
 * building, `projectBuildTracks` (`projectCatalog.ts`, which walks `unlocksUnit`) cannot place
 * them in any track — they are absent from `Catalog.buildTracks` entirely. So a technology-unlocked
 * id that matches no track unit is appended as its own `TECHNOLOGY_UNLOCK_GROUP` section, named
 * from `Catalog.units` (the projection's flat id→printed-name map). This group therefore appears
 * only once the unlocking technology is actually in play — which is honest rather than ideal, and
 * is a deliberate limit rather than an oversight: nothing the client currently holds enumerates
 * "the units this race COULD unlock by technology" ahead of owning the card (`Catalog.factionCardPool`
 * is not projected — doc 13 §3), so there is no way to render such a unit in its locked state
 * without inventing the roster entry. Recorded in `13-build-modal.md` §13.21.
 *
 * Total: never throws. An unknown/absent track level degrades to 0 (every unit locked, never
 * "as if built to max"), an unnamed technology-unlocked id degrades to its raw wire id as the
 * label, and an empty roster returns an empty array.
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

  // The two units no building unlocks — see this function's header for why they can only ever
  // arrive through this path, and why the group is absent until the technology is in play.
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

/** What an Inventory unit tile may do, as a pure predicate — extracted rather than left as inline
 *  boolean algebra inside `BuildingModal` precisely so doc 12's most re-`fix`-able decision is
 *  pinned by a test (`buildAvailability.test.ts`).
 *
 *  **This function cannot see `legal`, and that is the point** (doc 12 §1.1.1). Dragging a tile
 *  into Staging mutates only the client-local `buildStore` and sends nothing, so it is deliberately
 *  NOT gated on a legal command existing: a player mid-Planning may stage three Marines purely to
 *  read the total cost against their resources. The only thing that withholds the affordance is the
 *  STRUCTURAL lock of §3.3 — you cannot stage a unit whose building you have never built, because
 *  there is no sense in which you own it. Whether a staged item can actually be paid and submitted
 *  is resolved against `legal` at drag-OUT time, by `placementDrag.ts`, exactly as before; a
 *  no-candidate release still produces `liveGestures.ts`'s established honest toast.
 *
 *  Sibling of `stagingDraggability.ts`'s `stagingUnitDraggability`, which answers the same shape of
 *  question for an already-staged item. */
export function inventoryUnitDraggability(args: { unlocked: boolean }): { draggable: boolean } {
  return { draggable: args.unlocked }
}
