/**
 * The parking space's 3D content: ONE `<Canvas>` rendering every placed item as its real model at
 * the exact FREE-DROP position it was released at (no snapping). Each item's normalized (0..1)
 * parking coordinate is mapped to a world position — X across the area, the screen-vertical axis
 * onto world Z depth (top = far, bottom = near) so drops read as laid out on a receding ground.
 *
 * This is the one place the prototype needs a single positioned canvas (vs. the per-tile mini
 * canvases): free placement means arbitrary positions in one shared scene. Clicking a placed model
 * removes it (exercises `removeItem`); bulk clearing is the modal's Clear button. No server calls.
 *
 * Iteration 4 (doc .../iteration4/03 §6): an optional `onHoverItem` reports which item (by id) the
 * pointer is currently over a `null` on leave — `ParkingSpaceModal` uses it to show a per-item
 * cost chip ("this piece costs 2 Minerals, 1 Gas") next to the Requested/Available areas, so the
 * whole-cart Requested total and a single item's price are both legible at once (doc 03 §6's
 * "Requested is the cart total; a placement pays what is staged now").
 */
import { Canvas } from '@react-three/fiber'
import type { Race } from '../../engine/types'
import { BuildLights, ModelView } from './buildModels'
import { useBuildStore } from './buildStore'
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

export function ParkingCanvas({
  items,
  race,
  color,
  onHoverItem,
}: {
  items: PlacedItem[]
  race: Race
  color: string
  /** Iteration 4, doc 03 §6 — fired with the hovered item's id, or `null` on leave. Optional: the
   *  DEFAULT prototype behavior (no per-item cost chip) is unaffected when omitted. */
  onHoverItem?: (id: string | null) => void
}) {
  const removeItem = useBuildStore((s) => s.removeItem)

  return (
    <Canvas
      dpr={[1, 2]}
      camera={{ position: [0, 2.1, 3.0], fov: 42, near: 0.01, far: 100 }}
      onCreated={({ camera }) => camera.lookAt(0, 0.12, 0)}
    >
      <BuildLights />
      {items.map((item) => (
        <group
          key={item.id}
          onClick={(e) => {
            e.stopPropagation()
            removeItem(item.id)
          }}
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
            position={toWorld(item)}
          />
        </group>
      ))}
    </Canvas>
  )
}
