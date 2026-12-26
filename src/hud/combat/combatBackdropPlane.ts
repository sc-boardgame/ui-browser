/**
 * combatBackdropPlane — where the ONE combat backdrop plane goes, and how the 2D image is fitted
 * onto it (Iteration 8, single-plane-backdrop task).
 *
 * Pure, no React, no `three` — the same import budget `combatSceneLayout.ts` keeps, and for the same
 * reason: this is geometry, it should be testable in milliseconds with no canvas. `CombatBackdrop.tsx`
 * is the only caller; `CombatBackdrop.test.tsx` is where both functions below are tested (colocated
 * with the component whose acceptance they are part of, rather than in a second file that would have
 * to re-import the same camera fixtures).
 *
 * **It lives in its own module rather than in `CombatBackdrop.tsx` for a mechanical reason, not a
 * stylistic one**: `.oxlintrc.json` sets `react/only-export-components` with
 * `allowConstantExport: true`, i.e. a `.tsx` component file may export constants but not functions.
 * That rule is the codebase's existing statement of the convention every other pure helper here
 * already follows (`combatSceneLayout.ts`, `combatPan.ts`, `combatDrop.ts`, `combatCardGeometry.ts`,
 * `combatBackdropArt.ts`).
 *
 * See `CombatBackdrop.tsx`'s header for the *design* — what the backdrop images actually contain,
 * why the plane is camera-facing, and where the painted ground line ends up relative to units
 * standing at `y = 0`. This file is just the arithmetic that header describes.
 */
import {
  combatCameraPosition,
  combatCameraTarget,
  combatPanLimit,
  visibleHalfWidth,
} from './combatSceneLayout'

/**
 * Fractional bleed past the exact frame extent, both axes. Pure insurance against float error and
 * device-pixel-ratio rounding leaving a one-pixel line of clear colour along an edge; 2% of a quad
 * that is already the cheapest thing in the scene (two triangles, unlit, one texture fetch). It does
 * NOT cost image: the cover crop is computed against the plane's real aspect, and a uniform 2% on
 * both axes leaves that aspect unchanged.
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
 * `COMBAT_BATTLEFIELD_MIN_H_PX` already has with `CombatViewport.css`. Here there IS a test:
 * `CombatBackdrop.test.tsx` asserts the plane's farthest CORNER stays inside this at the worst
 * reachable row count and aspect. A plane past `far` is clipped away entirely — i.e. no background
 * at all, not a subtle defect.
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
 * `halfExtentX`, on a canvas of `aspect`. TOTAL — every degenerate input degrades to a finite plane.
 *
 * Every camera quantity is taken from `combatSceneLayout.ts`'s OWN `combatCameraPosition` /
 * `combatCameraTarget` / `visibleHalfWidth` rather than re-derived from the elevation and FOV
 * constants. That module's load-bearing principle is *"one module owns the camera constants and the
 * screen↔world mapping, so the two can never disagree"*, and re-deriving `sin`/`cos`/`tan` here
 * would be a second copy of the camera — the exact failure `stagingLayout.ts`'s header records.
 * Concretely:
 *
 *  - `sin e` and `cos e` are read straight off the normalized forward vector (`-forward.y`,
 *    `-forward.z`);
 *  - `tan(fov/2)` is `visibleHalfWidth(1, 1)` — that function is exactly
 *    `distance · tan(fov/2) · aspect`, so at distance 1 and aspect 1 it *is* the tangent;
 *  - the safe-distance guard (0 / negative / NaN → the design distance) is INHERITED from
 *    `combatCameraPosition` rather than re-implemented: `d` below is recovered as the length of
 *    `target − camera`, which is the distance the camera actually used.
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

  // The along-axis depth of the ground point at the TOP EDGE of frame — the farthest of the
  // `y = 0` plane the camera can see at all. Solving `cameraY + t * rayY = 0` for the top-edge ray
  // `forward + up * tan(fov/2)` gives `t = d * sin e / (sin e - cos e * tan(fov/2))`. Any point with
  // `y >= 0` deeper than this projects ABOVE the top of frame (raising y only reduces along-axis
  // depth), which is what makes a plane placed past it strictly behind everything visible.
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
 * CSS `background-size: cover`, expressed as a UV transform: the largest centred sub-rectangle of a
 * `imageAspect` image that has the plane's aspect, so the picture fills the quad **at its own aspect
 * ratio** and the excess is cropped rather than squashed.
 *
 * Done on the texture rather than on the geometry deliberately — the quad has to stay exactly
 * frame-shaped for the coverage proof to hold, so the fitting has to happen on the other side.
 *
 * Exactly one axis is ever cropped (`repeat` < 1 on that axis, 1 on the other), and the offset
 * centres the kept band. TOTAL: a non-finite or non-positive image aspect (a texture that loaded
 * without an `image` — which is what a bare `new THREE.Texture()` is) falls back to the plane's own
 * aspect, i.e. no crop at all, so a `NaN` can never reach a UV transform.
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
