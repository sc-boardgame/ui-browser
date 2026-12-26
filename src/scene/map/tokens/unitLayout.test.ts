import { describe, it, expect } from 'vitest'
import {
  clampToBounds,
  relaxUnitLayout,
  type AreaBounds,
  type LayoutUnit,
  type Point,
} from './unitLayout'

const BOUNDS: AreaBounds = { center: { x: 0, z: 0 }, radius: 3 }

function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.z - b.z)
}

function within(p: Point, bounds: AreaBounds, eps = 1e-9): boolean {
  return dist(p, bounds.center) <= bounds.radius + eps
}

describe('clampToBounds', () => {
  it('leaves a point already inside the circle unchanged', () => {
    const p = { x: 1, z: 1 }
    expect(clampToBounds(p, BOUNDS)).toEqual(p)
  })

  it('leaves a point exactly on the boundary unchanged', () => {
    const p = { x: 3, z: 0 }
    expect(clampToBounds(p, BOUNDS)).toEqual(p)
  })

  it('rescales a point outside the circle back onto it, same direction', () => {
    const p = { x: 6, z: 0 }
    const out = clampToBounds(p, BOUNDS)
    expect(out.x).toBeCloseTo(3, 9)
    expect(out.z).toBeCloseTo(0, 9)
  })

  it('rescales an off-axis point along the same radial direction', () => {
    const p = { x: 6, z: 6 } // distance 6*sqrt(2) from origin, well outside radius 3
    const out = clampToBounds(p, BOUNDS)
    expect(dist(out, BOUNDS.center)).toBeCloseTo(3, 9)
    // same direction: out.x / out.z ratio matches p.x / p.z
    expect(out.x / out.z).toBeCloseTo(p.x / p.z, 9)
  })

  it('respects a non-origin bounds center', () => {
    const bounds: AreaBounds = { center: { x: 10, z: -5 }, radius: 2 }
    const out = clampToBounds({ x: 20, z: -5 }, bounds)
    expect(out.x).toBeCloseTo(12, 9)
    expect(out.z).toBeCloseTo(-5, 9)
  })

  it('leaves a point exactly at the center unchanged (no direction to rescale along)', () => {
    const out = clampToBounds({ x: 0, z: 0 }, BOUNDS)
    expect(out).toEqual({ x: 0, z: 0 })
  })
})

describe('relaxUnitLayout — single unit', () => {
  it('a single unit is unmoved (already inside bounds)', () => {
    const units: LayoutUnit[] = [{ id: 'a', pos: { x: 0.5, z: 0.2 }, radius: 0.3 }]
    const out = relaxUnitLayout(units, BOUNDS)
    expect(out.get('a')).toEqual({ x: 0.5, z: 0.2 })
  })

  it('a single unit seeded outside bounds is clamped inside', () => {
    const units: LayoutUnit[] = [{ id: 'a', pos: { x: 100, z: 0 }, radius: 0.3 }]
    const out = relaxUnitLayout(units, BOUNDS)
    expect(within(out.get('a')!, BOUNDS)).toBe(true)
  })
})

describe('relaxUnitLayout — resolves overlap', () => {
  it('two coincident units end up separated by at least the sum of their radii', () => {
    const units: LayoutUnit[] = [
      { id: 'a', pos: { x: 0, z: 0 }, radius: 0.3 },
      { id: 'b', pos: { x: 0, z: 0 }, radius: 0.3 },
    ]
    const out = relaxUnitLayout(units, BOUNDS)
    const d = dist(out.get('a')!, out.get('b')!)
    expect(d).toBeGreaterThanOrEqual(0.6 - 1e-6)
  })

  it('two overlapping units (partial overlap) end up non-overlapping', () => {
    const units: LayoutUnit[] = [
      { id: 'a', pos: { x: -0.1, z: 0 }, radius: 0.5 },
      { id: 'b', pos: { x: 0.1, z: 0 }, radius: 0.5 },
    ]
    const out = relaxUnitLayout(units, BOUNDS)
    const d = dist(out.get('a')!, out.get('b')!)
    expect(d).toBeGreaterThanOrEqual(1.0 - 1e-6)
  })

  it('honors an explicit margin beyond bare touching', () => {
    const units: LayoutUnit[] = [
      { id: 'a', pos: { x: 0, z: 0 }, radius: 0.5 },
      { id: 'b', pos: { x: 0, z: 0 }, radius: 0.5 },
    ]
    const out = relaxUnitLayout(units, BOUNDS, { margin: 0.2 })
    const d = dist(out.get('a')!, out.get('b')!)
    expect(d).toBeGreaterThanOrEqual(1.2 - 1e-6)
  })

  it('a cluster of many coincident units ends up pairwise non-overlapping', () => {
    const units: LayoutUnit[] = Array.from({ length: 6 }, (_, i) => ({
      id: `u${i}`,
      pos: { x: 0, z: 0 },
      radius: 0.25,
    }))
    const out = relaxUnitLayout(units, BOUNDS)
    for (let i = 0; i < units.length; i++) {
      for (let j = i + 1; j < units.length; j++) {
        const d = dist(out.get(`u${i}`)!, out.get(`u${j}`)!)
        expect(d).toBeGreaterThanOrEqual(0.5 - 1e-6)
      }
    }
  })
})

