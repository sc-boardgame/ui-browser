/**
 * The Staging canvas's own camera + ground geometry + per-kind model sizing — pure, colocated-
 * tested, and the single source of truth `StagingCanvas.tsx` renders from.
 *
 * ## Why this module exists: the drop-position offset (reported live)
 *
 * A piece dropped into Staging never landed where it was released. `BuildDragContext` normalizes
 * the release point against the drop area's screen rect (`dropPositionInRect`, 0..1 in SCREEN
 * space), and `StagingCanvas` used to map that normalized pair onto world coordinates LINEARLY —
 * `(x - 0.5) * STAGING_WORLD_WIDTH`, `(y - 0.5) * STAGING_WORLD_DEPTH`. A tilted perspective camera
 * does not project the ground plane linearly onto the screen in either axis, and the world extents
 * those two constants named had nothing to do with what the camera actually framed, so the mapping
 * was wrong twice over: a systematic offset that grew toward the edges, plus a scale mismatch that
 * confined every drop to the middle third of the panel.
 *
 * `stagingGroundPoint` replaces that guess with the exact inverse of the projection: it builds the
 * camera ray through the released point's NDC and intersects it with the ground plane (y = 0). A
 * piece released at a point on screen now renders at exactly that point, at any panel size or
 * aspect. `STAGING_WORLD_WIDTH`/`STAGING_WORLD_DEPTH` are gone entirely — there is no arbitrary
 * world extent left to drift out of agreement with the camera.
 *
 * ## The camera: a much more top-down view (reported live)
 *
 * The shipped camera sat at `[0, 2.1, 3.0]` looking at `(0, 0.12, 0)` — an elevation of ~35°, so
 * flat that the ground's visible depth spanned ~7 world units against ~9 across, squashed into a
 * panel only a fifth as tall as it is wide: markers and cards read as steeply raked slivers. The
 * camera now sits at `STAGING_CAMERA_ELEVATION_DEG` = 65° above the same ground target, at the same
 * viewing distance, so the horizontal framing (and therefore every model's apparent width) is
 * unchanged while the ground reads close to square-on.
 *
 * ## The sizes
 *
 * Every parked piece rendered at its raw scene size — a unit model is `UNIT_MODEL_HEIGHT` (0.374)
 * across a ground the camera frames ~9.4 world units wide, i.e. about 4% of the panel's width, or
 * ~29px in a 730px-wide panel. `STAGING_MODEL_SCALE` multiplies each kind up from there. The
 * factors are deliberately per-FAMILY rather than one number: markers and cards are flat, and a
 * card additionally has to be READABLE (its rules text is the thing a player most needs before
 * spending on it), so they get more than the 3D pieces whose silhouettes already read at a glance.
 */

/** Where the Staging camera looks — the ground-plane point at the centre of the panel. The
 *  shipped camera aimed slightly ABOVE the ground (`(0, 0.12, 0)`), which put the world origin off
 *  the panel's centre; the ground mapping below assumes the target is ON the plane it inverts, so
 *  this is now a genuine ground point. */
export const STAGING_CAMERA_TARGET: readonly [number, number, number] = [0, 0, 0]

/** Camera elevation above the ground plane, in degrees — 75° (was ~35°). Steep enough that the
 *  ground reads close to square-on (the visible ground is ~9.4 world units across by ~2.9 deep, in
 *  a panel whose own aspect is ~3.4 — near-isotropic, where the shipped camera's ~9.4 × ~7.0 was
 *  not), while still short of a degenerate straight-down view, which would flatten every 3D unit
 *  model into an unrecognizable blob seen from directly overhead. */
export const STAGING_CAMERA_ELEVATION_DEG = 75

/** Distance from `STAGING_CAMERA_TARGET` to the camera — unchanged from the shipped camera's own
 *  ~3.6, so raising the elevation reframes the ground without also changing how much of it fits. */
export const STAGING_CAMERA_DISTANCE = 3.6

/** Vertical field of view, degrees — unchanged from the shipped canvas. */
export const STAGING_CAMERA_FOV = 42

/** The camera's world position, derived from the three constants above (it looks down the −Z axis
 *  toward the target, tilted up by the elevation — the same "in front of and above" placement the
 *  shipped camera had, just steeper). */
export const STAGING_CAMERA_POSITION: readonly [number, number, number] = (() => {
  const elevation = (STAGING_CAMERA_ELEVATION_DEG * Math.PI) / 180
  return [
    STAGING_CAMERA_TARGET[0],
    STAGING_CAMERA_TARGET[1] + STAGING_CAMERA_DISTANCE * Math.sin(elevation),
    STAGING_CAMERA_TARGET[2] + STAGING_CAMERA_DISTANCE * Math.cos(elevation),
  ]
})()

