/**
 * Pure geometry constants + placement math for the depletion marker (`DepletionMarker.tsx`) —
 * the exact shape of `baseMarkerGeometry.ts`, kept three-independent (no `three`/React import)
 * so it's directly unit-testable.
 */
import { PLANET_DISC_RADIUS } from '../../constants'
import type { ResourceDepletionState } from '../../../engine/types'

/**
 * A depletion marker's state is always known/meaningful — `Planet.tsx`'s own render call site
 * never mounts one for `'NONE'`/absent, so every consumer here works with the narrowed two-state
 * union rather than the full wire `ResourceDepletionState`.
 */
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
 * Which face of `DepletedToken.obj` is up, per state.
 *
 * Maintainer, from the running app: *"the token placed on the map is flipped on the wrong side —
 * currently it is on the red side when only partly depleted and on the yellow side when fully
 * depleted — it should be the other way around."*
 */
const ROTATION_X_BY_STATE: Record<DepletedState, number> = {
  // The 180° face. Was `0`, and that was the defect: the resting face is red.
  PARTIALLY_DEPLETED: Math.PI,
  // The model's own un-rotated resting face — the RED cross.
  FULLY_DEPLETED: 0,
}

/** Which face is up. */
export function depletionMarkerRotationX(state: DepletedState): number {
  return ROTATION_X_BY_STATE[state]
}
