import { describe, it, expect } from 'vitest'
import {
  zAxisMarkerTransform,
  arcFacing,
  zAxisHalfDiscUVs,
  zAxisSnappoints,
  zAxisSnapId,
} from './zAxis'
import { DIRECTION_AXIS, STUB_REACH } from '../constants'
import {
  Z_AXIS_MARKER_RADIUS,
  Z_AXIS_MARKER_SEGMENTS,
  Z_AXIS_TEX_INSET,
  STUB_BRIDGE_HALF_WIDTH,
} from '../sceneConstants'
import type { Direction } from '../../engine/types'

const DIRS: Direction[] = ['U', 'D', 'L', 'R']

/** Wrap an angle into (−π, π] so half-turns compare cleanly. */
function wrap(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a))
}

/** Rotate a local {x,z} about Y by phi (three RotationY convention) — mirrors the component. */
function rotateY(p: { x: number; z: number }, phi: number): { x: number; z: number } {
  const c = Math.cos(phi)
  const s = Math.sin(phi)
  return { x: p.x * c + p.z * s, z: -p.x * s + p.z * c }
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

  it('U points to −Z (back) and D points to +Z (front)', () => {
    expect(arcFacing(zAxisMarkerTransform('U').rotationY).z).toBeCloseTo(-1, 9)
    expect(arcFacing(zAxisMarkerTransform('D').rotationY).z).toBeCloseTo(1, 9)
  })
  it('L points to −X and R points to +X', () => {
    expect(arcFacing(zAxisMarkerTransform('L').rotationY).x).toBeCloseTo(-1, 9)
    expect(arcFacing(zAxisMarkerTransform('R').rotationY).x).toBeCloseTo(1, 9)
  })
})

describe('Z_AXIS_MARKER_RADIUS — B2 (3.1): diameter == stub bridge width, capped like a planet', () => {
  // The half-disc must be as WIDE as the stub bridge so its flat edge spans the full bridge
  // and it reads as the bridge's rounded cap (a neighbour planet's edge), not a floating disc.
  // The bridge half-width is derived from the World OBJ geometry (WorldUD.obj: x ∈ [−1,1] at
  // the z = ±STUB_REACH seam -> width 2.0). See main-screen-figma.png.
  it('marker radius equals the stub bridge half-width (diameter == bridge width)', () => {
    expect(Z_AXIS_MARKER_RADIUS).toBeCloseTo(STUB_BRIDGE_HALF_WIDTH, 9)
    expect(2 * Z_AXIS_MARKER_RADIUS).toBeCloseTo(2 * STUB_BRIDGE_HALF_WIDTH, 9) // == 2.0, the bridge width
  })

  it('the diameter is much larger than the old (too-small, detached) marker', () => {
    // Regression guard: the pre-3.1 radius was PLANET_DISC_RADIUS·0.36 ≈ 0.61 (diameter ≈ 1.22),
    // roughly 60% of the bridge width — it floated. The fixed diameter fills the 2.0 bridge.
    expect(2 * Z_AXIS_MARKER_RADIUS).toBeGreaterThan(1.6)
  })
})

describe('zAxisMarkerTransform — B2: flat edge lands on the stub seam at STUB_REACH', () => {
  // The half-disc's straight (diameter) edge runs through the CircleGeometry centre vertex
  // (thetaStart=π), so the flat-edge midpoint coincides with the marker centre (offset).
  it.each(DIRS)('direction %s: flat-edge midpoint == DIRECTION_AXIS[d] · STUB_REACH', (d) => {
    const t = zAxisMarkerTransform(d)
    expect(t.offset.x).toBeCloseTo(DIRECTION_AXIS[d].x * STUB_REACH, 9)
    expect(t.offset.z).toBeCloseTo(DIRECTION_AXIS[d].z * STUB_REACH, 9)
  })

  it.each(DIRS)('direction %s: seam is at STUB_REACH; arc bulges the radius outward past it', (d) => {
    const t = zAxisMarkerTransform(d)
    const mid = { x: t.offset.x, z: t.offset.z }
    expect(Math.hypot(mid.x, mid.z)).toBeCloseTo(STUB_REACH, 9)
    // Arc tip = centre + radius · arcFacing (outward), so it sits at STUB_REACH + radius.
    const facing = arcFacing(t.rotationY)
    const arcTip = {
      x: mid.x + facing.x * Z_AXIS_MARKER_RADIUS,
      z: mid.z + facing.z * Z_AXIS_MARKER_RADIUS,
    }
    expect(Math.hypot(arcTip.x, arcTip.z)).toBeCloseTo(STUB_REACH + Z_AXIS_MARKER_RADIUS, 9)
  })
})

