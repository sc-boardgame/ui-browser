/**
 * SetupPlacementLayer — where a dragged Setup planet may go, and where it went. Sibling of
 * `BuildPlacementLayer`, mounted inside the map `<Canvas>` by `Scene.tsx`.
 */
import { useMemo } from 'react'
import type { CSSProperties } from 'react'
import * as THREE from 'three'
import { Html } from '@react-three/drei'
import {
  SETUP_FIRST_PLANET_TARGET_ID,
  setupGhostTargetId,
  useSetupPlacementStore,
  type PlacementGhost,
  type ProvisionalPlanet,
  type ZAxisEndpoint,
} from '../../state/setupPlacementStore'
import { PLANET_MANIFEST_BY_ID } from '../../engine/fixtures/planetManifest'
import type { Direction } from '../../engine/types'
import { DIRECTION_AXIS, PLANET_DISC_RADIUS, gridToWorld } from '../constants'
import { DROP_HIGHLIGHT_COLOR, SNAP_ANCHOR_COLOR, TOKEN_Y } from '../sceneConstants'
import { useRegisterDropTarget } from '../dnd/registry'
import type { DragPayload, DropTarget } from '../dnd/types'
import {
  submitSetupFirstPlanet,
  submitSetupPlanetGhost,
  resolveSetupZAxisDrop,
} from '../../live/liveGestures'
// The z-axis endpoint highlight + half-placed marker.
import { zAxisSnapId } from '../../live/projection/galaxyLayout'
import { Z_AXIS_COLORS } from '../../live/projection/zAxisColors'
import { useGameStore } from '../../state/gameStore'
import { planetLocalToWorld } from './areas'
import { SetupCarriedPiece } from './SetupCarriedPiece'
import { ZAxisMarkers } from './tokens/ZAxisMarkers'
import { groupPlacementCandidates } from '../../live/setupPlacementCycle'
import {
  stubFacesPlanet,
  ZAXIS_HALF_PLACED_OPACITY,
  zAxisMarkerPlacement,
} from './tokens/zAxisMarkerGeometry'

/** Slightly below `TOKEN_Y` so a ghost never z-fights a real planet's top face. */
const GHOST_Y = TOKEN_Y - 0.04
/** How far a connector tick reaches past the disc edge, as a fraction of the disc radius. */
const TICK_LENGTH = 0.5

/**
 * The "scroll to rotate" hint's style — same DOM-pill look `UnitModel.tsx`'s hover-name tooltip
 * already uses, so a new gesture doesn't also introduce a new visual language for a floating
 * label.
 */
const HINT_STYLE: CSSProperties = {
  pointerEvents: 'none',
  whiteSpace: 'nowrap',
  padding: '2px 8px',
  borderRadius: 4,
  background: 'var(--plate)',
  color: 'var(--text)',
  fontSize: 13,
  fontFamily: 'var(--font-text)',
  userSelect: 'none',
}

/** The PRINTED connector directions of the tile being dragged; `[]` for an unknown ui id (the
 *  ghost still renders as a bare ring rather than guessing a connector set). */
function printedDirections(uiPlanetId: string): Direction[] {
  return [...(PLANET_MANIFEST_BY_ID.get(uiPlanetId)?.directions ?? [])]
}

/** One connector tick, drawn in the PLANET-LOCAL frame — the parent `<group>` carries the
 *  candidate's `rotationY`, exactly as `<Planet>` carries a placed planet's. */
function ConnectorTick({
  direction,
  color,
  opacity,
}: {
  direction: Direction
  color: string
  opacity: number
}) {
  const axis = DIRECTION_AXIS[direction]
  const mid = PLANET_DISC_RADIUS * (1 + TICK_LENGTH / 2)
  return (
    <mesh
      position={[axis.x * mid, 0, axis.z * mid]}
      rotation={[-Math.PI / 2, 0, axis.x !== 0 ? Math.PI / 2 : 0]}
    >
      <planeGeometry args={[PLANET_DISC_RADIUS * 0.12, PLANET_DISC_RADIUS * TICK_LENGTH]} />
      <meshBasicMaterial color={color} transparent opacity={opacity} side={THREE.DoubleSide} />
    </mesh>
  )
}

