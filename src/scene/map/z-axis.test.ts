import { describe, it, expect } from 'vitest'
import { zAxisMarkerTransform, arcFacing, zAxisSnappoints } from './zAxis'
import { DIRECTION_AXIS, STUB_REACH } from '../constants'
import { Z_AXIS_STUB_FRAC } from '../sceneConstants'
import type { Direction } from '../../engine/types'

const DIRS: Direction[] = ['U', 'D', 'L', 'R']
const REACH = STUB_REACH * Z_AXIS_STUB_FRAC

describe('zAxisMarkerTransform — arc faces AWAY from the planet', () => {
  it.each(DIRS)('direction %s: arc-facing vector equals DIRECTION_AXIS[d]', (d) => {
    const t = zAxisMarkerTransform(d)
    const facing = arcFacing(t.rotationY)
    expect(facing.x).toBeCloseTo(DIRECTION_AXIS[d].x, 9)
    expect(facing.z).toBeCloseTo(DIRECTION_AXIS[d].z, 9)
  })

  it.each(DIRS)('direction %s: offset sits at the stub tip along the stub axis', (d) => {
    const t = zAxisMarkerTransform(d)
    expect(t.offset.x).toBeCloseTo(DIRECTION_AXIS[d].x * REACH, 9)
    expect(t.offset.z).toBeCloseTo(DIRECTION_AXIS[d].z * REACH, 9)
  })

  it('U points to −Z (back) and D points to +Z (front)', () => {
    expect(arcFacing(zAxisMarkerTransform('U').rotationY).z).toBeCloseTo(-1, 9)
    expect(arcFacing(zAxisMarkerTransform('D').rotationY).z).toBeCloseTo(1, 9)
  })
  it('L points to −X and R points to +X', () => {
    expect(arcFacing(zAxisMarkerTransform('L').rotationY).x).toBeCloseTo(-1, 9)
    expect(arcFacing(zAxisMarkerTransform('R').rotationY).x).toBeCloseTo(1, 9)
  })
})

describe('zAxisSnappoints — one snap per flagged stub, none for bare stubs', () => {
  it('a flagged stub yields a snap at the marker offset', () => {
    const snaps = zAxisSnappoints(['D'])
    expect(snaps).toHaveLength(1)
    expect(snaps[0].direction).toBe('D')
    expect(snaps[0].local.z).toBeCloseTo(REACH, 9)
    expect(snaps[0].local.x).toBeCloseTo(0, 9)
  })
  it('undefined / empty stubs yield no snaps (bare dangling stub = dead end)', () => {
    expect(zAxisSnappoints(undefined)).toEqual([])
    expect(zAxisSnappoints([])).toEqual([])
  })
  it('handles multiple flagged stubs', () => {
    expect(zAxisSnappoints(['U', 'D'])).toHaveLength(2)
  })
})
