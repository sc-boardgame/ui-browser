import { describe, it, expect } from 'vitest'
import type { NavigationRoute, Side } from 'sc-console/core'
import type { Direction } from '../../../engine/types'
import { deriveGalaxyLayout } from '../../../live/projection/galaxyLayout'
import { GRID_SPACING, PLANET_DISC_RADIUS, STUB_REACH } from '../../constants'
import {
  Z_AXIS_MARKER_NEIGHBOUR_CLEARANCE,
  Z_AXIS_MARKER_OUTWARD_OFFSET,
  Z_AXIS_MARKER_SIZE,
} from '../../sceneConstants'
import {
  stubFacesPlanet,
  zAxisMarkerPlacement,
  zAxisMarkerRotationY,
  zAxisMarkerTransform,
  ZAXIS_HALF_PLACED_OPACITY,
  ZAXIS_MARKER_ALPHA_TEST,
} from './zAxisMarkerGeometry'

const approx = (a: number, b: number) => Math.abs(a - b) < 1e-9

describe('zAxisMarkerTransform', () => {
  it('scales the widest X/Z span to exactly targetSize', () => {
    const bounds = { min: { x: -0.335544, y: -0.024772, z: -0.335544 }, max: { x: 0.335544, y: 0.024772, z: 0.335544 } }
    const { scale } = zAxisMarkerTransform(bounds, 2.0)
    const scaledWidth = (bounds.max.x - bounds.min.x) * scale
    expect(approx(scaledWidth, 2.0)).toBe(true)
  })

  it('centers the scaled bbox on x=0, z=0 and sits min.y at y=0', () => {
    const bounds = { min: { x: -1, y: -0.5, z: -2 }, max: { x: 3, y: 0.5, z: 2 } }
    const t = zAxisMarkerTransform(bounds, 4)
    const scaledMinX = bounds.min.x * t.scale + t.offset.x
    const scaledMaxX = bounds.max.x * t.scale + t.offset.x
    const scaledMinY = bounds.min.y * t.scale + t.offset.y
    const scaledMinZ = bounds.min.z * t.scale + t.offset.z
    const scaledMaxZ = bounds.max.z * t.scale + t.offset.z
    expect(approx((scaledMinX + scaledMaxX) / 2, 0)).toBe(true)
    expect(approx((scaledMinZ + scaledMaxZ) / 2, 0)).toBe(true)
    expect(approx(scaledMinY, 0)).toBe(true)
  })

  it('falls back to an identity scale for a degenerate (zero-width) bbox', () => {
    const bounds = { min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 } }
    const t = zAxisMarkerTransform(bounds, 5)
    expect(t.scale).toBe(1)
    expect(Number.isFinite(t.offset.x)).toBe(true)
    expect(Number.isFinite(t.offset.y)).toBe(true)
    expect(Number.isFinite(t.offset.z)).toBe(true)
  })
})

// The exact rotateY helper from src/scene/map/AreaMarkers.tsx (also duplicated in
// galaxyLayout.test.ts) — a planet-local {x,z} rotated about Y by phi (three's RotationY
// convention). Copied, not imported, to independently verify the production rotation values.
function rotateY(p: { x: number; z: number }, phi: number): { x: number; z: number } {
  const c = Math.cos(phi)
  const s = Math.sin(phi)
  return { x: p.x * c + p.z * s, z: -p.x * s + p.z * c }
}

const DIRECTION_AXIS: Record<Direction, { x: number; z: number }> = {
  U: { x: 0, z: -1 },
  D: { x: 0, z: 1 },
  L: { x: -1, z: 0 },
  R: { x: 1, z: 0 },
}

// [Screenshot fix, final] The product owner confirmed against the running app (with the half-disc
// rendered) that the arrow must point ONTO the planet — INWARD, toward the planet center along the
// stub — so the marker reads as "connected to and pointing at its planet".
// `Z_AXIS_MARKER_YAW_ADJUSTMENT` is `0`, so `zAxisMarkerRotationY` is just the base derivation and
// every expected value below is the plain inward-pointing value.
describe('zAxisMarkerRotationY', () => {
  it('is 0 for the D connector (baseline arrow U already points inward onto a D-connector planet)', () => {
    expect(zAxisMarkerRotationY('D')).toBe(0)
  })

  it('is a half-turn (-π) for the U connector (opposite of D)', () => {
    expect(approx(zAxisMarkerRotationY('U'), -Math.PI)).toBe(true)
  })

  it('is a quarter-turn for L and R (opposite signs of each other)', () => {
    expect(approx(zAxisMarkerRotationY('L'), -Math.PI / 2)).toBe(true)
    expect(approx(zAxisMarkerRotationY('R'), -3 * (Math.PI / 2))).toBe(true)
  })

  it('property: rotating the baseline arrow (U-axis) by the derived yaw always lands on ' +
    '-DIRECTION_AXIS[direction] — the arrow points ONTO the planet, inward along every stub', () => {
    const directions: Direction[] = ['U', 'D', 'L', 'R']
    for (const d of directions) {
      const phi = zAxisMarkerRotationY(d)
      const rotated = rotateY(DIRECTION_AXIS.U, phi)
      // Inward = toward the planet center = the negative of the connector's outward axis.
      const expected = { x: -DIRECTION_AXIS[d].x, z: -DIRECTION_AXIS[d].z }
      expect(approx(rotated.x, expected.x)).toBe(true)
      expect(approx(rotated.z, expected.z)).toBe(true)
    }
  })
})

