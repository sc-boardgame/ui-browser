/**
 * Per-area marker anchors + per-area drop targets for one planet (02 §2.3). A planet is
 * subdivided into `areaCount` areas (the dividers are baked into the JPG art — we don't
 * draw them); this renders a subtle anchor ring at each area's centroid and registers ONE
 * drop target per area (replacing the old single 'planet' target). Units live in exactly
 * one area (see UnitGroupTokens) — there is no general on-planet anchor anymore.
 *
 * Child of <Planet>: positions are planet-local, so the parent group's world position +
 * rotationY carry them. The registered drop-target `worldAnchor`, however, must be in WORLD
 * space, so it applies the same rotationY + world offset here.
 */
import { useMemo } from 'react'
import * as THREE from 'three'
import type { PlanetId } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { TOKEN_Y, AREA_ANCHOR_RADIUS, DROP_HIGHLIGHT_COLOR, SNAP_ANCHOR_COLOR } from '../sceneConstants'
import { useRegisterDropTarget } from '../dnd/registry'
import type { DropTarget, DragPayload } from '../dnd/types'
import type { AreaSnap } from './areas'
import { planetLocalToWorld, worldToPlanetLocal } from './areas'
import {
  commitSetupUnitDrop,
  handleEventCardAreaClick,
  handleInstallationAreaClick,
  handleConquestPointTokenAreaClick,
  liveAcceptsDefendOrderDrop,
  submitDefendOrderDrop,
  handleDefendOrderAreaClick,
  handleSetupAreaClick,
  liveAcceptsGrantedUnitDrop,
  liveAcceptsHeldUnitsDrop,
  liveAcceptsInstallationDrop,
  liveAcceptsHeroDrop,
  liveAcceptsConquestPointTokenDrop,
  liveAcceptsLiftBaseDrop,
  liveAcceptsSetupBaseDrop,
  liveAcceptsSetupUnitDrop,
  liveAcceptsUnitDrop,
  liveModeActive,
  submitGrantedUnitDrop,
  submitHeldUnitsDrop,
  submitInstallationDrop,
  submitHeroDrop,
  submitConquestPointTokenDrop,
  submitLiftBaseDrop,
  submitSetupBaseDrop,
  submitUnitDrop,
} from '../../live/liveGestures'
import {
  useBuildDropHighlight,
  useEventCardAreaTargetHighlight,
  useGrantedUnitDropHighlight,
  useHeldUnitsDropHighlight,
  useInstallationDropHighlight,
  useHeroDropHighlight,
  useConquestPointTokenDropHighlight,
  useDefendOrderDropHighlight,
  useDefendedAreaHighlight,
  useIsLiveMode,
  useSetupBaseDropHighlight,
  useSetupUnitDropHighlight,
  useUnitDropHighlight,
} from '../../live/liveReact'
import type { ThreeEvent } from '@react-three/fiber'

