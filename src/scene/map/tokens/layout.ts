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

/**
 * Y of the i-th order marker in an EXACT stacked pile (02 §4.2): all markers share one
 * (x, z); the i-th is lifted by `i · stackDy` so they read as a physical stack.
 */
export function orderStackY(index: number, baseY: number, stackDy: number): number {
  return baseY + index * stackDy
}

// Named z-band on the disc (planet-local; −Z is "back", +Z is "front").
export const BASE_MARKER_Z = PLANET_DISC_RADIUS * 0.78
