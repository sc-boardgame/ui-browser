/**
 * Pure pan/zoom math (three-independent, unit-tested). The camera controller feeds it
 * ground-plane hit points (from `ground.ts`) and applies the results to the live camera.
 */
import type { Ground } from './ground'

/**
 * Grab-the-board pan delta: to keep the world point `grab` under the cursor, translate
 * the camera + look-at target by (grab - currentHit), where `currentHit` is where the
 * cursor's ray currently meets the ground. Both points are on y=0, so the delta is a
 * pure XZ translation.
 */
export function panDelta(grab: Ground, currentHit: Ground): Ground {
  return { x: grab.x - currentHit.x, z: grab.z - currentHit.z }
}

/** Clamp a dolly distance to [min, max] after a multiplicative wheel step. */
export function zoomedDistance(
  distance: number,
  wheelDeltaY: number,
  sensitivity: number,
  min: number,
  max: number,
): number {
  // Wheel up (deltaY < 0) zooms IN (smaller distance).
  const next = distance * Math.exp(wheelDeltaY * sensitivity)
  return Math.min(max, Math.max(min, next))
}

/**
 * Zoom-toward-cursor: after the dolly distance changes from `oldDistance` to
 * `newDistance`, move the look-at target so the world point under the cursor (`cursor`,
 * on y=0) stays put.
 *
 * Derivation: with a fixed camera orientation, a world point keeps the same screen
 * position iff (point - camera) is scaled by s = newDistance/oldDistance. Solving for
 * the new ground target that keeps `cursor` fixed gives:
 *     target' = cursor + (newDistance/oldDistance) * (target - cursor)
 */
export function zoomTargetShift(
  target: Ground,
  cursor: Ground,
  oldDistance: number,
  newDistance: number,
): Ground {
  const ratio = newDistance / oldDistance
  return {
    x: cursor.x + ratio * (target.x - cursor.x),
    z: cursor.z + ratio * (target.z - cursor.z),
  }
}
