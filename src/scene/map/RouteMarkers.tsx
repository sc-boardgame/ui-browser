/**
 * World-space route-marker layer: a small marker anchor at the midpoint of every real
 * connection, where the two planets' route stubs meet. A route spans two planets, so this is a
 * sibling of <PlanetsLayer> (not a planet child) and computes world positions via gridToWorld.
 *
 * **Navigation Error** — the FIFTH highlight/accept branch, and the only one that lives on the
 * Z-AXIS snappoints this file has merged into `snaps` since iteration 3.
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
  ROUTE_PICK_RADIUS,
  SNAP_ANCHOR_COLOR,
  TRANSPORT_SPREAD_SPACING,
} from '../sceneConstants'
import { useRegisterDropTarget } from '../dnd/registry'
import type { DropTarget, DragPayload } from '../dnd/types'
import {
  routeSnappoints,
  zAxisSnappoints,
  routeMarkerWorldPosition,
  type RouteSnap,
} from './routes'
import { clusterOffsets } from './tokens/clusterLayout'
import { TokenMotion } from '../fx/TokenMotion'
import { RouteMarkerToken } from './tokens/RouteMarkerToken'
import {
  commitRelocateTransportDrop,
  commitSetupTransportDrop,
  handleEventCardRouteClick,
  // Navigation Error's own click handler — appended to this EXISTING import block rather than a
  // second `from '../../live/liveGestures'` line (grepped first: the binding appears nowhere
  // else in this file).
  handleEventCardRouteEndClick,
  handleTransportClick,
  liveAcceptsEventCardRouteEndClick,
  liveAcceptsEventCardTransportDrop,
  liveAcceptsRelocateTransportDrop,
  liveAcceptsSetupTransportDrop,
  liveModeActive,
  relocateTransportSessionActive,
  routeMarkerDraggable,
  submitEventCardTransportDrop,
} from '../../live/liveGestures'
import {
  useEventCardRouteTargetHighlight,
  useIsLiveMode,
  useLiveLegalSeq,
  useSetupTransportDropHighlight,
} from '../../live/liveReact'
import { useEventCardComposeStore } from '../../live/hud/eventCardComposeStore'
import { useEventCardPlayStore } from '../../live/hud/eventCardPlayStore'

/**
 * Highlights, mirroring `AreaDropTarget`'s `DROP_HIGHLIGHT_COLOR` ring, while a live
 * starting-forces transport DOM drag is over this snappoint and the bridge says this route is
 * legal.
 */
/**
 * Subscribes to every fact that can change the answer — the legal cache, the tray selection, and
 * the compose session's `branch`/`model`/`picked` (a branch choice or a pick changes what
 * `liveAcceptsEventCardTransportDrop` returns without touching `legal` at all) — then reads the
 * answer itself SYNCHRONOUSLY through the SAME presence check `RouteDropTarget.accepts` below
 * uses.
 */
function useEventCardTransportGainHighlight(uiRouteId: string): boolean {
  useLiveLegalSeq()
  useEventCardPlayStore((s) => s.selectedCardId)
  useEventCardComposeStore((s) => s.branch)
  useEventCardComposeStore((s) => s.model)
  useEventCardComposeStore((s) => s.picked)
  return liveAcceptsEventCardTransportDrop(uiRouteId)
}

/**
 * Unlike the gain highlight, a route's eligibility HERE depends on WHICH transport would land on
 * it, so this only lights up WHILE a `routeMarker` drag is actually in flight: it reads
 * `uiStore.drag` for the dragged marker's own id and asks the EXACT SAME
 * `liveAcceptsRelocateTransportDrop` the drop target's own `accepts` below calls, for that same
 * marker — before any drag starts, or once it ends, this answers `false` for every route.
 */
function useEventCardTransportMoveHighlight(uiRouteId: string): boolean {
  useLiveLegalSeq()
  useEventCardPlayStore((s) => s.selectedCardId)
  useEventCardComposeStore((s) => s.branch)
  useEventCardComposeStore((s) => s.model)
  useEventCardComposeStore((s) => s.picked)
  const drag = useUiStore((s) => s.drag)
  if (!drag || drag.kind !== 'routeMarker') return false
  return liveAcceptsRelocateTransportDrop(drag.entityId, uiRouteId)
}

