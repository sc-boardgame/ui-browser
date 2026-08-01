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
import type { CSSProperties } from 'react'
import * as THREE from 'three'
import type { Group } from 'three'
import { useFrame } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import {
  SETUP_FIRST_PLANET_TARGET_ID,
  getSetupPlacementGround,
  setupGhostTargetId,
  useSetupPlacementStore,
  type PlacementGhost,
  type ProvisionalPlanet,
  type ZAxisEndpoint,
} from '../../state/setupPlacementStore'
import { PLANET_MANIFEST_BY_ID } from '../../engine/fixtures/planetManifest'
import type { Direction } from '../../engine/types'
import { DIRECTION_AXIS, PLANET_DISC_RADIUS, STUB_REACH, gridToWorld } from '../constants'
import { DROP_HIGHLIGHT_COLOR, SNAP_ANCHOR_COLOR, TOKEN_Y, Z_AXIS_MARKER_OUTWARD_OFFSET } from '../sceneConstants'
import { useRegisterDropTarget } from '../dnd/registry'
import type { DragPayload, DropTarget } from '../dnd/types'
import { submitSetupFirstPlanet, submitSetupPlanetGhost, resolveSetupZAxisDrop } from '../../live/liveGestures'
// [Iteration 7, Stream B, doc 04 §3/§4 — milestone B.7] The z-axis endpoint highlight + half-placed
// marker. Own import lines (this file is not one of the two files Stream C edits concurrently —
// `commandBridge.ts`/`liveGestures.ts` — so this is an ordinary additive change, not an
// append-only section), added alongside the doc-03 planet-ghost machinery above without touching
// any of it.
import { zAxisSnapId } from '../../live/projection/galaxyLayout'
import { Z_AXIS_COLORS } from '../../live/projection/zAxisColors'
import { useGameStore } from '../../state/gameStore'
import { planetLocalToWorld } from './areas'
import { ZAxisMarkers } from './tokens/ZAxisMarkers'
// [Iteration 7 follow-up, mousewheel-rotate] Own import line — the pure grouping this layer uses
// to know whether the hovered ghost has a sibling worth hinting at (`hasSiblings` below).
import { groupPlacementCandidates } from '../../live/setupPlacementCycle'
import { ZAXIS_HALF_PLACED_OPACITY } from './tokens/zAxisMarkerGeometry'

/** Slightly below `TOKEN_Y` so a ghost never z-fights a real planet's top face. */
const GHOST_Y = TOKEN_Y - 0.04
/** How far a connector tick reaches past the disc edge, as a fraction of the disc radius. */
const TICK_LENGTH = 0.5

/** [Iteration 7 follow-up, mousewheel-rotate] The "scroll to rotate" hint's style — same DOM-pill
 *  look `UnitModel.tsx`'s hover-name tooltip already uses, so a new gesture doesn't also introduce
 *  a new visual language for a floating label. */
