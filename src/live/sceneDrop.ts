/**
 * sceneDrop — the shared half of every DOM→scene drop in this repo: raycast the ground plane
 * through the live camera, then find the nearest REGISTERED `scene/dnd` drop target whose
 * `accepts(payload)` is true, within snap radius (hookup guide §3.7's worked example).
 *
 * [Iteration 7, Stream 0, doc 03 §2] Extracted from `src/live/buildDrop.ts`'s private
 * `findBuildDropTarget` — specifically the `requireAccepts: true` branch, i.e. `handleBuildUnitDrop`'s
 * exact original search. Hookup guide §3.7 explicitly names "a THIRD DOM→scene drop" as the point
 * to reconsider whether `buildDrop.ts`'s two-function split still holds; iteration 7 adds FOUR more
 * (a drawn planet, the base token, a z-axis end, a starting unit/transport — docs 03/04/05), so the
 * call is made here, once, before any of them is written: extract the part that is genuinely
 * shared (the search) into this module, and let every one of the six eventual DOM→scene drops
 * (the original build-tile drop plus the five new ones) call it directly.
 *
 * What deliberately did NOT move here — three sibling searches in `buildDrop.ts` that select
 * candidates by a DIFFERENT rule than "nearest accepting target":
 *  - `findBuildDropTarget`'s OWN `requireAccepts: false` branch (`resolveBuildPlacementTarget` /
 *    `resolveBasePlacementTarget`) — a parked build tile/base is always draggable regardless of
 *    legality (doc `.../iteration4/08-deviations.md`), so that search filters STRUCTURALLY
 *    (`planetId`/`areaIndex` both defined) and never calls `accepts()` at all; legality is
 *    deferred to the submit-time check instead.
 *  - `resolveTransportPlacementTarget` — same "always draggable, never `accepts()`" property,
 *    keyed on `routeId` instead of `planetId`/`areaIndex`.
 * Folding either into this function would have meant re-introducing a mode flag on the very
 * function this extraction replaces with a single-purpose one. They stay in `buildDrop.ts`,
 * unchanged — see `docs/ui-element-hookup-guide.md` §3.7's trailing update for the as-landed
 * account of this decision.
 *
 * Two things `src/live/**` cannot import directly (the `live` boundary forbids `live -> scene`,
 * `src/live/importBoundary.test.ts`), mirrored here exactly as `buildDrop.ts`'s own header
 * documents:
 *  - the camera raycast: reached via `cameraRegistry` (a structural interface, not `scene`'s own
 *    `CameraController` type);
 *  - the nearest-target search: against `state/uiStore`'s (already three-independent,
 *    `live`-importable) `DropTarget`/`DragKind` mirror, not `scene/dnd`'s own types;
 *  - the snap radius: mirrors `scene/sceneConstants.ts`'s `DROP_SNAP_RADIUS` (`STUB_REACH`, world
 *    units) — kept in sync manually, the same accepted pattern `buildDrop.ts`'s own
 *    `BUILD_DROP_RADIUS` already uses (kept as a second, separate constant rather than one shared
 *    export — see this file's own `SCENE_DROP_RADIUS` doc comment).
 *
 * What is NOT extracted here either: the COMMIT half. Every caller of `resolveSceneDropTarget`
 * decides for itself what a hit means — invoke `target.onDrop` directly (fire-and-forget), stage a
 * provisional token and await a submit with rollback, or (Setup's ghost-driven gestures, doc 03
 * §4) submit a specific pre-computed candidate verbatim. This module answers ONE question only:
 * "what did the pointer land on, and is it willing to accept this payload?"
 */
import type { DragKind, DropTarget } from '../state/uiStore'
import { useUiStore } from '../state/uiStore'
import { getLiveCameraController } from './cameraRegistry'

/**
 * Mirrors `scene/sceneConstants.DROP_SNAP_RADIUS` (`STUB_REACH` = 2.5 world units) — the SAME
 * value `buildDrop.ts`'s own `BUILD_DROP_RADIUS` mirrors, kept as a second manual copy rather than
 * one shared export so `buildDrop.ts`'s existing callers (whose behaviour must stay byte-identical
 * per doc 03 §2) don't have to change which constant they reference.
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
 * in range). This is `handleBuildUnitDrop`'s exact original search (see this file's header),
 * generalized over its payload — previously always `{kind: 'buildUnit', id: unitDefId}`, built
 * internally by `buildDrop.ts`; now the caller supplies whatever payload its own drag carries.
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