/**
 * Unlike M9's/M10's, this one is a CLICK highlight, not a drag one, so it is
 * `eventCardHighlight`'s shape rather than theirs: subscribe to every fact that can change the
 * answer — the legal cache, the tray selection, and the compose session's `picked` (each pick
 * NARROWS the highlight to the ends still pairable with it, `eventCardTargeting.ts`'s
 * `eventCardRouteEndTargets`) — then read the answer itself SYNCHRONOUSLY through the SAME
 * `eventCardAcceptsRouteEndClick` `handleEventCardRouteEndClick` re-reads to decide whether to
 * accept the click.
 */
function useEventCardRouteEndHighlight(uiSnapId: string): boolean {
  useLiveLegalSeq()
  useEventCardPlayStore((s) => s.selectedCardId)
  useEventCardComposeStore((s) => s.branch)
  useEventCardComposeStore((s) => s.model)
  useEventCardComposeStore((s) => s.picked)
  return liveAcceptsEventCardRouteEndClick(uiSnapId)
}

function RouteSnapRing({ snap }: { snap: RouteSnap }) {
  const setupHighlight = useSetupTransportDropHighlight(snap.id)
  // The event-card sibling of the setup-transport highlight above — legal-driven only, through
  // the SAME presence check `onRouteClick` below re-reads to decide whether to accept a click.
  const eventCardHighlight = useEventCardRouteTargetHighlight(snap.id)
  // The transport-GAIN sibling, one gesture over. Mutually exclusive with `eventCardHighlight`
  // too: a card's plan is exactly one of {target, branch, handoff, …} at a time, and
  // `'target'`/`'handoff'-grantedUnitStaging'`/`branch.model.kind==='gainTransports'` can never
  // all be true for the same selected card simultaneously.
  const transportGainHighlight = useEventCardTransportGainHighlight(snap.id)
  // The transport-RELOCATE sibling, one more gesture over. Also mutually exclusive with the
  // other three: a `branch.model.kind === 'gainTransports'` session and a `branch.model.kind ===
  // 'relocateTransports'` session are Emergency Rerouting's two DIFFERENT branches and can never
  // both be the compose store's current `branch` at once.
  const transportMoveHighlight = useEventCardTransportMoveHighlight(snap.id)
  // The FIFTH branch — Navigation Error's z-axis route-END pick. Only ever true for a
  // `zaxis-<planet>-<direction>` snappoint (a normal `route-<a>-<b>` snap resolves to no z-axis
  // route end at all), and mutually exclusive with the other four.
  const routeEndHighlight = useEventCardRouteEndHighlight(snap.id)
  const highlight =
    setupHighlight ||
    eventCardHighlight ||
    transportGainHighlight ||
    transportMoveHighlight ||
    routeEndHighlight
  const live = useIsLiveMode()

  const onRoutePointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (eventCardHighlight || routeEndHighlight) {
      e.stopPropagation()
    }
  }

  // Clicking a route snappoint submits the matching event-card route target.
  // `handleEventCardRouteClick` reads `legal` synchronously at call time, never off
  // `eventCardHighlight`'s stale render-time snapshot — mirrors `AreaMarkers.tsx`'s
  // `onAreaClick`.
  const onRouteClick = (e: ThreeEvent<PointerEvent>) => {
    if (handleEventCardRouteClick(snap.id)) {
      e.stopPropagation()
      return
    }
    // It reads `legal` synchronously at call time too, never off `routeEndHighlight`'s
    // render-time snapshot. Composes into `eventCardComposeStore.picked`; the Confirm row
    // submits.
    if (handleEventCardRouteEndClick(snap.id)) {
      e.stopPropagation()
    }
  }

  return (
    <>
      <mesh position={[snap.world.x, TOKEN_Y, snap.world.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[ROUTE_MARKER_RADIUS * 0.55, ROUTE_MARKER_RADIUS, 6]} />
        <meshBasicMaterial
          color={highlight ? DROP_HIGHLIGHT_COLOR : SNAP_ANCHOR_COLOR}
          transparent
          opacity={highlight ? 0.85 : 0.65}
        />
      </mesh>
      {/*
       * Invisible, larger hit target — `ROUTE_PICK_RADIUS`'s own doc comment in
       * sceneConstants.ts explains the sizing.
       */}
      <mesh
        position={[snap.world.x, TOKEN_Y, snap.world.z]}
        rotation={[-Math.PI / 2, 0, 0]}
        onPointerDown={live ? onRoutePointerDown : undefined}
        onClick={live ? onRouteClick : undefined}
      >
        <circleGeometry args={[ROUTE_PICK_RADIUS, 16]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </>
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
      // `snap.id` IS the ui route/snap id (`route-<a>-<b>` or `zaxis-<planet>-<direction>`) —
      // the same convention `live/projection/galaxyLayout.ts`'s `uiRouteByRouteId` map keys on —
      // so `live/buildDrop.ts`'s `resolveTransportPlacementTarget` can report which route a
      // parked transport was released near without parsing this target's own `id`.
      routeId: snap.id,
      accepts: (p: DragPayload) => {
        // The one starting-forces transport — legal-driven, never a client "is this route
        // connected to my base" check.
        if (p.kind === 'setupTransport') return liveAcceptsSetupTransportDrop(snap.id)
        // The event-card transport GIFT — its own kind, its own accept function.
        if (p.kind === 'grantedTransport') return liveAcceptsEventCardTransportDrop(snap.id)
        // In real play a live `routeMarker` drag can only ever be mid-flight because
        // `routeMarkerDraggable` already gated its START on this same session, so the
        // fallthrough is reachable here only via a direct/defensive call, never a real drag.
        if (p.kind === 'routeMarker' && liveModeActive() && relocateTransportSessionActive()) {
          return liveAcceptsRelocateTransportDrop(p.id, snap.id)
        }
        return p.kind === 'routeMarker'
      },
      onDrop: (p: DragPayload) => {
        if (p.kind === 'setupTransport') {
          // Local composition only, exactly like the roster unit drop — no command submitted
          // here (`startingForcesStore.setTransportRoute`).
          if (liveModeActive()) commitSetupTransportDrop(snap.id)
          return
        }
        if (p.kind === 'grantedTransport') {
          // Submits on drop (a one-route gain) or accumulates into the compose session (a
          // multi-route one). `liveAcceptsEventCardTransportDrop` already re-gates internally,
          // mirroring `handleEventCardRouteClick`'s own self-contained pattern above.
          submitEventCardTransportDrop(snap.id)
          return
        }
        // ALWAYS composes into the session, never submits directly — see
        // `commitRelocateTransportDrop`'s own doc comment for why every drop composes ("…then
        // Confirm", regardless of `model.max`). Returns before the fallthrough below, so a live
        // relocate drop never ALSO runs the optimistic local move.
        if (p.kind === 'routeMarker' && liveModeActive() && relocateTransportSessionActive()) {
          commitRelocateTransportDrop(p.id, snap.id)
          return
        }
        // Local move for the sample board only: in a live game the session can end mid-drag, and
        // the server never agreed to this move.
        if (liveModeActive()) return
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
    const worlds = planets.map((p) => ({
      id: p.id as string,
      world: gridToWorld(p.pos.x, p.pos.z),
    }))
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
  // group — so N markers sharing one snappoint spread out instead of overlapping.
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
          if (!routeMarkerDraggable(marker.id)) return
          setDrag({
            entityId: marker.id,
            kind: 'routeMarker',
            fromPlanet: null,
            fromRoute: marker.routeId,
          })
        }
        // Live-mode-only click → the destroy chooser.
        const onClick = live
          ? (e: ThreeEvent<PointerEvent>) => {
              if (
                handleTransportClick(marker.id, {
                  x: e.nativeEvent.clientX,
                  y: e.nativeEvent.clientY,
                })
              ) {
                e.stopPropagation()
              }
            }
          : undefined
        return (
          <TokenMotion
            key={marker.id}
            id={marker.id}
            position={[world.x + offset.x, TOKEN_Y, world.z + offset.z]}
            onPointerDown={onPointerDown}
            onClick={onClick}
          >
            <RouteMarkerToken leaderSlug={leaderSlugFromHeroArt(marker.heroArt)} />
          </TokenMotion>
        )
      })}
    </group>
  )
}
