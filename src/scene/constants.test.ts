import { describe, expect, it } from 'vitest'
import type { Direction } from '../engine/types'
import { DIRECTION_AXIS, GRID_SPACING, STUB_REACH, gridToWorld, worldModelUrl } from './constants'

describe('gridToWorld', () => {
  it('places the origin cell at world origin', () => {
    expect(gridToWorld(0, 0)).toEqual({ x: 0, z: 0 })
  })

  it('maps col -> +X and row -> +Z, one GRID_SPACING per step', () => {
    expect(gridToWorld(1, 0)).toEqual({ x: GRID_SPACING, z: 0 })
    expect(gridToWorld(0, 1)).toEqual({ x: 0, z: GRID_SPACING })
    expect(gridToWorld(-1, 2)).toEqual({ x: -GRID_SPACING, z: 2 * GRID_SPACING })
  })

  it('spaces neighbors so their route stubs meet in the middle', () => {
    // Two horizontally-adjacent planets: the gap between their centers must be exactly
    // 2 * STUB_REACH so each planet's stub (reaching STUB_REACH from its own center)
    // touches the other's.
    const a = gridToWorld(0, 0)
    const b = gridToWorld(1, 0)
    expect(b.x - a.x).toBe(2 * STUB_REACH)
  })
})

describe('worldModelUrl', () => {
  // Every combo that actually has a World*.obj file under assets/main/shared/models/
  // (see constants.ts header comment) must resolve to that exact filename.
  const cases: [Direction[], string][] = [
    [['L', 'R'], '/assets/models/WorldLR.obj'],
    [['U', 'D'], '/assets/models/WorldUD.obj'],
    [['U', 'L'], '/assets/models/WorldUL.obj'],
    [['U', 'R'], '/assets/models/WorldUR.obj'],
    [['U', 'L', 'D'], '/assets/models/WorldULD.obj'],
    [['U', 'L', 'R'], '/assets/models/WorldULR.obj'],
    [['L', 'R', 'D'], '/assets/models/WorldLRD.obj'],
    [['U', 'L', 'R', 'D'], '/assets/models/WorldULRD.obj'],
  ]

  it.each(cases)('resolves %j -> %s', (directions, expected) => {
    expect(worldModelUrl(directions)).toBe(expected)
  })

  it('is order-insensitive (same directions, any input order, same filename)', () => {
    const expected = worldModelUrl(['L', 'R', 'D'])
    expect(worldModelUrl(['D', 'L', 'R'])).toBe(expected)
    expect(worldModelUrl(['R', 'D', 'L'])).toBe(expected)
    expect(worldModelUrl(['D', 'R', 'L'])).toBe(expected)
  })
})

describe('DIRECTION_AXIS convention', () => {
  it('matches the documented U/-Z, D/+Z, L/-X, R/+X convention', () => {
    expect(DIRECTION_AXIS.U).toEqual({ x: 0, z: -1 })
    expect(DIRECTION_AXIS.D).toEqual({ x: 0, z: 1 })
    expect(DIRECTION_AXIS.L).toEqual({ x: -1, z: 0 })
    expect(DIRECTION_AXIS.R).toEqual({ x: 1, z: 0 })
  })

  it('U/D and L/R are opposite unit vectors on their axis', () => {
    expect(DIRECTION_AXIS.U.z).toBe(-DIRECTION_AXIS.D.z)
    expect(DIRECTION_AXIS.L.x).toBe(-DIRECTION_AXIS.R.x)
  })
})
