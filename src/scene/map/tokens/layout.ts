/**
 * Small pure helpers for laying attachment tokens out on a planet's disc (planet-local
 * coordinates; the planet group is centered at the disc center, disc on XZ).
 */

/**
 * Y of the i-th order marker in an EXACT stacked pile (02 §4.2): all markers share one
 * (x, z); the i-th is lifted by `i · stackDy` so they read as a physical stack.
 */
export function orderStackY(index: number, baseY: number, stackDy: number): number {
  return baseY + index * stackDy
}
