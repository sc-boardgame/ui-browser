import { describe, expect, it } from 'vitest'
import { unitModelTransform, type Bounds } from './unitModelGeometry'

describe('unitModelTransform', () => {
  it('scales to the target height for a known bounding box', () => {
    const bounds: Bounds = { min: { x: 0, y: 0, z: 0 }, max: { x: 1, y: 2, z: 1 } }
    const t = unitModelTransform(bounds, 0.5)
    expect(t.scale).toBeCloseTo(0.25) // 0.5 / 2
  })

  it('centers X/Z and lifts the base to y=0, offset applied in scaled space', () => {
    const bounds: Bounds = { min: { x: -1, y: 0, z: -2 }, max: { x: 3, y: 4, z: 2 } }
    const targetHeight = 2
    const t = unitModelTransform(bounds, targetHeight)
    // scale = 2 / 4 = 0.5
    expect(t.scale).toBeCloseTo(0.5)
    // scaled bbox: x in [-0.5, 1.5] center 0.5 -> offset.x = -0.5
    expect(t.offset.x).toBeCloseTo(-0.5)
    // scaled bbox: z in [-1, 1] center 0 -> offset.z = 0
    expect(t.offset.z).toBeCloseTo(0)
    // scaled min.y = 0 -> offset.y = 0
    expect(t.offset.y).toBeCloseTo(0)

    // Applying the transform to every corner should land within [minX', maxX'] etc.
    const worldMinY = bounds.min.y * t.scale + t.offset.y
    const worldMaxY = bounds.max.y * t.scale + t.offset.y
    expect(worldMinY).toBeCloseTo(0)
    expect(worldMaxY).toBeCloseTo(targetHeight)

    const worldMinX = bounds.min.x * t.scale + t.offset.x
    const worldMaxX = bounds.max.x * t.scale + t.offset.x
    expect(worldMinX).toBeCloseTo(-(worldMaxX - worldMinX) / 2)
    expect(worldMaxX).toBeCloseTo((worldMaxX - worldMinX) / 2)
  })

  it('does not NaN/crash on a degenerate zero-height bounding box', () => {
    const bounds: Bounds = { min: { x: 0, y: 5, z: 0 }, max: { x: 2, y: 5, z: 2 } }
    const t = unitModelTransform(bounds, 1)
    expect(Number.isFinite(t.scale)).toBe(true)
    expect(Number.isFinite(t.offset.x)).toBe(true)
    expect(Number.isFinite(t.offset.y)).toBe(true)
    expect(Number.isFinite(t.offset.z)).toBe(true)
    expect(t.scale).toBe(1) // falls back to identity scale
  })

  it('normalizes a non-origin-centered box correctly', () => {
    const bounds: Bounds = { min: { x: 10, y: 100, z: -50 }, max: { x: 14, y: 104, z: -46 } }
    const t = unitModelTransform(bounds, 4)
    expect(t.scale).toBeCloseTo(1) // 4 / 4
    // scaled center x = (10+14)/2 = 12 -> offset -12
    expect(t.offset.x).toBeCloseTo(-12)
    // scaled center z = (-50 + -46)/2 = -48 -> offset +48
    expect(t.offset.z).toBeCloseTo(48)
    // scaled min y = 100 -> offset -100
    expect(t.offset.y).toBeCloseTo(-100)

    // Sanity: applying the transform puts the base exactly at y=0 and top at targetHeight.
    const worldMinY = bounds.min.y * t.scale + t.offset.y
    const worldMaxY = bounds.max.y * t.scale + t.offset.y
    expect(worldMinY).toBeCloseTo(0)
    expect(worldMaxY).toBeCloseTo(4)
  })
})
