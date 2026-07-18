import { describe, it, expect } from 'vitest'
import { computeMapBounds, clampTarget, boundsCenter } from './mapBounds'

describe('computeMapBounds', () => {
  it('wraps the positions with the margin', () => {
    const b = computeMapBounds(
      [
        { x: 0, z: 0 },
        { x: 10, z: 5 },
        { x: -4, z: -2 },
      ],
      3,
    )
    expect(b).toEqual({ minX: -7, maxX: 13, minZ: -5, maxZ: 8 })
  })

  it('falls back to a margin box when there are no positions', () => {
    expect(computeMapBounds([], 5)).toEqual({ minX: -5, maxX: 5, minZ: -5, maxZ: 5 })
  })
})

describe('clampTarget', () => {
  const bounds = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 }

  it('leaves an in-bounds target untouched', () => {
    expect(clampTarget({ x: 3, z: -4 }, bounds)).toEqual({ x: 3, z: -4 })
  })

  it('clamps an out-of-bounds target to the edges', () => {
    expect(clampTarget({ x: 50, z: -99 }, bounds)).toEqual({ x: 10, z: -10 })
  })
})

describe('boundsCenter', () => {
  it('returns the midpoint', () => {
    expect(boundsCenter({ minX: -2, maxX: 8, minZ: 0, maxZ: 4 })).toEqual({ x: 3, z: 2 })
  })
})
