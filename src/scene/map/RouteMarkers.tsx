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
 *
 * [Iteration 12, M3, doc `.../iteration12/04-milestones.md` §2 M3] The reported card: each route
 * snappoint's `RouteSnapRing` now ALSO highlights and accepts a click while it is a live target of
 * the currently-selected event card (Stellar Maelstrom). See `RouteSnapRing`'s own doc comment for
 * the click/highlight mechanics and `ROUTE_PICK_RADIUS` (`sceneConstants.ts`) for the hit-test
 * sizing. Strictly sequential with M9/M10, which extend this same file next.
 *
 * [Iteration 12, M10, doc `.../iteration12/07-implementation-seams.md` §5 pattern] M9's own gain
 * gesture (an EventCardStaging tile dragged onto a route) landed first; this milestone is the
 * OTHER half of Emergency Rerouting — an EXISTING transport marker dragged route→route, up to
 * `model.max`, then Confirm. Adds a fourth `RouteSnapRing` highlight branch
 * (`useEventCardTransportMoveHighlight`), a fourth `RouteDropTarget` accept/commit branch (a
 * `routeMarker` payload in live mode), and turns `routeMarkerDraggable()` (`liveGestures.ts`) on
 * for the marker's own `onPointerDown`, all three gated on the SAME active session.
 *
 * [Iteration 12, M11, doc `.../iteration12/04-milestones.md` §2 Wave 5] **Navigation Error** — the
 * FIFTH highlight/accept branch, and the only one that lives on the Z-AXIS snappoints this file has
 * merged into `snaps` since iteration 3. A z-axis route renders TWO snappoints (one per end,
 * `zaxis-<planet>-<direction>`), which is exactly what lets a "swap two route ends" resolution be
 * pointed at directly: click one end, click another on a different route, Confirm. Adds
 * `useEventCardRouteEndHighlight` (LOCAL, like M9's/M10's) and one more link in `onRouteClick`'s
 * chain — no new mesh, no new drop target, nothing above it edited.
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
import { routeSnappoints, zAxisSnappoints, routeMarkerWorldPosition, type RouteSnap } from './routes'
import { clusterOffsets } from './tokens/clusterLayout'
import { RouteMarkerToken } from './tokens/RouteMarkerToken'
import {
  commitRelocateTransportDrop,
  commitSetupTransportDrop,
  handleEventCardRouteClick,
  // [Iteration 12, M11] Navigation Error's own click handler — appended to this EXISTING import
  // block rather than a second `from '../../live/liveGestures'` line (grepped first: the binding
  // appears nowhere else in this file).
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
// [Iteration 12, M9, doc `.../iteration12/07-implementation-seams.md` §5] Read-only imports of two
// stores this milestone did not create — reused exactly as `EventCardOptionsRow.tsx`/`EventCardStaging
// .tsx` already do, never edited here. `liveReact.ts` is outside this milestone's own file scope
// (see `04-milestones.md` §2 Wave 4's row), so `useEventCardTransportGainHighlight` below is a LOCAL
// hook rather than a shared one — see that hook's own doc comment.
import { useEventCardComposeStore } from '../../live/hud/eventCardComposeStore'
import { useEventCardPlayStore } from '../../live/hud/eventCardPlayStore'

/**
 * [Iteration 7, Stream C, doc 05 §4] One snappoint's anchor ring — split out from the parent's
 * flat `.map()` (unlike before this milestone) ONLY because a per-snap React hook
 * (`useSetupTransportDropHighlight`) needs its own component to call from — `AreaMarkers.tsx`'s
 * `AreaDropTarget` is the same shape for area anchors. Highlights, mirroring `AreaDropTarget`'s
 * `DROP_HIGHLIGHT_COLOR` ring, while a live starting-forces transport DOM drag is over this
 * snappoint and the bridge says this route is legal.
 *
 * [Iteration 12, M3, doc `.../iteration12/02-architecture.md` §2.1] Also highlights, and now
 * accepts a click, while this route is a live target of the currently-selected event card
 * (Stellar Maelstrom — the card the maintainer actually reported: *"I don't want to select the
 * route in the buttonarea, I want to click the route on the map!!"*). Renders a SECOND, invisible,
 * bigger circle (`ROUTE_PICK_RADIUS`) on top of the visible ring, purely as a comfortably-sized hit
 * target — a route snappoint is a small point feature, unlike an area's wide wedge of a whole
 * planet disc, so the thin visible ring alone would be a fiddly click target at default zoom.
 */
/**
 * [Iteration 12, M9, doc `.../iteration12/07-implementation-seams.md` §5] The transport-GAIN
 * sibling of `useEventCardRouteTargetHighlight` (M3, `liveReact.ts`) — kept LOCAL to this file
 * rather than added to that shared hook module, which is outside this milestone's own scope
 * (`04-milestones.md` §2 Wave 4's file-ownership row lists `RouteMarkers.tsx`/`liveGestures.ts`,
 * not `liveReact.ts`). Subscribes to every fact that can change the answer — the legal cache, the
 * tray selection, and the compose session's `branch`/`model`/`picked` (a branch choice or a pick
 * changes what `liveAcceptsEventCardTransportDrop` returns without touching `legal` at all) — then
 * reads the answer itself SYNCHRONOUSLY through the SAME presence check `RouteDropTarget.accepts`
 * below uses (hookup guide §5.2's one-function property, restated for a DRAG instead of a click;
 * hazard H7 — never cache the target list itself, only the re-render triggers).
 *
 * **Not** `useSetupTransportDropHighlight`/`liveAcceptsSetupTransportDrop` reused or widened —
 * hazard H12: that pair is gated on an active Setup draft and stays Setup-only. This is its own,
 * independent presence check, over its own store.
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
 * [Iteration 12, M10, doc `.../iteration12/07-implementation-seams.md` §5 pattern, one milestone
 * over] The transport-RELOCATE sibling of `useEventCardTransportGainHighlight` just above — again
 * LOCAL to this file for the same scope reason (`liveReact.ts` is not this milestone's to edit
 * either). Unlike the gain highlight (which lights up the instant the session exists, before any
 * drag starts — see that hook's own doc comment), a route's eligibility HERE depends on WHICH
 * transport would land on it, so this only lights up WHILE a `routeMarker` drag is actually in
 * flight: it reads `uiStore.drag` for the dragged marker's own id and asks the EXACT SAME
 * `liveAcceptsRelocateTransportDrop` the drop target's own `accepts` below calls, for that same
 * marker (hookup guide §5.2's one-function property) — before any drag starts, or once it ends,
 * this answers `false` for every route.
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
 * [Iteration 12, M11, **Navigation Error**] The FIFTH highlight branch on this snappoint, after
 * setup-transport (Iteration 7), M3's route click, M9's transport gain and M10's transport
 * relocate. Kept LOCAL to this file for the same scope reason as the two hooks directly above —
 * `liveReact.ts` is not this milestone's to edit either (`04-milestones.md` §2 Wave 5 / §4's
 * collision map).
 *
 * Unlike M9's/M10's, this one is a CLICK highlight, not a drag one, so it is `eventCardHighlight`'s
 * (M3's) shape rather than theirs: subscribe to every fact that can change the answer — the legal
 * cache, the tray selection, and the compose session's `picked` (each pick NARROWS the highlight to
 * the ends still pairable with it, `eventCardTargeting.ts`'s `eventCardRouteEndTargets`) — then read
 * the answer itself SYNCHRONOUSLY through the SAME `eventCardAcceptsRouteEndClick`
 * `handleEventCardRouteEndClick` re-reads to decide whether to accept the click (hookup guide §5.2's
 * one-function property; hazard H7 — never cache the target list, only the re-render triggers).
 *
 * Mutually exclusive with all four siblings: a card's plan is exactly one of {target, branch,
 * handoff, …} at a time, and `targetKind === 'routeEnd'` (the only thing that makes this non-empty)
 * excludes `'route'`, both transport sessions and any Setup draft at once.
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
  // [Iteration 12, M3] The event-card sibling of the setup-transport highlight above — legal-driven
  // only, through the SAME presence check `onRouteClick` below re-reads to decide whether to accept
  // a click (hookup guide §5.2's one-function property). Mutually exclusive with the setup-transport
  // highlight (a Setup starting-forces drag and a live event-card target are never both active at
  // once), so it keeps sharing DROP_HIGHLIGHT_COLOR for the same reason AreaMarkers.tsx's siblings
  // do.
  const eventCardHighlight = useEventCardRouteTargetHighlight(snap.id)
  // [Iteration 12, M9] The transport-GAIN sibling, one gesture over — see
  // `useEventCardTransportGainHighlight`'s own doc comment. Mutually exclusive with
  // `eventCardHighlight` too: a card's plan is exactly one of {target, branch, handoff, …} at a
  // time, and `'target'`/`'handoff'-grantedUnitStaging'`/`branch.model.kind==='gainTransports'` can
  // never all be true for the same selected card simultaneously.
  const transportGainHighlight = useEventCardTransportGainHighlight(snap.id)
  // [Iteration 12, M10] The transport-RELOCATE sibling, one more gesture over — see
  // `useEventCardTransportMoveHighlight`'s own doc comment. Also mutually exclusive with the other
  // three: a `branch.model.kind === 'gainTransports'` session (M9) and a
  // `branch.model.kind === 'relocateTransports'` session (M10) are Emergency Rerouting's two
  // DIFFERENT branches and can never both be the compose store's current `branch` at once.
  const transportMoveHighlight = useEventCardTransportMoveHighlight(snap.id)
  // [Iteration 12, M11] The FIFTH branch — Navigation Error's z-axis route-END pick. Only ever true
  // for a `zaxis-<planet>-<direction>` snappoint (a normal `route-<a>-<b>` snap resolves to no
  // z-axis route end at all), and mutually exclusive with the other four — see
  // `useEventCardRouteEndHighlight`'s own doc comment.
  const routeEndHighlight = useEventCardRouteEndHighlight(snap.id)
  const highlight =
    setupHighlight || eventCardHighlight || transportGainHighlight || transportMoveHighlight || routeEndHighlight
  const live = useIsLiveMode()

  // [Iteration 12, M3] H4/H-N1: pointerdown must ALSO stop propagation whenever this route is a
  // live event-card target, mirroring `AreaMarkers.tsx`'s own H4/H-N1 section (copied from there) —
  // gated on `eventCardHighlight`, the SAME per-render snapshot of the one presence check driving
  // the ring color below, so no other gesture on this snappoint is disturbed while no event-card
  // target is active.
  const onRoutePointerDown = (e: ThreeEvent<PointerEvent>) => {
    // [Iteration 12, M11] `routeEndHighlight` joins the gate on exactly M3's own terms: the same
    // per-render snapshot of the same presence check that colours the ring below, so a snappoint
    // that is NOT a live target still disturbs no other gesture.
    if (eventCardHighlight || routeEndHighlight) {
      e.stopPropagation()
    }
  }

  // [Iteration 12, M3] Clicking a route snappoint submits the matching event-card route target.
  // `handleEventCardRouteClick` reads `legal` synchronously at call time (hazard H7), never off
  // `eventCardHighlight`'s stale render-time snapshot — mirrors `AreaMarkers.tsx`'s `onAreaClick`.
  const onRouteClick = (e: ThreeEvent<PointerEvent>) => {
    if (handleEventCardRouteClick(snap.id)) {
      e.stopPropagation()
      return
    }
    // [Iteration 12, M11] The z-axis route-END pick, chained AFTER M3's route click rather than
    // beside it: the two are mutually exclusive by plan kind (`targetKind` is `'route'` or
    // `'routeEnd'`, never both), so this line only ever runs when M3's handler declined. It reads
    // `legal` synchronously at call time too (H7), never off `routeEndHighlight`'s render-time
    // snapshot. Composes into `eventCardComposeStore.picked`; the Confirm row submits.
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
      {/* [Iteration 12, M3] Invisible, larger hit target — `ROUTE_PICK_RADIUS`'s own doc comment in
          sceneConstants.ts explains the sizing. Handlers attach ONLY in live mode, mirroring
          `AreaDropTarget`'s own `live ? handler : undefined` gate — mock mode renders
          byte-identically to before this milestone. */}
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
        // [Iteration 12, M9] The event-card transport GIFT — its own kind, its own accept function
        // (hazard H12: never the line above, never widened to share it).
        if (p.kind === 'grantedTransport') return liveAcceptsEventCardTransportDrop(snap.id)
        // [Iteration 12, M10] An EXISTING transport marker, dragged route→route — live mode, and
        // only while an M10 session is genuinely active (`relocateTransportSessionActive()`).
        // Mock mode, AND live mode with no such session, both keep the unconditional accept on the
        // fallthrough line below, byte-identical to before this milestone —
        // `RouteMarkers.eventCardTransportGain.test.tsx`'s own "disjoint by kind" case pins exactly
        // that for a DIFFERENT (M9 gain) session. In real play a live `routeMarker` drag can only
        // ever be mid-flight because `routeMarkerDraggable` already gated its START on this same
        // session, so the fallthrough is reachable here only via a direct/defensive call, never a
        // real drag.
        if (p.kind === 'routeMarker' && liveModeActive() && relocateTransportSessionActive()) {
          return liveAcceptsRelocateTransportDrop(p.id, snap.id)
        }
        return p.kind === 'routeMarker'
      },
      onDrop: (p: DragPayload) => {
        if (p.kind === 'setupTransport') {
          // [Iteration 7, Stream C, doc 05 §1] Local composition only, exactly like the roster
          // unit drop — no command submitted here (`startingForcesStore.setTransportRoute`).
          if (liveModeActive()) commitSetupTransportDrop(snap.id)
          return
        }
        if (p.kind === 'grantedTransport') {
          // [Iteration 12, M9] Submits on drop (a one-route gain) or accumulates into the compose
          // session (a multi-route one) — see `submitEventCardTransportDrop`'s own doc comment.
          // `liveAcceptsEventCardTransportDrop` already re-gates internally, mirroring
          // `handleEventCardRouteClick`'s own self-contained pattern above.
          submitEventCardTransportDrop(snap.id)
          return
        }
        // [Iteration 12, M10] An EXISTING transport marker, dragged route→route — live mode, only
        // while an M10 session is genuinely active (mirrors the `accepts` gate above). ALWAYS
        // composes into the session, never submits directly — see `commitRelocateTransportDrop`'s
        // own doc comment for why every drop composes ("…then Confirm", regardless of `model.max`).
        // Returns before the fallthrough below, so a live relocate drop never ALSO runs the
        // optimistic local move.
        if (p.kind === 'routeMarker' && liveModeActive() && relocateTransportSessionActive()) {
          commitRelocateTransportDrop(p.id, snap.id)
          return
        }
        // Optimistic local move onto this route snappoint (prototype) — mock mode, or live mode
        // with no M10 session active (the fallthrough `accepts` case just above's own sibling).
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
          // Live mode: transport route markers are draggable ONLY for the duration of an active
          // M10 `relocateTransports` session (Emergency Rerouting's "move" branch) and only for a
          // marker whose transport that session still has room to move — see
          // `routeMarkerDraggable`'s own doc comment in `liveGestures.ts` for the full gate.
          // Outside such a session this is still `false`, exactly as it was before M10 (no
          // move-transport command; §3.6).
          if (!routeMarkerDraggable(marker.id)) return
          setDrag({ entityId: marker.id, kind: 'routeMarker', fromPlanet: null, fromRoute: marker.routeId })
        }
        // [Iter. 6, Stream F, doc 08 §4.2] Live-mode-only click → the destroy chooser. A plain
        // click, no drag: `routeMarkerDraggable()` is `false` in live mode outside an active M10
        // relocate session (see the `onPointerDown` guard above), so there is no competing drag
        // gesture here to conflict with in the overwhelmingly common case. [Iteration 12, M10] The
        // one exception — a relocate session active for THIS marker's own transport — is this
        // milestone's own gesture taking over the press; this repo's existing precedent for the
        // same ambiguity is the mock-mode reorder drag, which has always shared this same
        // pointer-down with a plain click for a stationary release.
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
