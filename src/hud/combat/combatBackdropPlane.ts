/**
 * combatBackdropPlane — where the ONE combat backdrop plane goes, and how the 2D image is fitted
 * onto it (single-plane-backdrop task).
 *
 * `CombatBackdrop.tsx` is the only caller; `CombatBackdrop.test.tsx` is where both functions
 * below are tested (colocated with the component whose acceptance they are part of, rather than
 * in a second file that would have to re-import the same camera fixtures).
 */
import {
  combatCameraPosition,
  combatCameraTarget,
  combatPanLimit,
  visibleHalfWidth,
} from './combatSceneLayout'

/**
 * Fractional bleed past the exact frame extent, both axes. Pure insurance against float error
 * and device-pixel-ratio rounding leaving a one-pixel line of clear colour along an edge; 2% of
 * a quad that is already the cheapest thing in the scene (two triangles, unlit, one texture
 * fetch).
 */
export const BACKDROP_OVERSCAN = 1.02

/**
 * Fractional clearance past the visible ground horizon (`CombatBackdrop.tsx`'s header, "Depth").
 * The horizon depth is a *supremum* — a ground point exactly at the top edge of frame sits exactly
 * ON it — so the plane is pushed 5% further to keep the comparison strict and leave depth-buffer
 * room. Free: the plane is frame-FITTED, so moving it deeper changes nothing on screen.
 */
export const BACKDROP_DEPTH_CLEARANCE = 1.05

/**
 * The depth budget the backdrop plane must fit inside, world units — **hand-mirrored from
 * `CombatScene.tsx`'s `<Canvas camera={{ far: 100 }}>`**, whose own comment names this constant.
 * The same one-number-in-two-places-with-a-comment-on-both-sides arrangement
 * `COMBAT_BATTLEFIELD_MIN_H_PX` already has with `CombatViewport.css`.
 */
export const BACKDROP_FAR_BUDGET = 100

/** The plane's placement and size, all derived — nothing here is a hand-written world coordinate. */
export interface CombatBackdropPlane {
  /** World position of the quad's centre — on the camera's view axis, `depth` along it. */
  position: [number, number, number]
  /** Rotation about X, radians (`= -elevation`). Azimuth is fixed at 0, so this is the only
   *  rotation there is; it turns the quad's +Z normal to face the camera exactly. */
  rotationX: number
  /** Full width of the quad, world units. */
  width: number
  /** Full height of the quad, world units. */
  height: number
  /** Along-axis distance from the camera to the plane — the same scalar EVERY point of the plane is
   *  at, which is what makes "everything else in the scene is in front of it" a single comparison
   *  rather than a per-mesh sort. */
  depth: number
}

/**
 * Where the one backdrop plane goes, for a camera at `distance` framing a battlefield of
 * `halfExtentX`, on a canvas of `aspect`. TOTAL — every degenerate input degrades to a finite
 * plane.
 */
export function combatBackdropPlane(
  distance: number,
  aspect: number,
  halfExtentX: number,
  aimZ?: number,
): CombatBackdropPlane {
  const camera = combatCameraPosition(0, distance, aimZ)
  const target = combatCameraTarget(0, aimZ)
  const dx = target[0] - camera[0]
  const dy = target[1] - camera[1]
  const dz = target[2] - camera[2]
  const d = Math.hypot(dx, dy, dz)
  // Degenerate only if the camera sits on its own target, which `safeDistance` already prevents.
  const forward: [number, number, number] = d > 0 ? [dx / d, dy / d, dz / d] : [0, 0, -1]

  const sinE = -forward[1]
  const cosE = -forward[2]
  const tanHalfFov = visibleHalfWidth(1, 1)

  // The along-axis depth of the ground point at the TOP EDGE of frame — the farthest of the `y =
  // 0` plane the camera can see at all. Solving `cameraY + t * rayY = 0` for the top-edge ray
  // `forward + up * tan(fov/2)` gives `t = d * sin e / (sin e - cos e * tan(fov/2))`.
  const denominator = sinE - cosE * tanHalfFov
  // Unreachable with the frozen constants (elevation 34° > fov/2 = 19°, so the top-edge ray still
  // descends and the denominator is ~0.274) — kept because every public function in this corner of
  // the codebase must be TOTAL. The fallback is simply "well behind the deepest row".
  const horizon = denominator > 1e-3 ? (d * sinE) / denominator : d * 3
  const depth = horizon * BACKDROP_DEPTH_CLEARANCE

  return {
    position: [
      camera[0] + forward[0] * depth,
      camera[1] + forward[1] * depth,
      camera[2] + forward[2] * depth,
    ],
    // atan2(forward.y, -forward.z) = atan2(-sin e, cos e) = -e. Rotating the quad's +Z normal by
    // -e about X yields (0, sin e, cos e) — pointing straight back at the camera — and carries the
    // quad's local +X/+Y onto the camera's own right/up vectors, which is what keeps the image
    // undistorted (`CombatBackdrop.tsx`'s header, "Orientation").
    rotationX: Math.atan2(forward[1], -forward[2]),
    // The frustum's own half-extents AT THE PLANE'S DEPTH, plus the camera's full x-axis pan travel
    // (a pan is a pure X translation of the whole frustum, so the extra width it needs is exactly
    // `combatPanLimit`, at any depth). The plane is centred on x = 0 and does NOT follow panX —
    // that is what gives the pan its parallax.
    width:
      2 *
      (visibleHalfWidth(aspect, depth) * BACKDROP_OVERSCAN +
        combatPanLimit(halfExtentX, aspect, d)),
    // `visibleHalfWidth(1, depth)` is `depth * tan(fov/2)` — the half-HEIGHT — with the FOV read
    // from one place and never re-declared here.
    height: 2 * visibleHalfWidth(1, depth) * BACKDROP_OVERSCAN,
    depth,
  }
}

/** A texture sub-rectangle, in THREE's `repeat`/`offset` UV-transform terms. */
export interface BackdropCrop {
  repeat: [number, number]
  offset: [number, number]
}

/**
 * CSS `background-size: cover`, expressed as a UV transform: the largest centred sub-rectangle
 * of a `imageAspect` image that has the plane's aspect, so the picture fills the quad **at its
 * own aspect ratio** and the excess is cropped rather than squashed.
 */
export function backdropCoverCrop(imageAspect: number, planeAspect: number): BackdropCrop {
  const plane = Number.isFinite(planeAspect) && planeAspect > 0 ? planeAspect : 1
  const image = Number.isFinite(imageAspect) && imageAspect > 0 ? imageAspect : plane
  if (image >= plane) {
    // The image is wider than the quad — keep its full height, crop the sides.
    const repeatX = plane / image
    return { repeat: [repeatX, 1], offset: [(1 - repeatX) / 2, 0] }
  }
  // The image is taller than the quad — keep its full width, crop top and bottom.
  const repeatY = image / plane
  return { repeat: [1, repeatY], offset: [0, (1 - repeatY) / 2] }
}