describe('relaxUnitLayout — stays within bounds', () => {
  it('every output position stays inside the given circular bounds', () => {
    const units: LayoutUnit[] = Array.from({ length: 8 }, (_, i) => ({
      id: `u${i}`,
      pos: { x: 0, z: 0 },
      radius: 0.4,
    }))
    const out = relaxUnitLayout(units, BOUNDS)
    for (const p of out.values()) {
      expect(within(p, BOUNDS)).toBe(true)
    }
  })

  it('a small-radius bounds still clamps every unit inside even without full convergence', () => {
    // Many large units in a tiny area: cannot all be spaced apart without overlap, but every
    // position must still be a legal point inside the bounds.
    const units: LayoutUnit[] = Array.from({ length: 10 }, (_, i) => ({
      id: `u${i}`,
      pos: { x: 0, z: 0 },
      radius: 1,
    }))
    const tinyBounds: AreaBounds = { center: { x: 0, z: 0 }, radius: 0.5 }
    const out = relaxUnitLayout(units, tinyBounds, { maxIterations: 60 })
    for (const p of out.values()) {
      expect(within(p, tinyBounds)).toBe(true)
    }
  })
})

describe('relaxUnitLayout — bigger units get pushed further apart', () => {
  it('two large-radius units settle farther apart than two small-radius units', () => {
    const small: LayoutUnit[] = [
      { id: 'a', pos: { x: 0, z: 0 }, radius: 0.2 },
      { id: 'b', pos: { x: 0, z: 0 }, radius: 0.2 },
    ]
    const big: LayoutUnit[] = [
      { id: 'a', pos: { x: 0, z: 0 }, radius: 1.0 },
      { id: 'b', pos: { x: 0, z: 0 }, radius: 1.0 },
    ]
    const outSmall = relaxUnitLayout(small, BOUNDS)
    const outBig = relaxUnitLayout(big, BOUNDS)
    const dSmall = dist(outSmall.get('a')!, outSmall.get('b')!)
    const dBig = dist(outBig.get('a')!, outBig.get('b')!)
    expect(dBig).toBeGreaterThan(dSmall)
  })

  it('a big unit paired with a small one is pushed further from a same-size pair of the small one', () => {
    const uniform: LayoutUnit[] = [
      { id: 'a', pos: { x: 0, z: 0 }, radius: 0.2 },
      { id: 'b', pos: { x: 0, z: 0 }, radius: 0.2 },
    ]
    const mixed: LayoutUnit[] = [
      { id: 'a', pos: { x: 0, z: 0 }, radius: 0.2 },
      { id: 'b', pos: { x: 0, z: 0 }, radius: 1.0 },
    ]
    const outUniform = relaxUnitLayout(uniform, BOUNDS)
    const outMixed = relaxUnitLayout(mixed, BOUNDS)
    const dUniform = dist(outUniform.get('a')!, outUniform.get('b')!)
    const dMixed = dist(outMixed.get('a')!, outMixed.get('b')!)
    expect(dMixed).toBeGreaterThan(dUniform)
  })
})

