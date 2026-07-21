/**
 * Presentational unit-group token: the real per-race `.obj` model (marine / zealot /
 * zergling), painted solid in the owner's faction color, with a count label floating just
 * above it. Replaces the placeholder box-chip `UnitChip` (deleted once this landed) — same
 * shared-by-on-planet-token-and-drag-layer shape, same count-`Text` styling.
 *
 * The OBJs have no usable textures, so faction identity is conveyed purely by
 * `meshStandardMaterial.color` (+ optional emissive lift for a hovered drop candidate,
 * matching `UnitChip`'s contract).
 */
import { forwardRef } from 'react'
import type { Group } from 'three'
import { Text } from '@react-three/drei'
import { UNIT_TOKEN_SIZE, UNIT_MODEL_HEIGHT } from '../../sceneConstants'
import { useUnitModel } from './useUnitModel'

export interface UnitModelProps {
  modelUrl: string
  color: string
  count: number
  /** Optional emissive lift (e.g. when it is a hovered drop candidate). */
  emissive?: string
  emissiveIntensity?: number
}

export const UnitModel = forwardRef<Group, UnitModelProps & { position?: [number, number, number] }>(
  function UnitModel(
    { modelUrl, color, count, emissive = '#000000', emissiveIntensity = 0, position },
    ref,
  ) {
    const geometry = useUnitModel(modelUrl)
    return (
      <group ref={ref} position={position}>
        <mesh geometry={geometry}>
          <meshStandardMaterial
            color={color}
            emissive={emissive}
            emissiveIntensity={emissiveIntensity}
            roughness={0.5}
            metalness={0.15}
          />
        </mesh>
        <Text
          position={[0, UNIT_MODEL_HEIGHT + 0.08, 0]}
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
