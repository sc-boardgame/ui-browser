/**
 * Sizing for the hero token a hero figure stands on (`HeroTokenBase.tsx`, ui-browser#101).
 *
 * Every unit `.obj` carries its own round figure base, and those bases differ per model (a
 * dragoon's is far wider than a marine's), so one fixed token size would vanish under some figures
 * and swamp others. The token is sized from the figure's OWN base instead: the widest horizontal
 * reach of the geometry's bottom slice, times a margin that leaves the token's printed rim (and
 * most of its emblem) showing around the base, as on the physical board.
 *
 * Pure (positions in, number out) so it runs in tests without three's loaders.
 */
import { UNIT_FOOTPRINT_BASE_RADIUS } from '../../sceneConstants'

/** Bottom fraction of the figure's height treated as its base. */
export const FIGURE_BASE_SLICE = 0.08
/** Token radius relative to the figure's base radius. */
export const HERO_TOKEN_MARGIN = 1.5
/** Fallback radius (pre-`scale` frame) for a geometry with no vertices yet. */
export const HERO_TOKEN_FALLBACK_RADIUS = UNIT_FOOTPRINT_BASE_RADIUS * 0.85
/** Token height (pre-`scale` frame); the figure is lifted by exactly this much. */
export const HERO_TOKEN_THICKNESS = UNIT_FOOTPRINT_BASE_RADIUS * 0.12

/**
 * The radius of the figure's base: the largest `sqrt(x² + z²)` among vertices whose `y` lies in
 * the bottom `FIGURE_BASE_SLICE` of the geometry's height. `positions` is a flat xyz array as
 * `BufferAttribute.array` holds it; the geometry is assumed grounded (`y = 0` base) and centred on
 * X/Z, which `useUnitModel`'s normalisation guarantees. Returns 0 for an empty geometry.
 */
export function figureBaseRadius(positions: ArrayLike<number>): number {
  let maxY = 0
  for (let i = 1; i < positions.length; i += 3) maxY = Math.max(maxY, positions[i])
  const sliceTop = maxY * FIGURE_BASE_SLICE
  let r2 = 0
  for (let i = 0; i + 2 < positions.length; i += 3) {
    if (positions[i + 1] > sliceTop) continue
    const x = positions[i]
    const z = positions[i + 2]
    r2 = Math.max(r2, x * x + z * z)
  }
  return Math.sqrt(r2)
}

/** The token radius for a figure whose geometry has these `positions`. */
export function heroTokenRadius(positions: ArrayLike<number> | undefined): number {
  const base = positions ? figureBaseRadius(positions) : 0
  return base > 0 ? base * HERO_TOKEN_MARGIN : HERO_TOKEN_FALLBACK_RADIUS
}