describe('relaxUnitLayout — pinned units', () => {
  it('a pinned unit never moves; the overlapping non-pinned unit yields the full overlap', () => {
    const units: LayoutUnit[] = [
      { id: 'anchor', pos: { x: 0, z: 0 }, radius: 0.3, pinned: true },
      { id: 'other', pos: { x: 0.1, z: 0 }, radius: 0.3 },
    ]
    const out = relaxUnitLayout(units, BOUNDS)
    expect(out.get('anchor')).toEqual({ x: 0, z: 0 })
    const d = dist(out.get('anchor')!, out.get('other')!)
    expect(d).toBeGreaterThanOrEqual(0.6 - 1e-6)
  })

  it('multiple non-pinned units all yield around one pinned anchor', () => {
    const units: LayoutUnit[] = [
      { id: 'anchor', pos: { x: 0, z: 0 }, radius: 0.3, pinned: true },
      { id: 'b', pos: { x: 0, z: 0 }, radius: 0.3 },
      { id: 'c', pos: { x: 0, z: 0 }, radius: 0.3 },
    ]
    const out = relaxUnitLayout(units, BOUNDS)
    expect(out.get('anchor')).toEqual({ x: 0, z: 0 })
    expect(dist(out.get('anchor')!, out.get('b')!)).toBeGreaterThanOrEqual(0.6 - 1e-6)
    expect(dist(out.get('anchor')!, out.get('c')!)).toBeGreaterThanOrEqual(0.6 - 1e-6)
    expect(dist(out.get('b')!, out.get('c')!)).toBeGreaterThanOrEqual(0.6 - 1e-6)
  })

  it('two overlapping pinned units are left exactly as seeded (neither can move)', () => {
    const units: LayoutUnit[] = [
      { id: 'a', pos: { x: 0, z: 0 }, radius: 0.5, pinned: true },
      { id: 'b', pos: { x: 0.1, z: 0 }, radius: 0.5, pinned: true },
    ]
    const out = relaxUnitLayout(units, BOUNDS)
    expect(out.get('a')).toEqual({ x: 0, z: 0 })
    expect(out.get('b')).toEqual({ x: 0.1, z: 0 })
  })

  it('an unpinned pair still splits the overlap evenly (baseline, no pin involved)', () => {
    const units: LayoutUnit[] = [
      { id: 'a', pos: { x: -0.05, z: 0 }, radius: 0.3 },
      { id: 'b', pos: { x: 0.05, z: 0 }, radius: 0.3 },
    ]
    const out = relaxUnitLayout(units, BOUNDS)
    const pa = out.get('a')!
    const pb = out.get('b')!
    // symmetric about the original midpoint (x=0)
    expect(pa.x).toBeCloseTo(-pb.x, 9)
  })
})

describe('relaxUnitLayout — determinism', () => {
  it('the same input always produces the same output', () => {
    const units: LayoutUnit[] = [
      { id: 'a', pos: { x: 0, z: 0 }, radius: 0.4 },
      { id: 'b', pos: { x: 0.05, z: 0 }, radius: 0.6 },
      { id: 'c', pos: { x: 0, z: 0.05 }, radius: 0.3 },
    ]
    const out1 = relaxUnitLayout(units, BOUNDS)
    const out2 = relaxUnitLayout(
      units.map((u) => ({ ...u, pos: { ...u.pos } })),
      { center: { ...BOUNDS.center }, radius: BOUNDS.radius },
    )
    for (const u of units) {
      expect(out2.get(u.id)).toEqual(out1.get(u.id))
    }
  })
})

describe('relaxUnitLayout — converges / terminates', () => {
  it('does not exceed maxIterations worth of work and returns promptly for a large cluster', () => {
    const units: LayoutUnit[] = Array.from({ length: 20 }, (_, i) => ({
      id: `u${i}`,
      pos: { x: 0, z: 0 },
      radius: 0.15,
    }))
    const start = Date.now()
    const out = relaxUnitLayout(units, BOUNDS, { maxIterations: 60 })
    expect(Date.now() - start).toBeLessThan(1000)
    expect(out.size).toBe(20)
  })

  it('a pathologically over-packed bounds still terminates (no infinite loop) within a low iteration cap', () => {
    const units: LayoutUnit[] = Array.from({ length: 15 }, (_, i) => ({
      id: `u${i}`,
      pos: { x: 0, z: 0 },
      radius: 2, // radius alone already exceeds the bounds radius
    }))
    const out = relaxUnitLayout(units, BOUNDS, { maxIterations: 5 })
    expect(out.size).toBe(15)
    for (const p of out.values()) {
      expect(within(p, BOUNDS)).toBe(true)
    }
  })
})

describe('relaxUnitLayout — preserves all ids, none dropped or duplicated', () => {
  it('returns exactly one entry per input unit', () => {
    const units: LayoutUnit[] = Array.from({ length: 7 }, (_, i) => ({
      id: `u${i}`,
      pos: { x: i * 0.01, z: 0 },
      radius: 0.2,
    }))
    const out = relaxUnitLayout(units, BOUNDS)
    expect(out.size).toBe(7)
    for (const u of units) expect(out.has(u.id)).toBe(true)
  })
})
