/**
 * The piece currently being dragged out of the Setup staging area, drawn as its REAL model on
 * the board, following the pointer's ground position (Setup staging rework).
 */
import { Suspense, useMemo, useRef } from 'react'
import type { Group } from 'three'
import { useFrame } from '@react-three/fiber'
import { planetId } from '../../engine/types'
import type { Direction, Race } from '../../engine/types'
import { PLANET_MANIFEST_BY_ID } from '../../engine/fixtures/planetManifest'
import { useSetupForcesDragStore } from '../../live/setupForcesDragStore'
import { useStartingForcesRoster } from '../../live/liveReact'
import { Z_AXIS_COLORS } from '../../live/projection/zAxisColors'
import { useGameStore } from '../../state/gameStore'
import { getSetupPlacementGround, useSetupPlacementStore } from '../../state/setupPlacementStore'
import { STUB_REACH } from '../constants'
import { DRAG_LIFT_Y, TOKEN_Y, Z_AXIS_MARKER_OUTWARD_OFFSET } from '../sceneConstants'
import { makeOwnerVisuals } from './ownerColor'
import { resolveBaseMarkerLeaderSlug } from './tokens/baseMarkerOwner'
import { BaseMarker } from './tokens/BaseMarker'
import { PlanetModel } from './tokens/PlanetModel'
import { RouteMarkerToken } from './tokens/RouteMarkerToken'
import { UnitModel } from './tokens/UnitModel'
import { unitModelFor } from './tokens/unitModelFor'
import { ZAxisMarkers } from './tokens/ZAxisMarkers'

/** A carried planet is drawn translucent: it is the largest piece in the game, and the candidate
 *  ghosts it is being dragged toward sit directly under it. Everything else is drawn solid, exactly
 *  as `BuildPlacementLayer`'s in-flight unit model is. */
const CARRIED_PLANET_OPACITY = 0.55

/** Cancels the offsets `ZAxisMarkers` bakes in relative to its planet (out along the stub, and up
 *  to `TOKEN_Y`), so the carried marker sits ON the cursor. Same two constants the token itself
 *  adds, read from the same place. */
const ZAXIS_CARRY_REACH = STUB_REACH + Z_AXIS_MARKER_OUTWARD_OFFSET

/** The colour a not-yet-submitted route previews in — `SetupPlacementLayer`'s own choice, for its
 *  own reason (the real colour is assigned post-placement from a `RouteId` that does not exist
 *  yet), reused rather than re-decided. */
const ZAXIS_CARRY_COLOR = Z_AXIS_COLORS[0]

