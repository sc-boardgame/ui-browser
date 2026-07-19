/**
 * Pure z-axis half-circle marker placement + texture UVs (three-independent, unit-tested).
 *
 * A z-axis marker sits on a dangling planet stub (a direction with no connected neighbor)
 * that the fixture flags in `zAxisStubs`. The textured half-disc must be oriented so its
 * ROUND ARC faces AWAY from the planet (outward along the stub) and its FLAT (diameter)
 * edge faces the planet, capping the stub end the way a neighbouring planet's disc edge
 * would. See docs/agents/tasks/iteration3/02-zaxis-rework.md.
 *
 * Orientation (unchanged, FIX 3 — regression-locked below): the <ZAxisMarker> base half-disc
 * bulges its ROUND ARC toward local −Z (flat diameter edge toward local +Z). RotationY(φ)
 * maps the base −Z arc (0,0,−1) → (−sinφ,−cosφ); setting that equal to DIRECTION_AXIS[d]
 * gives φ = atan2(dx, dz) + π (the half-turn). `arcFacing()` is unit-tested to equal
 * DIRECTION_AXIS[d], so the arc points outward — the yaw math is left alone (02: "leave the
 * yaw math alone unless a screenshot proves otherwise"; the shipped render confirms it).
 *
 * [Iteration 3, B2] Placement: the marker's flat edge now lands on the stub SEAM at world
 * `STUB_REACH` (== a real route midpoint, since GRID_SPACING = 2·STUB_REACH). Crucially, the
 * half-disc geometry is `CircleGeometry(r, seg, thetaStart=π, thetaLength=π)`, whose straight
 * (diameter) edge runs through the CENTRE VERTEX at the local origin (the two rim endpoints
 * (±r,0) and the centre (0,0) are colinear on the diameter). So the flat-edge midpoint
 * COINCIDES with the marker centre — the geometry-derived centre offset from the seam is
 * k = 0, and we place the centre exactly at STUB_REACH (iteration 2's 0.82 tip fraction is
 * gone). The arc then bulges the remaining `Z_AXIS_MARKER_RADIUS` outward past the tip,
 * capping the route. See the flat-edge-at-STUB_REACH unit test.
 *
 * [Iteration 3, B3] `zAxisSnappoints` returns WORLD-space snappoints (one per flagged stub)
 * at the same seam — the single source of truth is `zAxisMarkerTransform` (they compose its
 * local offset with the planet's world position + rotationY, exactly like AreaMarkers).
 */
import { DIRECTION_AXIS, STUB_REACH } from '../constants'
import type { Direction } from '../../engine/types'

export interface ZAxisTransform {
  /** Planet-local offset of the marker centre == the flat-edge midpoint (on the stub seam). */
  offset: { x: number; z: number }
  /** Yaw so the round arc points outward along the stub (away from the planet). */
  rotationY: number
}

export function zAxisMarkerTransform(d: Direction): ZAxisTransform {
  const axis = DIRECTION_AXIS[d]
  // B2: flat edge (== centre vertex, see header) sits on the seam at STUB_REACH. k = 0.
  const reach = STUB_REACH
  return {
    offset: { x: axis.x * reach, z: axis.z * reach },
    // +π: the base arc bulges local −Z, so a half-turn is needed to face it outward (FIX 3).
    rotationY: Math.atan2(axis.x, axis.z) + Math.PI,
  }
}

/**
 * The unit vector the ROUND ARC faces after `rotationY` is applied to the base (local −Z)
 * arc. RotationY(φ)·(0,0,−1) = (−sinφ, −cosφ). Used to assert "arc faces AWAY from the
 * planet" == DIRECTION_AXIS[d] (outward along the stub).
 */
export function arcFacing(rotationY: number): { x: number; z: number } {
  return { x: -Math.sin(rotationY), z: -Math.cos(rotationY) }
}

