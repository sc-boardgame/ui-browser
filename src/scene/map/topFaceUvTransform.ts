/**
 * Derives, from a `World*.obj` variant's own top-face geometry, the affine transform
 * between that face's UV coordinates and planet-LOCAL (x, z) — the missing piece behind
 * the order-marker/area-marker "off by a bit, differently per connector type" bug.
 *
 * ROOT CAUSE (see docs/agents/tasks/ for the full writeup): `Planet.tsx`'s art (the planet
 * JPG) is textured onto the model's top face using UVs that were unwrapped SEPARATELY per
 * `World*.obj` variant (one Blender file per connector combo — `WorldLR.obj`, `WorldULD.obj`,
 * ...). Every variant's unwrap turns out to be a pure uniform SCALE + OFFSET (no rotation, no
 * shear — verified by fitting all 8 shipped variants: max residual ~1e-6 world units) of the
 * form
 *
 *   rawU = u0 + scale · x
 *   rawV = v0 − scale · z
 *
 * but `u0`, `v0` (which raw UV the disc's own LOCAL origin lands on) and `scale` (UV units per
 * local unit) are NOT the same across variants — `u0`/`v0` drift a few percent off image-center
 * (0.5, 0.5) and `scale` varies by roughly ±10%, because each variant's UV atlas has to budget
 * different amounts of extra room for whichever stub tips that variant actually has (see
 * `useWorldModel.ts`'s header on how the stub tips sample the art's black corners). The old
 * code (`areas.ts`'s `artToLocal`, reused by the order marker) assumed a SINGLE fixed transform
 * (`u0 = v0 = 0.5`, `scale` baked out of `PLANET_DISC_RADIUS`) for every model — correct only
 * for whichever one variant that constant happened to be screenshot-tuned against, and
 * increasingly wrong for every other connector type. That mismatch is exactly what shows up as
 * "the order marker is off, and the amount/direction differs by planet" (it's really "differs
 * by which `World*.obj` the planet uses").
 *
 * Because `u0`/`v0`/`scale` are a per-variant fact about the model's own authored UVs — not
 * something a screenshot pass can tune away — this module DERIVES them straight from the
 * already-loaded top-face geometry via a simple per-axis least-squares fit (no rotation term
 * needed, since the fit shows none exists). `useWorldModel.ts` computes this once per variant
 * (cached alongside `topGeo`/`restGeo`); `Planet.tsx` threads the result to anything that needs
 * to place a marker at an exact painted-art position (currently: `OrderMarkerStack`).
 *
 * Kept three-independent (plain `{x,z,u,v}` points, no `THREE.BufferGeometry` import) so it's
 * unit-testable without a WebGL/loader context — mirrors `unitModelGeometry.ts`'s split between
 * pure math (this file) and the three.js-owning caller (`useWorldModel.ts`).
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
 * Fits `rawU = u0 + scale·x` and `rawV = v0 − scale·z` independently (ordinary least squares
 * per axis) against every top-face (position, uv) pair. Valid because the real models have no
 * rotation/shear cross-term between the axes (see file header) — a per-axis fit is simpler than
 * a full 2x3 affine solve and gives the identical result when that cross-term is ~0.
 *
 * Degenerates gracefully (falls back to an identity-ish transform, mirroring
 * `unitModelTransform`'s zero-height fallback) if handed too few/degenerate points — should
 * never happen for a real model, but keeps this safe to call speculatively.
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
  // Average the two magnitude estimates (they agree to ~1e-6 on every shipped model) rather
  // than trusting either axis alone.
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
