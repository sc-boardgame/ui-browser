import { describe, expect, it } from 'vitest'
import { transportModelTransform, type Bounds } from './transportModelGeometry'

describe('transportModelTransform', () => {
  it('scales to the target diameter using the wider of the x/z spans', () => {
    // x span = 2, z span = 4 -> the wider (z) span drives the scale.
    const bounds: Bounds = { min: { x: -1, y: 0, z: -2 }, max: { x: 1, y: 0.2, z: 2 } }
    const t = transportModelTransform(bounds, 1)
    expect(t.scale).toBeCloseTo(0.25) // 1 / 4
  })

  it('centers X/Z and lifts the base to y=0, offset applied in scaled space', () => {
    const bounds: Bounds = { min: { x: -1, y: -0.1, z: -1 }, max: { x: 1, y: 0.1, z: 1 } }
    const targetDiameter = 2
    const t = transportModelTransform(bounds, targetDiameter)
    // raw diameter = 2 (both x and z), scale = 2/2 = 1
    expect(t.scale).toBeCloseTo(1)
    expect(t.offset.x).toBeCloseTo(0)
    expect(t.offset.z).toBeCloseTo(0)
    // scaled min.y = -0.1 -> offset.y = 0.1 so the base sits at y=0
    expect(t.offset.y).toBeCloseTo(0.1)

    const worldMinY = bounds.min.y * t.scale + t.offset.y
    expect(worldMinY).toBeCloseTo(0)
  })

  it('normalizes an off-center coin-like footprint correctly (matches coin8.obj\'s real shape)', () => {
    // Approximates coin8.obj: a unit-radius disc (x,z in [-1,1]) thin along y, not centered
    // at the world origin.
    const bounds: Bounds = { min: { x: 9, y: -0.06, z: -51 }, max: { x: 11, y: 0.04, z: -49 } }
    const targetDiameter = 0.5
    const t = transportModelTransform(bounds, targetDiameter)
    expect(t.scale).toBeCloseTo(0.25) // 0.5 / 2
    // scaled center x = (9+11)/2 * 0.25 = 2.5 -> offset -2.5
    expect(t.offset.x).toBeCloseTo(-2.5)
    // scaled center z = (-51 + -49)/2 * 0.25 = -12.5 -> offset +12.5
    expect(t.offset.z).toBeCloseTo(12.5)

    const worldMinY = bounds.min.y * t.scale + t.offset.y
    const worldMaxX = bounds.max.x * t.scale + t.offset.x
    const worldMinX = bounds.min.x * t.scale + t.offset.x
    expect(worldMinY).toBeCloseTo(0)
    expect(worldMaxX - worldMinX).toBeCloseTo(targetDiameter)
  })

  it('does not NaN/crash on a degenerate zero-footprint bounding box', () => {
    const bounds: Bounds = { min: { x: 5, y: 0, z: 5 }, max: { x: 5, y: 0.1, z: 5 } }
    const t = transportModelTransform(bounds, 1)
    expect(Number.isFinite(t.scale)).toBe(true)
    expect(Number.isFinite(t.offset.x)).toBe(true)
    expect(Number.isFinite(t.offset.y)).toBe(true)
    expect(Number.isFinite(t.offset.z)).toBe(true)
    expect(t.scale).toBe(1) // falls back to identity scale
  })

  it('picks the wider span regardless of which axis (x vs z) it is on', () => {
    const wideX: Bounds = { min: { x: -3, y: 0, z: -1 }, max: { x: 3, y: 0, z: 1 } }
    const wideZ: Bounds = { min: { x: -1, y: 0, z: -3 }, max: { x: 1, y: 0, z: 3 } }
    const t1 = transportModelTransform(wideX, 6)
    const t2 = transportModelTransform(wideZ, 6)
    expect(t1.scale).toBeCloseTo(1) // 6/6
    expect(t2.scale).toBeCloseTo(1) // 6/6
  })
})
