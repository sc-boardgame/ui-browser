import { describe, expect, it } from 'vitest'
import {
  STAGING_CAMERA_DISTANCE,
  STAGING_CAMERA_ELEVATION_DEG,
  STAGING_CAMERA_POSITION,
  STAGING_CAMERA_TARGET,
  STAGING_MODEL_SCALE,
  stagingGroundPoint,
  stagingModelScale,
} from './stagingLayout'

describe('the Staging camera', () => {
  it('sits at the declared elevation and distance from its ground target', () => {
    const [x, y, z] = STAGING_CAMERA_POSITION
    expect(
      Math.hypot(
        x - STAGING_CAMERA_TARGET[0],
        y - STAGING_CAMERA_TARGET[1],
        z - STAGING_CAMERA_TARGET[2],
      ),
    ).toBeCloseTo(STAGING_CAMERA_DISTANCE, 6)
    const elevation =
      (Math.atan2(y - STAGING_CAMERA_TARGET[1], z - STAGING_CAMERA_TARGET[2]) * 180) / Math.PI
    expect(elevation).toBeCloseTo(STAGING_CAMERA_ELEVATION_DEG, 6)
  })

  it('looks DOWN at the ground from a much steeper angle than the shipped ~35°', () => {
    expect(STAGING_CAMERA_ELEVATION_DEG).toBeGreaterThan(60)
    expect(STAGING_CAMERA_ELEVATION_DEG).toBeLessThan(90)
    expect(STAGING_CAMERA_POSITION[1]).toBeGreaterThan(0)
  })
})

/**
 * The drop-offset fix (reported live). These cases pin the property that actually matters — the
 * mapping is the EXACT inverse of the camera projection — rather than any particular world
 * coordinate, so re-tuning the camera above can never silently reintroduce the offset.
 */
describe('stagingGroundPoint — the exact inverse of the camera projection', () => {
  const ASPECT = 3.4 // roughly the real Staging panel: wide and short

  /** Re-project a ground point back to the normalized screen pair, independently of the function
   *  under test (a plain look-at basis + perspective divide) — the round trip is the assertion. */
  function project(world: [number, number, number], aspect: number): { x: number; y: number } {
    const c = STAGING_CAMERA_POSITION
    const len = (v: number[]) => Math.hypot(v[0], v[1], v[2])
    const norm = (v: number[]) => {
      const l = len(v)
      return [v[0] / l, v[1] / l, v[2] / l]
    }
    const forward = norm([
      STAGING_CAMERA_TARGET[0] - c[0],
      STAGING_CAMERA_TARGET[1] - c[1],
      STAGING_CAMERA_TARGET[2] - c[2],
    ])
    // right = normalize(forward × worldUp), with worldUp = (0, 1, 0)
    const right = norm([-forward[2], 0, forward[0]])
    const up = [
      right[1] * forward[2] - right[2] * forward[1],
      right[2] * forward[0] - right[0] * forward[2],
      right[0] * forward[1] - right[1] * forward[0],
    ]
    const v = [world[0] - c[0], world[1] - c[1], world[2] - c[2]]
    const depth = v[0] * forward[0] + v[1] * forward[1] + v[2] * forward[2]
    const sx = v[0] * right[0] + v[1] * right[1] + v[2] * right[2]
    const sy = v[0] * up[0] + v[1] * up[1] + v[2] * up[2]
    const tanHalfFov = Math.tan((42 * Math.PI) / 360)
    const ndcX = sx / (depth * tanHalfFov * aspect)
    const ndcY = sy / (depth * tanHalfFov)
    return { x: (ndcX + 1) / 2, y: (1 - ndcY) / 2 }
  }

  it('round-trips every normalized drop position back to itself', () => {
    for (const x of [0.05, 0.25, 0.5, 0.75, 0.95]) {
      for (const y of [0.05, 0.3, 0.5, 0.7, 0.95]) {
        const round = project(stagingGroundPoint(x, y, ASPECT), ASPECT)
        expect(round.x, `x round trip at (${x}, ${y})`).toBeCloseTo(x, 6)
        expect(round.y, `y round trip at (${x}, ${y})`).toBeCloseTo(y, 6)
      }
    }
  })

  it('round-trips at a different aspect too — the mapping genuinely depends on it', () => {
    const round = project(stagingGroundPoint(0.2, 0.8, 1.2), 1.2)
    expect(round.x).toBeCloseTo(0.2, 6)
    expect(round.y).toBeCloseTo(0.8, 6)
  })

  it('puts the centre of the drop area on the camera target, and always on the ground plane', () => {
    expect(stagingGroundPoint(0.5, 0.5, ASPECT)[0]).toBeCloseTo(STAGING_CAMERA_TARGET[0], 6)
    expect(stagingGroundPoint(0.5, 0.5, ASPECT)[2]).toBeCloseTo(STAGING_CAMERA_TARGET[2], 6)
    for (const [x, y] of [
      [0, 0],
      [1, 1],
      [0, 1],
      [1, 0],
    ]) {
      expect(stagingGroundPoint(x, y, ASPECT)[1]).toBe(0)
    }
  })

  it('is monotonic: dropping further right/further down moves the piece right/further from the camera', () => {
    expect(stagingGroundPoint(0.8, 0.5, ASPECT)[0]).toBeGreaterThan(
      stagingGroundPoint(0.2, 0.5, ASPECT)[0],
    )
    // Screen-DOWN is nearer the camera, which sits at +Z looking toward the origin.
    expect(stagingGroundPoint(0.5, 0.9, ASPECT)[2]).toBeGreaterThan(
      stagingGroundPoint(0.5, 0.1, ASPECT)[2],
    )
  })

  it('degrades to the camera target rather than a non-finite point for a nonsense aspect', () => {
    for (const aspect of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const point = stagingGroundPoint(0.5, 0.5, aspect)
      expect(point.every((n) => Number.isFinite(n))).toBe(true)
    }
  })
})

describe('stagingModelScale', () => {
  it('at least doubles every kind — the reported "WAY too small" bar', () => {
    for (const [kind, scale] of Object.entries(STAGING_MODEL_SCALE)) {
      expect(scale, `${kind} is not at least 2x`).toBeGreaterThanOrEqual(2)
    }
  })

  it('gives buildings and technology cards MORE than the 3D pieces, as asked', () => {
    expect(stagingModelScale('building')).toBeGreaterThan(stagingModelScale('unit'))
    expect(stagingModelScale('technology')).toBeGreaterThan(stagingModelScale('unit'))
    expect(stagingModelScale('technology')).toBeGreaterThan(stagingModelScale('module'))
  })

  it('covers every PlacedItemKind explicitly — no kind falls through to the default', () => {
    for (const kind of [
      'worker',
      'transport',
      'unit',
      'building',
      'module',
      'base',
      'technology',
    ]) {
      expect(STAGING_MODEL_SCALE[kind], `${kind} has no explicit scale`).toBeGreaterThan(0)
    }
  })

  it('degrades to the 3D-piece factor for an unknown kind, never to 1', () => {
    expect(stagingModelScale('not-a-kind')).toBe(STAGING_MODEL_SCALE.unit)
  })
})
