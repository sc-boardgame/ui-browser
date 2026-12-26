/**
 * The Staging canvas's own camera + ground geometry + per-kind model sizing — pure, colocated-
 * tested, and the single source of truth `StagingCanvas.tsx` renders from.
 */

/** Where the Staging camera looks — the ground-plane point at the centre of the panel. */
export const STAGING_CAMERA_TARGET: readonly [number, number, number] = [0, 0, 0]

/** Camera elevation above the ground plane, in degrees — 75° (was ~35°). */
export const STAGING_CAMERA_ELEVATION_DEG = 75

/**
 * Distance from `STAGING_CAMERA_TARGET` to the camera — unchanged from the shipped camera's own
 * ~3.6, so raising the elevation reframes the ground without also changing how much of it fits.
 */
export const STAGING_CAMERA_DISTANCE = 3.6

/** Vertical field of view, degrees — unchanged from the shipped canvas. */
export const STAGING_CAMERA_FOV = 42

/** The camera's world position, derived from the three constants above. */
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
 * - **3D pieces and small markers** (`unit`, `worker`, `transport`) — 2.5×, so a unit token goes
 *   from ~4% of the panel's width to ~10%.
 * - **Flat marker/card faces** (`module`, `base`, `building`, `technology`) — more, because the
 *   thing being read IS the printed face: a building's own level art, a technology card's rules
 *   text.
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
