/**
 * Pure z-axis half-circle marker placement (three-independent, unit-tested).
 *
 * A z-axis marker sits on a dangling planet stub (a direction with no connected neighbor)
 * that the fixture flags in `zAxisStubs`. The textured half-disc must be oriented so its
 * ROUND ARC faces AWAY from the planet (outward along the stub) and its FLAT (diameter)
 * edge faces the planet. See docs/agents/tasks/iteration2/02 §5.
 *
 * Convention (CORRECTED — FIX 3): the <ZAxisMarker> base half-disc bulges its ROUND ARC
 * toward local −Z (its flat diameter edge toward local +Z). Iteration 2 shipped assuming the
 * arc faced +Z, which rendered every marker's arc turned 180° the wrong way — pointing at the
 * planet instead of outward along the stub. The arc must face DIRECTION_AXIS[d] (outward).
 * In three, RotationY(φ) maps the base −Z arc (0,0,−1) → (−sinφ, −cosφ); setting that equal
 * to DIRECTION_AXIS[d] gives φ = atan2(dx, dz) + π (the half-turn is the fix).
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
    // +π: the base arc bulges local −Z, so a half-turn is needed to face it outward (FIX 3).
    rotationY: Math.atan2(axis.x, axis.z) + Math.PI,
  }
}

/**
 * The unit vector the ROUND ARC faces after `rotationY` is applied to the base (local −Z)
 * arc. RotationY(φ)·(0,0,−1) = (−sinφ, −cosφ). Used to assert "arc faces AWAY from the
 * planet" == DIRECTION_AXIS[d] (outward along the stub).
 */
export function arcFacing(rotationY: number): { x: number; z: number } {
  return { x: -Math.sin(rotationY), z: -Math.cos(rotationY) }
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
