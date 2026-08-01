/**
 * SetupPlacementLayer — where a dragged Setup planet may go, and where it went (Iteration 7,
 * Stream B, docs .../iteration7/03 §4/§5, milestone B.5). Sibling of `BuildPlacementLayer`,
 * mounted inside the map `<Canvas>` by `Scene.tsx`.
 *
 * Renders THREE things, all off `state/setupPlacementStore`:
 *  1. **One ghost per offered candidate** — the space the planet would occupy, at the orientation
 *     that candidate implies. Each also registers a `DropTarget` (`setup-ghost-<key>`), so the
 *     release reuses the scene's existing hit-testing wholesale instead of a second search.
 *  2. **The carried planet** — a faint disc tracking the pointer's ground position, so the drag
 *     has a presence on the board and not only in the DOM chip. Positioned every frame from
 *     `getSetupPlacementGround()`, a module ref; no `setState` in `useFrame` (hookup guide §1.8).
 *  3. **The provisional planet** — the chosen ghost, kept solid while its own `PlacePlanet` submit
 *     is in flight and removed the moment that submit RESOLVES (decision D6). Not optimistic: it
 *     never outlives its own command.
 *
 * ── Grid → world happens HERE, and only here ────────────────────────────────────────────────
 * `PlacementGhost.grid` is a coarse grid cell, exactly like `PlanetState.pos`. `gridToWorld` lives
 * in `scene/constants.ts` and neither `live/**` nor `state/**` may import `scene/**`, so this
 * layer performs the conversion — the same call `Planet.tsx` already makes for a placed planet, so
 * a ghost and the real planet that replaces it can never disagree about where a cell is.
 *
 * ── O4: the ghost's visual treatment ────────────────────────────────────────────────────────
 * Doc 06 §6.1's open item O4 calls "translucent disc + connector tick" a starting point, not a
 * spec. As built: a translucent ring at the planet's own disc radius (so the ghost reads as
 * "a planet goes here" at the same scale the art will), plus one radial tick per PRINTED connector
 * of the dragged tile, rotated by the candidate's own `quarterTurns`. The ticks are what make the
 * ORIENTATION visible — a plain disc would look identical for all four rotations of the same cell,
 * which is precisely the mistake risk R1 is about. The hovered ghost brightens and gains a filled
 * centre. Deliberately NOT the real `World*.obj`: loading a model per candidate (up to 352 of
 * them, doc 01 §3) on drag start would stall the gesture, and a wrong-looking solid tile reads as
 * a placed planet rather than a possibility.
 *
 * ── Doc 03 §8's camera-framing note, recorded ───────────────────────────────────────────────
 * Doc 03 §8 asks whether the default camera is too wide once one planet is on the board, and puts
 * auto-framing out of scope. Recorded here rather than acted on, because it is a REAL and
 * measurable concern for this gesture specifically: a ghost is `PLANET_DISC_RADIUS` (1.7 world
 * units) across and a grid step is `GRID_SPACING` (5.0), so on a board holding one or two planets
 * the whole legal placement set occupies a ~15-unit square in the middle of a camera framed for a
 * twelve-planet galaxy. Nothing here is wrong at that zoom — the drop radius is `SCENE_DROP_RADIUS`
 * in WORLD units, so the gesture's accuracy is unaffected by the framing — but the ghosts are
 * small, and the connector ticks (the only thing distinguishing two candidates in the same cell)
 * are smaller still. If live verification shows this makes the gesture awkward, the fix is
 * `uiStore.focusTarget` + `CameraRig` (the focus infrastructure `Planet.tsx`'s header notes is
 * already in place and currently unused), pointed at the centroid of `candidates` on drag start —
 * NOT a new camera path and not a change to any distance in this file.
 */
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { Group } from 'three'
import { useFrame } from '@react-three/fiber'
import {
  SETUP_FIRST_PLANET_TARGET_ID,
  getSetupPlacementGround,
  setupGhostTargetId,
  useSetupPlacementStore,
  type PlacementGhost,
  type ProvisionalPlanet,
} from '../../state/setupPlacementStore'
import { PLANET_MANIFEST_BY_ID } from '../../engine/fixtures/planetManifest'
import type { Direction } from '../../engine/types'
import { DIRECTION_AXIS, PLANET_DISC_RADIUS, gridToWorld } from '../constants'
import { DROP_HIGHLIGHT_COLOR, SNAP_ANCHOR_COLOR, TOKEN_Y } from '../sceneConstants'
import { useRegisterDropTarget } from '../dnd/registry'
import type { DragPayload, DropTarget } from '../dnd/types'
import { submitSetupFirstPlanet, submitSetupPlanetGhost } from '../../live/liveGestures'

