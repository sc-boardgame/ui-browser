/**
 * Pure area-subdivision geometry (three-independent, unit-tested). A planet's face is
 * divided into `areaCount` (2/3/4, or 5 for Moria) areas exactly as the art draws them; we do NOT draw the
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
import type { AreaCount } from '../../engine/types'
import { STUB_REACH } from '../constants'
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
 *
 * The index order is **CLOCKWISE FROM TOP-LEFT** (equivalently, for the 3-area "Y" layout,
 * clockwise from the single top wedge) — this is the engine's own `areaIndex` convention, NOT
 * reading order. It was gotten wrong twice (live-play defect, doc .../iteration5/07 §B1) and is
 * pinned here with the evidence that settled it, so it cannot quietly regress a third time:
 *
 *   - **4 areas**: index 0 = top-left, 1 = top-right, 2 = bottom-right, 3 = bottom-left.
 *   - **3 areas**: a "Y" with the stem DOWN — index 0 = the one big TOP wedge, 1 = bottom-right,
 *     2 = bottom-left.
 *   - **2 areas**: vertical split, index 0 = left, 1 = right (no clockwise ambiguity — a 2-cycle
 *     reads the same either direction — verified anyway, see below).
 *
 * **Evidence** (verified 2026-07-26 against `rulesEngine`'s `docs/data/planets.csv`
 * `conquest_points`/`mineral`/`gas` columns — index-aligned to `areaIndex` per
 * `PlanetDef`'s own doc comment — cross-checked by eye against the actual printed planet tile
 * art under `public/assets/planets/`):
 *   - **Torus** (4 areas; conquest_points `0;0;0;2`, mineral `1;0;1;0`, gas `0;2;0;0`): the tile
 *     shows mineral/1 top-left, gas/2 top-right, the conquest-2 icon bottom-LEFT, mineral/1
 *     bottom-right. So area 0 = top-left, area 1 = top-right, area 2 (mineral/1) = bottom-RIGHT,
 *     area 3 (conquest/2) = bottom-LEFT — clockwise, confirming the fix below.
 *   - **Antiga Prime** (3 areas; conquest_points `0;1;0`, mineral `0;0;2`, gas `2;0;0`): the tile
 *     shows gas/2 on the single top wedge, the conquest-1 icon bottom-RIGHT, mineral/2
 *     bottom-LEFT. So area 0 = top, area 1 (conquest/1) = bottom-right, area 2 (mineral/2) =
 *     bottom-left — clockwise, and the OPPOSITE of this file's old comment ("1 = bottom-left, 2 =
 *     bottom-right"), which was anticlockwise and equally wrong.
 *   - **Vyctor V** (2 areas; conquest_points `2;0`, gas `0;1`): the tile shows the conquest-2 icon
 *     on the left, gas/1 on the right — area 0 = left, area 1 = right, matching the existing
 *     (unambiguous, unchanged) 2-area layout.
 */
/**
 * A centroid is normally an art-space unit DIRECTION (`{u, v}`) scaled by
 * `AREA_SNAP_RADIUS_FRAC` — a fraction whose whole purpose is keeping a marker inside its
 * wedge. Moria's moon is not a wedge of the disc at all, so it needs an ABSOLUTE planet-local
 * point that bypasses that scale entirely; `{local}` is that escape hatch.
 */
type Centroid = { u: number; v: number } | { local: { x: number; z: number } }

const CENTROIDS: Record<AreaCount, Centroid[]> = {
  2: [
    { u: -1, v: 0 }, // 0 — left
    { u: 1, v: 0 }, // 1 — right
  ],
  // [Iteration 3, A3] Pushed up (v increased) from the Iteration-2 values ({u:0,v:1},
  // {u:-1,v:-1}, {u:1,v:-1}) — the three markers sat too low, crowding the wedge
  // dividers. Top wedge raised further; the two bottom wedges lifted toward center.
  // CENTROIDS[2] / CENTROIDS[4] are untouched.
  // [Live defect fix, doc .../iteration5/07 §B1 cross-check (d)] indices 1/2 were transposed
  // (anticlockwise) exactly like CENTROIDS[4] below — see the file-header evidence.
  3: [
    { u: 0, v: 1.25 }, // 0 — top
    { u: 1, v: -0.55 }, // 1 — bottom-right (clockwise)
    { u: -1, v: -0.55 }, // 2 — bottom-left
  ],
  // [Live defect fix, doc .../iteration5/07 §B1] indices 2/3 were transposed (reading order, not
  // the engine's clockwise areaIndex convention) — see the file-header evidence.
  4: [
    { u: -1, v: 1 }, // 0 — top-left
    { u: 1, v: 1 }, // 1 — top-right
    { u: 1, v: -1 }, // 2 — bottom-right (clockwise)
    { u: -1, v: -1 }, // 3 — bottom-left
  ],
  /**
   * [Iteration 17] Moria, and only Moria: the 4-wedge disc UNCHANGED (a spread of `CENTROIDS[4]`
   * would hide that, so it is spelled out and pinned by a test asserting the two agree), plus the
   * moon as area index 4.
   *
   * The moon's point is measured, not tuned: `World with moon.obj` extends `WorldULRD.obj`'s
   * bounds from `x[-2.5, 2.5] z[-2.5, 2.5]` to `x[-2.5, 3.5] z[-3.5, 2.5]`, and the moon's own
   * vertices span `x[1.5, 3.5] z[-3.5, -1.5]` — a radius-1 disc centred at `(2.5, -2.5)`, which
   * is exactly `(+STUB_REACH, -STUB_REACH)`. Models drop in 1:1 (see `scene/constants.ts`), so
   * that is a planet-local world position directly and must NOT be scaled by disc radius.
   */
  5: [
    { u: -1, v: 1 }, // 0 — top-left
    { u: 1, v: 1 }, // 1 — top-right
    { u: 1, v: -1 }, // 2 — bottom-right (clockwise)
    { u: -1, v: -1 }, // 3 — bottom-left
    { local: { x: STUB_REACH, z: -STUB_REACH } }, // 4 — the moon (absolute, unscaled)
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

export function areaSnappoints(areaCount: AreaCount, discRadius: number): AreaSnap[] {
  const scale = discRadius * AREA_SNAP_RADIUS_FRAC
  return CENTROIDS[areaCount].map((c, index) => ({
    index,
    local: 'local' in c ? c.local : artToLocal(c.u, c.v, scale),
  }))
}
