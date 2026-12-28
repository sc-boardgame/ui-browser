import { describe, it, expect } from 'vitest'
import {
  areaIndexAt,
  areaSnappoints,
  artToLocal,
  planetLocalToWorld,
  worldToPlanetLocal,
} from './areas'
import { PLANET_DISC_RADIUS } from '../constants'
import { AREA_SNAP_RADIUS_FRAC } from '../sceneConstants'

const R = 1.7 // sample disc radius
const EPS = 1e-9

describe('artToLocal (calibrated art→local transform, 02 §1.1)', () => {
  it('maps u to +x and image-up (v) to local −z', () => {
    expect(artToLocal(1, 0, 1).x).toBe(1)
    expect(Math.abs(artToLocal(1, 0, 1).z)).toBe(0)
    // image-up (v=+1) => local −Z (back)
    expect(artToLocal(0, 1, 1)).toEqual({ x: 0, z: -1 })
    expect(artToLocal(0, -1, 1)).toEqual({ x: 0, z: 1 })
  })
  it('scales by the given factor', () => {
    expect(artToLocal(1, -1, 3)).toEqual({ x: 3, z: 3 })
  })
})

describe('areaSnappoints counts', () => {
  it.each([2, 3, 4] as const)('returns exactly areaCount=%i snaps', (n) => {
    expect(areaSnappoints(n, R)).toHaveLength(n)
  })
  it('indices are 0..n-1 in order', () => {
    expect(areaSnappoints(4, R).map((s) => s.index)).toEqual([0, 1, 2, 3])
  })
})

describe('2 areas — vertical split (left | right)', () => {
  const snaps = areaSnappoints(2, R)
  it('are X-mirror images with z ≈ 0', () => {
    expect(snaps[0].local.x).toBeCloseTo(-snaps[1].local.x, 9)
    expect(snaps[0].local.x).toBeLessThan(0) // index 0 = left
    expect(snaps[1].local.x).toBeGreaterThan(0) // index 1 = right
    expect(Math.abs(snaps[0].local.z)).toBeLessThan(EPS)
    expect(Math.abs(snaps[1].local.z)).toBeLessThan(EPS)
  })
  it('sit at ±(discRadius · AREA_SNAP_RADIUS_FRAC)', () => {
    expect(snaps[1].local.x).toBeCloseTo(R * AREA_SNAP_RADIUS_FRAC, 9)
  })
})

describe('3 areas — "Y" with the stem DOWN (top wedge, two bottoms), clockwise from top', () => {
  const [top, br, bl] = areaSnappoints(3, R)
  it('the single top area is on the center X line (x ≈ 0)', () => {
    expect(Math.abs(top.local.x)).toBeLessThan(EPS)
  })
  it('the top sits across the center from the two bottoms on the z axis', () => {
    // image-up (top wedge) => local −Z; bottoms => local +Z
    expect(top.local.z).toBeLessThan(0)
    expect(bl.local.z).toBeGreaterThan(0)
    expect(br.local.z).toBeGreaterThan(0)
    expect(Math.sign(top.local.z)).toBe(-Math.sign(bl.local.z))
  })
  it('the two bottom areas are X-mirror images at the same z, clockwise from the top (index 1 = bottom-right, index 2 = bottom-left)', () => {
    expect(bl.local.x).toBeCloseTo(-br.local.x, 9)
    expect(br.local.x).toBeGreaterThan(0) // index 1 is on the right
    expect(bl.local.x).toBeLessThan(0) // index 2 is on the left
    expect(bl.local.z).toBeCloseTo(br.local.z, 9)
  })
})

