import { describe, expect, it } from 'vitest'
import { PLANET_DISC_RADIUS } from '../../constants'
import { BASE_MARKER_SIZE } from './baseMarkerGeometry'
import {
  DEPLETION_MARKER_OFFSET,
  DEPLETION_MARKER_SIZE,
  depletionMarkerPosition,
  depletionMarkerRotationX,
} from './depletionMarkerGeometry'

describe('DEPLETION_MARKER_SIZE — on-board footprint knob', () => {
  it('is a positive fraction of the disc radius, smaller than the base marker (a status flag beside the base, not another base)', () => {
    expect(DEPLETION_MARKER_SIZE).toBeGreaterThan(0)
    expect(DEPLETION_MARKER_SIZE).toBeLessThan(PLANET_DISC_RADIUS)
    expect(DEPLETION_MARKER_SIZE).toBeLessThan(BASE_MARKER_SIZE)
  })
})

describe('DEPLETION_MARKER_OFFSET — displaces the marker sideways from the centroid (R-C: "next to base in area")', () => {
  it('has a nonzero x offset and a zero z offset', () => {
    expect(DEPLETION_MARKER_OFFSET.x).not.toBe(0)
    expect(DEPLETION_MARKER_OFFSET.z).toBe(0)
  })
})

describe('depletionMarkerPosition — area centroid + offset + height -> render tuple', () => {
  it('actually displaces from the given centroid by DEPLETION_MARKER_OFFSET, not just re-emitting the centroid', () => {
    const [x, y, z] = depletionMarkerPosition({ x: 0, z: 0 }, 0.22)
    expect(x).toBe(DEPLETION_MARKER_OFFSET.x)
    expect(y).toBe(0.22)
    expect(z).toBe(DEPLETION_MARKER_OFFSET.z)
  })

  it('adds the offset to a nonzero centroid (not merely returning the offset itself)', () => {
    const [x, , z] = depletionMarkerPosition({ x: 0.5, z: -0.3 }, 0.22)
    expect(x).toBeCloseTo(0.5 + DEPLETION_MARKER_OFFSET.x, 10)
    expect(z).toBeCloseTo(-0.3 + DEPLETION_MARKER_OFFSET.z, 10)
  })

  it('is a pure function of its inputs alone', () => {
    expect(depletionMarkerPosition({ x: -1.2, z: 1.5 }, 1.5)).toEqual(
      depletionMarkerPosition({ x: -1.2, z: 1.5 }, 1.5),
    )
  })
})

describe('depletionMarkerRotationX — H5: the two states must never converge on one face', () => {
  it('PARTIALLY_DEPLETED and FULLY_DEPLETED resolve to DIFFERENT rotations', () => {
    expect(depletionMarkerRotationX('PARTIALLY_DEPLETED')).not.toBe(
      depletionMarkerRotationX('FULLY_DEPLETED'),
    )
  })

  it('is a pure, stable function of state alone (calling twice yields the identical value)', () => {
    expect(depletionMarkerRotationX('PARTIALLY_DEPLETED')).toBe(
      depletionMarkerRotationX('PARTIALLY_DEPLETED'),
    )
    expect(depletionMarkerRotationX('FULLY_DEPLETED')).toBe(depletionMarkerRotationX('FULLY_DEPLETED'))
  })

  it('FULLY_DEPLETED is the model`s RESTING face and PARTIALLY_DEPLETED is the flipped one', () => {
    // > **This is new, and it is the whole point of the fix.** Every row around it is deliberately
    // > face-AGNOSTIC — they were written when which geometric face carried which cross was
    // > genuinely unknown (H5), so they could only assert that the two states differ, are stable,
    // > and are half a turn apart. All three passed just as happily with the faces backwards, which
    // > is exactly how they shipped backwards: the maintainer reported the token showing red when
    // > only partly depleted and yellow when fully depleted.
    // >
    // > Now that the answer is a MEASURED fact about `DepletedToken.obj` — reported from the running
    // > app — it can be pinned as one, and it must be, or the next edit to this table is free to
    // > swap them back with every existing assertion still green.
    expect(depletionMarkerRotationX('FULLY_DEPLETED')).toBe(0)
    expect(depletionMarkerRotationX('PARTIALLY_DEPLETED')).toBeCloseTo(Math.PI, 10)
  })

  it('the two rotations are exactly half a turn apart (180° about X) — the documented one-line flip shape', () => {
    const diff = Math.abs(
      depletionMarkerRotationX('FULLY_DEPLETED') - depletionMarkerRotationX('PARTIALLY_DEPLETED'),
    )
    expect(diff).toBeCloseTo(Math.PI, 10)
  })
})
