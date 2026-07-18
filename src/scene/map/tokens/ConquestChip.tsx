/**
 * Placeholder conquest marker (doc 04 §6.4): the mockup's yellow half-circle "N" chip
 * above a planet. Rendered as a small half-disc with the number. Primitive + drei Text.
 */
import { Text } from '@react-three/drei'
import {
  TOKEN_Y,
  CONQUEST_CHIP_RADIUS,
  CONQUEST_CHIP_COLOR,
  LABEL_OUTLINE_COLOR,
} from '../../sceneConstants'
import { CONQUEST_Z } from './layout'

export function ConquestChip({ value }: { value: number }) {
  return (
    <group position={[0, TOKEN_Y, CONQUEST_Z]}>
      {/* half-disc: a 0..PI cylinder cap */}
      <mesh>
        <cylinderGeometry
          args={[CONQUEST_CHIP_RADIUS, CONQUEST_CHIP_RADIUS, 0.05, 24, 1, false, 0, Math.PI]}
        />
        <meshStandardMaterial color={CONQUEST_CHIP_COLOR} roughness={0.5} />
      </mesh>
      <Text
        position={[0, 0.06, CONQUEST_CHIP_RADIUS * 0.45]}
        rotation={[-Math.PI / 2, 0, 0]}
        fontSize={CONQUEST_CHIP_RADIUS * 0.7}
        color={LABEL_OUTLINE_COLOR}
        anchorX="center"
        anchorY="middle"
      >
        {String(value)}
      </Text>
    </group>
  )
}