// [Iteration 7 defect fix — "the first z-axis end does not show up until the second is placed"]
// Root cause: `ZAxisMarkers.tsx`'s material combines `transparent` with a hard `alphaTest`
// cutoff, and three.js multiplies `material.opacity` into a fragment's alpha BEFORE that cutoff
// runs (`diffuseColor.a = opacity * textureAlpha`, then discarded if `< alphaTest`). The old
// threshold (0.5) was tuned only against a real, placed marker's opacity of 1 — the Setup z-axis
// gesture's half-placed preview (`SetupPlacementLayer.tsx`'s `ZAxisHalfPlacedMarker`) renders at
// a REDUCED opacity (0.45), which sat below that threshold, so EVERY fragment of the preview was
// discarded: it wasn't faint, it was rendering nothing at all. Only the real marker (opacity 1,
// once the second end submitted and the route became a genuine wire route) ever became visible —
// exactly the reported symptom. This test would have failed against the old 0.5 threshold and
// pins the fix so the two constants can never silently drift back out of relation.
describe('ZAXIS_MARKER_ALPHA_TEST vs. ZAXIS_HALF_PLACED_OPACITY', () => {
  it('the alphaTest threshold stays strictly below the half-placed preview opacity, so its ' +
    'marker is not discarded fragment-by-fragment', () => {
    expect(ZAXIS_MARKER_ALPHA_TEST).toBeLessThan(ZAXIS_HALF_PLACED_OPACITY)
  })

  it('the alphaTest threshold stays strictly below a real, fully-opaque marker\'s opacity (1) too', () => {
    expect(ZAXIS_MARKER_ALPHA_TEST).toBeLessThan(1)
  })

  it('the alphaTest threshold stays strictly above 0, so the luma-keyed background (alpha ' +
    'exactly 0) is still discarded regardless of which opacity a caller uses', () => {
    expect(ZAXIS_MARKER_ALPHA_TEST).toBeGreaterThan(0)
  })
})

// ── placement along the stub (#29, #34) ──────────────────────────────────────────────────────

describe('zAxisMarkerPlacement', () => {
  // The half-disc fills the planet-facing half of its tile: flat edge at `reach - size/2`, dome
  // apex at `reach`.
  const flatEdge = (p: { reach: number; scale: number }) => p.reach - (Z_AXIS_MARKER_SIZE * p.scale) / 2

  it('keeps the major end where it always rendered: full size, apex at stub reach + offset', () => {
    expect(zAxisMarkerPlacement('major')).toEqual({ reach: STUB_REACH + Z_AXIS_MARKER_OUTWARD_OFFSET, scale: 1 })
    // An absent `end` (fixtures that predate the field) reads as major.
    expect(zAxisMarkerPlacement()).toEqual(zAxisMarkerPlacement('major'))
  })

  it('renders the minor end smaller, its flat edge on the same spot as the major end (#29)', () => {
    const major = zAxisMarkerPlacement('major')
    const minor = zAxisMarkerPlacement('minor')
    expect(minor.scale).toBeLessThan(major.scale)
    expect(approx(flatEdge(minor), flatEdge(major))).toBe(true)
  })

  it('stops short of a neighbouring planet the stub points at (#34)', () => {
    const neighbourDiscEdge = GRID_SPACING - PLANET_DISC_RADIUS
    // Unclamped, the major end's apex lands inside the neighbour's disc — the reported overlap.
    expect(zAxisMarkerPlacement('major').reach).toBeGreaterThan(neighbourDiscEdge)
    for (const end of ['major', 'minor'] as const) {
      const p = zAxisMarkerPlacement(end, true)
      expect(p.reach).toBeLessThanOrEqual(neighbourDiscEdge - Z_AXIS_MARKER_NEIGHBOUR_CLEARANCE)
      // ...and still clear of its own planet's disc.
      expect(flatEdge(p)).toBeGreaterThanOrEqual(PLANET_DISC_RADIUS)
    }
  })
})

describe('stubFacesPlanet', () => {
  // The galaxy from sc-boardgame/ui-browser#34, laid out by the live projection itself: Dylar IV
  // sits left of Tarsonis and above Vyctor V, and Vyctor V has no NORTH connector, so no route
  // joins them and Dylar IV's EAST stub (rotated to point down) points straight at Vyctor V.
  const route = (id: number, aP: string, aS: Side, bP: string, bS: Side): NavigationRoute => ({
    '@kind': 'NormalRoute',
    id,
    a: { planet: aP, side: aS },
    b: { planet: bP, side: bS },
  })
  const layout = deriveGalaxyLayout(
    [
      route(0, 'tarsonis', 'SOUTH', 'braken', 'EAST'),
      route(1, 'braken', 'NORTH', 'vyctor_v', 'EAST'),
      route(2, 'tarsonis', 'WEST', 'dylar_iv', 'NORTH'),
    ],
    ['tarsonis', 'braken', 'vyctor_v', 'dylar_iv'],
  )
  const planets = [...layout.planets].map(([id, p]) => ({ id, pos: p.pos, rotationY: p.rotationY }))

  it("flags Dylar IV's EAST stub, which points at Vyctor V (#34)", () => {
    expect(stubFacesPlanet(planets, 'dylariv', 'R')).toBe(true)
  })

  it("does not flag Tarsonis's NORTH stub, which points at empty space", () => {
    expect(stubFacesPlanet(planets, 'tarsonis', 'U')).toBe(false)
  })

  it('is false for a planet that is not on the board', () => {
    expect(stubFacesPlanet(planets, 'char', 'U')).toBe(false)
  })
})