export function SetupCarriedPiece() {
  // Both drag signals are DISCRETE (start/end only) — never a per-move subscription; the
  // continuous position is the module ref read in `useFrame` below.
  const placementDrag = useSetupPlacementStore((s) => s.dragging)
  const forcesDrag = useSetupForcesDragStore((s) => s.active)
  // The wheel-rotate selection (and the plain hover that seeds it) — discrete: it changes a
  // handful of times per drag, exactly as `SetupPlacementLayer`'s own subscription to it does.
  const candidates = useSetupPlacementStore((s) => s.candidates)
  const hoveredIndex = useSetupPlacementStore((s) => s.hoveredIndex)
  const players = useGameStore((s) => s.players)
  const localPlayerId = useGameStore((s) => s.localPlayerId)
  const planetsMeta = useGameStore((s) => s.catalog.planetsMeta)
  const ownerVisuals = useMemo(() => makeOwnerVisuals(players), [players])
  const ref = useRef<Group>(null)

  useFrame(() => {
    const g = ref.current
    if (!g) return
    const p = getSetupPlacementGround()
    // Hidden until the first ground sample lands (and whenever the pointer leaves the map), so the
    // piece never flashes at the world origin. Imperative — a `visible` state flag would be a
    // per-move setState.
    g.visible = p !== null
    if (p) g.position.set(p.x, DRAG_LIFT_Y, p.z)
  })

  // ONE dragged piece at a time by construction: the two stores are set by the same
  // `pointerdown`/`pointerup` pair in `hud/setup/SetupStaging.tsx`, and each payload kind writes
  // exactly one of them. Read as a single discriminant so no branch below can fire for two kinds.
  if (!localPlayerId || (!placementDrag && !forcesDrag)) return null

  // The dragged piece is always the local player's own, so its visuals come from their faction —
  // the same resolution `BuildPlacementLayer` (colour/race) and `Planet.tsx` (leader slug) use.
  const visuals = ownerVisuals(localPlayerId)
  const leaderSlug = resolveBaseMarkerLeaderSlug(players, localPlayerId)

  return (
    <group ref={ref} visible={false}>
      {/* Every one of these models loads an `.obj`/texture, i.e. SUSPENDS on first use. Its own
          boundary, exactly as `hud/build/buildModels.tsx`'s `ModelView` wraps each of its branches:
          a piece still loading must never suspend the whole map mid-drag. */}
      <Suspense fallback={null}>
        {placementDrag?.kind === 'setupPlanet' && (
          <CarriedPlanet
            uiPlanetId={placementDrag.id}
            planetsMeta={planetsMeta}
            // The SELECTED candidate's own rotation — never an angle computed here. 0` is "no
            // candidate selected ⇒ no rotation", not a default guess.
            rotationY={
              (hoveredIndex !== null ? candidates[hoveredIndex]?.rotationY : undefined) ?? 0
            }
          />
        )}
        {placementDrag?.kind === 'setupBase' && (
          <BaseMarker leaderSlug={leaderSlug} position={{ x: 0, z: 0 }} />
        )}
        {placementDrag?.kind === 'setupZAxis' && (
          <group position={[0, -TOKEN_Y, ZAXIS_CARRY_REACH]}>
            <ZAxisMarkers markers={[{ direction: 'U', colorName: ZAXIS_CARRY_COLOR }]} />
          </group>
        )}
        {forcesDrag?.kind === 'transport' && <RouteMarkerToken leaderSlug={leaderSlug} />}
        {forcesDrag?.kind === 'unit' && (
          <CarriedUnit
            rosterIndex={forcesDrag.rosterIndex}
            race={visuals.race}
            color={visuals.color}
            heroTokenArt={visuals.heroTokenArt}
          />
        )}
      </Suspense>
    </group>
  )
}

/** The carried planet's real model, or nothing at all when its art/printed connectors can't be
 *  resolved (the same guard the staging tile applies before rendering a model rather than its
 *  `[PLACEHOLDER]`) — never a guessed `World*.obj` filename. */
function CarriedPlanet({
  uiPlanetId,
  planetsMeta,
  rotationY,
}: {
  uiPlanetId: string
  planetsMeta: ReturnType<typeof useGameStore.getState>['catalog']['planetsMeta']
  /** The rotation of the candidate currently SELECTED (hovered, or stepped to with the wheel) —
   *  `PlacementGhost.rotationY`, read from the store by the caller. `0` when none is selected. */
  rotationY: number
}) {
  const manifest = PLANET_MANIFEST_BY_ID.get(uiPlanetId)
  const faceArt = planetsMeta[planetId(uiPlanetId)]?.faceArt
  const directions = useMemo<Direction[]>(() => [...(manifest?.directions ?? [])], [manifest])
  if (!manifest || !faceArt) return null
  return (
    <group rotation={[0, rotationY, 0]}>
      <PlanetModel
        directions={directions}
        faceArt={faceArt}
        opacity={CARRIED_PLANET_OPACITY}
        modelUrl={manifest.modelUrl}
      />
    </group>
  )
}

/**
 * The carried starting-forces unit — which roster row is in flight is the only thing the drag
 * carries, so the row itself is resolved here rather than in the parent: this component mounts
 * only while a unit drag is actually running, and `useStartingForcesRoster` re-derives its rows
 * on every call.
 */
function CarriedUnit({
  rosterIndex,
  race,
  color,
  heroTokenArt,
}: {
  rosterIndex: number
  race: Race
  color: string
  heroTokenArt: string
}) {
  const roster = useStartingForcesRoster()
  const row = roster.find((r) => r.rosterIndex === rosterIndex)
  const { url, scale } = unitModelFor(row?.unitDefId, race)
  return (
    <UnitModel
      modelUrl={url}
      color={color}
      scale={scale}
      heroTokenArt={row?.hero ? heroTokenArt : undefined}
    />
  )
}
