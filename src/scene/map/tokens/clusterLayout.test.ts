import { describe, it, expect } from 'vitest'
import { clusterOffsets } from './clusterLayout'

const STEP = 1.3

function mean(points: { x: number; z: number }[]): { x: number; z: number } {
  const n = points.length
  return {
    x: points.reduce((sum, p) => sum + p.x, 0) / n,
    z: points.reduce((sum, p) => sum + p.z, 0) / n,
  }
}

describe('clusterOffsets — counts', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 9, 10])('returns exactly n=%i offsets', (n) => {
    expect(clusterOffsets(n, STEP)).toHaveLength(n)
  })
  it('returns [] for n <= 0', () => {
    expect(clusterOffsets(0, STEP)).toEqual([])
    expect(clusterOffsets(-3, STEP)).toEqual([])
  })
})

describe('clusterOffsets — centered for every n', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 13])('n=%i is centered at ~(0,0)', (n) => {
    const { x, z } = mean(clusterOffsets(n, STEP))
    expect(x).toBeCloseTo(0, 9)
    expect(z).toBeCloseTo(0, 9)
  })
})

describe('clusterOffsets — n=1 center', () => {
  it('a single token sits at the centroid', () => {
    expect(clusterOffsets(1, STEP)).toEqual([{ x: 0, z: 0 }])
  })
})

describe('clusterOffsets — n=2 side-by-side', () => {
  it('two points differ only in x, symmetric about 0', () => {
    const [a, b] = clusterOffsets(2, STEP)
    expect(a.z).toBe(0)
    expect(b.z).toBe(0)
    expect(a.x).toBeCloseTo(-b.x, 9)
    expect(a.x).not.toBeCloseTo(b.x, 9)
  })
})

describe('clusterOffsets — n=3 triangle (one above two)', () => {
  it('one point has the most-negative z (top); the other two share a larger, equal z', () => {
    const pts = clusterOffsets(3, STEP)
    const sorted = [...pts].sort((p, q) => p.z - q.z)
    const [top, r1, r2] = sorted
    expect(top.z).toBeLessThan(r1.z)
    expect(top.z).toBeLessThan(r2.z)
    expect(r1.z).toBeCloseTo(r2.z, 9)
    expect(Math.abs(top.x)).toBeCloseTo(0, 9)
    expect(r1.x).toBeCloseTo(-r2.x, 9)
  })
})

describe('clusterOffsets — n=4 square, no center point', () => {
  it('is a 2x2 grid with no offset at (0,0)', () => {
    const pts = clusterOffsets(4, STEP)
    for (const p of pts) {
      expect(p.x === 0 && p.z === 0).toBe(false)
    }
    const xs = new Set(pts.map((p) => p.x))
    const zs = new Set(pts.map((p) => p.z))
    expect(xs.size).toBe(2)
    expect(zs.size).toBe(2)
  })
})

describe('clusterOffsets — n=5 dice-5 (center + 4 corners)', () => {
  it('has a center point and four symmetric corners', () => {
    const pts = clusterOffsets(5, STEP)
    const center = pts.find((p) => p.x === 0 && p.z === 0)
    expect(center).toBeDefined()
    const corners = pts.filter((p) => p !== center)
    expect(corners).toHaveLength(4)
    expect(new Set(corners.map((p) => Math.abs(p.x))).size).toBe(1)
    expect(new Set(corners.map((p) => Math.abs(p.z))).size).toBe(1)
  })
})

describe('clusterOffsets — n=6 as a 2x3 grid', () => {
  it('has exactly 2 distinct x values and 3 distinct z values', () => {
    const pts = clusterOffsets(6, STEP)
    expect(new Set(pts.map((p) => p.x)).size).toBe(2)
    expect(new Set(pts.map((p) => p.z)).size).toBe(3)
  })
})

describe('clusterOffsets — n>=7 falls back to a centered row-major grid', () => {
  it('n=9 uses ceil(sqrt(9))=3 columns', () => {
    const pts = clusterOffsets(9, STEP)
    expect(new Set(pts.map((p) => Number(p.x.toFixed(9)))).size).toBe(3)
  })
  it('n=7 (a partial last row) is still exactly centered', () => {
    const { x, z } = mean(clusterOffsets(7, STEP))
    expect(x).toBeCloseTo(0, 9)
    expect(z).toBeCloseTo(0, 9)
  })
})

describe('clusterOffsets — linear in step', () => {
  it.each([1, 2, 3, 4, 5, 6, 9])('doubling step doubles every offset for n=%i', (n) => {
    const a = clusterOffsets(n, STEP)
    const b = clusterOffsets(n, STEP * 2)
    a.forEach((p, i) => {
      expect(b[i].x).toBeCloseTo(p.x * 2, 9)
      expect(b[i].z).toBeCloseTo(p.z * 2, 9)
    })
  })
})
