import { describe, it, expect } from 'vitest'
import { areaSnappoints, artToLocal } from './areas'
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

describe('3 areas — "Y" with the stem DOWN (top wedge, two bottoms)', () => {
  const [top, bl, br] = areaSnappoints(3, R)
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
  it('the two bottom areas are X-mirror images at the same z', () => {
    expect(bl.local.x).toBeCloseTo(-br.local.x, 9)
    expect(bl.local.x).toBeLessThan(0) // index 1 = bottom-left
    expect(br.local.x).toBeGreaterThan(0) // index 2 = bottom-right
    expect(bl.local.z).toBeCloseTo(br.local.z, 9)
  })
})

describe('3-area centroids raised on the face (iteration 3, A3)', () => {
  const scale = R * AREA_SNAP_RADIUS_FRAC
  // Pre-iteration-3 reference values (the CENTROIDS[3] this replaced): top {u:0,v:1},
  // bottom-left {u:-1,v:-1}, bottom-right {u:1,v:-1}. artToLocal's z = -v·scale, so a
  // LARGER v means a MORE NEGATIVE (higher/"back") z — "raised" in local-z terms.
  const oldTopZ = -1 * scale
  const oldBottomZ = -(-1) * scale // = scale
  const [top, bl, br] = areaSnappoints(3, R)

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

describe('2- and 4-area centroids are unchanged by the A3 raise', () => {
  it('2-area centroids match the original ±x, z=0 layout', () => {
    const snaps = areaSnappoints(2, R)
    const scale = R * AREA_SNAP_RADIUS_FRAC
    expect(snaps[0].local.x).toBeCloseTo(-scale, 9)
    expect(snaps[0].local.z).toBeCloseTo(0, 9)
    expect(snaps[1].local.x).toBeCloseTo(scale, 9)
    expect(snaps[1].local.z).toBeCloseTo(0, 9)
  })
  it('4-area centroids match the original quadrant layout', () => {
    const snaps = areaSnappoints(4, R)
    const s = R * AREA_SNAP_RADIUS_FRAC
    expect(snaps.map((sn) => sn.local)).toEqual([
      { x: -s, z: -s },
      { x: s, z: -s },
      { x: -s, z: s },
      { x: s, z: s },
    ])
  })
})

describe('4 areas — quadrants (the four sign combinations)', () => {
  const snaps = areaSnappoints(4, R)
  it('produces exactly the four (±x, ±z) sign pairs in TL,TR,BL,BR order', () => {
    const signs = snaps.map((s) => [Math.sign(s.local.x), Math.sign(s.local.z)])
    expect(signs).toEqual([
      [-1, -1], // top-left  (v>0 => z<0)
      [1, -1], // top-right
      [-1, 1], // bottom-left
      [1, 1], // bottom-right
    ])
  })
  it('all four are equidistant from center', () => {
    const d2 = snaps.map((s) => s.local.x ** 2 + s.local.z ** 2)
    for (const d of d2) expect(d).toBeCloseTo(d2[0], 9)
  })
})
