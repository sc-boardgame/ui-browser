/**
 * Per-area marker anchors + per-area drop targets for one planet. Units live in exactly one area
 * (see UnitGroupTokens) — there is no general on-planet anchor anymore.
 *
 * The registered drop-target `worldAnchor`, however, must be in WORLD space, so it applies the
 * same rotationY + world offset here.
 */
import { useMemo } from 'react'
import * as THREE from 'three'
import type { PlanetId } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import {
  TOKEN_Y,
  AREA_ANCHOR_RADIUS,
  DROP_HIGHLIGHT_COLOR,
  SNAP_ANCHOR_COLOR,
} from '../sceneConstants'
import { useRegisterDropTarget } from '../dnd/registry'
import type { DropTarget, DragPayload } from '../dnd/types'
import type { AreaSnap } from './areas'
import { BASE_MARKER_SIZE } from './tokens/baseMarkerGeometry'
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
  useRetreatAreaHighlight,
  useSacrificeAreaHighlight,
} from '../../live/liveReact'
import type { ThreeEvent } from '@react-three/fiber'

/** A lit ring goes around a base or installation, which stands on the area's middle and hides it. */
const RING_AROUND_BASE = [BASE_MARKER_SIZE * 0.74, BASE_MARKER_SIZE * 0.92] as const
const RING = [AREA_ANCHOR_RADIUS * 0.62, AREA_ANCHOR_RADIUS] as const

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
  const buildHighlight = useBuildDropHighlight(planetId, area.index)
  // The unit-drag sibling: highlights every area the CURRENTLY DRAGGED unit (`drag.memberIndex`)
  // may legally enter, the moment it is picked up — not just the one area under the cursor.
  const unitHighlight = useUnitDropHighlight(planetId, area.index)
  // The third sibling: every area that currently has a legal `PlaceBase` lights up the moment
  // the Setup staging area's base token is picked up.
  const setupBaseHighlight = useSetupBaseDropHighlight(planetId, area.index)
  // The Setup starting-forces unit-drag sibling — highlights while a DOM drag out of
  // `SetupStaging.tsx` is over a legal area for the dragged roster index. Mutually exclusive
  // with the other three (a Setup DOM drag, a build-tile DOM drag, and a scene unit drag can
  // never be in progress at the same time), so sharing DROP_HIGHLIGHT_COLOR is safe.
  const setupUnitHighlight = useSetupUnitDropHighlight(planetId, area.index)
  // The fifth sibling: every area the engine is currently offering as a destination for the
  // Event-card unit gift being dragged out of `hud/event/EventCardStaging.tsx`.
  const grantedUnitHighlight = useGrantedUnitDropHighlight(planetId, area.index)
  const heldUnitsHighlight = useHeldUnitsDropHighlight(planetId, area.index)
  // [sc-boardgame/ui-browser#100] Every area the engine offers for the installation token the
  // viewer owes (`PlaceInstallation`). Lit for as long as the placement is owed, not only
  // mid-drag, so the player sees the legal areas before grabbing the staging tile — and can tap
  // one instead.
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
  // The sixth sibling: this area is a live target of the currently-selected event card (Refinery
  // Bombardement, Rich Vein). Legal-driven only, through the SAME presence check `onAreaClick`
  // below re-reads to decide whether to accept a click — no capacity, ownership or limit rule is
  // restated here.
  const eventCardHighlight = useEventCardAreaTargetHighlight(planetId, area.index)
  // Lit for as long as the retreat is owed, so the choice is visible before a unit is picked up.
  const retreatHighlight = useRetreatAreaHighlight(planetId, area.index)
  // The click itself is taken by the whole area (`Planet.tsx`), not only by this ring.
  const sacrificeHighlight = useSacrificeAreaHighlight(planetId, area.index)
  const highlight =
    retreatHighlight ||
    sacrificeHighlight ||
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

  const covered = useGameStore((s) => {
    const planet = s.planets.find((p) => p.id === planetId)
    return [...(planet?.bases ?? []), ...(planet?.installations ?? [])].some(
      (b) => (b.areaIndex ?? 0) === area.index,
    )
  })
  // Every area may be wiped, also a full one, whose units would hide the small ring.
  const [inner, outer] = sacrificeHighlight || (highlight && covered) ? RING_AROUND_BASE : RING

  const target = useMemo<DropTarget>(() => {
    const anchor = planetLocalToWorld(area.local, { x: world.x, z: world.z }, rotationY)
    return {
      id: `${planetId}#area${area.index}`,
      kind: 'planet',
      worldAnchor: new THREE.Vector3(anchor.x, TOKEN_Y, anchor.z),
      // Descriptive destination fields — `live/buildDrop.ts`'s placement resolver reports
      // (planet, area) from these rather than parsing `id` above.
      planetId,
      areaIndex: area.index,
      // Read synchronously from the cached legal set — never a fetch in the hot path.
      accepts: (p: DragPayload) => {
        if (p.kind === 'base') return liveAcceptsLiftBaseDrop(planetId, area.index)
        // The Setup base token, dragged out of the staging area onto an area of the planet its
        // pending decision names. Additive: the pre-existing area CLICK path is untouched and
        // still submits the same command.
        if (p.kind === 'setupBase') return liveAcceptsSetupBaseDrop(planetId, area.index)
        // A starting-forces roster unit — `p.id` is the roster index as a plain string
        // (`SetupStaging.tsx`'s own chip-building comment explains why).
        if (p.kind === 'setupUnit')
          return liveAcceptsSetupUnitDrop(Number(p.id), planetId, area.index)
        // An Event card's unit gift. `p.id` is the opaque `"<uiCardId>:<optionIndex>"` token
        // `liveGestures.grantedUnitDropId` mints.
        if (p.kind === 'grantedUnit') return liveAcceptsGrantedUnitDrop(p.id, planetId, area.index)
        // A Leadership card's held stack (in-play panel); `id` is the card's `leadershipCardKey`.
        if (p.kind === 'heldUnits') return liveAcceptsHeldUnitsDrop(p.id, planetId, area.index)
        // [#100] The owed installation token (staging tile); its `id` carries nothing — see DragKind.
        if (p.kind === 'installation') return liveAcceptsInstallationDrop(planetId, area.index)
        // The pending hero (hero staging tile) — `PlaceHero`/`RespawnHero` into this area.
        if (p.kind === 'hero') return liveAcceptsHeroDrop(planetId, area.index)
        if (p.kind === 'conquestPointToken')
          return liveAcceptsConquestPointTokenDrop(planetId, area.index)
        // The Defend token (`UseDefendOrder`).
        if (p.kind === 'defendOrder') return liveAcceptsDefendOrderDrop(planetId, area.index)
        return liveAcceptsUnitDrop(p, planetId, area.index)
      },
      onDrop: (p: DragPayload) => {
        if (p.kind === 'setupUnit') {
          // Local composition only — NO command is submitted on this drop
          // (`startingForcesStore.assign`); the one submit is the Commands-bar Confirm row
          // (`liveGestures.submitStartingForces`). `liveModeActive` here is belt-and-braces —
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
          // ONE `PlayEventCard` for the whole branch — a unit gift lands in one area atomically,
          // so this drop IS the answer (no composition, no Confirm row). Same belt-and-braces
          // `liveModeActive` gate as its four siblings above: the event-card staging area
          // renders only in live mode, so this payload can never reach a mock board.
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
          // optimistic mutation — the ~1-RTT re-seed moves the token.
          submitUnitDrop(p, planetId, area.index)
          return
        }
        // Mock (prototype): optimistic local move into THIS area of this planet. TODO: reconcile
        // with server events.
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

  // Gated on `eventCardHighlight` — the SAME per-render snapshot of the one presence check
  // driving the ring color above — rather than unconditional, so the pre-existing Setup
  // click-to-focus interplay on this mesh is untouched whenever no event-card target is active.
  // Read it there.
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
  // `handleEventCardAreaClick` reads `legal` synchronously at call time, never off
  // `eventCardHighlight`'s stale render-time snapshot.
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
    if (
      handleSetupAreaClick(planetId, area.index, {
        x: e.nativeEvent.clientX,
        y: e.nativeEvent.clientY,
      })
    ) {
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
      <ringGeometry args={[inner, outer, 32]} />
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
