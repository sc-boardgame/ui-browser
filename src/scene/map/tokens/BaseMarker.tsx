/**
 * Placeholder base-marker (doc 04 §6.4): a small player-tinted box near the disc's
 * bottom edge indicating base/build presence. Primitive mesh only.
 */
import { TOKEN_Y, BASE_MARKER_SIZE } from '../../sceneConstants'
import { BASE_MARKER_Z } from './layout'

export function BaseMarker({ color }: { color: string }) {
  return (
    <mesh position={[0, TOKEN_Y, BASE_MARKER_Z]}>
      <boxGeometry args={[BASE_MARKER_SIZE, 0.14, BASE_MARKER_SIZE]} />
      <meshStandardMaterial color={color} roughness={0.5} metalness={0.1} />
    </mesh>
  )
}
