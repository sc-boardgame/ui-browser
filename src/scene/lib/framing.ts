/**
 * Aspect-aware map-camera framing.
 *
 * At a portrait phone aspect the same distance frames only ~1 planet — the map "works" but the
 * player cannot see the board.
 *
 * `cameraController.ts` is the sole consumer: it feeds `CAMERA_DEFAULT_FOCUS_DISTANCE` (initial
 * distance) and `CAMERA_MAX_DISTANCE` (the dolly-out clamp) through `framingDistance` against
 * the LIVE canvas aspect, never a bare constant.
 */

/**
 * The aspect the shipped distances (`CAMERA_DEFAULT_FOCUS_DISTANCE`, `CAMERA_MAX_DISTANCE`) were
 * tuned at: 1280×720.
 */
export const FRAMING_REF_ASPECT = 16 / 9

/**
 * PURE. Distance that frames the same world extent at a narrower aspect than
 * `FRAMING_REF_ASPECT`.
 *
 * `aspect` is clamped away from 0 so a degenerate (zero-height) measurement can't produce
 * `Infinity`/`NaN` — callers pass the live canvas `width / height`.
 */
export function framingDistance(base: number, aspect: number): number {
  return base * Math.max(1, FRAMING_REF_ASPECT / Math.max(aspect, 0.0001))
}
