/**
 * setupForces — pure Setup starting-forces policy: the base- planet resolver and the two
 * partial-consistency "would ANY legal candidate agree with what I've placed so far, here"
 * predicates that drive drag highlighting for a unit and for the transport.
 */
import { findFrame, scenarioOf } from 'sc-console/core'
import type {
  Command,
  PendingStartingForce,
  PlaceStartingForces,
  PlayerView as WirePlayerView,
  RouteId,
} from 'sc-console/core'
import type { ProjectionIndex } from './projection/projectView'
import { engineToUiPlanetId } from './projection/planetIdMap'

/** What a scenario has somebody place right now. */
export function scenarioForceNow(wireView: WirePlayerView): PendingStartingForce | undefined {
  if (!scenarioOf(wireView)) return undefined
  return findFrame(wireView, 'SetupFrame')?.pendingStartingForces?.[0]
}

/** The ui planet id the viewer's starting forces go to: a scenario names it, else it is where his
 *  base is. `undefined` when there is none yet. */
export function basePlanetUiId(wireView: WirePlayerView): string | undefined {
  const force = scenarioForceNow(wireView)
  if (force)
    return force.player === wireView.player ? engineToUiPlanetId(force.force.planet) : undefined
  const mine = wireView.state.bases.find((b) => b.value.id.owner === wireView.player)
  return mine ? engineToUiPlanetId(mine.value.planet) : undefined
}

/**
 * Whether at least one legal `PlaceStartingForces` candidate BOTH (a) agrees with the player's
 * current partial assignment (every OTHER already-placed roster index, and the currently-chosen
 * transport route if one is chosen) AND (b) puts `rosterIndex` in `areaIndex`.
 *
 * `partial` must NOT include `rosterIndex` itself.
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
 * uses `uiRouteId` as its transport route.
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
