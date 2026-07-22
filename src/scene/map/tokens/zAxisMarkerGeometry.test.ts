import { describe, it, expect } from 'vitest'
import type { Direction } from '../../../engine/types'
import { zAxisMarkerRotationY, zAxisMarkerTransform } from './zAxisMarkerGeometry'

const approx = (a: number, b: number) => Math.abs(a - b) < 1e-9

describe('zAxisMarkerTransform', () => {
  it('scales the widest X/Z span to exactly targetSize', () => {
    const bounds = { min: { x: -0.335544, y: -0.024772, z: -0.335544 }, max: { x: 0.335544, y: 0.024772, z: 0.335544 } }
    const { scale } = zAxisMarkerTransform(bounds, 2.0)
    const scaledWidth = (bounds.max.x - bounds.min.x) * scale
    expect(approx(scaledWidth, 2.0)).toBe(true)
  })

  it('centers the scaled bbox on x=0, z=0 and sits min.y at y=0', () => {
    const bounds = { min: { x: -1, y: -0.5, z: -2 }, max: { x: 3, y: 0.5, z: 2 } }
    const t = zAxisMarkerTransform(bounds, 4)
    const scaledMinX = bounds.min.x * t.scale + t.offset.x
    const scaledMaxX = bounds.max.x * t.scale + t.offset.x
    const scaledMinY = bounds.min.y * t.scale + t.offset.y
    const scaledMinZ = bounds.min.z * t.scale + t.offset.z
    const scaledMaxZ = bounds.max.z * t.scale + t.offset.z
    expect(approx((scaledMinX + scaledMaxX) / 2, 0)).toBe(true)
    expect(approx((scaledMinZ + scaledMaxZ) / 2, 0)).toBe(true)
    expect(approx(scaledMinY, 0)).toBe(true)
  })

  it('falls back to an identity scale for a degenerate (zero-width) bbox', () => {
    const bounds = { min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 } }
    const t = zAxisMarkerTransform(bounds, 5)
    expect(t.scale).toBe(1)
    expect(Number.isFinite(t.offset.x)).toBe(true)
    expect(Number.isFinite(t.offset.y)).toBe(true)
    expect(Number.isFinite(t.offset.z)).toBe(true)
  })
})

// The exact rotateY helper from src/scene/map/AreaMarkers.tsx (also duplicated in
// galaxyLayout.test.ts) — a planet-local {x,z} rotated about Y by phi (three's RotationY
// convention). Copied, not imported, to independently verify the production rotation values.
function rotateY(p: { x: number; z: number }, phi: number): { x: number; z: number } {
  const c = Math.cos(phi)
  const s = Math.sin(phi)
  return { x: p.x * c + p.z * s, z: -p.x * s + p.z * c }
}

const DIRECTION_AXIS: Record<Direction, { x: number; z: number }> = {
  U: { x: 0, z: -1 },
  D: { x: 0, z: 1 },
  L: { x: -1, z: 0 },
  R: { x: 1, z: 0 },
}

// [Screenshot fix, final] The product owner confirmed against the running app (with the half-disc
// rendered) that the arrow must point ONTO the planet — INWARD, toward the planet center along the
// stub — so the marker reads as "connected to and pointing at its planet".
// `Z_AXIS_MARKER_YAW_ADJUSTMENT` is `0`, so `zAxisMarkerRotationY` is just the base derivation and
// every expected value below is the plain inward-pointing value.
describe('zAxisMarkerRotationY', () => {
  it('is 0 for the D connector (baseline arrow U already points inward onto a D-connector planet)', () => {
    expect(zAxisMarkerRotationY('D')).toBe(0)
  })

  it('is a half-turn (-π) for the U connector (opposite of D)', () => {
    expect(approx(zAxisMarkerRotationY('U'), -Math.PI)).toBe(true)
  })

  it('is a quarter-turn for L and R (opposite signs of each other)', () => {
    expect(approx(zAxisMarkerRotationY('L'), -Math.PI / 2)).toBe(true)
    expect(approx(zAxisMarkerRotationY('R'), -3 * (Math.PI / 2))).toBe(true)
  })

  it('property: rotating the baseline arrow (U-axis) by the derived yaw always lands on ' +
    '-DIRECTION_AXIS[direction] — the arrow points ONTO the planet, inward along every stub', () => {
    const directions: Direction[] = ['U', 'D', 'L', 'R']
    for (const d of directions) {
      const phi = zAxisMarkerRotationY(d)
      const rotated = rotateY(DIRECTION_AXIS.U, phi)
      // Inward = toward the planet center = the negative of the connector's outward axis.
      const expected = { x: -DIRECTION_AXIS[d].x, z: -DIRECTION_AXIS[d].z }
      expect(approx(rotated.x, expected.x)).toBe(true)
      expect(approx(rotated.z, expected.z)).toBe(true)
    }
  })
})
