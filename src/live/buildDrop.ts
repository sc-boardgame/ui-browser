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
 */
import { useUiStore } from '../state/uiStore'
import { getLiveCameraController } from './cameraRegistry'

/** Mirrors `scene/sceneConstants.DROP_SNAP_RADIUS` (`STUB_REACH` = 2.5 world units) — kept in sync
 *  manually since `live/**` cannot import `scene/**`. */
export const BUILD_DROP_RADIUS = 2.5

/**
 * Resolve a build-tile release at `(clientX, clientY)` against the registered scene drop targets
 * and, on a hit, invoke that target's `onDrop` with a `'buildUnit'` payload (id = `unitDefId`).
 * A miss (off-map, no camera mounted yet, or no accepting target in range) is a silent no-op — the
 * floating chip simply disappears, mirroring the scene's own "no valid target → snap back".
 */
export function handleBuildUnitDrop(unitDefId: string, clientX: number, clientY: number): void {
  const ctrl = getLiveCameraController()
  if (!ctrl) return
  const ground = ctrl.groundHitFromClient(clientX, clientY)
  if (!ground) return

  const payload = { kind: 'buildUnit' as const, id: unitDefId }
  const targets = useUiStore.getState().dropTargets
  const maxSq = BUILD_DROP_RADIUS * BUILD_DROP_RADIUS
  let bestId: string | null = null
  let bestSq = Infinity
  for (const t of Object.values(targets)) {
    if (!t.accepts(payload)) continue
    const dx = ground.x - t.worldAnchor.x
    const dz = ground.z - t.worldAnchor.z
    const sq = dx * dx + dz * dz
    if (sq <= maxSq && sq < bestSq) {
      bestSq = sq
      bestId = t.id
    }
  }
  if (bestId === null) return
  targets[bestId]?.onDrop(payload)
}