/** Slightly below `TOKEN_Y` so a ghost never z-fights a real planet's top face. */
const GHOST_Y = TOKEN_Y - 0.04
/** How far a connector tick reaches past the disc edge, as a fraction of the disc radius. */
const TICK_LENGTH = 0.5

/** The PRINTED connector directions of the tile being dragged; `[]` for an unknown ui id (the
 *  ghost still renders as a bare ring rather than guessing a connector set). */
function printedDirections(uiPlanetId: string): Direction[] {
  return [...(PLANET_MANIFEST_BY_ID.get(uiPlanetId)?.directions ?? [])]
}

/** One connector tick, drawn in the PLANET-LOCAL frame — the parent `<group>` carries the
 *  candidate's `rotationY`, exactly as `<Planet>` carries a placed planet's. */
function ConnectorTick({ direction, color, opacity }: { direction: Direction; color: string; opacity: number }) {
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
}: {
  ghost: PlacementGhost
  uiPlanetId: string
  directions: Direction[]
  hovered: boolean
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
      // The ONE place this candidate's submit is written. Keyed by the ghost's stable key, not by
      // an index, so it cannot be desynchronised — see `submitSetupPlanetGhost`'s doc comment.
      onDrop: () => submitSetupPlanetGhost(ghost.key),
    }),
    [ghost.key, uiPlanetId, world.x, world.z],
  )
  useRegisterDropTarget(target)

  const color = hovered ? DROP_HIGHLIGHT_COLOR : SNAP_ANCHOR_COLOR
  const opacity = hovered ? 0.85 : 0.4

  return (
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
  )
}

/**
 * The board-wide first-planet target (doc 03 §4's empty-map case). Registered with no geometry of
 * its own beyond a world-origin anchor: `live/liveGestures.releaseSetupPlacementDrag` reaches it
 * BY ID on a proximity miss (see that function's doc comment for why the radius search cannot be
 * the finder), so a release anywhere on the board submits the one `attachment: null` candidate and
 * the ENGINE centres the planet. Renders nothing — there is no position to draw, because the
 * client does not choose one.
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

/** The chosen ghost, held solid while its own submit is in flight (doc 03 §5 / decision D6). */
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

/** The faint disc under the cursor while a planet is being carried. Position written every frame
 *  from the module ref — never from state (hookup guide §1.8), exactly as `BuildPlacementLayer`'s
 *  in-flight unit model is. */
function CarriedPlanet({ directions }: { directions: Direction[] }) {
  const ref = useRef<Group>(null)
  useFrame(() => {
    const g = ref.current
    if (!g) return
    const p = getSetupPlacementGround()
    // Hidden until the first ground sample lands (and whenever the pointer leaves the map), so it
    // never flashes at the world origin. Imperative — a `visible` state flag would be a per-move
    // setState.
    g.visible = p !== null
    if (p) g.position.set(p.x, GHOST_Y + 0.02, p.z)
  })
  return (
    <group ref={ref} visible={false}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[PLANET_DISC_RADIUS * 0.75, 32]} />
        <meshBasicMaterial color={DROP_HIGHLIGHT_COLOR} transparent opacity={0.2} />
      </mesh>
      {directions.map((d) => (
        <ConnectorTick key={d} direction={d} color={DROP_HIGHLIGHT_COLOR} opacity={0.3} />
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

  const planetDrag = dragging?.kind === 'setupPlanet' ? dragging : null
  const uiPlanetId = planetDrag?.id ?? ''
  const directions = useMemo(() => (uiPlanetId ? printedDirections(uiPlanetId) : []), [uiPlanetId])

  return (
    <group>
      {planetDrag && (
        <>
          <CarriedPlanet directions={directions} />
          {boardWideDrop && <FirstPlanetTarget uiPlanetId={uiPlanetId} />}
          {candidates.map((ghost, i) => (
            <SetupGhost
              key={ghost.key}
              ghost={ghost}
              uiPlanetId={uiPlanetId}
              directions={directions}
              hovered={i === hoveredIndex}
            />
          ))}
        </>
      )}
      {provisional && <ProvisionalPlanetMarker provisional={provisional} />}
    </group>
  )
}
