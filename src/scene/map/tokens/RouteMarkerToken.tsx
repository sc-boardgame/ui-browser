/**
 * [Iteration 3, A5] Draggable placeholder route marker — a small, neutral hex-prism token
 * that snaps onto route snappoints (RouteMarkers.tsx) and, later, z-axis stub snappoints
 * (Stream B). `[PLACEHOLDER]` geometry only, no real art this iteration.
 *
 * SHARED CONTRACT (owned by Stream A / this file, consumed by Stream B — see
 * docs/agents/tasks/iteration3/05-milestones-testing-acceptance.md §2):
 *
 *  - `DragKind`: `'routeMarker'` — added to the union in `src/scene/dnd/types.ts`, mirrored
 *    in `src/state/uiStore.ts`'s `DragKind`/`DragState` (the latter gained an optional
 *    `fromRoute?: string | null` alongside the existing `fromPlanet`, since a route-marker
 *    drag originates at a route snappoint, not a planet).
 *
 *  - This component's props: presentational only, mirrors `UnitModel`'s shape so `DragLayer`
 *    can render a floating look-alike copy via a ref (see `DragLayer.tsx`'s
 *    `switch (drag.kind)` branch for `'routeMarker'`). It does NOT take a routeId/entityId —
 *    the OWNING renderer (`RouteMarkers.tsx` today; a z-axis-stub registrar later) wraps it
 *    in a positioned `<group>` with its own `onPointerDown`, exactly like
 *    `UnitGroupTokens`/`UnitModel`:
 *      ```tsx
 *      <group position={[world.x, TOKEN_Y, world.z]} onPointerDown={onPointerDown}>
 *        <RouteMarkerToken />
 *      </group>
 *      ```
 *    `onPointerDown` (button 0, `e.stopPropagation()`) calls:
 *      `setDrag({ entityId: marker.id, kind: 'routeMarker', fromPlanet: null, fromRoute: marker.routeId })`
 *    where `marker.routeId` is the CURRENT route snappoint's own id (== that route's
 *    `RouteSnap.id` / DropTarget id, e.g. `route-<planetA>-<planetB>`, see `routes.ts`).
 *    While `drag?.entityId === marker.id` the owning renderer must hide the on-snap token
 *    (it is being shown by `DragLayer` instead) — same pattern as `UnitGroupTokens`.
 *
 *  - DropTarget shape (registered once per route snappoint, by the owning renderer):
 *      ```ts
 *      {
 *        id: <that route's own snap id>,       // e.g. RouteSnap.id — NOT a compound id
 *        kind: 'slot',
 *        worldAnchor: <snappoint world position>,
 *        accepts: (p: DragPayload) => p.kind === 'routeMarker',
 *        onDrop: (p: DragPayload) => {
 *          // Optimistic local move onto this route snappoint (prototype).
 *          // TODO: reconcile with server events.
 *          moveRouteMarker(p.id, <this route's own snap id>)
 *        },
 *      }
 *      ```
 *    Using the route's OWN snap id as the DropTargetId (unlike per-area planet targets,
 *    which use a compound `<planetId>#area<i>` id) lets `useDragToken.ts` resolve the drag
 *    origin with a direct registry lookup (`registry[drag.fromRoute]`), no fallback needed.
 *
 *  - Snap radius: reuse `DROP_SNAP_RADIUS` (`sceneConstants.ts`) — no new hit-test logic.
 *
 *  - Data path: placeholder markers are seeded via the optional `PlayerView.routeMarkers`
 *    fixture field (`src/engine/fixtures/playerView.ts`), held in `gameStore.routeMarkers`,
 *    and moved by `gameStore.moveRouteMarker(markerId, toRouteId)` (mirrors `moveUnitGroup`).
 *    Stream B's z-axis stub markers should reuse the SAME `routeMarkers`/`moveRouteMarker`
 *    mechanism (approach (b) in docs 05 §2) rather than inventing a second one.
 */
import { forwardRef } from 'react'
import type { Group } from 'three'
import { ROUTE_MARKER_RADIUS, ROUTE_MARKER_HEIGHT, ROUTE_MARKER_COLOR } from '../../sceneConstants'

export interface RouteMarkerTokenProps {
  /** Optional emissive lift (e.g. when it is a hovered drop candidate). */
  emissive?: string
  emissiveIntensity?: number
}

export const RouteMarkerToken = forwardRef<
  Group,
  RouteMarkerTokenProps & { position?: [number, number, number] }
>(function RouteMarkerToken(
  { emissive = '#000000', emissiveIntensity = 0, position },
  ref,
) {
  return (
    <group ref={ref} position={position}>
      {/* Low hex prism lying flat: cylinderGeometry's cap plane is XZ, extruded along +Y,
          matching UnitModel's box-token convention (no extra rotation needed). */}
      <mesh>
        <cylinderGeometry
          args={[ROUTE_MARKER_RADIUS * 0.7, ROUTE_MARKER_RADIUS * 0.7, ROUTE_MARKER_HEIGHT, 6]}
        />
        <meshStandardMaterial
          color={ROUTE_MARKER_COLOR}
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
          roughness={0.55}
          metalness={0.1}
        />
      </mesh>
    </group>
  )
})