/** One candidate destination: the ring + orientation ticks, plus its registered drop target. */
function SetupGhost({
  ghost,
  uiPlanetId,
  directions,
  hovered,
  hasSiblings,
}: {
  ghost: PlacementGhost
  uiPlanetId: string
  directions: Direction[]
  hovered: boolean
  /**
   * True when another candidate shares this ghost's grid cell — i.e. there is something for the
   * wheel to cycle to here. Drives the "scroll to rotate" hint below; see this file's
   * `SetupPlacementLayer` for where it's computed.
   */
  hasSiblings: boolean
}) {
  const world = gridToWorld(ghost.grid.x, ghost.grid.z)

  const target = useMemo<DropTarget>(
    () => ({
      id: setupGhostTargetId(ghost.key),
      kind: 'slot',
      worldAnchor: new THREE.Vector3(world.x, GHOST_Y, world.z),
      // Only the planet THIS drag is carrying: a ghost derived for one hand planet must never
      // accept another (nor the base token, nor a z-axis end).
      accepts: (p: DragPayload) => p.kind === 'setupPlanet' && p.id === uiPlanetId,
      // Submits whatever is CURRENTLY SELECTED (`store.hoveredIndex`), not always this literal
      // ghost. Several candidates can share this exact `worldAnchor` (same grid cell, different
      // printed side) — the nearest-target search then always resolves the release to the SAME
      // one of those tied targets, regardless of which sibling the wheel selected.
      onDrop: () => {
        const store = useSetupPlacementStore.getState()
        const selected =
          store.hoveredIndex !== null ? store.candidates[store.hoveredIndex] : undefined
        submitSetupPlanetGhost(selected?.key ?? ghost.key)
      },
    }),
    [ghost.key, uiPlanetId, world.x, world.z],
  )
  useRegisterDropTarget(target)

  const color = hovered ? DROP_HIGHLIGHT_COLOR : SNAP_ANCHOR_COLOR
  const opacity = hovered ? 0.85 : 0.4

  return (
    <>
      <group position={[world.x, GHOST_Y, world.z]} rotation={[0, ghost.rotationY, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[PLANET_DISC_RADIUS * 0.9, PLANET_DISC_RADIUS, 48]} />
          <meshBasicMaterial color={color} transparent opacity={opacity} side={THREE.DoubleSide} />
        </mesh>
        {hovered && (
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[PLANET_DISC_RADIUS * 0.9, 48]} />
            <meshBasicMaterial color={DROP_HIGHLIGHT_COLOR} transparent opacity={0.16} />
          </mesh>
        )}
        {directions.map((d) => (
          <ConnectorTick key={d} direction={d} color={color} opacity={opacity} />
        ))}
      </group>
      {/*
       * Discoverability: the ONLY hint this feature gets, deliberately subtle and skipping any
       * new HUD surface (per the task's own steer) — it appears only once a player has already
       * found a spot with more than one printed side to offer AND is hovering it, exactly when
       * the hint is actionable.
       */}
      {hovered && hasSiblings && (
        <Html
          center
          position={[world.x, GHOST_Y + 0.3, world.z + PLANET_DISC_RADIUS * 1.6]}
          style={HINT_STYLE}
        >
          scroll to rotate
        </Html>
      )}
    </>
  )
}

/**
 * The board-wide first-planet target. Registered with no geometry of its own beyond a
 * world-origin anchor: `live/liveGestures.releaseSetupPlacementDrag` reaches it BY ID on a
 * proximity miss, so a release anywhere on the board submits the one `attachment: null`
 * candidate and the ENGINE centres the planet.
 */
function FirstPlanetTarget({ uiPlanetId }: { uiPlanetId: string }) {
  const target = useMemo<DropTarget>(
    () => ({
      id: SETUP_FIRST_PLANET_TARGET_ID,
      kind: 'slot',
      worldAnchor: new THREE.Vector3(0, GHOST_Y, 0),
      accepts: (p: DragPayload) => p.kind === 'setupPlanet' && p.id === uiPlanetId,
      onDrop: () => submitSetupFirstPlanet(),
    }),
    [uiPlanetId],
  )
  useRegisterDropTarget(target)
  return null
}

// ── Z-axis route placement ──
// Two things render off `setupPlacementStore.zAxisEndpoints`/`zAxisMajorEnd`, both ADDITIVE to
// the planet-ghost machinery above.

