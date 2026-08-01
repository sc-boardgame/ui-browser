/**
 * setupForces — pure Setup starting-forces policy (Iteration 7, Stream C, doc 05 §4): the base-
 * planet resolver and the two partial-consistency "would ANY legal candidate agree with what I've
 * placed so far, here" predicates that drive drag highlighting for a unit and for the transport.
 * Colocated with `commandBridge.ts`'s `matchStartingForces` in spirit (same doc, same "select,
 * never construct" discipline) but kept in its own file per doc 05 §4's own instruction, since
 * these are hot-path highlight predicates, not gesture→command matchers.
 */
import type { Command, PlaceStartingForces, PlayerView as WirePlayerView, RouteId } from 'sc-console/core'
import type { ProjectionIndex } from './projection/projectView'
import { engineToUiPlanetId } from './projection/planetIdMap'

/**
 * The ui planet id of the viewer's own base, or `undefined` when the viewer has none yet.
 *
 * `PlaceStartingForces` does not carry a planet at all — the engine derives it from the player's
 * `BaseEntity` (`SetupDecider.java:621`, doc 05 §2). The UI still needs it, to know which planet's
 * areas may ever highlight for a starting-unit drop: `wireView.state.bases` is the one place a
 * base's owner AND planet are both public (`BaseEntity { id: BaseId, planet, areaIndex }`,
 * `BaseId.owner`), so this is a plain structural read, never a guess. "No base yet" (an empty
 * find) is an honest `undefined`, not a fabricated planet — the staging area and every drop target
 * this drives simply show/accept nothing until one exists (doc 05 §2's own words).
 */
export function basePlanetUiId(wireView: WirePlayerView): string | undefined {
  const mine = wireView.state.bases.find((b) => b.value.id.owner === wireView.player)
  return mine ? engineToUiPlanetId(mine.value.planet) : undefined
}

/**
 * Whether at least one legal `PlaceStartingForces` candidate BOTH (a) agrees with the player's
 * current partial assignment (every OTHER already-placed roster index, and the currently-chosen
 * transport route if one is chosen) AND (b) puts `rosterIndex` in `areaIndex`. This is the whole
 * highlight rule for a unit drag (doc 05 §4) — a pure presence-check over `legal`, never a client
 * rule: an area that would overflow its unit limit (`GAL-BG-160`) simply has no surviving
 * candidate once the rest of `partial` is accounted for, so it never highlights and a drop there
 * is refused by the same mechanism, with no limit check written anywhere (doc 05 §4's "free
 * bonus").
 *
 * `partial` must NOT include `rosterIndex` itself (the caller excludes the roster index currently
 * being dragged, even if it was already placed somewhere else — re-dragging an already-placed unit
 * to a new area is a legal gesture, doc 05 §1 step 5, and its OLD area must not constrain its NEW
 * one).
 *
 * `uiRouteId` is the CURRENTLY-CHOSEN transport route (or `null` if none yet) — partial consistency
 * has to include it too, since a candidate's `transportRoute` is as much a fixed fact of the
 * player's in-progress composition as any placed unit once it's chosen (doc 05 §4: "Same for the
 * transport over a route"). An unresolvable `uiRouteId` (not in `index.routeIdByUiRoute`) is
 * treated as "matches nothing" rather than "matches anything" — a translation failure is honestly
 * refused, never silently ignored.
 */
export function areaAcceptsRosterUnit(
  legal: readonly Command[],
  index: ProjectionIndex,
  partial: ReadonlyMap<number, number>,
  rosterIndex: number,
  areaIndex: number,
  uiRouteId: string | null,
): boolean {
  let routeId: RouteId | undefined
  if (uiRouteId !== null) {
    routeId = index.routeIdByUiRoute.get(uiRouteId)
    if (routeId === undefined) return false // unresolvable route ⇒ refuse, never ignore
  }
  return legal.some((c): c is PlaceStartingForces => {
    if (c['@type'] !== 'PlaceStartingForces') return false
    if (uiRouteId !== null && c.transportRoute !== routeId) return false
    if (c.unitAreaIndexes[rosterIndex] !== areaIndex) return false
    for (const [i, a] of partial) {
      if (i === rosterIndex) continue
      if (c.unitAreaIndexes[i] !== a) return false
    }
    return true
  })
}

/**
 * The transport's own sibling of {@link areaAcceptsRosterUnit}: whether at least one legal
 * `PlaceStartingForces` candidate agrees with the player's current partial UNIT assignment and
 * uses `uiRouteId` as its transport route. Doubles as the "is this route connected to my base's
 * planet" check `AreaMarkers`'s `matchBuildUnitDrop`-style false-positive guard would otherwise
 * need: `legalPlaceStartingForces` only ever offers routes connected to the player's own base
 * (doc 01 §3), so a route that ISN'T reachable simply never appears as any candidate's
 * `transportRoute` and this returns `false` with no separate connectivity check written anywhere
 * — the same "free bonus" `areaAcceptsRosterUnit`'s own doc comment names for the area limit.
 */
export function routeAcceptsTransport(
  legal: readonly Command[],
  index: ProjectionIndex,
  partial: ReadonlyMap<number, number>,
  uiRouteId: string,
): boolean {
  const routeId = index.routeIdByUiRoute.get(uiRouteId)
  if (routeId === undefined) return false
  return legal.some((c): c is PlaceStartingForces => {
    if (c['@type'] !== 'PlaceStartingForces') return false
    if (c.transportRoute !== routeId) return false
    for (const [i, a] of partial) {
      if (c.unitAreaIndexes[i] !== a) return false
    }
    return true
  })
}
