/**
 * Per-area marker anchors + per-area drop targets for one planet (02 §2.3). A planet is
 * subdivided into `areaCount` areas (the dividers are baked into the JPG art — we don't
 * draw them); this renders a subtle anchor ring at each area's centroid and registers ONE
 * drop target per area (replacing the old single 'planet' target). Units live in exactly
 * one area (see UnitGroupTokens) — there is no general on-planet anchor anymore.
 *
 * Child of <Planet>: positions are planet-local, so the parent group's world position +
 * rotationY carry them. The registered drop-target `worldAnchor`, however, must be in WORLD
 * space, so it applies the same rotationY + world offset here.
 */
import { useMemo } from 'react'
import * as THREE from 'three'
import type { PlanetId } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { TOKEN_Y, AREA_ANCHOR_RADIUS, SNAP_ANCHOR_COLOR } from '../sceneConstants'
import { useRegisterDropTarget } from '../dnd/registry'
import type { DropTarget, DragPayload } from '../dnd/types'
import type { AreaSnap } from './areas'

/** Rotate a planet-local {x,z} about Y by `phi` (three RotationY convention). */
function rotateY(p: { x: number; z: number }, phi: number): { x: number; z: number } {
  if (!phi) return p
  const c = Math.cos(phi)
  const s = Math.sin(phi)
  return { x: p.x * c + p.z * s, z: -p.x * s + p.z * c }
}

/** One area: a visual anchor ring + a registered drop target at that area's centroid. */
function AreaDropTarget({
  planetId,
  area,
  world,
  rotationY,
}: {
  planetId: PlanetId
  area: AreaSnap
  world: { x: number; z: number }
  rotationY: number
}) {
  const moveUnitGroup = useGameStore((s) => s.moveUnitGroup)

  const target = useMemo<DropTarget>(() => {
    const r = rotateY(area.local, rotationY)
    return {
      id: `${planetId}#area${area.index}`,
      kind: 'planet',
      worldAnchor: new THREE.Vector3(world.x + r.x, TOKEN_Y, world.z + r.z),
      accepts: (p: DragPayload) => p.kind === 'unitGroup',
      onDrop: (p: DragPayload) => {
        // Optimistic local move into THIS area of this planet (prototype). The target knows
        // its own `area.index`, so the store records real per-area occupancy — including the
        // same-planet area→area move (from === this planet, only areaIndex changes).
        // TODO: reconcile with server events.
        if (p.from) moveUnitGroup(p.id, p.from as PlanetId, planetId, area.index)
      },
    }
  }, [planetId, area.index, area.local, world.x, world.z, rotationY, moveUnitGroup])
  useRegisterDropTarget(target)

  return (
    <mesh position={[area.local.x, TOKEN_Y - 0.02, area.local.z]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[AREA_ANCHOR_RADIUS * 0.62, AREA_ANCHOR_RADIUS, 32]} />
      <meshBasicMaterial color={SNAP_ANCHOR_COLOR} transparent opacity={0.5} />
    </mesh>
  )
}

export function AreaMarkers({
  planetId,
  areas,
  world,
  rotationY,
}: {
  planetId: PlanetId
  areas: AreaSnap[]
  world: { x: number; z: number }
  rotationY: number
}) {
  return (
    <group>
      {areas.map((area) => (
        <AreaDropTarget
          key={area.index}
          planetId={planetId}
          area={area}
          world={world}
          rotationY={rotationY}
        />
      ))}
    </group>
  )
}
