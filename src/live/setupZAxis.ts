/**
 * setupZAxis — the pure highlight-set derivation for the z-axis route's two-placement gesture
 * (Iteration 7, Stream B, doc 04 §3, milestone B.7).
 *
 * `PlaceZAxisRoute { player, majorEnd: RouteEndpoint, minorEnd: RouteEndpoint }` (doc 01 §2) is the
 * one Setup command that names TWO endpoints, on two DIFFERENT planets (`GAL-BG-110`), with the
 * engine distinguishing a MAJOR end (which will carry a transport, `MOB-BG-110`) from a MINOR end.
 * One drag cannot express that, so the gesture is two placements, one command: pick the major end
 * first (nothing sent), then the minor end (submit). This module answers the first half of that —
 * "what should light up right now" — as two pure functions over the legal candidate list; the
 * second half (turning a drop into a submitted command) is `commandBridge.ts`'s
 * `matchPlaceZAxisRouteMajor`/`matchPlaceZAxisRouteMinor`, and the gesture wiring itself is
 * `liveGestures.ts`'s own "Setup: PlaceZAxisRoute" section.
 *
 * ── The #36 trap, and why this module is structurally immune to it ─────────────────────────────
 * `sc-boardgame/ui-browser#36` (see `commandBridge.ts`'s `routeTouchesPlanet` for the full account)
 * was: a z-axis route's UI id (`zaxis-<majorPlanet>-<dir>`, `galaxyLayout.zAxisSnapId`) names only
 * its MAJOR end, so code that recovered "does this route touch planet X" by reading that id treated
 * the MINOR end as unreachable. The trap here is the same shape one level earlier: `PlaceZAxisRoute`
 * has no route id yet (it hasn't been placed) — there is nothing to look up — but it is still
 * possible to make the identical mistake by reading `c.majorEnd` where `c.minorEnd` was meant, or
 * vice versa, since a single physical stub can legally be a MAJOR end in one candidate and a MINOR
 * end in another (the same direction on the same planet, paired with different far ends). Both
 * functions below read exactly one of the two fields, never the other, and never fall back from one
 * to the other — `zAxisMajorEndpoints` reads ONLY `c.majorEnd`, `zAxisMinorEndpointsFor` matches
 * `c.majorEnd` then reads ONLY `c.minorEnd`. `setupZAxis.test.ts`'s asymmetry regression pins this:
 * a planet that appears ONLY as a minor end in the legal set must never surface as a major endpoint,
 * and vice versa.
 *
 * ── Why an `index` parameter, though doc 04 §3's sketch omits one ──────────────────────────────
 * The doc's signature is `zAxisMajorEndpoints(legal): {uiPlanetId, direction}[]`, with no
 * `ProjectionIndex`. `RouteEndpoint.planet` is an ENGINE `PlanetId` on the wire, and the return
 * type is a UI id — that conversion needs `planetIdMap.toUi`, so every matcher in this file (and
 * every matcher in `commandBridge.ts`) takes one. Treated here as a citation the doc left implicit
 * rather than an instruction to invent an engine-id lookup elsewhere.
 *
 * Both functions dedupe (several candidates legitimately share one endpoint) and are STABLY
 * ordered by first appearance in `legal` (the server's own candidate order) — never re-sorted, the
 * same "never sort, never guess" convention `setupStagingModel.ts` documents for `planetsInHand`.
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
 * Every distinct MAJOR endpoint among the legal `PlaceZAxisRoute` candidates (doc 04 §2 step 2:
 * "dragging it highlights every distinct major endpoint"). Reads ONLY `c.majorEnd` — see this
 * module's header for why reading `c.minorEnd` here would be the #36 trap re-grown one field over.
 * Empty `legal` (or a `legal` with no `PlaceZAxisRoute` at all — GAL-BG-120, doc 04 §5) ⇒ `[]`.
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
 * Every distinct MINOR endpoint of the candidates whose major end is `major` (doc 04 §2 step 3:
 * "dropping on one records the major end locally... and re-derives the highlight set: now every
 * minor endpoint of the candidates whose major end matches the one just chosen"). Reads ONLY
 * `c.minorEnd` on a candidate already matched by `c.majorEnd` — same asymmetry discipline as
 * {@link zAxisMajorEndpoints}.
 *
 * `GAL-BG-110` (a route may not join a planet to itself) falls out of this ENTIRELY on the server
 * side: the legal set the engine offers never contains a candidate whose `minorEnd.planet` equals
 * `major`'s own planet, so this function never needs (and must never add) a same-planet filter of
 * its own — `setupZAxis.test.ts` asserts that against a legal set which genuinely omits such a
 * candidate, not against a client-side check (doc 04 §6's explicit instruction).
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
    if (!majorUi || majorUi.uiPlanetId !== major.uiPlanetId || majorUi.direction !== major.direction) {
      continue
    }
    pushDeduped(out, seen, toUiEndpoint(c.minorEnd, planetIdMap))
  }
  return out
}
