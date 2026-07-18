/**
 * Presentational unit-group chip: a small player-colored box with a count on top.
 * Shared by the on-planet token and the floating drag token so they look identical.
 */
import { forwardRef } from 'react'
import type { Group } from 'three'
import { Text } from '@react-three/drei'
import { UNIT_TOKEN_SIZE, UNIT_TOKEN_HEIGHT } from '../../sceneConstants'

export interface UnitChipProps {
  color: string
  count: number
  /** Optional emissive lift (e.g. when it is a hovered drop candidate). */
  emissive?: string
  emissiveIntensity?: number
}

export const UnitChip = forwardRef<Group, UnitChipProps & { position?: [number, number, number] }>(
  function UnitChip({ color, count, emissive = '#000000', emissiveIntensity = 0, position }, ref) {
    return (
      <group ref={ref} position={position}>
        <mesh>
          <boxGeometry args={[UNIT_TOKEN_SIZE, UNIT_TOKEN_HEIGHT, UNIT_TOKEN_SIZE]} />
          <meshStandardMaterial
            color={color}
            emissive={emissive}
            emissiveIntensity={emissiveIntensity}
            roughness={0.45}
            metalness={0.1}
          />
        </mesh>
        <Text
          position={[0, UNIT_TOKEN_HEIGHT / 2 + 0.01, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          fontSize={UNIT_TOKEN_SIZE * 0.7}
          color="#ffffff"
          outlineWidth={UNIT_TOKEN_SIZE * 0.04}
          outlineColor="#05060a"
          anchorX="center"
          anchorY="middle"
        >
          {String(count)}
        </Text>
      </group>
    )
  },
)
