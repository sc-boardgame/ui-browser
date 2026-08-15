/**
 * buildDrop — the release-time hit-test for the ONE DOM→scene drop this phase builds: dragging a
 * tile off `BuildableUnits` (a DOM HUD component) onto a planet area in the `<Canvas>` scene
 * (hookup Phase 3, M4, doc 03 §3.5 / doc 04 §4.1).
 *
 * Why this lives in `src/live/` rather than `src/hud/`: the release hit-test needs
 * `nearestValidTarget`-style logic against `scene/dnd`'s registered `DropTarget`s, but
 * `src/hud/**` has no established import edge into `src/scene/**` (verified: no `hud -> scene`
 * import exists anywhere in the tree today) — only `scene/hud -> live` is an established Phase-3
 * edge. So the hit-test sits here; `BuildableUnits` (hud) calls the one exported function.
 *
 * Two things `src/live/**` cannot import directly (the `live` boundary forbids `live -> scene`,
 * see `src/live/importBoundary.test.ts`), reimplemented/duplicated here instead, both documented:
 *  - the camera raycast: reached via `cameraRegistry` (a structural interface, not `scene`'s own
 *    `CameraController` type — see that file's header for the full reasoning);
 *  - the nearest-target search: `scene/dnd/hitTest.ts`'s `nearestValidTarget` shape, reimplemented
 *    against `state/uiStore`'s (already three-independent, `live`-importable) `DropTarget`/
 *    `DragKind` mirror rather than imported (the real one lives under `scene/dnd`).
 *  - the snap radius: mirrors `scene/sceneConstants.ts`'s `DROP_SNAP_RADIUS` (`STUB_REACH`, world
 *    units) — kept in sync manually, the same accepted pattern `state/uiStore.ts`'s `DragKind`
 *    mirror already uses for the same reason.
 *
 * `handleBuildUnitDrop` delegates the actual commit to whichever `DropTarget.onDrop` the hit
 * resolves to (`AreaMarkers`' registered target, extended for the `'buildUnit'` kind — see that
 * file) rather than constructing a command here itself, so there is exactly one place area drops
 * are committed from, live or mock, build or unit-group.
 *
 * [Iteration 4, item 5 — docs .../iteration4/04 §5.1] There are now TWO DOM→scene build drops: the
 * original `BuildableUnits` tile drop (above) and the parking-space→map unit placement. The latter
 * has to compose a payment and AWAIT an outcome (so it can roll the parking cart back on a
 * rejection), neither of which fits `DropTarget.onDrop: (p) => void`. Rather than generalize both
 * DnD systems into one abstraction (hookup guide §3.7 explicitly names this second drop as the
 * point to reconsider that), the decision taken was the smaller one: factor the shared raycast +
 * nearest-target search into ONE private function (`findBuildDropTarget`), and give it TWO public
 * callers — `handleBuildUnitDrop` (invokes `onDrop`) and `resolveBuildPlacementTarget` (RETURNS the
 * resolution). Both build the same `{ kind: 'buildUnit', id: unitDefId }` payload, so `AreaMarkers`'
 * `accepts`/`onDrop` need no change and no new `DragKind` is introduced.
 *
 * [Iteration 4 follow-up bug fix] The two callers no longer share the SAME filter, though — only
 * `handleBuildUnitDrop` still requires `accepts()`. `resolveBuildPlacementTarget` was found to be
 * making `submitBuildPlacement`'s own `candidates.length === 0` error branch structurally
 * unreachable: since parked units are now always draggable regardless of legality, but `accepts()`
 * for an `AreaMarkers` target IS the legality check (`liveAcceptsBuildDrop` → `matchBuildUnitDrop`,
 * the exact same call `submitBuildPlacement` makes afterwards), an illegal drop never resolved to
 * a target at all — it silently missed before `submitBuildPlacement` ever ran, so its toast never
 * had a chance to fire. `findBuildDropTarget` now takes a `requireAccepts` flag: `true` for
 * `handleBuildUnitDrop` (unchanged), `false` for `resolveBuildPlacementTarget` (candidates are
 * filtered structurally — must be a real area target — but `accepts()` is never consulted; legality
 * is left entirely to `submitBuildPlacement`'s own check at submit time). See `findBuildDropTarget`'s
 * own header for the full reasoning.
 *
 * [Iteration 4 follow-up — parking→map worker/transport placement, docs .../iteration4/04 §8]
 * `resolveTransportPlacementTarget` (below) is a THIRD public entry point, added once doc 04 §8's
 * deferred worker/transport gestures were built: a parked TRANSPORT targets a route/z-axis
 * snappoint, not a planet area, so it needs its own structural search over `RouteMarkers.tsx`'s
 * `routeId`-carrying targets rather than `findBuildDropTarget`'s `planetId`/`areaIndex` ones — same
 * "structural filter, never `accepts()`" property, same reasoning, a different target shape. A
 * parked WORKER has no map target at all (`BuildWorkers` carries no location), so it has no
 * resolver here at all — its release rule lives entirely in `hud/build/placementDrag.ts` as a
 * DOM-rect ("outside the staging") check instead.
 *
 * [Iteration 7, Stream 0, doc 03 §2] `findBuildDropTarget`'s `requireAccepts: true` branch — the
 * ONLY branch `handleBuildUnitDrop` uses — now delegates to `src/live/sceneDrop.ts`'s
 * `resolveSceneDropTarget`, the shared raycast + nearest-ACCEPTING-target search Setup's four new
 * DOM→scene drops also use (see that file's header for the full extraction story). The
 * `requireAccepts: false` branch and `resolveTransportPlacementTarget` below are UNCHANGED — they
 * select candidates by a different rule (structural filter, never `accepts()`) that doesn't fit
 * `resolveSceneDropTarget`'s contract, so they were deliberately left out of the extraction. No
 * behavioural change anywhere in this file; `buildDrop.test.ts` pins that.
 */
