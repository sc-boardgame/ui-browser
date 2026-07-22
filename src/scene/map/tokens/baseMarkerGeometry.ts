/**
 * Pure geometry constants + placement math for the base marker (`BaseMarker.tsx`). Kept
 * three-independent (no `three`/React import) so it's directly unit-testable, mirroring
 * `zAxisMarkerGeometry.ts`'s own precedent of separating a token's non-visual math out of its
 * renderer/hooks.
 *
 * [No area index — placement rationale] `PlanetState.base` is `{ ownerId: PlayerId }` only (see
 * `src/engine/types.ts`) — no `areaIndex` the way `UnitGroup` has one. A base occupies the whole
 * planet, not one area wedge (matching the physical board game's own base token), and the view
 * model reflects that: at most one base per planet, with no sub-planet anchor supplied. Given
 * that, the disc CENTER is the one planet-local spot every other token deliberately avoids:
 *  - the order-marker hex pile anchors at a fixed lower-left painted position
 *    (`ORDER_HEX_IMAGE_UV`, `sceneConstants.ts`), well off-center;
 *  - every layout's per-area unit wedges (`areas.ts`'s `CENTROIDS`) are all pushed OUT toward the
 *    disc's edges/corners by `AREA_SNAP_RADIUS_FRAC` (~0.44 of the radius), leaving the center
 *    clear in every 2/3/4-area layout.
 * So `BASE_MARKER_ANCHOR` sits at the origin — if a future milestone adds a real per-area (or
 * otherwise sub-planet) placement to `PlanetState.base`, this is the one constant to replace with
 * a derived anchor.
 */
import { PLANET_DISC_RADIUS } from '../../constants'

/**
 * Target world-space footprint (widest X/Z span) for the base marker. Tuned to roughly match the
 * order-marker hex pile's own on-board diameter (`ORDER_MARKER_SCALE` in `sceneConstants.ts`
 * works out to a ~0.92-unit diameter) so the base token reads as "one more planet-scale token"
 * rather than dwarfing the disc — `Z_AXIS_MARKER_SIZE`'s 2.0 is tuned for a marker sitting OFF the
 * disc at a stub tip (matching the stub bridge's own width), which is too large for a token
 * sitting ON the disc — or disappearing next to the disc — `UNIT_MODEL_HEIGHT`'s ≈0.37 is tuned
 * for a standing unit figure, too small for a whole-planet base marker. THE ONE KNOB for the
 * marker's on-board size.
 */
export const BASE_MARKER_SIZE = PLANET_DISC_RADIUS * 0.5

/** Planet-LOCAL anchor for the base marker: the disc center (see this file's header for why).
 *  THE ONE KNOB for the marker's placement, if a future screenshot calls for nudging it. */
export const BASE_MARKER_ANCHOR = { x: 0, z: 0 } as const

/**
 * The base marker's planet-local render position: `BASE_MARKER_ANCHOR` lifted to `tokenY` (the
 * shared planet-token height — `TOKEN_Y` in `sceneConstants.ts`, passed in rather than imported
 * here to keep this file three-independent of that module's own dependency chain). Pure/tested so
 * the "anchor + height -> tuple" arithmetic doesn't live inline in the component.
 */
export function baseMarkerPosition(tokenY: number): [number, number, number] {
  return [BASE_MARKER_ANCHOR.x, tokenY, BASE_MARKER_ANCHOR.z]
}
