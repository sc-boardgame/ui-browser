/**
 * Placeholder order-slot row (doc 04 §6.4): 0–3 small hex discs at the planet's top edge,
 * tinted by owner. Static for the prototype (not draggable). Primitive meshes only.
 */
import type { OrderSlot } from '../../../engine/types'
import { TOKEN_Y, ORDER_SLOT_RADIUS, ORDER_SLOT_EMPTY_COLOR } from '../../sceneConstants'
import { rowOffsets, ORDER_ROW_Z } from './layout'

export function OrderSlots({
  slots,
  colorOf,
}: {
  slots: OrderSlot[]
  colorOf: (ownerId: string) => string
}) {
  const offs = rowOffsets(slots.length, ORDER_SLOT_RADIUS * 2.4)
  return (
    <group>
      {slots.map((slot, i) => (
        <mesh key={slot.id} position={[offs[i], TOKEN_Y, ORDER_ROW_Z]}>
          {/* hexagon = 6-segment cylinder, axis up so the flat hex face reads from above */}
          <cylinderGeometry args={[ORDER_SLOT_RADIUS, ORDER_SLOT_RADIUS, 0.06, 6]} />
          <meshStandardMaterial
            color={slot.ownerId ? colorOf(slot.ownerId) : ORDER_SLOT_EMPTY_COLOR}
            roughness={0.6}
          />
        </mesh>
      ))}
    </group>
  )
}
