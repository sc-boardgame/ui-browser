/**
 * Small pure helpers for laying attachment tokens out on a planet's disc (planet-local
 * coordinates; the planet group is centered at the disc center, disc on XZ).
 */
import { PLANET_DISC_RADIUS } from '../../constants'

/** Evenly-spaced X offsets for `n` items centered on x=0, given per-item `step`. */
export function rowOffsets(n: number, step: number): number[] {
  if (n <= 0) return []
  const start = -((n - 1) * step) / 2
  return Array.from({ length: n }, (_, i) => start + i * step)
}

// Named z-bands on the disc (in planet-local space; -Z is "up/back", +Z is "front").
export const ORDER_ROW_Z = -PLANET_DISC_RADIUS * 0.62
export const UNIT_ROW_Z = PLANET_DISC_RADIUS * 0.5
export const BASE_MARKER_Z = PLANET_DISC_RADIUS * 0.78
export const CONQUEST_Z = -PLANET_DISC_RADIUS * 1.12
export const LABEL_Z = PLANET_DISC_RADIUS * 1.02