const HINT_STYLE: CSSProperties = {
  pointerEvents: 'none',
  whiteSpace: 'nowrap',
  padding: '2px 8px',
  borderRadius: 4,
  background: 'rgba(10, 13, 19, 0.85)',
  color: '#e8ecf2',
  fontSize: 11,
  fontFamily: 'inherit',
  userSelect: 'none',
}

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
  hasSiblings,
}: {
  ghost: PlacementGhost
  uiPlanetId: string
  directions: Direction[]
  hovered: boolean
  /** [Iteration 7 follow-up, mousewheel-rotate] True when another candidate shares this ghost's
   *  grid cell — i.e. there is something for the wheel to cycle to here. Drives the "scroll to
   *  rotate" hint below; see this file's `SetupPlacementLayer` for where it's computed. */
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
      // [Iteration 7 follow-up, mousewheel-rotate] Submits whatever is CURRENTLY SELECTED
      // (`store.hoveredIndex`), not always this literal ghost. Several candidates can share this
      // exact `worldAnchor` (same grid cell, different printed side) — the nearest-target search
      // then always resolves the release to the SAME one of those tied targets, regardless of
      // which sibling the wheel selected (see `trackSetupPlacementPointer`'s doc comment for why).
      // Reading the store's current selection here, rather than trusting "I am the one that was
      // hit", is what makes a wheel-selected sibling actually reach the drop. Falls back to this
      // ghost's own key when there is no live selection (e.g. a drop with no prior pointermove) —
      // identical to this line's pre-rotate-feature behaviour.
      onDrop: () => {
        const store = useSetupPlacementStore.getState()
        const selected = store.hoveredIndex !== null ? store.candidates[store.hoveredIndex] : undefined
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
      {/* [Iteration 7 follow-up, mousewheel-rotate] Discoverability: the ONLY hint this feature
          gets, deliberately subtle and skipping any new HUD surface (per the task's own steer) —
          it appears only once a player has already found a spot with more than one printed side to
          offer AND is hovering it, exactly when the hint is actionable. A SIBLING of the rotated
          group above, not a child of it — the hint text must stay upright and at a fixed offset
          regardless of `ghost.rotationY`, unlike the connector ticks it sits next to. */}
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

// ── Z-axis route placement (Iteration 7, Stream B, doc 04 §3/§4, milestone B.7) ────────────────
//
// Two things render off `setupPlacementStore.zAxisEndpoints`/`zAxisMajorEnd`, both ADDITIVE to the
// planet-ghost machinery above (nothing above this block is touched):
//  1. `ZAxisEndpointTarget` — one per CURRENT highlight endpoint (major, or minor once chosen),
//     a small ring + a registered drop target addressed by the EXISTING `zAxisSnapId` convention
//     (doc 04 §3: "no new drop-target kind is needed for the endpoints").
//  2. `ZAxisHalfPlacedMarker` — the chosen major end, rendered with the REAL z-axis marker art
//     (`ZAxisMarkers`, the same component `<Planet>` uses for an already-placed route) at reduced
//     opacity, per doc 04 §4: "so 'I have chosen this end' reads as the same object that will land
//     there." Deliberately NOT a line/arc to any hovered minor endpoint — doc 04 §4 forbids it
//     outright (the real route has no drawn connection; inventing one teaches the wrong model).
//     Persists across BOTH drags of the gesture (the store never clears `zAxisMajorEnd` on
//     `endDrag`), so it renders whenever it is set, independent of whether a drag is running.

/** A fixed placeholder color for the half-placed preview. The REAL color a route gets is assigned
 *  post-placement by `zAxisColors.assignZAxisRouteColors`, keyed on the route's own `RouteId` —
 *  which does not exist yet (nothing has been submitted). Picking one of the six real colors here
 *  would be a guess about an assignment the client cannot make; `Z_AXIS_COLORS[0]` is used
 *  unconditionally instead, same as every OTHER not-yet-real piece of state in this file (the
 *  ghost ring, the carried-planet disc) uses one fixed highlight color rather than a guessed one. */
const ZAXIS_PREVIEW_COLOR = Z_AXIS_COLORS[0]

/** The world position of an ALREADY-PLACED planet's stub, in its PRINTED `direction` — the same
 *  geometry `ZAxisMarkers.tsx`'s own token computes, re-derived here because THIS layer renders
 *  outside any `<Planet>` group (its store is deliberately layout/`gameStore`-agnostic —
 *  `setupPlacementStore.ts`'s header). `undefined` when the planet isn't in `gameStore` yet —
 *  shouldn't happen (every z-axis endpoint names an already-placed planet's stub), but never
 *  guessed if it somehow does. */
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
  const reach = STUB_REACH + Z_AXIS_MARKER_OUTWARD_OFFSET
  const local = { x: axis.x * reach, z: axis.z * reach }
  return { ...planetLocalToWorld(local, world, rotationY), rotationY }
}

/** One highlighted endpoint: a small ring at its stub (brightened when hovered) + its registered
 *  drop target, addressed by the EXISTING `zAxisSnapId(uiPlanetId, direction)` id — no new
 *  drop-target kind, per doc 04 §3. `onDrop` is {@link resolveSetupZAxisDrop}, closed over THIS
 *  endpoint, exactly as `SetupGhost`'s `onDrop` is closed over one ghost's key. */
function ZAxisEndpointTarget({ endpoint, hovered }: { endpoint: ZAxisEndpoint; hovered: boolean }) {
  const planets = useGameStore((s) => s.planets)
  const stub = zAxisStubWorld(planets, endpoint.uiPlanetId, endpoint.direction)

  const id = zAxisSnapId(endpoint.uiPlanetId, endpoint.direction)
  const target = useMemo<DropTarget>(
    () => ({
      id,
      kind: 'slot',
      worldAnchor: new THREE.Vector3(stub?.x ?? 0, GHOST_Y, stub?.z ?? 0),
      // `stub === undefined` only when this endpoint's planet has no `PlanetState` yet (shouldn't
      // happen — see this component's doc comment) — refuse the drop rather than register a live
      // target sitting at a guessed world origin.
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
 * The chosen major end (doc 04 §4): the REAL z-axis marker art, reduced opacity, positioned
 * exactly as a genuine placed marker would be — a child-equivalent `<group>` at the planet's own
 * world position + `rotationY`, so `ZAxisMarkers`' own planet-LOCAL stub math (unchanged, doc 04
 * §4's "reuse the marker art the map already ships") lands it on the right stub without this layer
 * duplicating that arithmetic a second time. No line/arc to anywhere — see this section's header.
 *
 * [Iteration 7 defect fix — the actual root cause of "the first end doesn't show up"] The state
 * transition (`zAxisMajorEnd` getting set on the first drop) and this component's own gate
 * (`zAxisMajorEnd && <ZAxisHalfPlacedMarker>`, both unconditional on `zAxisDragging`) were already
 * correct — `liveGestures.test.ts` already proved the state side. The marker was rendering, but
 * with EVERY fragment discarded: `ZAxisMarkers.tsx`'s material combines `transparent` with a hard
 * `alphaTest` cutoff tuned only against a real marker's opacity of 1, and three.js multiplies
 * `opacity` into a fragment's alpha BEFORE that cutoff runs — so this component's reduced opacity
 * (below the old threshold) made the WHOLE marker invisible, not merely faint, until the real,
 * full-opacity marker rendered once the second end was submitted. Fixed at the alphaTest constant
 * (`zAxisMarkerGeometry.ts`'s `ZAXIS_MARKER_ALPHA_TEST`), not here — this component's opacity was
 * never the bug. Not a drop-target id collision (that theory doesn't hold: `RouteMarkers.tsx`'s
 * z-axis snaps only ever exist for an ALREADY-PLACED wire route, never for a stub still mid-Setup
 * drag, so there is nothing registered under this id yet to collide with).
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
        markers={[{ direction: endpoint.direction, colorName: ZAXIS_PREVIEW_COLOR }]}
        opacity={ZAXIS_HALF_PLACED_OPACITY}
      />
    </group>
  )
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
  const zAxisEndpoints = useSetupPlacementStore((s) => s.zAxisEndpoints)
  const zAxisMajorEnd = useSetupPlacementStore((s) => s.zAxisMajorEnd)

  const planetDrag = dragging?.kind === 'setupPlanet' ? dragging : null
  const uiPlanetId = planetDrag?.id ?? ''
  const directions = useMemo(() => (uiPlanetId ? printedDirections(uiPlanetId) : []), [uiPlanetId])
  const zAxisDragging = dragging?.kind === 'setupZAxis'

  // [Iteration 7 follow-up, mousewheel-rotate] Which ghost indices have a sibling at the SAME grid
  // cell — i.e. something the wheel could cycle to. Derived once per `candidates` reference (set
  // once per drag by `beginDrag`, never reallocated mid-drag), not per render of an individual
  // ghost — `groupPlacementCandidates` is the same pure grouping `handleSetupPlacementWheel` steps
  // through, so this can never disagree with what the wheel actually does.
  const multiCandidateGhosts = useMemo(() => {
    const withSiblings = new Set<number>()
    for (const group of groupPlacementCandidates(candidates)) {
      if (group.indices.length > 1) for (const idx of group.indices) withSiblings.add(idx)
    }
    return withSiblings
  }, [candidates])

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
