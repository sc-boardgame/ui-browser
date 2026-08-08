/**
 * Aspect-aware map-camera framing (Iteration 13, M6, docs/agents/tasks/iteration13/
 * 03-scaling-and-fit.md §7).
 *
 * `CAMERA_DEFAULT_FOCUS_DISTANCE` and `CAMERA_MAX_DISTANCE` (`scene/constants.ts`, FROZEN — see
 * that file's header) were tuned at a single aspect: "~4 planets comfortably visible... on a
 * 1280+ wide viewport", i.e. 16:9-ish. At a portrait phone aspect the same distance frames only
 * ~1 planet — the map "works" but the player cannot see the board. This is a FRAMING change, not
 * a camera-behavior change: same tilt, same FOV, same controls, pointed further back so the same
 * world extent stays on screen at a narrower aspect.
 *
 * `scene/constants.ts` stays frozen as the BASE values this module multiplies — exactly the
 * discipline `scene/lib/orbit.ts` used when azimuth became user-controllable without touching the
 * frozen `CAMERA_OFFSET`/`CAMERA_TILT_DEG`. `cameraController.ts` is the sole consumer: it feeds
 * `CAMERA_DEFAULT_FOCUS_DISTANCE` (initial distance) and `CAMERA_MAX_DISTANCE` (the dolly-out
 * clamp) through `framingDistance` against the LIVE canvas aspect, never a bare constant.
 *
 * `CAMERA_MIN_DISTANCE` (how close the camera can dolly in) is deliberately NOT run through this
 * — it is a near-clip/legibility floor, unrelated to how much world extent is visible, so a
 * narrower aspect has no reason to change it.
 */

/** The aspect the shipped distances (`CAMERA_DEFAULT_FOCUS_DISTANCE`, `CAMERA_MAX_DISTANCE`) were
 *  tuned at: 1280×720. */
export const FRAMING_REF_ASPECT = 16 / 9

/**
 * PURE. Distance that frames the same world extent at a narrower aspect than
 * `FRAMING_REF_ASPECT`. Never returns less than `base` — a viewport at or wider than the
 * reference aspect is already correctly framed and is returned unchanged (exactly, at
 * `aspect === FRAMING_REF_ASPECT`).
 *
 * `aspect` is clamped away from 0 so a degenerate (zero-height) measurement can't produce
 * `Infinity`/`NaN` — callers pass the live canvas `width / height`.
 */
export function framingDistance(base: number, aspect: number): number {
  return base * Math.max(1, FRAMING_REF_ASPECT / Math.max(aspect, 0.0001))
}
