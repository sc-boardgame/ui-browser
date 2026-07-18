/**
 * Pure z-axis half-circle marker placement (three-independent, unit-tested).
 *
 * A z-axis marker sits on a dangling planet stub (a direction with no connected neighbor)
 * that the fixture flags in `zAxisStubs`. The textured half-disc must be oriented so its
 * ROUND ARC faces AWAY from the planet (outward along the stub) and its FLAT (diameter)
 * edge faces the planet. See docs/agents/tasks/iteration2/02 §5.
 *
 * Convention: the <ZAxisMarker> base geometry has its arc facing local +Z. Rotating the
 * marker about Y by `rotationY` turns that +Z arc to face DIRECTION_AXIS[d]. In three,
 * RotationY(φ) maps the base facing (0,1) → (sinφ, cosφ), so φ = atan2(dx, dz).
 */
import { DIRECTION_AXIS, STUB_REACH } from '../constants'
import { Z_AXIS_STUB_FRAC } from '../sceneConstants'
import type { Direction } from '../../engine/types'

export interface ZAxisTransform {
  /** Planet-local offset of the marker center (near the stub tip). */
  offset: { x: number; z: number }
  /** Yaw so the round arc points outward along the stub (away from the planet). */
  rotationY: number
}

export function zAxisMarkerTransform(d: Direction): ZAxisTransform {
  const axis = DIRECTION_AXIS[d]
  const reach = STUB_REACH * Z_AXIS_STUB_FRAC
  return {
    offset: { x: axis.x * reach, z: axis.z * reach },
    rotationY: Math.atan2(axis.x, axis.z),
  }
}

/**
 * The unit vector the arc faces after `rotationY` is applied to the base (+Z) arc. Used to
 * assert "arc faces away from the planet" == DIRECTION_AXIS[d].
 */
export function arcFacing(rotationY: number): { x: number; z: number } {
  return { x: Math.sin(rotationY), z: Math.cos(rotationY) }
}

export interface ZAxisSnap {
  direction: Direction
  local: { x: number; z: number }
}

/**
 * One marker snappoint per flagged dangling stub, at the marker position. A bare dangling
 * stub (not in `zAxisStubs`) yields none. Shares its source of truth with the marker
 * placement above (02 §3.1).
 */
export function zAxisSnappoints(stubs: Direction[] | undefined): ZAxisSnap[] {
  if (!stubs) return []
  return stubs.map((d) => {
    const { offset } = zAxisMarkerTransform(d)
    return { direction: d, local: { x: offset.x, z: offset.z } }
  })
}
