/**
 * Invisible y=0 plane. It is the raycast target for pan (grab-the-board) and the
 * pointer-down surface that STARTS a pan (a pointer-down that lands here — i.e. on empty
 * map, not on a token — is a pan; token-drag takes precedence and is handled on the token
 * mesh, doc 04 §4). Also the ground for drop raycasts.
 *
 * `visible={false}` would remove it from the raycast set, so instead we make it
 * transparent with opacity 0 but keep it raycastable. It is large enough to cover the
 * whole pannable area.
 */
import { usePanZoom } from './controls/usePanZoom'

const PLANE_SIZE = 400

export function GroundPlane() {
  const panHandlers = usePanZoom()
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} {...panHandlers}>
      <planeGeometry args={[PLANE_SIZE, PLANE_SIZE]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
  )
}