describe('3-area centroids raised on the face (iteration 3, A3)', () => {
  const scale = R * AREA_SNAP_RADIUS_FRAC
  // Pre-iteration-3 reference values (the CENTROIDS[3] this replaced): top {u:0,v:1},
  // bottom-right {u:1,v:-1}, bottom-left {u:-1,v:-1}. artToLocal's z = -v·scale, so a
  // LARGER v means a MORE NEGATIVE (higher/"back") z — "raised" in local-z terms.
  const oldTopZ = -1 * scale
  const oldBottomZ = -(-1) * scale // = scale
  const [top, br, bl] = areaSnappoints(3, R)

  it('the top wedge moved further toward the back/top of the face (new v > old v => more negative z)', () => {
    expect(top.local.z).toBeLessThan(oldTopZ)
  })
  it('the two bottom wedges moved up toward center (new v > old v => smaller +z than before)', () => {
    expect(bl.local.z).toBeLessThan(oldBottomZ)
    expect(br.local.z).toBeLessThan(oldBottomZ)
  })
  it('x-symmetry and center-line placement are preserved by the raise', () => {
    expect(Math.abs(top.local.x)).toBeLessThan(EPS)
    expect(bl.local.x).toBeCloseTo(-br.local.x, 9)
    expect(bl.local.z).toBeCloseTo(br.local.z, 9)
  })
  it('all three stay inside the disc (magnitude < discRadius)', () => {
    for (const s of [top, bl, br]) {
      const dist = Math.hypot(s.local.x, s.local.z)
      expect(dist).toBeLessThan(R)
    }
  })
})

describe('2- and 4-area centroids are unchanged in magnitude by the A3 raise', () => {
  it('2-area centroids match the original ±x, z=0 layout', () => {
    const snaps = areaSnappoints(2, R)
    const scale = R * AREA_SNAP_RADIUS_FRAC
    expect(snaps[0].local.x).toBeCloseTo(-scale, 9)
    expect(snaps[0].local.z).toBeCloseTo(0, 9)
    expect(snaps[1].local.x).toBeCloseTo(scale, 9)
    expect(snaps[1].local.z).toBeCloseTo(0, 9)
  })
  it('4-area centroids are still the four quadrant corners, at the same scale (indices 2/3 fixed to be clockwise — see the dedicated describe block below)', () => {
    const snaps = areaSnappoints(4, R)
    const s = R * AREA_SNAP_RADIUS_FRAC
    for (const sn of snaps) {
      expect(Math.abs(sn.local.x)).toBeCloseTo(s, 9)
      expect(Math.abs(sn.local.z)).toBeCloseTo(s, 9)
    }
  })
})

describe('4 areas — quadrants, clockwise from top-left (doc .../iteration5/07 §B1)', () => {
  const snaps = areaSnappoints(4, R)
  it('produces exactly the four (±x, ±z) sign pairs in TL,TR,BR,BL order — "index 2 is on the right" (bottom-right), "index 3 is on the left" (bottom-left)', () => {
    const signs = snaps.map((s) => [Math.sign(s.local.x), Math.sign(s.local.z)])
    expect(signs).toEqual([
      [-1, -1], // 0 — top-left    (v>0 => z<0)
      [1, -1], // 1 — top-right
      [1, 1], // 2 — bottom-right (clockwise, NOT reading order)
      [-1, 1], // 3 — bottom-left
    ])
  })
  it('index 2 is on the right (bottom-right, clockwise from top-left)', () => {
    expect(snaps[2]!.local.x).toBeGreaterThan(0)
  })
  it('index 3 is on the left (bottom-left, clockwise from top-left)', () => {
    expect(snaps[3]!.local.x).toBeLessThan(0)
  })
  it('all four are equidistant from center', () => {
    const d2 = snaps.map((s) => s.local.x ** 2 + s.local.z ** 2)
    for (const d of d2) expect(d).toBeCloseTo(d2[0], 9)
  })
})

// ── item 5 ──
// `worldToPlanetLocal` was extracted from AreaMarkers.tsx's inline mock free-drop branch so that
// BOTH callers (AreaMarkers, and the new PendingUnitTokens) share one implementation. The whole
// contract is "exact inverse of the transform <Planet> applies to its children", so that is what
// is pinned here — for every rotation the layout actually uses.

/** The four rotations `PlanetState.rotationY` takes (quarter turns) — plus 0 as the identity. */
const ROTATIONS = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2] as const

