/**
 * World-space route-marker layer (02 §3.3): a small marker anchor at the midpoint of every
 * real connection, where the two planets' route stubs meet. A route spans two planets, so
 * this is a sibling of <PlanetsLayer> (not a planet child) and computes world positions via
 * gridToWorld. The data (which routes can hold markers) will come from the rules engine —
 * for now every real connection gets one.
 *
 * [Iteration 3, A5] Each route snappoint now also:
 *  - registers a DropTarget (`kind: 'slot'`, `accepts: p => p.kind === 'routeMarker'`) so a
 *    draggable placeholder route-marker token can snap onto it — follows the exact
 *    `AreaMarkers`/`AreaDropTarget` pattern, one target per snappoint, id == the snap's own
 *    id (see RouteMarkerToken.tsx's header comment for the full shared A5/B3 contract).
 *  - renders a `RouteMarkerToken` for every `gameStore.routeMarkers` entry currently
 *    pointing at it (seeded from the optional `PlayerView.routeMarkers` fixture field).
 *  - [z-axis snappoints] the snap set also includes one snap per planet's
 *    `zAxisRouteMarkers` entry (`zAxisSnappoints`, id `zaxis-<planet>-<direction>`) — a
 *    z-axis route has no second planet to average with, so it sits at that one planet's own
 *    connector stub tip instead of a midpoint. These are merged into the exact same `snaps`
 *    array normal route snaps live in, so the anchor ring, the `RouteDropTarget` registration,
 *    and `routeMarkerWorldPosition` all treat a z-axis connector identically to a normal route
 *    midpoint — a transport whose `routeId` resolves to a z-axis snap (live mode already
 *    produces these ids, see `zAxisSnapId` in `live/projection/galaxyLayout.ts`) renders and
 *    drags exactly like any other transport. Does not touch the z-axis MARKER half-disc itself
 *    (`tokens/ZAxisMarkers.tsx`, a `<Planet>` child) — this only adds the sibling-layer
 *    snappoint transports attach to.
 *  - [transport-spread follow-up] when multiple markers share one snappoint (same `routeId`),
 *    they're spread around it via `clusterOffsets` (same pip-layout helper `UnitGroupTokens`/
 *    `DebugUnitTokens` use for units sharing an area) instead of all rendering at the exact
 *    same world position — see the `spreadOffsetsByMarkerId` memo below. Offsets are assigned
 *    by each marker's index within its routeId group, in `gameStore.routeMarkers`' existing
 *    array order, so the layout is deterministic and stable across re-renders. A marker
 *    currently being dragged is excluded from its group's spread (it's hidden here entirely —
 *    shown as a single floating coin in `DragLayer` instead), so the remaining markers re-pack
 *    around the snappoint rather than leaving a gap.
 */
import { useMemo } from 'react'
import * as THREE from 'three'
import type { ThreeEvent } from '@react-three/fiber'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { leaderSlugFromHeroArt } from '../../state/factions'
import { gridToWorld } from '../constants'
import {
  DROP_HIGHLIGHT_COLOR,
  TOKEN_Y,
  ROUTE_MARKER_RADIUS,
  SNAP_ANCHOR_COLOR,
  TRANSPORT_SPREAD_SPACING,
} from '../sceneConstants'
import { useRegisterDropTarget } from '../dnd/registry'
import type { DropTarget, DragPayload } from '../dnd/types'
import { routeSnappoints, zAxisSnappoints, routeMarkerWorldPosition, type RouteSnap } from './routes'
import { clusterOffsets } from './tokens/clusterLayout'
import { RouteMarkerToken } from './tokens/RouteMarkerToken'
import {
  commitSetupTransportDrop,
  handleTransportClick,
  liveAcceptsSetupTransportDrop,
  liveModeActive,
  routeMarkerDraggable,
} from '../../live/liveGestures'
import { useIsLiveMode, useSetupTransportDropHighlight } from '../../live/liveReact'

/**
 * [Iteration 7, Stream C, doc 05 §4] One snappoint's anchor ring — split out from the parent's
 * flat `.map()` (unlike before this milestone) ONLY because a per-snap React hook
 * (`useSetupTransportDropHighlight`) needs its own component to call from — `AreaMarkers.tsx`'s
 * `AreaDropTarget` is the same shape for area anchors. Highlights, mirroring `AreaDropTarget`'s
 * `DROP_HIGHLIGHT_COLOR` ring, while a live starting-forces transport DOM drag is over this
 * snappoint and the bridge says this route is legal.
 */
function RouteSnapRing({ snap }: { snap: RouteSnap }) {
  const highlight = useSetupTransportDropHighlight(snap.id)
  return (
    <mesh position={[snap.world.x, TOKEN_Y, snap.world.z]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[ROUTE_MARKER_RADIUS * 0.55, ROUTE_MARKER_RADIUS, 6]} />
      <meshBasicMaterial color={highlight ? DROP_HIGHLIGHT_COLOR : SNAP_ANCHOR_COLOR} transparent opacity={highlight ? 0.85 : 0.65} />
    </mesh>
  )
}

/** One route snappoint's drop target — mirrors AreaMarkers' AreaDropTarget. Renders nothing
 *  itself; the visual anchor ring is drawn once per snap by the parent (below). */