import { useUiStore } from '../state/uiStore'
import { getLiveCameraController } from './cameraRegistry'
import { resolveSceneDropTarget } from './sceneDrop'

/** Mirrors `scene/sceneConstants.DROP_SNAP_RADIUS` (`STUB_REACH` = 2.5 world units) — kept in sync
 *  manually since `live/**` cannot import `scene/**`. */
export const BUILD_DROP_RADIUS = 2.5

/** Where a parking-space unit placement resolved to (doc 04 §5.1). */
export interface PlacementTarget {
  /** The registered `DropTarget.id` that won the search (diagnostic / de-dup only). */
  targetId: string
  uiPlanetId: string
  areaIndex: number
  /** The raw WORLD ground hit, for the planet-local free-drop position of the pending unit. */
  ground: { x: number; z: number }
}

/**
 * The shared half of both public entry points: raycast the ground, then find the nearest
 * registered target within `BUILD_DROP_RADIUS`, or `null` on any miss (no camera mounted,
 * off-map, nothing in range).
 *
 * `requireAccepts` controls WHICH targets are even candidates:
 *  - `true` (`handleBuildUnitDrop`): a candidate must pass `t.accepts(payload)`, exactly as
 *    before — that gesture's `onDrop` is invoked directly, so a non-accepting target must never
 *    win.
 *  - `false` (`resolveBuildPlacementTarget`): `accepts()` is not consulted at all — a candidate
 *    only has to be STRUCTURALLY an area target (`planetId`/`areaIndex` both defined). [Iteration
 *    4 follow-up bug fix, docs .../iteration4/`08-deviations.md`] A parked unit is now always
 *    draggable regardless of legality (the maintainer's "always allow, but show it's illegal"
 *    decision), so `accepts()` — which for `AreaMarkers` routes through `liveAcceptsBuildDrop` →
 *    `matchBuildUnitDrop`, the SAME legality check `submitBuildPlacement` runs afterwards — can no
 *    longer be trusted to pre-filter here: an illegal drop would find zero candidates and resolve
 *    to `null`, and `submitBuildPlacement`'s own `candidates.length === 0` toast would never be
 *    reached. Legality for this gesture is deferred entirely to `submitBuildPlacement`'s own
 *    `matchBuildUnitDrop` check at submit time; this resolver only answers "is there a real area
 *    under the cursor", never "is it legal to build there". A route snappoint (no `planetId`/
 *    `areaIndex`) is still never a candidate under either flag — this gesture only ever places
 *    into a planet area.
 */
