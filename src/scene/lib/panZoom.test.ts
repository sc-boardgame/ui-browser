import { describe, it, expect } from 'vitest'
import { panDelta, zoomedDistance, zoomTargetShift } from './panZoom'

describe('panDelta', () => {
  it('moves the target so the grabbed point returns under the cursor', () => {
    const grab = { x: 5, z: 5 }
    const currentHit = { x: 3, z: 8 }
    expect(panDelta(grab, currentHit)).toEqual({ x: 2, z: -3 })
  })

  it('is zero when the cursor is still over the grab point', () => {
    expect(panDelta({ x: 1, z: 2 }, { x: 1, z: 2 })).toEqual({ x: 0, z: 0 })
  })
})

describe('zoomedDistance', () => {
  it('zooms in on wheel-up (negative deltaY)', () => {
    expect(zoomedDistance(10, -100, 0.001, 4, 22)).toBeLessThan(10)
  })

  it('zooms out on wheel-down (positive deltaY)', () => {
    expect(zoomedDistance(10, 100, 0.001, 4, 22)).toBeGreaterThan(10)
  })

  it('clamps to the min distance', () => {
    expect(zoomedDistance(5, -100000, 0.001, 4, 22)).toBe(4)
  })

  it('clamps to the max distance', () => {
    expect(zoomedDistance(5, 100000, 0.001, 4, 22)).toBe(22)
  })
})

describe('zoomTargetShift', () => {
  it('keeps the target fixed when it IS the cursor point', () => {
    const t = zoomTargetShift({ x: 2, z: 3 }, { x: 2, z: 3 }, 10, 5)
    expect(t.x).toBeCloseTo(2)
    expect(t.z).toBeCloseTo(3)
  })

  it('eases the target toward the cursor as you zoom in', () => {
    // zoom in: newDistance < oldDistance => target moves toward cursor.
    const t = zoomTargetShift({ x: 0, z: 0 }, { x: 10, z: 0 }, 10, 5)
    // ratio 0.5 => target' = cursor + 0.5*(target-cursor) = 10 + 0.5*(-10) = 5
    expect(t.x).toBeCloseTo(5)
    expect(t.z).toBeCloseTo(0)
  })

  it('pushes the target away from the cursor as you zoom out', () => {
    const t = zoomTargetShift({ x: 0, z: 0 }, { x: 10, z: 0 }, 5, 10)
    // ratio 2 => 10 + 2*(-10) = -10
    expect(t.x).toBeCloseTo(-10)
  })
})
