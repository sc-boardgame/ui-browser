import { describe, it, expect } from 'vitest'
import { screenToNdc, rayGroundIntersection } from './ground'

describe('screenToNdc', () => {
  const rect = { left: 0, top: 0, width: 800, height: 600 }

  it('maps the center to (0, 0)', () => {
    const ndc = screenToNdc(400, 300, rect)
    expect(ndc.x).toBeCloseTo(0)
    expect(ndc.y).toBeCloseTo(0)
  })

  it('maps top-left to (-1, +1) and bottom-right to (+1, -1)', () => {
    expect(screenToNdc(0, 0, rect)).toEqual({ x: -1, y: 1 })
    expect(screenToNdc(800, 600, rect)).toEqual({ x: 1, y: -1 })
  })

  it('accounts for a non-zero rect offset', () => {
    const offset = { left: 100, top: 50, width: 800, height: 600 }
    const ndc = screenToNdc(500, 350, offset)
    expect(ndc.x).toBeCloseTo(0)
    expect(ndc.y).toBeCloseTo(0)
  })
})

describe('rayGroundIntersection', () => {
  it('hits y=0 straight down', () => {
    const hit = rayGroundIntersection({ x: 3, y: 10, z: -2 }, { x: 0, y: -1, z: 0 })
    expect(hit).toEqual({ x: 3, z: -2 })
  })

  it('projects along an angled ray', () => {
    // origin above, pointing down and +x: from y=10 it travels 10 units down => 10 in x.
    const hit = rayGroundIntersection({ x: 0, y: 10, z: 0 }, { x: 1, y: -1, z: 0 })
    expect(hit).not.toBeNull()
    expect(hit!.x).toBeCloseTo(10)
    expect(hit!.z).toBeCloseTo(0)
  })

  it('returns null for a ray parallel to the plane', () => {
    expect(rayGroundIntersection({ x: 0, y: 5, z: 0 }, { x: 1, y: 0, z: 0 })).toBeNull()
  })

  it('returns null when the plane is behind the ray', () => {
    expect(rayGroundIntersection({ x: 0, y: 10, z: 0 }, { x: 0, y: 1, z: 0 })).toBeNull()
  })
})
