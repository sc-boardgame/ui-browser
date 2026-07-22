/**
 * Presentational single-unit token: the real per-race `.obj` model (marine / zealot /
 * zergling), painted solid in the owner's faction color. Replaces the placeholder box-chip
 * `UnitChip` (deleted once this landed) — same shared-by-on-planet-token-and-drag-layer shape.
 *
 * Renders exactly ONE unit instance — a `UnitGroup` with `count: N` is expanded into N
 * separate `<UnitModel>`s by `UnitGroupTokens` (see `unitInstances.ts`), each laid out via
 * `clusterLayout.ts`'s `clusterOffsets` so they don't overlap. There is no count label: the
 * unit count is now conveyed purely by how many models are on the ground.
 *
 * The OBJs have no usable textures, so faction identity is conveyed purely by
 * `meshStandardMaterial.color` (+ optional emissive lift for a hovered drop candidate,
 * matching `UnitChip`'s contract).
 *
 * `scale` (default 1) applies `unitModelScale`'s per-unit-type size multiplier on top of
 * `useUnitModel`'s uniform `UNIT_MODEL_HEIGHT` normalization. It is applied to an INNER group
 * wrapping just the mesh, not the outer positioned `group` — the normalized geometry's base
 * already sits at local y=0 (`unitModelTransform`), so scaling around that same origin grows/
 * shrinks the model from the ground up, keeping it planted at the outer group's position.
 */
import { forwardRef } from 'react'
import type { Group } from 'three'
import { useUnitModel } from './useUnitModel'

export interface UnitModelProps {
  modelUrl: string
  color: string
  /** Optional emissive lift (e.g. when it is a hovered drop candidate). */
  emissive?: string
  emissiveIntensity?: number
  /** Per-unit-type size multiplier (`unitModelScale`), applied around the grounded (y=0) base.
   *  Defaults to 1 (no change). */
  scale?: number
}

export const UnitModel = forwardRef<Group, UnitModelProps & { position?: [number, number, number] }>(
  function UnitModel({ modelUrl, color, emissive = '#000000', emissiveIntensity = 0, scale = 1, position }, ref) {
    const geometry = useUnitModel(modelUrl)
    return (
      <group ref={ref} position={position}>
        <group scale={scale}>
          <mesh geometry={geometry}>
            <meshStandardMaterial
              color={color}
              emissive={emissive}
              emissiveIntensity={emissiveIntensity}
              roughness={0.5}
              metalness={0.15}
            />
          </mesh>
        </group>
      </group>
    )
  },
)
