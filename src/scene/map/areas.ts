/**
 * Pure area-subdivision geometry (three-independent, unit-tested). A planet's face is
 * divided into `areaCount` (2/3/4) areas exactly as the art draws them; we do NOT draw the
 * dividers (they are baked into the JPG) — we only compute a marker snappoint at each
 * area's centroid. See docs/agents/tasks/iteration2/02 §2.
 *
 * All outputs are PLANET-LOCAL (the <Planet> group is centered at the disc center, disc on
 * the XZ plane, +X = right, +Z = front/toward camera, −Z = back).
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

export function areaSnappoints(areaCount: 2 | 3 | 4, discRadius: number): AreaSnap[] {
  const scale = discRadius * AREA_SNAP_RADIUS_FRAC
  return CENTROIDS[areaCount].map((c, index) => ({
    index,
    local: artToLocal(c.u, c.v, scale),
  }))
}
