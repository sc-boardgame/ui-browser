/**
 * The piece currently being dragged out of the Setup staging area, drawn as its REAL model on the
 * board, following the pointer's ground position (Iteration 7, Setup staging rework).
 *
 * ## Why this is here and not a DOM chip
 *
 * Reported live: *"dragging only shows labels, not the real assets"*. What shipped was a floating
 * DOM chip containing the piece's NAME (and a stylesheet whose own comment admitted it was copied
 * from `BuildOverlay.css`'s `.build-drag-ghost`). This repo already had the answer for a drag
 * heading to the map — `hud/build/BuildDragContext.tsx`'s `'toMap'` branch renders NO DOM ghost at
 * all, because `scene/map/BuildPlacementLayer.tsx` renders the actual `<UnitModel>` at the
 * ground-projected pointer every frame. This component is that layer for the Setup gesture, for
 * every one of its five kinds. The chip is gone, not restyled.
 *
 * It replaces `SetupPlacementLayer`'s `CarriedPlanet` (a faint disc + connector ticks at opacity
 * 0.2, i.e. a hand-drawn stand-in for a model this repo already ships) and generalises it: same
 * "position written every frame from the module ref, never from state" shape (hookup guide §1.8),
 * same "hidden until the first ground sample lands, so it never flashes at the world origin"
 * rule — now showing the actual planet, base token, unit model, transport coin or z-axis marker.
 *
 * ## Where each kind's model comes from
 *
 * All five from the components the BOARD itself renders — no new art path, no second loader:
 *  - planet    → `<PlanetModel>` (the `World*.obj` variant + the same `planetsMeta.faceArt`
 *                texture `<Planet>` wears), translucent so the placement ghosts under it stay
 *                readable — the one thing the old faint disc did get right. Drawn at the SELECTED
 *                candidate's own orientation — see the note below.
 *
 * ## The carried planet's orientation is SELECTED, never computed
 *
 * The mousewheel-rotate feature (iteration 7 follow-up) turns a wheel notch into a step to the next
 * candidate sharing the hovered ghost's grid cell — a SELECTION among the server's offered
 * `PlacePlanet`s, never a client-side angle (`live/setupPlacementCycle.ts`'s header). `hoveredIndex`
 * IS that selection, so the carried planet reads its rotation from exactly the same place the
 * highlighted ghost does: `candidates[hoveredIndex].rotationY`, the value
 * `setupPlacementGhosts` derived from that candidate's own `quarterTurns`. The piece under the
 * cursor and the ghost it will snap into therefore cannot disagree about which way it faces, which
 * is the whole point of the wheel. With NO candidate selected (pointer off every ghost, or the
 * empty-map board-wide case) there is nothing offered to read and the planet is drawn at its
 * PRINTED orientation — no rotation applied at all, rather than a guessed one.
 *  - base      → `<BaseMarker>` with no `planetId`/`baseUiId`, which is exactly how `DragLayer`
 *                already renders a floating copy of a base: inert, no drag handler of its own.
 *  - unit      → `<UnitModel>` via `unitModelFor`, the same resolution `BuildPlacementLayer` uses
 *                for the in-flight build placement (`useStartingForcesRoster` supplies the dragged
 *                roster row's `unitDefId`).
 *  - transport → `<RouteMarkerToken>`, the map's own textured coin.
 *  - z-axis    → `<ZAxisMarkers>`, the same half-disc marker `SetupPlacementLayer` already renders
 *                for the half-placed end (and `<Planet>` for a real route), un-offset from the
 *                stub it is authored to sit on so it centres on the cursor.
 *
 * ## What it deliberately does NOT do
 *
 * Nothing here decides, highlights, resolves or submits anything: the ghosts/endpoint rings, the
 * nearest-target search, the drop targets and every submit stay exactly where they were
 * (`SetupPlacementLayer`, `AreaMarkers`/`RouteMarkers`, `live/liveGestures.ts`). This is a
 * rendering-only layer reading two stores and one module ref.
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
            // The SELECTED candidate's own rotation — never an angle computed here. `?? 0` is "no
            // candidate selected ⇒ no rotation", not a default guess (see this file's header).
            rotationY={(hoveredIndex !== null ? candidates[hoveredIndex]?.rotationY : undefined) ?? 0}
          />
        )}
        {placementDrag?.kind === 'setupBase' && <BaseMarker leaderSlug={leaderSlug} position={{ x: 0, z: 0 }} />}
        {placementDrag?.kind === 'setupZAxis' && (
          <group position={[0, -TOKEN_Y, ZAXIS_CARRY_REACH]}>
            <ZAxisMarkers markers={[{ direction: 'U', colorName: ZAXIS_CARRY_COLOR }]} />
          </group>
        )}
        {forcesDrag?.kind === 'transport' && <RouteMarkerToken leaderSlug={leaderSlug} />}
        {forcesDrag?.kind === 'unit' && (
          <CarriedUnit rosterIndex={forcesDrag.rosterIndex} race={visuals.race} color={visuals.color} />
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
 * only while a unit drag is actually running, and `useStartingForcesRoster()` re-derives its rows
 * on every call (the map layer above renders for every map interaction, this one does not).
 *
 * `unitDefId` is the WIRE id (`StartingForcesRosterRow`), so it goes through `unitModelFor` — the
 * one place a race prefix is stripped for a model lookup, and the exact bug `BuildPlacementLayer`'s
 * own header records for passing one straight through.
 */
function CarriedUnit({ rosterIndex, race, color }: { rosterIndex: number; race: Race; color: string }) {
  const roster = useStartingForcesRoster()
  const unitDefId = roster.find((r) => r.rosterIndex === rosterIndex)?.unitDefId
  const { url, scale } = unitModelFor(unitDefId, race)
  return <UnitModel modelUrl={url} color={color} scale={scale} />
}