function findBuildDropTarget(
  unitDefId: string,
  clientX: number,
  clientY: number,
  requireAccepts: boolean,
): { targetId: string; ground: { x: number; z: number }; planetId?: string; areaIndex?: number } | null {
  if (requireAccepts) {
    // [Iteration 7, Stream 0, doc 03 §2] `handleBuildUnitDrop`'s one path — see this file's
    // header for why this branch (and only this one) now delegates to `sceneDrop.ts`.
    const hit = resolveSceneDropTarget({ kind: 'buildUnit', id: unitDefId }, clientX, clientY)
    if (!hit) return null
    return { targetId: hit.target.id, ground: hit.ground, planetId: hit.uiPlanetId, areaIndex: hit.areaIndex }
  }

  const ctrl = getLiveCameraController()
  if (!ctrl) return null
  const ground = ctrl.groundHitFromClient(clientX, clientY)
  if (!ground) return null

  const targets = useUiStore.getState().dropTargets
  const maxSq = BUILD_DROP_RADIUS * BUILD_DROP_RADIUS
  let best: (typeof targets)[string] | null = null
  let bestSq = Infinity
  for (const t of Object.values(targets)) {
    if (t.planetId === undefined || t.areaIndex === undefined) continue
    const dx = ground.x - t.worldAnchor.x
    const dz = ground.z - t.worldAnchor.z
    const sq = dx * dx + dz * dz
    if (sq <= maxSq && sq < bestSq) {
      bestSq = sq
      best = t
    }
  }
  if (!best) return null
  return { targetId: best.id, ground, planetId: best.planetId, areaIndex: best.areaIndex }
}

/**
 * [Iteration 14, M2 — docs/agents/tasks/iteration14/01-current-state.md §3.2] `handleBuildUnitDrop`
 * — the `BuildableUnits` tile's own release commit — is DELETED. It had exactly one caller
 * (`BuildableUnits.tsx`, deleted alongside it), and this is the only gesture item 2's deletion
 * takes away: the Build overlay's Staging→map placement drag (`hud/build/placementDrag.ts`, via
 * `resolveBuildPlacementTarget` below) is the richer path that supersedes it, and the Inventory
 * button (`hud/bottom/InventoryButton.tsx`) still opens the same overlay. `findBuildDropTarget`'s
 * `requireAccepts: true` branch above was `handleBuildUnitDrop`'s one path; it is kept rather than
 * pruned, since `resolveSceneDropTarget`'s extraction (Iteration 7, Stream 0) is shared plumbing
 * this file's other exports still document by contrast, and no other symbol here changes shape.
 */

/**
 * Same raycast + nearest-target search the deleted `handleBuildUnitDrop` used, but RETURNS the
 * resolution instead of invoking `onDrop` — see the file header for why the parking→map placement
 * cannot go through `onDrop` — and, UNLIKE that deleted function, does NOT filter candidates
 * through `accepts()` (see `findBuildDropTarget`'s header for why: this gesture's units are always
 * draggable now, so `accepts()` can no longer double as a legality pre-filter here — legality is
 * deferred to `submitBuildPlacement`'s own check at submit time).
 *
 * A target with no `planetId`/`areaIndex` (i.e. not an area target — a route snappoint) still
 * resolves to `null`: this gesture only ever places into a planet area, and reporting a
 * destination we can't name would be worse than a snap-back. (`findBuildDropTarget` already
 * excludes non-area targets from candidacy when `requireAccepts` is `false`, so this check is a
 * belt-and-braces restatement of that guarantee at the public boundary.)
 */
export function resolveBuildPlacementTarget(
  unitDefId: string,
  clientX: number,
  clientY: number,
): PlacementTarget | null {
  const hit = findBuildDropTarget(unitDefId, clientX, clientY, false)
  if (!hit || hit.planetId === undefined || hit.areaIndex === undefined) return null
  return {
    targetId: hit.targetId,
    uiPlanetId: hit.planetId,
    areaIndex: hit.areaIndex,
    ground: hit.ground,
  }
}