/** One area: a visual anchor ring + a registered drop target at that area's centroid. */
function AreaDropTarget({
  planetId,
  area,
  world,
  rotationY,
}: {
  planetId: PlanetId
  area: AreaSnap
  world: { x: number; z: number }
  rotationY: number
}) {
  const moveUnitGroup = useGameStore((s) => s.moveUnitGroup)
  // Reactive only for the setup base-click affordance + the build-drag highlight ring; the drag
  // `accepts`/`onDrop` below stay live-aware at call time (no re-registration needed on a live
  // toggle).
  const live = useIsLiveMode()
  // M4 (doc 03 §3.5 / doc 04 §4.1): highlights only while a live BuildUnit DOM->scene drag is in
  // progress AND this area is a legal destination for the dragged unit type — independent of the
  // scene-native `useUiStore.drag`/`highlightId` machinery (a DOM drag never touches that store).
  const buildHighlight = useBuildDropHighlight(planetId, area.index)
  // [Iter. 6, A3] The unit-drag sibling: highlights every area the CURRENTLY DRAGGED unit
  // (`drag.memberIndex`) may legally enter, the moment it is picked up — not just the one area
  // under the cursor. `buildHighlight` and `unitHighlight` can never both be true at once (a DOM
  // build drag and a scene unit drag are mutually exclusive gestures), so sharing
  // DROP_HIGHLIGHT_COLOR between them below is safe.
  const unitHighlight = useUnitDropHighlight(planetId, area.index)
  // [Iteration 7, Stream B, doc 03 §6 step 3] The third sibling: every area that currently has a
  // legal `PlaceBase` lights up the moment the Setup staging area's base token is picked up. Like
  // the two above it is legal-driven only, and like them it can never be true at the same time as
  // either (a Setup staging drag, a DOM build drag and a scene unit drag are mutually exclusive
  // gestures), so all three keep sharing `DROP_HIGHLIGHT_COLOR`.
  const setupBaseHighlight = useSetupBaseDropHighlight(planetId, area.index)
  // [Iteration 7, Stream C, doc 05 §4] The Setup starting-forces unit-drag sibling — highlights
  // while a DOM drag out of `SetupStaging.tsx` is over a legal area for the dragged roster index.
  // Mutually exclusive with the other three (a Setup DOM drag, a build-tile DOM drag, and a scene
  // unit drag can never be in progress at the same time), so sharing DROP_HIGHLIGHT_COLOR is safe.
  const setupUnitHighlight = useSetupUnitDropHighlight(planetId, area.index)
  // [Iteration 11, M7, doc `.../iteration11/03-resolution-kinds/01-gainUnits.md`] The fifth
  // sibling: every area the engine is currently offering as a destination for the Event-card unit
  // gift being dragged out of `hud/event/EventCardStaging.tsx`. Mutually exclusive with the other
  // four (an event-card staging drag, a Setup DOM drag, a build-tile DOM drag and a scene unit drag
  // can never run at once), so it keeps sharing DROP_HIGHLIGHT_COLOR for the same reason they do.
  const grantedUnitHighlight = useGrantedUnitDropHighlight(planetId, area.index)
  const heldUnitsHighlight = useHeldUnitsDropHighlight(planetId, area.index)
  // [sc-boardgame/ui-browser#100] Every area the engine offers for the installation token the viewer
  // owes (`PlaceInstallation`). Lit for as long as the placement is owed, not only mid-drag, so the
  // player sees the legal areas before grabbing the staging tile — and can tap one instead.
  // Exclusive with the others (an owed installation blocks every other action of its seat), so it
  // shares DROP_HIGHLIGHT_COLOR like they do.
  const installationHighlight = useInstallationDropHighlight(planetId, area.index)
  const heroHighlight = useHeroDropHighlight(planetId, area.index)
  // Its sibling, same rule: every area the engine offers for an owed Tactical Mastery
  // conquest-point token.
  const conquestPointTokenHighlight = useConquestPointTokenDropHighlight(planetId, area.index)
  const owedTokenHighlight = installationHighlight || conquestPointTokenHighlight
  // The Brood War Defend order: the picked planet's areas the Defend token may go while it is up
  // (a tap places it there too), and the defended area for as long as the viewer's Defend order is
  // open (units are dragged there; its guard token goes there by itself).
  const defendOrderHighlight = useDefendOrderDropHighlight(planetId, area.index)
  const defendedAreaHighlight = useDefendedAreaHighlight(planetId, area.index)
  // [Iteration 12, M2, doc `.../iteration12/02-architecture.md` §2.1] The sixth sibling: this area
  // is a live target of the currently-selected event card (Refinery Bombardement, Rich Vein).
  // Legal-driven only, through the SAME presence check `onAreaClick` below re-reads to decide
  // whether to accept a click (hookup guide §5.2's one-function property) — no capacity, ownership
  // or limit rule is restated here. Mutually exclusive with the other five (an event-card area
  // target is only ever live during Regrouping's PLAY_EVENT_CARDS step, never alongside a build
  // drag, a unit drag or a Setup drag), so it keeps sharing DROP_HIGHLIGHT_COLOR for the same reason
  // they do.
  const eventCardHighlight = useEventCardAreaTargetHighlight(planetId, area.index)
  const highlight =
    buildHighlight ||
    unitHighlight ||
    setupBaseHighlight ||
    setupUnitHighlight ||
    grantedUnitHighlight ||
    heldUnitsHighlight ||
    owedTokenHighlight ||
    defendOrderHighlight ||
    defendedAreaHighlight ||
    heroHighlight ||
    eventCardHighlight

  const target = useMemo<DropTarget>(() => {
    const anchor = planetLocalToWorld(area.local, { x: world.x, z: world.z }, rotationY)
    return {
      id: `${planetId}#area${area.index}`,
      kind: 'planet',
      worldAnchor: new THREE.Vector3(anchor.x, TOKEN_Y, anchor.z),
      // [Iteration 4, item 5] Descriptive destination fields — `live/buildDrop.ts`'s placement
      // resolver reports (planet, area) from these rather than parsing `id` above.
      planetId,
      areaIndex: area.index,
      // Live mode: only areas the bridge has a legal Move/Transport/Recall (or, for a 'base' scene
      // drag, a legal LiftBase — Iteration 6, Stream C, doc 04 §3) accept (highlight); mock: any
      // unitGroup, byte-identical to before. Read synchronously from the cached legal set — never
      // a fetch in the hot path.
      //
      // [Iteration 14, M2 — docs/agents/tasks/iteration14/06-milestones.md M2 done-when #3] The
      // `if (p.kind === 'buildUnit') ...` branch that used to open this chain is deleted: its only
      // producer was `live/buildDrop.ts`'s `handleBuildUnitDrop`, which had exactly one caller
      // (`BuildableUnits.tsx`'s tile drag), and both are gone. Nothing else ever constructs a
      // `{ kind: 'buildUnit' }` payload (verified by grep across `src/**`), so this branch was
      // provably unreachable dead code, not merely unused — `stagingDragHandover.test.tsx` was
      // checked first and does not reach `AreaMarkers` at all (it asserts against
      // `placementStore`/`buildDragStore` state only, never renders this component), which is what
      // sent the search to a repo-wide grep in the first place. The `'buildUnit'` `DragKind`
      // itself stays (`scene/dnd/types.ts`, `state/uiStore.ts`) — only its two dead consumers here
      // are removed.
      accepts: (p: DragPayload) => {
        if (p.kind === 'base') return liveAcceptsLiftBaseDrop(planetId, area.index)
        // [Iteration 7, Stream B, doc 03 §6.1] The Setup base token, dragged out of the staging
        // area onto an area of the planet its pending decision names. Additive: the pre-existing
        // area CLICK path (`onAreaClick` below) is untouched and still submits the same command.
        if (p.kind === 'setupBase') return liveAcceptsSetupBaseDrop(planetId, area.index)
        // [Iteration 7, Stream C, doc 05 §4] A starting-forces roster unit — `p.id` is the roster
        // index as a plain string (`SetupStaging.tsx`'s own chip-building comment explains why).
        if (p.kind === 'setupUnit') return liveAcceptsSetupUnitDrop(Number(p.id), planetId, area.index)
        // [Iteration 11, M7, doc `.../iteration11/03-resolution-kinds/01-gainUnits.md`] An Event
        // card's unit gift. `p.id` is the opaque `"<uiCardId>:<optionIndex>"` token
        // `liveGestures.grantedUnitDropId` mints (the same "encode it into `id`" convention
        // `'setupUnit'` uses above). The answer is a `legal` presence check and nothing else — no
        // capacity, ownership or per-card limit is applied on this side of the wire; every area the
        // engine did not offer simply refuses through this ordinary path.
        if (p.kind === 'grantedUnit') return liveAcceptsGrantedUnitDrop(p.id, planetId, area.index)
        // A Leadership card's held stack (in-play panel); `id` is the card's `leadershipCardKey`.
        if (p.kind === 'heldUnits') return liveAcceptsHeldUnitsDrop(p.id, planetId, area.index)
        // [#100] The owed installation token (staging tile); its `id` carries nothing — see DragKind.
        if (p.kind === 'installation') return liveAcceptsInstallationDrop(planetId, area.index)
        // The pending hero (hero staging tile) — `PlaceHero`/`RespawnHero` into this area.
        if (p.kind === 'hero') return liveAcceptsHeroDrop(planetId, area.index)
        if (p.kind === 'conquestPointToken') return liveAcceptsConquestPointTokenDrop(planetId, area.index)
        // The Defend token (`UseDefendOrder`).
        if (p.kind === 'defendOrder') return liveAcceptsDefendOrderDrop(planetId, area.index)
        return liveAcceptsUnitDrop(p, planetId, area.index)
      },
      onDrop: (p: DragPayload) => {
        if (p.kind === 'setupUnit') {
          // [Iteration 7, Stream C, doc 05 §1] Local composition only — NO command is submitted on
          // this drop (`startingForcesStore.assign`); the one submit is the Commands-bar Confirm
          // row (`liveGestures.submitStartingForces`). `liveModeActive()` here is belt-and-braces —
          // this payload kind is only ever produced by a live-only DOM drag.
          if (liveModeActive()) commitSetupUnitDrop(Number(p.id), planetId, area.index)
          return
        }
        if (p.kind === 'base') {
          // A 'base' scene drag only ever exists in live mode (`BaseMarker.tsx` gates
          // draggability off live mode) — `liveModeActive()` here is belt-and-braces, mirroring
          // the pattern every sibling branch in this chain follows.
          if (liveModeActive()) submitLiftBaseDrop(planetId, area.index)
          return
        }
        if (p.kind === 'setupBase') {
          // Same shape, same belt-and-braces gate: the Setup staging area renders only in live
          // mode, so a `'setupBase'` payload can never reach a mock board.
          if (liveModeActive()) submitSetupBaseDrop(planetId, area.index)
          return
        }
        if (p.kind === 'grantedUnit') {
          // [Iteration 11, M7] ONE `PlayEventCard` for the whole branch — a unit gift lands in one
          // area atomically, so this drop IS the answer (no composition, no Confirm row). Same
          // belt-and-braces `liveModeActive()` gate as its four siblings above: the event-card
          // staging area renders only in live mode, so this payload can never reach a mock board.
          if (liveModeActive()) submitGrantedUnitDrop(p.id, planetId, area.index)
          return
        }
        if (p.kind === 'heldUnits') {
          if (liveModeActive()) void submitHeldUnitsDrop(p.id, planetId, area.index)
          return
        }
        if (p.kind === 'installation') {
          if (liveModeActive()) void submitInstallationDrop(planetId, area.index)
          return
        }
        if (p.kind === 'hero') {
          if (liveModeActive()) void submitHeroDrop(planetId, area.index)
          return
        }
        if (p.kind === 'conquestPointToken') {
          if (liveModeActive()) void submitConquestPointTokenDrop(planetId, area.index)
          return
        }
        if (p.kind === 'defendOrder') {
          if (liveModeActive()) void submitDefendOrderDrop(planetId, area.index)
          return
        }
        if (liveModeActive()) {
          // Live: submit MoveUnit/TransportUnit (or open the chooser for multi-route). No
          // optimistic mutation — the ~1-RTT re-seed moves the token (doc 03 §3.3).
          submitUnitDrop(p, planetId, area.index)
          return
        }
        // Mock (prototype): optimistic local move into THIS area of this planet.
        // [Free-drop] When the release carried a real ground position, convert it from
        // world space into THIS planet's local frame — `areas.ts`'s `worldToPlanetLocal`, the
        // exact inverse of the `planetLocalToWorld` transform `target.worldAnchor` applies
        // above (Iteration 4 extracted it there so `PendingUnitTokens` shares one copy) — and
        // pass it through as the group's new drop-point anchor; a drag with no ground position
        // (shouldn't normally happen) falls back to the old re-center-on-area behavior.
        // TODO: reconcile with server events.
        if (p.from) {
          const dropLocal = p.groundPos
            ? worldToPlanetLocal(p.groundPos, { x: world.x, z: world.z }, rotationY)
            : undefined
          moveUnitGroup(p.id, p.from as PlanetId, planetId, area.index, dropLocal)
        }
      },
    }
  }, [planetId, area.index, area.local, world.x, world.z, rotationY, moveUnitGroup])
  useRegisterDropTarget(target)

  // [Iteration 12, M2] H4/H-N1: pointerdown must ALSO stop propagation whenever this area is a
  // live event-card target, or `Planet.tsx`'s ancestor pointerdown/pointerup click-to-focus gesture
  // can still arm off the same press even though `onAreaClick` below would then correctly swallow
  // the click itself. Gated on `eventCardHighlight` — the SAME per-render snapshot of the one
  // presence check driving the ring color above — rather than unconditional, so the pre-existing
  // Setup click-to-focus interplay on this mesh is untouched whenever no event-card target is
  // active. Copied from `RetreatDestinationMarkers.tsx`'s own H-N1 section — that file is now
  // DELETED (the retreat's in-combat destination pick was removed; retreating is map drag-and-drop
  // only), but the identical section survives verbatim in `CloakWithdrawalDestinationMarkers.tsx`,
  // which was itself built by copying it. Read it there.
  const onAreaPointerDown = (e: ThreeEvent<PointerEvent>) => {
    // [#100] Same reason for a lit installation area: the tap below is the placement, so the planet's
    // own press-to-click gesture must not also arm off it.
    if (eventCardHighlight || owedTokenHighlight || defendOrderHighlight) {
      e.stopPropagation()
    }
  }

  // Live-mode Setup: clicking an area anchor submits the matching PlaceBase (chooser offers
  // Decline where legal). Attached only in live mode, so mock is untouched.
  //
  // [Iteration 12, M2] H4/H-N1: an event-card area target is checked FIRST and, on a match, stops
  // propagation before Setup's own `handleSetupAreaClick` gets a look — mirroring that function's
  // own boolean "did I consume this click" convention (`liveGestures.ts`) so a click this branch
  // declines falls through unchanged. `handleEventCardAreaClick` reads `legal` synchronously at
  // call time (hazard H7), never off `eventCardHighlight`'s stale render-time snapshot.
  const onAreaClick = (e: ThreeEvent<PointerEvent>) => {
    if (handleEventCardAreaClick(planetId, area.index)) {
      e.stopPropagation()
      return
    }
    // [#100] Tap-to-place an owed installation token — consumes the click only on an offered area
    // (read from `legal` at call time, never off the render-time highlight snapshot).
    if (handleInstallationAreaClick(planetId, area.index)) {
      e.stopPropagation()
      return
    }
    // Its sibling: tap-to-place an owed Tactical Mastery conquest-point token.
    if (handleConquestPointTokenAreaClick(planetId, area.index)) {
      e.stopPropagation()
      return
    }
    // The Defend token, once a planet click's chooser picked the Defend order for this planet.
    if (handleDefendOrderAreaClick(planetId, area.index)) {
      e.stopPropagation()
      return
    }
    if (handleSetupAreaClick(planetId, area.index, { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY })) {
      e.stopPropagation()
    }
  }

  return (
    <mesh
      position={[area.local.x, TOKEN_Y - 0.02, area.local.z]}
      rotation={[-Math.PI / 2, 0, 0]}
      onPointerDown={live ? onAreaPointerDown : undefined}
      onClick={live ? onAreaClick : undefined}
    >
      <ringGeometry args={[AREA_ANCHOR_RADIUS * 0.62, AREA_ANCHOR_RADIUS, 32]} />
      <meshBasicMaterial
        color={highlight ? DROP_HIGHLIGHT_COLOR : SNAP_ANCHOR_COLOR}
        transparent
        opacity={highlight ? 0.8 : 0.5}
      />
    </mesh>
  )
}

export function AreaMarkers({
  planetId,
  areas,
  world,
  rotationY,
}: {
  planetId: PlanetId
  areas: AreaSnap[]
  world: { x: number; z: number }
  rotationY: number
}) {
  return (
    <group>
      {areas.map((area) => (
        <AreaDropTarget
          key={area.index}
          planetId={planetId}
          area={area}
          world={world}
          rotationY={rotationY}
        />
      ))}
    </group>
  )
}