/**
 * A fixed placeholder color for the half-placed preview. The REAL color a route gets is assigned
 * post-placement by `zAxisColors.assignZAxisRouteColors`, keyed on the route's own `RouteId` —
 * which does not exist yet (nothing has been submitted).
 */
const ZAXIS_PREVIEW_COLOR = Z_AXIS_COLORS[0]

/**
 * The world position of an ALREADY-PLACED planet's stub, in its PRINTED `direction` — the same
 * geometry `ZAxisMarkers.tsx`'s own token computes, re-derived here because THIS layer renders
 * outside any `<Planet>` group.
 */
function zAxisStubWorld(
  planets: ReturnType<typeof useGameStore.getState>['planets'],
  uiPlanetId: string,
  direction: Direction,
): { x: number; z: number; rotationY: number } | undefined {
  const planet = planets.find((p) => p.id === uiPlanetId)
  if (!planet) return undefined
  const world = gridToWorld(planet.pos.x, planet.pos.z)
  const rotationY = planet.rotationY ?? 0
  const axis = DIRECTION_AXIS[direction]
  // The same spot the placed marker will land on, neighbour clearance included (#34).
  const { reach } = zAxisMarkerPlacement(stubFacesPlanet(planets, uiPlanetId, direction))
  const local = { x: axis.x * reach, z: axis.z * reach }
  return { ...planetLocalToWorld(local, world, rotationY), rotationY }
}

/**
 * One highlighted endpoint: a small ring at its stub (brightened when hovered) + its registered
 * drop target, addressed by the EXISTING `zAxisSnapId(uiPlanetId, direction)` id — no new
 * drop-target kind, per doc 04 §3. `onDrop` is {@link resolveSetupZAxisDrop}, closed over THIS
 * endpoint, exactly as `SetupGhost`'s `onDrop` is closed over one ghost's key.
 */
function ZAxisEndpointTarget({ endpoint, hovered }: { endpoint: ZAxisEndpoint; hovered: boolean }) {
  const planets = useGameStore((s) => s.planets)
  const stub = zAxisStubWorld(planets, endpoint.uiPlanetId, endpoint.direction)

  const id = zAxisSnapId(endpoint.uiPlanetId, endpoint.direction)
  const target = useMemo<DropTarget>(
    () => ({
      id,
      kind: 'slot',
      worldAnchor: new THREE.Vector3(stub?.x ?? 0, GHOST_Y, stub?.z ?? 0),
      // `stub === undefined` only when this endpoint's planet has no `PlanetState` yet — refuse
      // the drop rather than register a live target sitting at a guessed world origin.
      accepts: (p: DragPayload) => stub !== undefined && p.kind === 'setupZAxis',
      onDrop: () => resolveSetupZAxisDrop(endpoint),
    }),
    [id, stub, endpoint],
  )
  useRegisterDropTarget(target)

  if (!stub) return null // no `PlanetState` for this endpoint yet — nothing to draw or register at
  const color = hovered ? DROP_HIGHLIGHT_COLOR : SNAP_ANCHOR_COLOR
  const opacity = hovered ? 0.85 : 0.4
  return (
    <group position={[stub.x, GHOST_Y, stub.z]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[PLANET_DISC_RADIUS * 0.22, PLANET_DISC_RADIUS * 0.32, 32]} />
        <meshBasicMaterial color={color} transparent opacity={opacity} side={THREE.DoubleSide} />
      </mesh>
      {hovered && (
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[PLANET_DISC_RADIUS * 0.22, 32]} />
          <meshBasicMaterial color={DROP_HIGHLIGHT_COLOR} transparent opacity={0.16} />
        </mesh>
      )}
    </group>
  )
}

/**
 * The chosen major end: the REAL z-axis marker art, reduced opacity, positioned exactly as a
 * genuine placed marker would be — a child-equivalent `<group>` at the planet's own world
 * position + `rotationY`, so `ZAxisMarkers`' own planet-LOCAL stub math lands it on the right
 * stub without this layer duplicating that arithmetic a second time. No line/arc to anywhere.
 */
