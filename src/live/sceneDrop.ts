/**
 * sceneDrop — the shared half of every DOM→scene drop in this repo: raycast the ground plane
 * through the live camera, then find the nearest REGISTERED `scene/dnd` drop target whose
 * `accepts(payload)` is true, within snap radius.
 *
 * What deliberately did NOT move here — three sibling searches in `buildDrop.ts` that select
 * candidates by a DIFFERENT rule than "nearest accepting target":
 * - `findBuildDropTarget`'s OWN `requireAccepts: false` branch (`resolveBuildPlacementTarget` /
 *   `resolveBasePlacementTarget`) — a parked build tile/base is always draggable regardless of
 *   legality, so that search filters STRUCTURALLY (`planetId`/`areaIndex` both defined) and
 *   never calls `accepts` at all; legality is deferred to the submit-time check instead.
 * - `resolveTransportPlacementTarget` — same "always draggable, never `accepts`" property, keyed
 *   on `routeId` instead of `planetId`/`areaIndex`.
 *
 * What is NOT extracted here either: the COMMIT half.
 */
import type { DragKind, DropTarget } from '../state/uiStore'
import { useUiStore } from '../state/uiStore'
import { getLiveCameraController } from './cameraRegistry'

/**
 * Mirrors `scene/sceneConstants.DROP_SNAP_RADIUS` (`STUB_REACH` = 2.5 world units) — the SAME
 * value `buildDrop.ts`'s own `BUILD_DROP_RADIUS` mirrors, kept as a second manual copy rather
 * than one shared export so `buildDrop.ts`'s existing callers don't have to change which
 * constant they reference.
 */
export const SCENE_DROP_RADIUS = 2.5

/** The `{kind, id}` shape every `DropTarget.accepts`/`onDrop` tests against — named here so a
 *  caller doesn't have to spell out the inline object type at every call site. */
export interface DragPayloadLike {
  kind: DragKind
  id: string
}

/** What `resolveSceneDropTarget` resolved to — the winning target itself (for a caller that wants
 *  to invoke `target.onDrop` directly, or read any of its other fields) plus the two convenience
 *  pass-throughs every planet-area caller needs, and the raw world hit. */
export interface SceneDropResolution {
  /** The whole registered `DropTarget` that won the search. */
  target: DropTarget
  /** Convenience pass-through of `target.planetId` — `undefined` for a non-area target (a route/
   *  z-axis snappoint). */
  uiPlanetId: string | undefined
  /** Convenience pass-through of `target.areaIndex` — `undefined` for a non-area target. */
  areaIndex: number | undefined
  /** The raw WORLD ground hit (not the target's own `worldAnchor`) — a caller rendering a
   *  free-drop position (a pending unit, a ghost) wants the actual release point. */
  ground: { x: number; z: number }
}

/**
 * Raycast `(clientX, clientY)` against the live camera's ground plane, then return the nearest
 * registered `useUiStore` drop target whose `accepts(payload)` is true, within
 * `SCENE_DROP_RADIUS` — or `null` on any miss (no camera mounted yet, off-map, nothing accepting
 * in range).
 */
export function resolveSceneDropTarget(
  payload: DragPayloadLike,
  clientX: number,
  clientY: number,
): SceneDropResolution | null {
  const ctrl = getLiveCameraController()
  if (!ctrl) return null
  const ground = ctrl.groundHitFromClient(clientX, clientY)
  if (!ground) return null

  const targets = useUiStore.getState().dropTargets
  const maxSq = SCENE_DROP_RADIUS * SCENE_DROP_RADIUS
  let best: DropTarget | null = null
  let bestSq = Infinity
  for (const t of Object.values(targets)) {
    if (!t.accepts(payload)) continue
    const dx = ground.x - t.worldAnchor.x
    const dz = ground.z - t.worldAnchor.z
    const sq = dx * dx + dz * dz
    if (sq <= maxSq && sq < bestSq) {
      bestSq = sq
      best = t
    }
  }
  if (!best) return null
  return { target: best, uiPlanetId: best.planetId, areaIndex: best.areaIndex, ground }
}
