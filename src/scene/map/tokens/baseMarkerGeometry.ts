/**
 * Pure geometry constants + placement math for the base marker (`BaseMarker.tsx`). Kept
 * three-independent (no `three`/React import) so it's directly unit-testable, mirroring
 * `zAxisMarkerGeometry.ts`'s own precedent of separating a token's non-visual math out of its
 * renderer/hooks.
 */
import { PLANET_DISC_RADIUS } from '../../constants'

/**
 * Target world-space footprint (widest X/Z span) for the base marker. Now sized to comfortably
 * fit INSIDE one area wedge, on the same order as a unit token/area anchor: `AREA_ANCHOR_RADIUS`
 * in `sceneConstants.ts` is `PLANET_DISC_RADIUS * 0.13` (radius, so ≈0.26 diameter) and
 * `UNIT_MODEL_HEIGHT` is `PLANET_DISC_RADIUS * 0.22`.
 */
export const BASE_MARKER_SIZE = PLANET_DISC_RADIUS * 0.26

/**
 * The base marker's planet-local render position: the given area centroid lifted to `tokenY`
 * (the shared planet-token height — `TOKEN_Y` in `sceneConstants.ts`, passed in rather than
 * imported here to keep this file three-independent of that module's own dependency chain).
 */
export function baseMarkerPosition(
  local: { x: number; z: number },
  tokenY: number,
): [number, number, number] {
  return [local.x, tokenY, local.z]
}