describe('zAxisHalfDiscUVs — B1: every UV lands in the painted (bottom) half of yellow.jpg', () => {
  const segments = Z_AXIS_MARKER_SEGMENTS
  const inset = Z_AXIS_TEX_INSET
  const uv = zAxisHalfDiscUVs(segments, inset)

  it('returns (segments + 2) vertices worth of UVs', () => {
    expect(uv.length).toBe((segments + 2) * 2)
  })

  it('all v ≤ 0.5 (painted bottom half) and all u,v within the painted semicircle', () => {
    const rUV = 0.5 - inset
    const F32 = 1e-6 // Float32 attribute precision (~1e-7); loose enough for boundary checks
    for (let i = 0; i < uv.length; i += 2) {
      const u = uv[i]
      const v = uv[i + 1]
      expect(v).toBeLessThanOrEqual(0.5 + F32)
      expect(u).toBeGreaterThanOrEqual(inset - F32)
      expect(u).toBeLessThanOrEqual(1 - inset + F32)
      expect(v).toBeGreaterThanOrEqual(inset - F32)
      // Inside the painted semicircle of radius rUV centred at (0.5, 0.5).
      expect(Math.hypot(u - 0.5, v - 0.5)).toBeLessThanOrEqual(rUV + F32)
    }
  })

  it('centre vertex maps to the diameter midpoint (0.5, 0.5)', () => {
    expect(uv[0]).toBeCloseTo(0.5, 9)
    expect(uv[1]).toBeCloseTo(0.5, 9)
  })

  it('arc tip (θ=3π/2 rim vertex) maps to the lowest v (painted arc bottom)', () => {
    // Rim vertex s = segments/2 -> θ = 3π/2 -> u=0.5, v = 0.5 − rUV.
    const s = segments / 2
    const i = (s + 1) * 2
    expect(uv[i]).toBeCloseTo(0.5, 5)
    expect(uv[i + 1]).toBeCloseTo(inset, 5) // Float32 precision (~1e-7)
  })
})

describe('zAxisSnappoints — B3: one WORLD-space snap per flagged stub at the corrected seam', () => {
  const PID = 'vyctorv'

  it('a flagged stub yields a world-space snap at the seam (identity planet at origin)', () => {
    const snaps = zAxisSnappoints(PID, ['D'], { x: 0, z: 0 }, 0)
    expect(snaps).toHaveLength(1)
    expect(snaps[0].direction).toBe('D')
    expect(snaps[0].id).toBe(zAxisSnapId(PID, 'D'))
    // D -> +Z, seam at STUB_REACH.
    expect(snaps[0].world.x).toBeCloseTo(0, 9)
    expect(snaps[0].world.z).toBeCloseTo(STUB_REACH, 9)
    expect(snaps[0].local.z).toBeCloseTo(STUB_REACH, 9)
  })

  it('composes planet world offset + rotationY into world space (mirrors AreaMarkers)', () => {
    const world = { x: 5, z: -3 }
    const rotationY = Math.PI / 2
    const snaps = zAxisSnappoints(PID, ['U'], world, rotationY)
    const local = zAxisMarkerTransform('U').offset
    const r = rotateY(local, rotationY)
    expect(snaps[0].world.x).toBeCloseTo(world.x + r.x, 9)
    expect(snaps[0].world.z).toBeCloseTo(world.z + r.z, 9)
  })

  it('the snap id matches the seeded routeId scheme (zaxis-<planetId>-<direction>)', () => {
    const snaps = zAxisSnappoints('tarsonis', ['U'], { x: 10, z: 0 }, 0)
    expect(snaps[0].id).toBe('zaxis-tarsonis-U')
  })

  it('undefined / empty stubs yield no snaps (bare dangling stub = dead end)', () => {
    expect(zAxisSnappoints(PID, undefined, { x: 0, z: 0 }, 0)).toEqual([])
    expect(zAxisSnappoints(PID, [], { x: 0, z: 0 }, 0)).toEqual([])
  })

  it('handles multiple flagged stubs', () => {
    expect(zAxisSnappoints(PID, ['U', 'D'], { x: 0, z: 0 }, 0)).toHaveLength(2)
  })
})
