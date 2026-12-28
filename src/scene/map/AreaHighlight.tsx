/**
 * A lit area: a bright ring around whatever stands on the area's middle, and a tinted disc inside
 * it. Both take the press, so the whole circle can be tapped.
 */
import type { ThreeEvent } from '@react-three/fiber'
import {
  AREA_HIGHLIGHT_COLOR,
  AREA_HIGHLIGHT_RADIUS,
  CLICK_TRAVEL_THRESHOLD_PX,
} from '../sceneConstants'

const RING_INNER = AREA_HIGHLIGHT_RADIUS * 0.82
const SEGMENTS = 48

type PointerHandler = (e: ThreeEvent<PointerEvent>) => void

export function AreaHighlight({
  position,
  fillOpacity = 0.3,
  onClick,
  ...handlers
}: {
  position: [number, number, number]
  fillOpacity?: number
  onPointerDown?: PointerHandler
  onClick?: PointerHandler
  onPointerOver?: PointerHandler
  onPointerOut?: PointerHandler
}) {
  // Moving the map also ends in a click on the circle it started from.
  const onTap = (e: ThreeEvent<PointerEvent>) => {
    if (e.delta > CLICK_TRAVEL_THRESHOLD_PX) return
    onClick?.(e)
  }
  return (
    <group
      position={position}
      rotation={[-Math.PI / 2, 0, 0]}
      onClick={onClick && onTap}
      {...handlers}
    >
      <mesh>
        <circleGeometry args={[RING_INNER, SEGMENTS]} />
        <meshBasicMaterial
          color={AREA_HIGHLIGHT_COLOR}
          transparent
          opacity={fillOpacity}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh>
        <ringGeometry args={[RING_INNER, AREA_HIGHLIGHT_RADIUS, SEGMENTS]} />
        <meshBasicMaterial color={AREA_HIGHLIGHT_COLOR} toneMapped={false} />
      </mesh>
    </group>
  )
}
