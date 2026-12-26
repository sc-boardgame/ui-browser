/**
 * setupZAxis — the pure highlight-set derivation for the z-axis route's two-placement gesture.
 *
 * `PlaceZAxisRoute { player, majorEnd: RouteEndpoint, minorEnd: RouteEndpoint }` is the one
 * Setup command that names TWO endpoints, on two DIFFERENT planets (`GAL-BG-110`), with the
 * engine distinguishing a MAJOR end (which will carry a transport, `MOB-BG-110`) from a MINOR
 * end. One drag cannot express that, so the gesture is two placements, one command: pick the
 * major end first (nothing sent), then the minor end (submit).
 */
import type { Command, Side } from 'sc-console/core'
import type { PlanetIdMapping } from './projection/planetIdMap'
import { SIDE_TO_DIR } from './projection/galaxyLayout'
import type { ZAxisEndpoint } from '../state/setupPlacementStore'

function endpointKey(e: ZAxisEndpoint): string {
  return `${e.uiPlanetId}#${e.direction}`
}

/** Push `e` onto `out` (and mark it seen in `seen`) unless a structurally-equal endpoint is
 *  already present — the shared dedupe both functions below use, kept as one small helper so
 *  their bodies read as "filter, convert, dedupe" and nothing more. */
function pushDeduped(out: ZAxisEndpoint[], seen: Set<string>, e: ZAxisEndpoint | null): void {
  if (!e) return
  const key = endpointKey(e)
  if (seen.has(key)) return
  seen.add(key)
  out.push(e)
}

/** `RouteEndpoint` (an engine `PlanetId` + printed `Side`) → `ZAxisEndpoint` (a ui id + `Direction`),
 *  or `null` when the engine planet is unknown (never guessed — the same "omit, don't default"
 *  policy every projection module in this repo follows). */
function toUiEndpoint(
  endpoint: { planet: string; side: Side },
  planetIdMap: PlanetIdMapping,
): ZAxisEndpoint | null {
  const uiPlanetId = planetIdMap.toUi(endpoint.planet)
  if (!uiPlanetId) return null
  return { uiPlanetId, direction: SIDE_TO_DIR[endpoint.side] }
}

/**
 * Every distinct MAJOR endpoint among the legal `PlaceZAxisRoute` candidates. Empty `legal` ⇒
 * `[]`.
 */
export function zAxisMajorEndpoints(
  legal: readonly Command[],
  planetIdMap: PlanetIdMapping,
): ZAxisEndpoint[] {
  const out: ZAxisEndpoint[] = []
  const seen = new Set<string>()
  for (const c of legal) {
    if (c['@type'] !== 'PlaceZAxisRoute') continue
    pushDeduped(out, seen, toUiEndpoint(c.majorEnd, planetIdMap))
  }
  return out
}

/**
 * Every distinct MINOR endpoint of the candidates whose major end is `major`. Reads ONLY
 * `c.minorEnd` on a candidate already matched by `c.majorEnd` — same asymmetry discipline as
 * {@link zAxisMajorEndpoints}.
 */
export function zAxisMinorEndpointsFor(
  legal: readonly Command[],
  major: ZAxisEndpoint,
  planetIdMap: PlanetIdMapping,
): ZAxisEndpoint[] {
  const out: ZAxisEndpoint[] = []
  const seen = new Set<string>()
  for (const c of legal) {
    if (c['@type'] !== 'PlaceZAxisRoute') continue
    const majorUi = toUiEndpoint(c.majorEnd, planetIdMap)
    if (
      !majorUi ||
      majorUi.uiPlanetId !== major.uiPlanetId ||
      majorUi.direction !== major.direction
    ) {
      continue
    }
    pushDeduped(out, seen, toUiEndpoint(c.minorEnd, planetIdMap))
  }
  return out
}