function RouteDropTarget({ snap }: { snap: RouteSnap }) {
  const moveRouteMarker = useGameStore((s) => s.moveRouteMarker)

  const target = useMemo<DropTarget>(
    () => ({
      id: snap.id,
      kind: 'slot',
      worldAnchor: new THREE.Vector3(snap.world.x, TOKEN_Y, snap.world.z),
      // [Iteration 4 follow-up — parking→map transport placement, docs .../iteration4/04 §8]
      // `snap.id` IS the ui route/snap id (`route-<a>-<b>` or `zaxis-<planet>-<direction>`) —
      // the same convention `live/projection/galaxyLayout.ts`'s `uiRouteByRouteId` map keys on —
      // so `live/buildDrop.ts`'s `resolveTransportPlacementTarget` can report which route a
      // parked transport was released near without parsing this target's own `id`.
      routeId: snap.id,
      accepts: (p: DragPayload) => {
        // [Iteration 7, Stream C, doc 05 §4] The one starting-forces transport — legal-driven,
        // never a client "is this route connected to my base" check (see
        // `routeAcceptsTransport`'s own doc comment for the free-bonus reasoning).
        if (p.kind === 'setupTransport') return liveAcceptsSetupTransportDrop(snap.id)
        return p.kind === 'routeMarker'
      },
      onDrop: (p: DragPayload) => {
        if (p.kind === 'setupTransport') {
          // [Iteration 7, Stream C, doc 05 §1] Local composition only, exactly like the roster
          // unit drop — no command submitted here (`startingForcesStore.setTransportRoute`).
          if (liveModeActive()) commitSetupTransportDrop(snap.id)
          return
        }
        // Optimistic local move onto this route snappoint (prototype).
        // TODO: reconcile with server events.
        moveRouteMarker(p.id, snap.id)
      },
    }),
    [snap.id, snap.world.x, snap.world.z, moveRouteMarker],
  )
  useRegisterDropTarget(target)

  return null
}

export function RouteMarkers() {
  const planets = useGameStore((s) => s.planets)
  const connections = useGameStore((s) => s.connections)
  const routeMarkers = useGameStore((s) => s.routeMarkers)
  const drag = useUiStore((s) => s.drag)
  const setDrag = useUiStore((s) => s.setDrag)
  const live = useIsLiveMode()

  const snaps = useMemo(() => {
    const worlds = planets.map((p) => ({ id: p.id as string, world: gridToWorld(p.pos.x, p.pos.z) }))
    const conns = connections.map(([a, b]) => [a as string, b as string] as [string, string])
    const routeSnaps = routeSnappoints(worlds, conns)
    // z-axis connector snappoints (ids never collide with `route-<a>-<b>` — different prefix)
    // so a transport can render on / be dropped onto a z-axis route exactly like a normal one.
    const zAxisSnaps = zAxisSnappoints(
      planets.map((p) => ({
        id: p.id as string,
        pos: p.pos,
        rotationY: p.rotationY,
        zAxisRouteMarkers: p.zAxisRouteMarkers,
      })),
    )
    return [...routeSnaps, ...zAxisSnaps]
  }, [planets, connections])

  // Group the currently-visible (not being dragged) markers by routeId, in their existing
  // `routeMarkers` array order, and assign each a clusterOffsets pip position within its own
  // group — so N markers sharing one snappoint spread out instead of overlapping. Deterministic
  // and order-stable: offsets are keyed purely by marker id and array order, not by anything
  // that changes across renders without the marker set itself changing.
  const spreadOffsetsByMarkerId = useMemo(() => {
    const idsByRoute = new Map<string, string[]>()
    for (const marker of routeMarkers) {
      if (drag?.entityId === marker.id) continue // dragged marker excluded — shown in DragLayer
      const ids = idsByRoute.get(marker.routeId)
      if (ids) ids.push(marker.id)
      else idsByRoute.set(marker.routeId, [marker.id])
    }
    const offsets = new Map<string, { x: number; z: number }>()
    for (const ids of idsByRoute.values()) {
      const pips = clusterOffsets(ids.length, TRANSPORT_SPREAD_SPACING)
      ids.forEach((id, i) => offsets.set(id, pips[i]))
    }
    return offsets
  }, [routeMarkers, drag?.entityId])

  return (
    <group>
      {snaps.map((s) => (
        <RouteSnapRing key={s.id} snap={s} />
      ))}

      {snaps.map((s) => (
        <RouteDropTarget key={`drop-${s.id}`} snap={s} />
      ))}

      {routeMarkers.map((marker) => {
        if (drag?.entityId === marker.id) return null // being dragged -> shown in DragLayer
        const world = routeMarkerWorldPosition(marker.routeId, snaps)
        if (!world) return null // marker's route id doesn't resolve to a current snappoint
        const offset = spreadOffsetsByMarkerId.get(marker.id) ?? { x: 0, z: 0 }
        const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
          if (e.button !== 0) return
          e.stopPropagation() // do not start a pan
          // Live mode: transport route markers are not draggable (no move-transport command; §3.6).
          if (!routeMarkerDraggable()) return
          setDrag({ entityId: marker.id, kind: 'routeMarker', fromPlanet: null, fromRoute: marker.routeId })
        }
        // [Iter. 6, Stream F, doc 08 §4.2] Live-mode-only click → the destroy chooser. A plain
        // click, no drag: `routeMarkerDraggable()` is already `false` in live mode (see the
        // `onPointerDown` guard above), so there is no competing drag gesture here to conflict
        // with — only the mock pointer-down path is affected by that guard.
        const onClick = live
          ? (e: ThreeEvent<PointerEvent>) => {
              if (handleTransportClick(marker.id, { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY })) {
                e.stopPropagation()
              }
            }
          : undefined
        return (
          <group
            key={marker.id}
            position={[world.x + offset.x, TOKEN_Y, world.z + offset.z]}
            onPointerDown={onPointerDown}
            onClick={onClick}
          >
            <RouteMarkerToken leaderSlug={leaderSlugFromHeroArt(marker.heroArt)} />
          </group>
        )
      })}
    </group>
  )
}
