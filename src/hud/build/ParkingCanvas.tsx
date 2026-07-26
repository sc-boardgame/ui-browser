/**
 * The parking space's 3D content: ONE `<Canvas>` rendering every placed item as its real model at
 * the exact FREE-DROP position it was released at (no snapping). Each item's normalized (0..1)
 * parking coordinate is mapped to a world position — X across the area, the screen-vertical axis
 * onto world Z depth (top = far, bottom = near) so drops read as laid out on a receding ground.
 *
 * This is the one place the prototype needs a single positioned canvas (vs. the per-tile mini
 * canvases): free placement means arbitrary positions in one shared scene.
 *
 * Iteration 4 (doc .../iteration4/03 §6): an optional `onHoverItem` reports which item (by id) the
 * pointer is currently over a `null` on leave — `ParkingSpaceModal` uses it to show a per-item
 * cost chip ("this piece costs 2 Minerals, 1 Gas") next to the Requested/Available areas, so the
 * whole-cart Requested total and a single item's price are both legible at once (doc 03 §6's
 * "Requested is the cart total; a placement pays what is staged now").
 *
 * Iteration 4 (doc .../iteration4/04 §3): a press on a placed model is no longer a plain click.
 * It is now a click-vs-drag pair (`placementDrag.ts`'s `isClickNotDrag`):
 *  - a release within the threshold is still the prototype's CLICK → `removeItem` (unchanged, and
 *    the only behaviour in mock mode);
 *  - moving past it starts the parking→map placement drag, which ends in a real `BuildUnit`.
 * The item being dragged hides here for the duration, exactly as `UnitGroupTokens` hides the unit
 * group being dragged on the map.
 *
 * `startDrag` arrives as a PROP rather than via `useBuildDrag()` inside this canvas: these models
 * live in a separate R3F reconciler, so the context is read once in `ParkingSpaceModal` (plain
 * DOM, unambiguously under `<BuildDragProvider>`) and threaded down — the same shape `onHoverItem`
 * already uses. Only `kind: 'unit'` items are map-draggable (doc 04 §8: `worker`/`transport` are
 * different commands with no planet-area target; dragging either to the map is a deliberate no-op
 * snap-back this iteration, NOT a bug).
 */
import { Canvas } from '@react-three/fiber'
import type { Race } from '../../engine/types'
import { useBuildableNow, useIsLiveMode } from '../../live/liveReact'
import { usePlacementStore } from '../../state/placementStore'
import type { LeaderSlug } from '../../state/factions'
import { BuildLights, ModelView } from './buildModels'
import type { BuildDragApi } from './buildDragApi'
import { useBuildStore } from './buildStore'
import { useParkingItemPress } from './placementDrag'
import type { PlacedItem } from './buildComposition'

/** World extent the normalized (0..1) parking area maps onto (world units — models are ~0.4 tall,
 *  see `UNIT_MODEL_HEIGHT`). Width across X, depth across Z. */
const PARKING_WORLD_WIDTH = 3.0
const PARKING_WORLD_DEPTH = 1.6

/** Normalized (x, y) in [0,1] -> world [x, 0, z]: centered on the area, y (screen-vertical) mapped
 *  to Z depth so the bottom of the drop area sits nearer the camera. */
function toWorld(item: PlacedItem): [number, number, number] {
  const worldX = (item.x - 0.5) * PARKING_WORLD_WIDTH
  const worldZ = (item.y - 0.5) * PARKING_WORLD_DEPTH
  return [worldX, 0, worldZ]
}

/** One parked model. Its own component so the per-item legality hook (`useBuildableNow`) is a
 *  legal hook call rather than one inside a `.map`. */
function ParkedItem({
  item,
  race,
  color,
  leaderSlug,
  label,
  startDrag,
  onHoverItem,
}: {
  item: PlacedItem
  race: Race
  color: string
  leaderSlug: LeaderSlug
  label: string
  startDrag: BuildDragApi['startDrag']
  onHoverItem?: (id: string | null) => void
}) {
  const removeItem = useBuildStore((s) => s.removeItem)
  const draggedId = usePlacementStore((s) => s.drag?.placedItemId ?? null)
  const live = useIsLiveMode()
  // Presence check only — no client-side rulebook. Same gate `BuildableUnits` uses for its tiles
  // (doc 04 §7): a parked unit is map-draggable only while the server offers a `BuildUnit` for it
  // SOMEWHERE; per-area legality stays with `AreaMarkers`' `accepts` highlighting.
  const buildableNow = useBuildableNow(item.unitDefId ?? '')
  const draggable = live && item.kind === 'unit' && buildableNow

  const onPointerDown = useParkingItemPress({
    item,
    draggable,
    label,
    color,
    startDrag,
    onClick: removeItem,
  })

  if (draggedId === item.id) return null // in flight → shown on the map by BuildPlacementLayer

  return (
    <group
      onPointerDown={onPointerDown}
      onPointerOver={(e) => {
        e.stopPropagation()
        onHoverItem?.(item.id)
      }}
      onPointerOut={(e) => {
        e.stopPropagation()
        onHoverItem?.(null)
      }}
    >
      <ModelView
        kind={item.kind}
        unitDefId={item.unitDefId}
        race={race}
        color={color}
        leaderSlug={leaderSlug}
        position={toWorld(item)}
      />
    </group>
  )
}

export function ParkingCanvas({
  items,
  race,
  color,
  leaderSlug,
  startDrag,
  onHoverItem,
}: {
  items: PlacedItem[]
  race: Race
  color: string
  leaderSlug: LeaderSlug
  /** The build overlay's shared drag controller, read from context by `ParkingSpaceModal` — see
   *  this file's header for why it is a prop and not a `useBuildDrag()` call in here. */
  startDrag: BuildDragApi['startDrag']
  /** Iteration 4, doc 03 §6 — fired with the hovered item's id, or `null` on leave. Optional: the
   *  DEFAULT prototype behavior (no per-item cost chip) is unaffected when omitted. */
  onHoverItem?: (id: string | null) => void
}) {
  return (
    <Canvas
      dpr={[1, 2]}
      camera={{ position: [0, 2.1, 3.0], fov: 42, near: 0.01, far: 100 }}
      onCreated={({ camera }) => camera.lookAt(0, 0.12, 0)}
    >
      <BuildLights />
      {items.map((item) => (
        <ParkedItem
          key={item.id}
          item={item}
          race={race}
          color={color}
          leaderSlug={leaderSlug}
          label={item.unitDefId ?? item.kind}
          startDrag={startDrag}
          onHoverItem={onHoverItem}
        />
      ))}
    </Canvas>
  )
}
