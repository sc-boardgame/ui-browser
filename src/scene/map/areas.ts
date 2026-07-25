/**
 * Pure area-subdivision geometry (three-independent, unit-tested). A planet's face is
 * divided into `areaCount` (2/3/4) areas exactly as the art draws them; we do NOT draw the
 * dividers (they are baked into the JPG) — we only compute a marker snappoint at each
 * area's centroid. See docs/agents/tasks/iteration2/02 §2.
 *
 * All outputs are PLANET-LOCAL (the <Planet> group is centered at the disc center, disc on
 * the XZ plane, +X = right, +Z = front/toward camera, −Z = back).
 *
 * [Order-marker UV-drift fix — why areas DON'T need it] The order marker (`OrderSlots.tsx`)
 * had to move off this file's `artToLocal` to a per-model derived transform
 * (`topFaceUvTransform.ts`) because it targets one EXACT painted pixel (the hexagon), and each
 * `World*.obj` variant's top-face UV atlas places the disc at a slightly different scale/offset
 * — see that module's header. `CENTROIDS` below is a fundamentally different kind of value: a
 * unit-ish DIRECTION per area (not a measured art position), deliberately scaled well inside
 * the disc by `AREA_SNAP_RADIUS_FRAC` (~0.44) "so a marker sits comfortably inside its wedge" —
 * it was never calibrated against a specific painted pixel, only tuned so the marker lands
 * somewhere inside a big wedge-shaped target. The ~10% per-model scale drift and few-percent
 * center offset that visibly throws off an exact-pixel snap is well inside that slack, so areas
 * don't exhibit the reported bug and `artToLocal` (a single disc-radius-relative scale, no
 * per-model awareness) stays as is here.
 */
import { AREA_SNAP_RADIUS_FRAC } from '../sceneConstants'

export interface AreaSnap {
  index: number
  local: { x: number; z: number }
}

/**
 * Calibrated art→planet-local transform (02 §1.1). Art space: u = image right, v = image
 * up. Planet-local: x = +u (right), z = −v (image-up maps to local −Z = "back", matching
 * the U→−Z convention in scene/constants.ts). `scale` folds in disc radius (+ any inset).
 * This is the single source of truth for the transform — reused by the order-marker point.
 */
export function artToLocal(u: number, v: number, scale: number): { x: number; z: number } {
  return { x: u * scale, z: -v * scale }
}

/**
 * Per-layout area centroids in ART SPACE as unit directions (u right, v up), in the fixed
 * index order of 02 §2.1. Scaled uniformly by AREA_SNAP_RADIUS_FRAC (~0.44) so a marker
 * sits comfortably inside its wedge.
 *  - 2 areas: vertical split, index 0 = left, 1 = right.
 *  - 3 areas: a "Y" with the stem DOWN — index 0 = one big TOP wedge, 1 = bottom-left,
 *    2 = bottom-right.
 *  - 4 areas: quadrants, index 0 = top-left, 1 = top-right, 2 = bottom-left, 3 = bottom-right.
 */
const CENTROIDS: Record<2 | 3 | 4, { u: number; v: number }[]> = {
  2: [
    { u: -1, v: 0 },
    { u: 1, v: 0 },
  ],
  // [Iteration 3, A3] Pushed up (v increased) from the Iteration-2 values ({u:0,v:1},
  // {u:-1,v:-1}, {u:1,v:-1}) — the three markers sat too low, crowding the wedge
  // dividers. Top wedge raised further; the two bottom wedges lifted toward center.
  // CENTROIDS[2] / CENTROIDS[4] are untouched.
  3: [
    { u: 0, v: 1.25 },
    { u: -1, v: -0.55 },
    { u: 1, v: -0.55 },
  ],
  4: [
    { u: -1, v: 1 },
    { u: 1, v: 1 },
    { u: -1, v: -1 },
    { u: 1, v: -1 },
  ],
}

/**
 * Rotate a point on the XZ plane about Y by `phi`, in three's rotationY convention (the same
 * convention `<Planet>`'s `rotation={[0, rotationY, 0]}` group applies to its children).
 * Local to this module — the two public transforms below are what callers use.
 */
function rotateY(p: { x: number; z: number }, phi: number): { x: number; z: number } {
  if (!phi) return p
  const c = Math.cos(phi)
  const s = Math.sin(phi)
  return { x: p.x * c + p.z * s, z: -p.x * s + p.z * c }
}

/**
 * A planet-local {x,z} → WORLD {x,z}: the exact transform the `<Planet>` group applies to its
 * children (rotate by `rotationY`, then offset by the planet's world position). `AreaMarkers`
 * uses it to place a drop target's world anchor.
 */
export function planetLocalToWorld(
  local: { x: number; z: number },
  world: { x: number; z: number },
  rotationY: number,
): { x: number; z: number } {
  const r = rotateY(local, rotationY)
  return { x: world.x + r.x, z: world.z + r.z }
}

/**
 * The exact INVERSE of `planetLocalToWorld`: a WORLD {x,z} ground point → that planet's local
 * frame (subtract the planet's world offset, then rotate by `-rotationY`).
 *
 * [Iteration 4, item 5 — doc .../iteration4/04 §5.3] Extracted here, from the copy that used to
 * sit inline in `AreaMarkers.tsx`'s mock free-drop `onDrop` branch, so BOTH callers share one
 * implementation and one test: `AreaMarkers` (mock free-drop) and `tokens/PendingUnitTokens`
 * (which converts a pending placement's raw world ground hit into the planet-local position it
 * renders at, since it is mounted INSIDE the `<Planet>` group).
 */
export function worldToPlanetLocal(
  ground: { x: number; z: number },
  world: { x: number; z: number },
  rotationY: number,
): { x: number; z: number } {
  return rotateY({ x: ground.x - world.x, z: ground.z - world.z }, -rotationY)
}

export function areaSnappoints(areaCount: 2 | 3 | 4, discRadius: number): AreaSnap[] {
  const scale = discRadius * AREA_SNAP_RADIUS_FRAC
  return CENTROIDS[areaCount].map((c, index) => ({
    index,
    local: artToLocal(c.u, c.v, scale),
  }))
}
