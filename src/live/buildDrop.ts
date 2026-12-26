/**
 * buildDrop — the release-time hit-test for the ONE DOM→scene drop this phase builds: dragging a
 * tile off `BuildableUnits` (a DOM HUD component) onto a planet area in the `<Canvas>` scene.
 *
 * Two things `src/live/` cannot import directly (the `live` boundary forbids `live -> scene`,
 * see `src/live/importBoundary.test.ts`), reimplemented/duplicated here instead, both
 * documented.
 */
import { useUiStore } from '../state/uiStore'
import { getLiveCameraController } from './cameraRegistry'
import { resolveSceneDropTarget } from './sceneDrop'

/** Mirrors `scene/sceneConstants.DROP_SNAP_RADIUS` (`STUB_REACH` = 2.5 world units) — kept in sync
 *  manually since `live/**` cannot import `scene/**`. */
export const BUILD_DROP_RADIUS = 2.5

/** Where a parking-space unit placement resolved to. */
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
 * - `true` (`handleBuildUnitDrop`): a candidate must pass `t.accepts(payload)`, exactly as
 *   before — that gesture's `onDrop` is invoked directly, so a non-accepting target must never
 *   win.
 * - `false` (`resolveBuildPlacementTarget`): `accepts` is not consulted at all — a candidate
 *   only has to be STRUCTURALLY an area target (`planetId`/`areaIndex` both defined).
 */
function findBuildDropTarget(
  unitDefId: string,
  clientX: number,
  clientY: number,
  requireAccepts: boolean,
): {
  targetId: string
  ground: { x: number; z: number }
  planetId?: string
  areaIndex?: number
} | null {
  if (requireAccepts) {
    const hit = resolveSceneDropTarget({ kind: 'buildUnit', id: unitDefId }, clientX, clientY)
    if (!hit) return null
    return {
      targetId: hit.target.id,
      ground: hit.ground,
      planetId: hit.uiPlanetId,
      areaIndex: hit.areaIndex,
    }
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

/** `handleBuildUnitDrop` — the `BuildableUnits` tile's own release commit — is DELETED. */

/**
 * Same raycast + nearest-target search the deleted `handleBuildUnitDrop` used, but RETURNS the
 * resolution instead of invoking `onDrop` — see the file header for why the parking→map
 * placement cannot go through `onDrop` — and, UNLIKE that deleted function, does NOT filter
 * candidates through `accepts`.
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
 * A base has no `unitDefId` (there's exactly one purchasable base per order, no per-thing id to
 * compare), but `findBuildDropTarget`'s `unitDefId` parameter is only ever read for the
 * `requireAccepts: true` branch (`handleBuildUnitDrop`'s `{kind:'buildUnit', id: unitDefId}`
 * payload, fed to `t.accepts`) — with `requireAccepts: false` (this call), candidates are
 * filtered STRUCTURALLY on `planetId`/`areaIndex` alone and the id is never read at all.
 */
export function resolveBasePlacementTarget(
  clientX: number,
  clientY: number,
): PlacementTarget | null {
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
 * Where a parked-transport release resolved to: the ui route/z-axis snappoint id, for the caller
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
 * Resolve a parked-**transport** release against the registered route/z-axis snappoint targets.
 * A planet-area target (no `routeId`) is never a candidate — this gesture only ever targets a
 * route.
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
