/**
 * Pure geometry constants + placement math for the depletion marker (`DepletionMarker.tsx`) —
 * the exact shape of `baseMarkerGeometry.ts` (see that file's header), kept three-independent (no
 * `three`/React import) so it's directly unit-testable.
 *
 * [Iteration 12, R-C, doc 03 §3.6] R-C: *"keep in mind, one side of that asset is partly depleted
 * (yellow), the other side fully depleted (red). Place the marker in the same grid as a base
 * (depletion marker placed next to base in area)."* `Planet.tsx` renders one of these per area
 * whose `PlanetArea.depletion` is present and not `'NONE'`, positioned from the SAME
 * `areaSnappoints(areaCount, PLANET_DISC_RADIUS)` centroid (`areas.ts`) that `AreaMarkers`/
 * `UnitGroupTokens`/`BaseMarker` already share — passed down as a `local: {x, z}` prop, exactly
 * like `BaseMarker`'s own `position` prop.
 */
import { PLANET_DISC_RADIUS } from '../../constants'
import type { ResourceDepletionState } from '../../../engine/types'

/** A depletion marker's state is always known/meaningful — `Planet.tsx`'s own render call site
 *  never mounts one for `'NONE'`/absent (see this file's header), so every consumer here works
 *  with the narrowed two-state union rather than the full wire `ResourceDepletionState`. */
export type DepletedState = Exclude<ResourceDepletionState, 'NONE'>

/**
 * THE ONE KNOB for the marker's on-board size. Sized to sit BESIDE a base inside one area wedge,
 * so a touch smaller than `BASE_MARKER_SIZE` (`baseMarkerGeometry.ts`, = `PLANET_DISC_RADIUS *
 * 0.26`) — this marker is a status flag next to the base, not another base-sized object.
 */
export const DEPLETION_MARKER_SIZE = PLANET_DISC_RADIUS * 0.2

/**
 * The offset from the area centroid that puts this marker NEXT TO the base rather than under it
 * (R-C: "placed next to base in area"). +x = right of the base (planet-local frame — see
 * `areas.ts`'s header for the local-frame convention). THE ONE KNOB for placement.
 */
export const DEPLETION_MARKER_OFFSET = { x: PLANET_DISC_RADIUS * 0.18, z: 0 }

/**
 * The depletion marker's planet-local render position: the given area centroid (`local`, from
 * `areaSnappoints` via `Planet.tsx`), displaced by `DEPLETION_MARKER_OFFSET` so it lands beside
 * the base rather than on top of it, lifted to `tokenY` (the shared planet-token height —
 * `TOKEN_Y` in `sceneConstants.ts`, passed in rather than imported here to keep this file
 * three-independent of that module's own dependency chain, mirroring `baseMarkerPosition`).
 */
export function depletionMarkerPosition(
  local: { x: number; z: number },
  tokenY: number,
): [number, number, number] {
  return [local.x + DEPLETION_MARKER_OFFSET.x, tokenY, local.z + DEPLETION_MARKER_OFFSET.z]
}

/**
 * [H5 — doc 03 §3.5] Which face of `DepletedToken.obj` is up, per state. The OBJ's two faces are
 * each mapped (by their AUTHORED uv, see `useDepletionMarkerModel.ts`'s header) to one of the two
 * crosses packed into `depletemarkers.jpg` (red upper-left, yellow lower-right on the scan) — but
 * **which geometric face corresponds to which cross was NOT determined**: it is not readable from
 * the model's vertex/face counts, and this iteration's maintainer has excluded live smoke runs, so
 * it could not be settled by looking either (see that section for the full reasoning).
 *
 * So this is pinned as a ROTATION CONSTANT PER STATE, deliberately kept as data (not folded into
 * a shared "flip" boolean or a single toggle elsewhere) so a wrong-face report has a ONE-LINE,
 * ONE-CONSTANT fix: if yellow/red render swapped in the running app, swap the two values in
 * `ROTATION_X_BY_STATE` below (a UV edit is never the right fix — see `useDepletionMarkerModel.ts`).
 *
 * ✅ **VERIFIED, AND THE ASSUMPTION WAS BACKWARDS.** Maintainer, from the running app: *"the token
 * placed on the map is flipped on the wrong side — currently it is on the red side when only partly
 * depleted and on the yellow side when fully depleted — it should be the other way around."* So the
 * model's un-rotated resting face is the RED (fully depleted) cross, not the yellow one, and the two
 * values below are swapped from what shipped.
 *
 * This is the fix the header above was written to make possible, taken exactly as described: two
 * constants exchanged, nothing else touched. **No UV edit, no asset edit, no change to
 * `useDepletionMarkerModel.ts`, no "flip" flag** — the reason this was kept as data per state rather
 * than folded into a shared boolean is precisely so a wrong-face report costs one line and cannot
 * reach the geometry or the texture, where the same visible symptom would have been fixed in a way
 * that breaks the other face.
 *
 * The `⚠ UNVERIFIED` warning that stood here is retired rather than reworded: this is now a
 * MEASURED fact about `DepletedToken.obj`, reported from the board. What remains unverified is
 * nothing — a marker either shows the red cross when fully depleted or it does not, and it now does.
 */
const ROTATION_X_BY_STATE: Record<DepletedState, number> = {
  // The 180° face. Was `0`, and that was the defect: the resting face is red.
  PARTIALLY_DEPLETED: Math.PI,
  // The model's own un-rotated resting face — the RED cross.
  FULLY_DEPLETED: 0,
}

/** Which face is up. See this file's header (H5) — verified against the running app; the two
 *  values were swapped once, on a maintainer report, and are now correct. */
export function depletionMarkerRotationX(state: DepletedState): number {
  return ROTATION_X_BY_STATE[state]
}
