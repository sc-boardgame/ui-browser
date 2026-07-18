/**
 * Order-marker stack (02 §4): N order markers pile up at ONE exact planet-local point over
 * the painted lower-left hexagon graphic. Unlike area/route anchors there is no radial
 * spread — every marker shares the same (x, z) and differs only in stack height (+Y), so
 * they read as a physical pile. Owner-tinted. Primitive hex meshes only.
 */
import type { OrderSlot } from '../../../engine/types'
import { PLANET_DISC_RADIUS } from '../../constants'
import {
  TOKEN_Y,
  ORDER_SLOT_RADIUS,
  ORDER_HEX_LOCAL,
  ORDER_MARKER_STACK_DY,
} from '../../sceneConstants'
import { artToLocal } from '../areas'
import { orderStackY } from './layout'

export function OrderMarkerStack({
  slots,
  colorOf,
}: {
  slots: OrderSlot[]
  colorOf: (ownerId: string) => string
}) {
  // Exact snappoint over the painted hexagon (art space -> planet-local, §1.1 transform).
  const p = artToLocal(ORDER_HEX_LOCAL.u, ORDER_HEX_LOCAL.v, PLANET_DISC_RADIUS)
  return (
    <group position={[p.x, 0, p.z]}>
      {slots.map((slot, i) => (
        <mesh key={slot.id} position={[0, orderStackY(i, TOKEN_Y, ORDER_MARKER_STACK_DY), 0]}>
          {/* hexagon = 6-segment cylinder, axis up so the flat hex face reads from above */}
          <cylinderGeometry args={[ORDER_SLOT_RADIUS, ORDER_SLOT_RADIUS, 0.05, 6]} />
          <meshStandardMaterial color={colorOf(slot.ownerId)} roughness={0.6} />
        </mesh>
      ))}
    </group>
  )
}
