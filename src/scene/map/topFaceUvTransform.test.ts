import { describe, expect, it } from 'vitest'
import {
  deriveTopFaceUvTransform,
  imageUvToLocal,
  type TopFaceUvPoint,
  type TopFaceUvTransform,
} from './topFaceUvTransform'

/** Builds synthetic top-face samples for a known (u0, v0, scale), the way a real
 *  `World*.obj`'s top face would (rawU = u0 + scale·x, rawV = v0 − scale·z), across a grid
 *  of local points — mirrors the disc-plus-stub-tip spread a real model has. */
function samplePoints(u0: number, v0: number, scale: number): TopFaceUvPoint[] {
  const points: TopFaceUvPoint[] = []
  for (let x = -2.5; x <= 2.5; x += 0.5) {
    for (let z = -2.5; z <= 2.5; z += 0.5) {
      points.push({ x, z, u: u0 + scale * x, v: v0 - scale * z })
    }
  }
  return points
}

describe('deriveTopFaceUvTransform', () => {
  it('recovers an exact (u0, v0, scale) from noiseless samples — centered case', () => {
    const t = deriveTopFaceUvTransform(samplePoints(0.5, 0.5, 0.18))
    expect(t.u0).toBeCloseTo(0.5, 9)
    expect(t.v0).toBeCloseTo(0.5, 9)
    expect(t.scale).toBeCloseTo(0.18, 9)
  })

  it('recovers an exact transform for an off-center model (real models drift a few % off 0.5)', () => {
    // WorldULD.obj's real fitted values (see file header derivation), reused verbatim here
    // as a regression lock so a future refactor can't silently change the fit's math.
    const t = deriveTopFaceUvTransform(samplePoints(0.5404, 0.50415, 0.19115))
    expect(t.u0).toBeCloseTo(0.5404, 9)
    expect(t.v0).toBeCloseTo(0.50415, 9)
    expect(t.scale).toBeCloseTo(0.19115, 9)
  })

  it('two distinct models with different (u0, v0, scale) each recover their OWN transform, not a blended one', () => {
    // Real fitted values for two shipped variants (see file header derivation) — LR's v0
    // and ULD's u0/scale all differ meaningfully from one another.
    const lr = deriveTopFaceUvTransform(samplePoints(0.49959, 0.52469, 0.1998))
    const uld = deriveTopFaceUvTransform(samplePoints(0.5404, 0.50415, 0.19115))
    expect(lr.u0).not.toBeCloseTo(uld.u0, 2)
    expect(lr.v0).not.toBeCloseTo(uld.v0, 2)
    expect(lr.scale).not.toBeCloseTo(uld.scale, 2)
  })

  it('falls back to an identity-ish transform on empty input (no divide-by-zero/NaN)', () => {
    const t = deriveTopFaceUvTransform([])
    expect(Number.isFinite(t.u0)).toBe(true)
    expect(Number.isFinite(t.v0)).toBe(true)
    expect(Number.isFinite(t.scale)).toBe(true)
    expect(t.scale).toBe(1)
  })

  it('falls back to an identity-ish transform on degenerate (all-same-point) input', () => {
    const t = deriveTopFaceUvTransform([
      { x: 0, z: 0, u: 0.5, v: 0.5 },
      { x: 0, z: 0, u: 0.5, v: 0.5 },
    ])
    expect(Number.isFinite(t.scale)).toBe(true)
    expect(t.scale).toBe(1)
  })

  it('is unaffected by a uniform z-offset in only one axis (per-axis fit, no cross term)', () => {
    // Points where x and z are correlated should still recover the right transform, since
    // real models have no rotation/shear term (verified against every shipped World*.obj).
    const points: TopFaceUvPoint[] = []
    for (let x = -2; x <= 2; x += 0.5) {
      const z = x // perfectly correlated x/z, the adversarial case for a naive per-axis fit
      points.push({ x, z, u: 0.5 + 0.2 * x, v: 0.5 - 0.2 * z })
    }
    const t = deriveTopFaceUvTransform(points)
    expect(t.u0).toBeCloseTo(0.5, 9)
    expect(t.v0).toBeCloseTo(0.5, 9)
    expect(t.scale).toBeCloseTo(0.2, 9)
  })
})

describe('imageUvToLocal', () => {
  const identity: TopFaceUvTransform = { u0: 0.5, v0: 0.5, scale: 1 }

  it('maps the transform origin (u0, v0) to local (0, 0)', () => {
    const t: TopFaceUvTransform = { u0: 0.34, v0: 0.29, scale: 0.18 }
    const p = imageUvToLocal(t.u0, t.v0, t)
    expect(p.x).toBeCloseTo(0, 9)
    expect(p.z).toBeCloseTo(0, 9)
  })

  it('maps +u to +x and +v to −z (image-up is local "back")', () => {
    const byU = imageUvToLocal(0.6, 0.5, identity)
    expect(byU.x).toBeCloseTo(0.1, 9)
    expect(byU.z).toBeCloseTo(0, 9)

    const byV = imageUvToLocal(0.5, 0.6, identity)
    expect(byV.x).toBeCloseTo(0, 9)
    expect(byV.z).toBeCloseTo(-0.1, 9)
  })

  it('divides by scale (a smaller model scale ⇒ a larger local excursion for the same raw UV delta)', () => {
    const coarse: TopFaceUvTransform = { u0: 0.5, v0: 0.5, scale: 0.1 }
    const fine: TopFaceUvTransform = { u0: 0.5, v0: 0.5, scale: 0.2 }
    const pCoarse = imageUvToLocal(0.6, 0.5, coarse)
    const pFine = imageUvToLocal(0.6, 0.5, fine)
    expect(Math.abs(pCoarse.x)).toBeGreaterThan(Math.abs(pFine.x))
  })

  it('round-trips through deriveTopFaceUvTransform on synthetic data: local(u0,v0,scale) reconstructs the sample grid', () => {
    const t = deriveTopFaceUvTransform(samplePoints(0.4, 0.6, 0.19))
    // A raw UV point that was generated from local (1.2, -0.7) should map back to it.
    const rawU = 0.4 + 0.19 * 1.2
    const rawV = 0.6 - 0.19 * -0.7
    const local = imageUvToLocal(rawU, rawV, t)
    expect(local.x).toBeCloseTo(1.2, 6)
    expect(local.z).toBeCloseTo(-0.7, 6)
  })
})