/**
 * [Iteration 3, B1] Authored UVs for the z-axis half-disc so the painted half-circle of
 * `yellow.jpg` FULLY fills the geometry with no black margin, independent of the JPG's black
 * border.
 *
 * The JPG (verified by opening it): a yellow half-circle inscribed in the image's BOTTOM half
 * — its flat/diameter edge on the vertical midline, its arc bulging toward the image bottom,
 * with a ~0.05 black border all round. In three's default `flipY=true` sampling space, image
 * bottom → v=0 and the midline → v=0.5, so the paint occupies v ∈ [inset, 0.5] (a semicircle
 * of UV-radius `0.5 − inset` centred at (0.5, 0.5) opening downward).
 *
 * We map the half-disc's own vertices onto that painted semicircle. Vertex order matches
 * `CircleGeometry(r, segments, thetaStart=π, thetaLength=π)`: index 0 is the centre (→ the
 * diameter midpoint at (0.5, 0.5)); indices 1..segments+1 are the rim at θ = π..2π, where
 * sinθ ≤ 0 → v ≤ 0.5, i.e. entirely inside the painted (bottom) half.
 *
 * @returns a Float32Array of `(segments + 2) * 2` UVs, all within the painted region.
 */
export function zAxisHalfDiscUVs(segments: number, inset: number): Float32Array {
  const rUV = 0.5 - inset // painted semicircle radius, in UV units
  const uCenter = 0.5
  const vFlat = 0.5 // diameter (flat edge) lies on the image vertical midline
  const uv = new Float32Array((segments + 2) * 2)
  // vertex 0: centre → midpoint of the painted diameter
  uv[0] = uCenter
  uv[1] = vFlat
  // rim vertices s = 0..segments at θ = π + (s/segments)·π  (matches CircleGeometry)
  for (let s = 0; s <= segments; s++) {
    const theta = Math.PI + (s / segments) * Math.PI
    const i = (s + 1) * 2
    uv[i] = uCenter + Math.cos(theta) * rUV // u ∈ [inset, 1−inset]
    uv[i + 1] = vFlat + Math.sin(theta) * rUV // v ∈ [inset, 0.5]  (sinθ ≤ 0)
  }
  return uv
}

/** Rotate a planet-local {x,z} about Y by `phi` (three RotationY convention; mirrors
 *  AreaMarkers' local→world composition). */
function rotateY(p: { x: number; z: number }, phi: number): { x: number; z: number } {
  if (!phi) return p
  const c = Math.cos(phi)
  const s = Math.sin(phi)
  return { x: p.x * c + p.z * s, z: -p.x * s + p.z * c }
}

export interface ZAxisSnap {
  /** This snap's own id — used verbatim as its RouteSnap / DropTarget id and as the
   *  `routeId` of any route marker sitting on it (mirrors routes.ts `route-<a>-<b>`). */
  id: string
  direction: Direction
  /** Planet-local seam offset (== `zAxisMarkerTransform(d).offset`). */
  local: { x: number; z: number }
  /** WORLD-space seam position (planet world + rotateY(local, rotationY)). */
  world: { x: number; z: number }
}

/** Stable id for a z-axis stub's snappoint / route marker (its own DropTarget id, B3). */
export function zAxisSnapId(planetId: string, d: Direction): string {
  return `zaxis-${planetId}-${d}`
}

/**
 * [Iteration 3, B3] One WORLD-space route snappoint per flagged dangling stub, at the same
 * seam the marker's flat edge caps (`zAxisMarkerTransform` is the single source of truth). A
 * bare dangling stub (not in `zAxisStubs`) yields none. The planet's `world` origin and
 * `rotationY` compose the local seam into world space (same as AreaMarkers), because route
 * drop targets live in world space.
 */
export function zAxisSnappoints(
  planetId: string,
  stubs: Direction[] | undefined,
  world: { x: number; z: number },
  rotationY: number,
): ZAxisSnap[] {
  if (!stubs) return []
  return stubs.map((d) => {
    const { offset } = zAxisMarkerTransform(d)
    const r = rotateY(offset, rotationY)
    return {
      id: zAxisSnapId(planetId, d),
      direction: d,
      local: { x: offset.x, z: offset.z },
      world: { x: world.x + r.x, z: world.z + r.z },
    }
  })
}
