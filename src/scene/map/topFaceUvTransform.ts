/**
 * Derives, from a `World*.obj` variant's own top-face geometry, the affine transform between
 * that face's UV coordinates and planet-LOCAL (x, z) — the missing piece behind the
 * order-marker/area-marker "off by a bit, differently per connector type" bug.
 */

export interface TopFaceUvPoint {
  x: number
  z: number
  u: number
  v: number
}

export interface TopFaceUvTransform {
  /** Raw UV at the disc's own local origin (x = 0, z = 0). */
  u0: number
  v0: number
  /** UV units per local unit (same magnitude on both axes — see file header). */
  scale: number
}

/** Below this position-variance, treat the fit as degenerate (avoid dividing by ~0). */
const MIN_VARIANCE = 1e-9

/**
 * Fits `rawU = u0 + scale·x` and `rawV = v0 − scale·z` independently (ordinary least squares per
 * axis) against every top-face (position, uv) pair. Valid because the real models have no
 * rotation/shear cross-term between the axes — a per-axis fit is simpler than a full 2x3 affine
 * solve and gives the identical result when that cross-term is ~0.
 */
export function deriveTopFaceUvTransform(points: readonly TopFaceUvPoint[]): TopFaceUvTransform {
  const n = points.length
  if (n === 0) return { u0: 0.5, v0: 0.5, scale: 1 }

  let sumX = 0
  let sumZ = 0
  let sumU = 0
  let sumV = 0
  let sumXU = 0
  let sumZV = 0
  let sumXX = 0
  let sumZZ = 0
  for (const p of points) {
    sumX += p.x
    sumZ += p.z
    sumU += p.u
    sumV += p.v
    sumXU += p.x * p.u
    sumZV += p.z * p.v
    sumXX += p.x * p.x
    sumZZ += p.z * p.z
  }
  const meanX = sumX / n
  const meanZ = sumZ / n
  const meanU = sumU / n
  const meanV = sumV / n
  const varX = sumXX / n - meanX * meanX
  const varZ = sumZZ / n - meanZ * meanZ
  const covXU = sumXU / n - meanX * meanU
  const covZV = sumZV / n - meanZ * meanV

  const slopeU = varX > MIN_VARIANCE ? covXU / varX : 0 // ≈ +scale
  const slopeV = varZ > MIN_VARIANCE ? covZV / varZ : 0 // ≈ −scale
  const scale = (slopeU - slopeV) / 2

  if (!Number.isFinite(scale) || Math.abs(scale) < MIN_VARIANCE) {
    return { u0: 0.5, v0: 0.5, scale: 1 }
  }

  const u0 = meanU - slopeU * meanX
  const v0 = meanV - slopeV * meanZ
  return { u0, v0, scale }
}

/**
 * Converts a raw-image UV fraction (u = image right, v = image up — the JPG's own pixel
 * fractions; NOT pre-centered/normalized) into planet-LOCAL (x, z), using a model's own
 * derived transform. This is the per-model-correct replacement for `areas.ts`'s
 * `artToLocal` for anything that must land on an exact painted art position.
 */
export function imageUvToLocal(
  imgU: number,
  imgV: number,
  transform: TopFaceUvTransform,
): { x: number; z: number } {
  return {
    x: (imgU - transform.u0) / transform.scale,
    z: -(imgV - transform.v0) / transform.scale,
  }
}
