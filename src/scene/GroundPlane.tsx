/**
 * Invisible y=0 plane. It is the raycast target for pan (grab-the-board) and the pointer-down
 * surface that STARTS a pan.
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