/**
 * [Iteration 5, Stream 8 part C — doc 09 §4] A parked BASE release's raycast — doc 09 §4 names
 * this explicitly: "reuse `resolveBuildPlacementTarget`'s raycast." A base has no `unitDefId`
 * (there's exactly one purchasable base per order, no per-thing id to compare), but
 * `findBuildDropTarget`'s `unitDefId` parameter is only ever read for the `requireAccepts: true`
 * branch (`handleBuildUnitDrop`'s `{kind:'buildUnit', id: unitDefId}` payload, fed to `t.accepts`)
 * — with `requireAccepts: false` (this call), candidates are filtered STRUCTURALLY on
 * `planetId`/`areaIndex` alone and the id is never read at all. So this is a thin, honestly-named
 * wrapper around the exact same shared search `resolveBuildPlacementTarget` uses, not a
 * reimplementation — a real empty string would be just as inert here as any other value, but
 * naming the parameter away entirely reads better at this call site than passing one that means
 * nothing.
 */
export function resolveBasePlacementTarget(clientX: number, clientY: number): PlacementTarget | null {
  const hit = findBuildDropTarget('', clientX, clientY, false)
  if (!hit || hit.planetId === undefined || hit.areaIndex === undefined) return null
  return {
    targetId: hit.targetId,
    uiPlanetId: hit.planetId,
    areaIndex: hit.areaIndex,
    ground: hit.ground,
  }
}

/**
 * [Iteration 4 follow-up — parking→map transport placement, docs .../iteration4/04 §8] Where a
 * parked-transport release resolved to: the ui route/z-axis snappoint id, for the caller
 * (`hud/build/placementDrag.ts`) to convert to a wire `RouteId` via
 * `ProjectionIndex.routeIdByUiRoute` before matching/submitting `BuildTransport`.
 */
export interface TransportPlacementTarget {
  /** The registered `DropTarget.id` that won the search (diagnostic / de-dup only). */
  targetId: string
  /** The ui route/snap id (`route-<a>-<b>` or `zaxis-<planet>-<direction>`) — NOT yet a wire
   *  `RouteId`; the caller maps it via `ProjectionIndex.routeIdByUiRoute` (`live/**` code does its
   *  own ui↔wire lookups, this resolver stays scene-target-agnostic about what a route "is"). */
  uiRouteId: string
  /** The raw WORLD ground hit — carried for symmetry with `PlacementTarget`, unused by the
   *  transport submit path today (a `BuildTransport` has no free-drop position to record). */
  ground: { x: number; z: number }
}

/**
 * Resolve a parked-**transport** release against the registered route/z-axis snappoint targets
 * (`scene/map/RouteMarkers.tsx`'s `RouteDropTarget`, `kind: 'slot'`, `routeId` set — see that
 * file's header for how a z-axis connector merges into the same snap set a normal route uses).
 * Same snap-radius search as `findBuildDropTarget`, but keyed on `routeId` instead of
 * `planetId`/`areaIndex`, and — mirroring `resolveBuildPlacementTarget`'s "always allow, but show
 * it's illegal" precedent (the Iteration 4 follow-up recorded above) — filtered STRUCTURALLY
 * (`routeId !== undefined`), never through `accepts()`: a parked transport is always draggable
 * regardless of legality (see `hud/build/stagingDraggability.ts`), so legality is deferred
 * entirely to `submitBuildTransportPlacement`'s own `matchBuildTransport` check at submit time,
 * exactly the property doc 04's follow-up preserved for units. A planet-area target (no `routeId`)
 * is never a candidate — this gesture only ever targets a route.
 */
export function resolveTransportPlacementTarget(
  clientX: number,
  clientY: number,
): TransportPlacementTarget | null {
  const ctrl = getLiveCameraController()
  if (!ctrl) return null
  const ground = ctrl.groundHitFromClient(clientX, clientY)
  if (!ground) return null

  const targets = useUiStore.getState().dropTargets
  const maxSq = BUILD_DROP_RADIUS * BUILD_DROP_RADIUS
  let best: (typeof targets)[string] | null = null
  let bestSq = Infinity
  for (const t of Object.values(targets)) {
    if (t.routeId === undefined) continue
    const dx = ground.x - t.worldAnchor.x
    const dz = ground.z - t.worldAnchor.z
    const sq = dx * dx + dz * dz
    if (sq <= maxSq && sq < bestSq) {
      bestSq = sq
      best = t
    }
  }
  if (!best || best.routeId === undefined) return null
  return { targetId: best.id, uiRouteId: best.routeId, ground }
}
