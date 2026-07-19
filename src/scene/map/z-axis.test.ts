import { describe, it, expect } from 'vitest'
import { zAxisMarkerTransform, arcFacing, zAxisSnappoints } from './zAxis'
import { DIRECTION_AXIS, STUB_REACH } from '../constants'
import { Z_AXIS_STUB_FRAC } from '../sceneConstants'
import type { Direction } from '../../engine/types'

const DIRS: Direction[] = ['U', 'D', 'L', 'R']
const REACH = STUB_REACH * Z_AXIS_STUB_FRAC

/** Wrap an angle into (−π, π] so half-turns compare cleanly. */
function wrap(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a))
}

describe('zAxisMarkerTransform — arc faces AWAY from the planet (FIX 3: corrected +π half-turn)', () => {
  it.each(DIRS)('direction %s: arc-facing vector equals DIRECTION_AXIS[d] (outward)', (d) => {
    const t = zAxisMarkerTransform(d)
    const facing = arcFacing(t.rotationY)
    expect(facing.x).toBeCloseTo(DIRECTION_AXIS[d].x, 9)
    expect(facing.z).toBeCloseTo(DIRECTION_AXIS[d].z, 9)
  })

  // Regression lock for FIX 3: the base half-disc bulges local −Z, so the marker carries a
  // half-turn (rotationY = atan2(dx, dz) + π). The pre-fix value (no +π) faced the PLANET.
  it.each(DIRS)('direction %s: rotationY includes the +π correction (arc away, not toward)', (d) => {
    const t = zAxisMarkerTransform(d)
    const corrected = Math.atan2(DIRECTION_AXIS[d].x, DIRECTION_AXIS[d].z) + Math.PI
    expect(wrap(t.rotationY)).toBeCloseTo(wrap(corrected), 9)
    // The OLD (wrong) convention would have faced the planet — assert we are NOT that.
    const wrongFacing = arcFacing(Math.atan2(DIRECTION_AXIS[d].x, DIRECTION_AXIS[d].z))
    expect(wrongFacing.x).toBeCloseTo(-DIRECTION_AXIS[d].x, 9)
    expect(wrongFacing.z).toBeCloseTo(-DIRECTION_AXIS[d].z, 9)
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