function ZAxisHalfPlacedMarker({ endpoint }: { endpoint: ZAxisEndpoint }) {
  const planets = useGameStore((s) => s.planets)
  const planet = planets.find((p) => p.id === endpoint.uiPlanetId)
  if (!planet) return null // shouldn't happen — the major end names an already-placed planet
  const world = gridToWorld(planet.pos.x, planet.pos.z)
  const rotationY = planet.rotationY ?? 0
  return (
    <group position={[world.x, 0, world.z]} rotation={[0, rotationY, 0]}>
      <ZAxisMarkers
        markers={[
          {
            direction: endpoint.direction,
            colorName: ZAXIS_PREVIEW_COLOR,
            end: 'major',
            facesPlanet: stubFacesPlanet(planets, endpoint.uiPlanetId, endpoint.direction),
          },
        ]}
        opacity={ZAXIS_HALF_PLACED_OPACITY}
      />
    </group>
  )
}

/** The chosen ghost, held solid while its own submit is in flight. */
function ProvisionalPlanetMarker({ provisional }: { provisional: ProvisionalPlanet }) {
  const world = gridToWorld(provisional.grid.x, provisional.grid.z)
  const directions = printedDirections(provisional.uiPlanetId)
  return (
    <group position={[world.x, GHOST_Y, world.z]} rotation={[0, provisional.rotationY, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[PLANET_DISC_RADIUS, 48]} />
        <meshBasicMaterial color={DROP_HIGHLIGHT_COLOR} transparent opacity={0.45} />
      </mesh>
      {directions.map((d) => (
        <ConnectorTick key={d} direction={d} color={DROP_HIGHLIGHT_COLOR} opacity={0.8} />
      ))}
    </group>
  )
}

export function SetupPlacementLayer() {
  // Discrete state only (mount/unmount + a hover index that changes a handful of times per drag).
  const dragging = useSetupPlacementStore((s) => s.dragging)
  const candidates = useSetupPlacementStore((s) => s.candidates)
  const hoveredIndex = useSetupPlacementStore((s) => s.hoveredIndex)
  const boardWideDrop = useSetupPlacementStore((s) => s.boardWideDrop)
  const provisional = useSetupPlacementStore((s) => s.provisional)
  const zAxisEndpoints = useSetupPlacementStore((s) => s.zAxisEndpoints)
  const zAxisMajorEnd = useSetupPlacementStore((s) => s.zAxisMajorEnd)

  const planetDrag = dragging?.kind === 'setupPlanet' ? dragging : null
  const uiPlanetId = planetDrag?.id ?? ''
  const directions = useMemo(() => (uiPlanetId ? printedDirections(uiPlanetId) : []), [uiPlanetId])
  const zAxisDragging = dragging?.kind === 'setupZAxis'

  // Which ghost indices have a sibling at the SAME grid cell — i.e. something the wheel could
  // cycle to.
  const multiCandidateGhosts = useMemo(() => {
    const withSiblings = new Set<number>()
    for (const group of groupPlacementCandidates(candidates)) {
      if (group.indices.length > 1) for (const idx of group.indices) withSiblings.add(idx)
    }
    return withSiblings
  }, [candidates])

  return (
    <group>
      {/*
       * Mounted unconditionally: it reads the drag stores itself and renders nothing when no
       * drag is running, so this layer's own planet-drag branch below stays about DESTINATIONS
       * only.
       */}
      <SetupCarriedPiece />
      {planetDrag && (
        <>
          {boardWideDrop && <FirstPlanetTarget uiPlanetId={uiPlanetId} />}
          {candidates.map((ghost, i) => (
            <SetupGhost
              key={ghost.key}
              ghost={ghost}
              uiPlanetId={uiPlanetId}
              directions={directions}
              hovered={i === hoveredIndex}
              hasSiblings={multiCandidateGhosts.has(i)}
            />
          ))}
        </>
      )}
      {provisional && <ProvisionalPlanetMarker provisional={provisional} />}
      {/* [Doc 04 §3] Endpoint highlights — only while a z-axis drag is actually running (major OR
          minor set, depending on `zAxisMajorEnd`; `beginSetupZAxisDrag` decided which). */}
      {zAxisDragging &&
        zAxisEndpoints.map((e, i) => (
          <ZAxisEndpointTarget
            key={zAxisSnapId(e.uiPlanetId, e.direction)}
            endpoint={e}
            hovered={i === hoveredIndex}
          />
        ))}
      {/* [Doc 04 §4] The half-placed major end — persists across BOTH drags of the gesture (the
          store never clears it on `endDrag`), so it renders independent of `zAxisDragging`. */}
      {zAxisMajorEnd && <ZAxisHalfPlacedMarker endpoint={zAxisMajorEnd} />}
    </group>
  )
}
