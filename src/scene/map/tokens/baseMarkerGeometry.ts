/**
 * Pure geometry constants + placement math for the base marker (`BaseMarker.tsx`). Kept
 * three-independent (no `three`/React import) so it's directly unit-testable, mirroring
 * `zAxisMarkerGeometry.ts`'s own precedent of separating a token's non-visual math out of its
 * renderer/hooks.
 *
 * [Placement — reworked to snap to the base's own AREA] `PlanetState.base` now carries an
 * OPTIONAL `areaIndex` (see `src/engine/types.ts`'s doc comment on that field, and
 * `src/live/projection/projectView.ts`, which projects it straight off the wire `BaseEntity`).
 * The base marker snaps to that area's own centroid exactly like a `UnitGroup` does — the SAME
 * `areaSnappoints(areaCount, PLANET_DISC_RADIUS)` centroids (`areas.ts`) that `UnitGroupTokens`/
 * `AreaMarkers` already key off `areaIndex` — rather than a fixed planet-level anchor. This file
 * no longer picks that centroid itself (it doesn't have `areaCount`/`areaIndex` in scope, and
 * `Planet.tsx` already computes `areas` once and shares it with every per-area token renderer);
 * `Planet.tsx`'s render call site does the `areas[Math.min(planet.base.areaIndex ?? 0, areas.length
 * - 1)]` lookup (the `?? 0` fallback covers mock fixtures with no `areaIndex` — landing in area 0
 * is still "a specific, snapped area", not a planet-level float) and passes that centroid down to
 * `BaseMarker` as a `local: {x, z}` prop. This file keeps only the height-lift arithmetic
 * (`baseMarkerPosition`) so that small piece of math is still pure/tested rather than inline in
 * the component.
 */
import { PLANET_DISC_RADIUS } from '../../constants'

/**
 * Target world-space footprint (widest X/Z span) for the base marker. [Rework: SMALLER] Previously
 * `PLANET_DISC_RADIUS * 0.5` (≈0.85) — sized as if the marker were the only thing on the disc,
 * which read as an oversized square once it actually rendered. Now sized to comfortably fit
 * INSIDE one area wedge (the marker snaps to a specific area, not the whole disc — see this
 * file's header), on the same order as a unit token/area anchor: `AREA_ANCHOR_RADIUS` in
 * `sceneConstants.ts` is `PLANET_DISC_RADIUS * 0.13` (radius, so ≈0.26 diameter) and
 * `UNIT_MODEL_HEIGHT` is `PLANET_DISC_RADIUS * 0.22`. `0.26` sits in that same range — a touch
 * larger than a single unit figure (reads as "a base", not "a unit") while still small enough to
 * sit inside an area wedge alongside unit tokens rather than covering it. THE ONE KNOB for the
 * marker's on-board size.
 */
export const BASE_MARKER_SIZE = PLANET_DISC_RADIUS * 0.26

/**
 * The base marker's planet-local render position: the given area centroid (`local`, from
 * `areaSnappoints` via `Planet.tsx` — see this file's header) lifted to `tokenY` (the shared
 * planet-token height — `TOKEN_Y` in `sceneConstants.ts`, passed in rather than imported here to
 * keep this file three-independent of that module's own dependency chain). Pure/tested so the
 * "area local + height -> render tuple" arithmetic doesn't live inline in the component.
 */
export function baseMarkerPosition(local: { x: number; z: number }, tokenY: number): [number, number, number] {
  return [local.x, tokenY, local.z]
}