type Vec3 = readonly [number, number, number]

function sub(a: Vec3, b: Vec3): [number, number, number] {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

function cross(a: Vec3, b: Vec3): [number, number, number] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

function normalize(v: Vec3): [number, number, number] {
  const len = Math.hypot(v[0], v[1], v[2])
  return len === 0 ? [0, 0, 0] : [v[0] / len, v[1] / len, v[2] / len]
}

/**
 * The ground-plane (y = 0) point a normalized drop position lands on — the exact inverse of the
 * Staging camera's projection, and the whole fix for the reported drop offset.
 *
 * `x`/`y` are the 0..1 SCREEN-space pair `buildComposition.dropPositionInRect` produced from the
 * release point (`y` measured downward from the top of the drop area, as DOM rects are).
 * `aspect` is the live canvas width/height — the mapping genuinely depends on it, which is why it
 * is a parameter rather than a constant: the same normalized drop must land on the same world
 * point whatever the panel's shape.
 *
 * Builds the same basis a `PerspectiveCamera` looking at `STAGING_CAMERA_TARGET` does (forward,
 * right = forward × worldUp, up = right × forward), fires the ray through the point's NDC, and
 * intersects it with y = 0. A ray that never descends (only reachable if the camera were placed
 * at or below the plane) degrades to the target rather than dividing by ~zero — this function
 * never throws and never returns a non-finite coordinate.
 */
export function stagingGroundPoint(x: number, y: number, aspect: number): [number, number, number] {
  const camera = STAGING_CAMERA_POSITION
  const forward = normalize(sub(STAGING_CAMERA_TARGET, camera))
  const right = normalize(cross(forward, [0, 1, 0]))
  const up = cross(right, forward)

  const tanHalfFov = Math.tan((STAGING_CAMERA_FOV * Math.PI) / 360)
  const ndcX = x * 2 - 1
  const ndcY = 1 - y * 2 // NDC +y is UP; the normalized drop pair measures DOWN
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1

  const ray = normalize([
    forward[0] + right[0] * ndcX * tanHalfFov * safeAspect + up[0] * ndcY * tanHalfFov,
    forward[1] + right[1] * ndcX * tanHalfFov * safeAspect + up[1] * ndcY * tanHalfFov,
    forward[2] + right[2] * ndcX * tanHalfFov * safeAspect + up[2] * ndcY * tanHalfFov,
  ])

  if (ray[1] >= -1e-6) return [...STAGING_CAMERA_TARGET] as [number, number, number]
  const t = -camera[1] / ray[1]
  return [camera[0] + ray[0] * t, 0, camera[2] + ray[2] * t]
}

/**
 * Per-kind apparent-size multiplier applied to a parked piece's own scene-sized model — see this
 * file's header for the measured baseline these are multiples OF. Two families:
 *
 *  - **3D pieces and small markers** (`unit`, `worker`, `transport`) — 2.5×, so a unit token goes
 *    from ~4% of the panel's width to ~10%.
 *  - **Flat marker/card faces** (`module`, `base`, `building`, `technology`) — more, because the
 *    thing being read IS the printed face: a building's own level art, a technology card's rules
 *    text.
 *
 * `technology` is the largest of the flat family but NOT simply "the biggest number", because these
 * are multipliers of each kind's OWN base geometry and a card's is not square: a card renders as a
 * full-bleed quad at the printed 1354×2089 ratio (`buildModels.tsx`'s `CardMarker`), so 3.0× puts it
 * at ~13% of the panel's width but ~65% of its depth — comfortably the most screen area of any
 * staged piece, which it can afford, since the cart holds at most ONE technology at a time
 * (`addPlacedItemRespectingSingleSlot`).
 */
export const STAGING_MODEL_SCALE: Readonly<Record<string, number>> = {
  unit: 2.5,
  worker: 2.5,
  transport: 2.5,
  module: 2.8,
  base: 2.8,
  building: 3.2,
  technology: 3.0,
}

/** `STAGING_MODEL_SCALE` lookup with a safe default — an unknown kind renders at the 3D-piece
 *  factor rather than at 1 (which would look like the very bug this replaces) or throwing. */
export function stagingModelScale(kind: string): number {
  return STAGING_MODEL_SCALE[kind] ?? STAGING_MODEL_SCALE.unit
}
