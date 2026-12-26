/**
 * Pure math for normalizing the loaded transport coin model (`coin8.obj`) to a consistent
 * on-board size and pose, mirroring `unitModelGeometry.ts`'s `unitModelTransform` but scaling to
 * a target FOOTPRINT DIAMETER (the coin's own x/z span) rather than a target Y height — the coin
 * is already authored flat (thin along Y, a disc in the X/Z plane), so there is no "height" to
 * normalize to; what varies is how wide the disc is.
 * - has its widest X/Z span scaled to exactly `targetDiameter` (`scale = targetDiameter /
 *   max(rawWidth, rawDepth)`),
 * - is centered on X and Z (the scaled bbox center maps to x=0, z=0), and
 * - sits on the ground plane (the scaled bbox's min.y maps to y=0).
 */
import type { Bounds, ModelTransform } from './unitModelGeometry'

export type { Bounds, ModelTransform }

export function transportModelTransform(bounds: Bounds, targetDiameter: number): ModelTransform {
  const rawWidth = bounds.max.x - bounds.min.x
  const rawDepth = bounds.max.z - bounds.min.z
  const rawDiameter = Math.max(rawWidth, rawDepth)
  // Degenerate (zero/negative, e.g. empty bounds) footprint: don't divide by zero or produce
  // NaN/Infinity — fall back to an identity scale.
  const scale = rawDiameter > 0 ? targetDiameter / rawDiameter : 1

  const scaledMinX = bounds.min.x * scale
  const scaledMaxX = bounds.max.x * scale
  const scaledMinY = bounds.min.y * scale
  const scaledMinZ = bounds.min.z * scale
  const scaledMaxZ = bounds.max.z * scale

  const centerX = (scaledMinX + scaledMaxX) / 2
  const centerZ = (scaledMinZ + scaledMaxZ) / 2

  return {
    scale,
    offset: {
      x: -centerX,
      y: -scaledMinY,
      z: -centerZ,
    },
  }
}