describe('planetLocalToWorld / worldToPlanetLocal are exact inverses (all four rotations)', () => {
  const world = { x: 7.25, z: -3.5 }
  const samples = [
    { x: 0, z: 0 },
    { x: 1, z: 0 },
    { x: 0, z: 1 },
    { x: -0.8, z: 0.35 },
    { x: 2.4, z: -1.9 },
  ]

  it.each(ROTATIONS.map((r) => [r] as const))(
    'local → world → local round-trips at rotationY=%f',
    (rotationY) => {
      for (const local of samples) {
        const back = worldToPlanetLocal(
          planetLocalToWorld(local, world, rotationY),
          world,
          rotationY,
        )
        expect(back.x).toBeCloseTo(local.x, 9)
        expect(back.z).toBeCloseTo(local.z, 9)
      }
    },
  )

  it.each(ROTATIONS.map((r) => [r] as const))(
    'world → local → world round-trips at rotationY=%f',
    (rotationY) => {
      for (const ground of samples) {
        const back = planetLocalToWorld(
          worldToPlanetLocal(ground, world, rotationY),
          world,
          rotationY,
        )
        expect(back.x).toBeCloseTo(ground.x, 9)
        expect(back.z).toBeCloseTo(ground.z, 9)
      }
    },
  )

  it('at rotationY=0 it is a pure translation (the fast path returns the point unrotated)', () => {
    expect(worldToPlanetLocal({ x: 10, z: 10 }, { x: 4, z: 6 }, 0)).toEqual({ x: 6, z: 4 })
    expect(planetLocalToWorld({ x: 6, z: 4 }, { x: 4, z: 6 }, 0)).toEqual({ x: 10, z: 10 })
  })

  it('preserves distance from the planet centre under every rotation (it is a rigid motion)', () => {
    for (const rotationY of ROTATIONS) {
      const local = worldToPlanetLocal({ x: 9.25, z: -1.5 }, world, rotationY)
      expect(Math.hypot(local.x, local.z)).toBeCloseTo(
        Math.hypot(9.25 - world.x, -1.5 - world.z),
        9,
      )
    }
  })

  it('a quarter turn maps local +X onto the expected world axis (sign convention pinned)', () => {
    // three's rotationY convention, as `planetLocalToWorld` implements it: with the planet at the
    // origin, rotating local (1,0) by +90° yields world (cos, -sin) = (0, -1).
    const w = planetLocalToWorld({ x: 1, z: 0 }, { x: 0, z: 0 }, Math.PI / 2)
    expect(w.x).toBeCloseTo(0, 9)
    expect(w.z).toBeCloseTo(-1, 9)
    // …and the inverse brings it straight back.
    const back = worldToPlanetLocal(w, { x: 0, z: 0 }, Math.PI / 2)
    expect(back.x).toBeCloseTo(1, 9)
    expect(back.z).toBeCloseTo(0, 9)
  })
})

describe('areaIndexAt', () => {
  it.each([2, 3, 4, 5] as const)('finds each of %i areas at its own middle', (count) => {
    const areas = areaSnappoints(count, PLANET_DISC_RADIUS)
    expect(areas.map((a) => areaIndexAt(areas, a.local, PLANET_DISC_RADIUS))).toEqual(
      areas.map((a) => a.index),
    )
  })

  it('takes the whole quarter, not only its middle, and nothing beside the planet', () => {
    const areas = areaSnappoints(4, PLANET_DISC_RADIUS)
    const near = PLANET_DISC_RADIUS * 0.05
    expect(areaIndexAt(areas, { x: near, z: -PLANET_DISC_RADIUS * 1.05 }, PLANET_DISC_RADIUS)).toBe(
      1,
    )
    expect(areaIndexAt(areas, { x: -near, z: near }, PLANET_DISC_RADIUS)).toBe(3)
    expect(areaIndexAt(areas, { x: PLANET_DISC_RADIUS * 1.3, z: 0 }, PLANET_DISC_RADIUS)).toBe(
      undefined,
    )
  })
})
