/**
 * Pure map-bounds math (three-independent, unit-tested). Bounds are computed from the
 * planet world positions plus a margin; the look-at target is clamped into them so the
 * user can't pan the board off screen. The Integration agent can reuse `computeMapBounds`
 * to place the play-boundary frame (doc 04 §6.6).
 */
import type { Ground } from './ground'

export interface MapBounds {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/** Axis-aligned bounds of the planet cluster, expanded by `margin` on every side. */
export function computeMapBounds(positions: Ground[], margin: number): MapBounds {
  if (positions.length === 0) {
    return { minX: -margin, maxX: margin, minZ: -margin, maxZ: margin }
  }
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const p of positions) {
    if (p.x < minX) minX = p.x
    if (p.x > maxX) maxX = p.x
    if (p.z < minZ) minZ = p.z
    if (p.z > maxZ) maxZ = p.z
  }
  return {
    minX: minX - margin,
    maxX: maxX + margin,
    minZ: minZ - margin,
    maxZ: maxZ + margin,
  }
}

/** Clamp a look-at target into the map bounds. */
export function clampTarget(target: Ground, bounds: MapBounds): Ground {
  return {
    x: Math.min(bounds.maxX, Math.max(bounds.minX, target.x)),
    z: Math.min(bounds.maxZ, Math.max(bounds.minZ, target.z)),
  }
}

/** Center of the bounds — a sensible initial look-at target. */
export function boundsCenter(bounds: MapBounds): Ground {
  return { x: (bounds.minX + bounds.maxX) / 2, z: (bounds.minZ + bounds.maxZ) / 2 }
}
