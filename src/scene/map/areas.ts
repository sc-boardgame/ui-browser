/**
 * Pure area-subdivision geometry (three-independent, unit-tested). A planet's face is divided
 * into `areaCount` (2/3/4, or 5 for Moria) areas exactly as the art draws them; we do NOT draw
 * the dividers (they are baked into the JPG) — we only compute a marker snappoint at each area's
 * centroid.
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
 * Per-layout area centroids in ART SPACE as unit directions (u right, v up), in the fixed index
 * order of 02 §2.1. Scaled uniformly by AREA_SNAP_RADIUS_FRAC (~0.44) so a marker sits
 * comfortably inside its wedge.
 * - **4 areas**: index 0 = top-left, 1 = top-right, 2 = bottom-right, 3 = bottom-left.
 * - **3 areas**: a "Y" with the stem DOWN — index 0 = the one big TOP wedge, 1 = bottom-right, 2
 *   = bottom-left.
 * - **2 areas**: vertical split, index 0 = left, 1 = right.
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
  // Pushed up (v increased) from the Iteration-2 values ({u:0,v:1}, {u:-1,v:-1}, {u:1,v:-1}) —
  // the three markers sat too low, crowding the wedge dividers. Top wedge raised further; the
  // two bottom wedges lifted toward center.
  3: [
    { u: 0, v: 1.25 }, // 0 — top
    { u: 1, v: -0.55 }, // 1 — bottom-right (clockwise)
    { u: -1, v: -0.55 }, // 2 — bottom-left
  ],
  // indices 2/3 were transposed (reading order, not the engine's clockwise areaIndex convention)
  // — see the file-header evidence.
  4: [
    { u: -1, v: 1 }, // 0 — top-left
    { u: 1, v: 1 }, // 1 — top-right
    { u: 1, v: -1 }, // 2 — bottom-right (clockwise)
    { u: -1, v: -1 }, // 3 — bottom-left
  ],
  /**
   * Moria, and only Moria: the 4-wedge disc UNCHANGED (a spread of `CENTROIDS[4]` would hide
   * that, so it is spelled out and pinned by a test asserting the two agree), plus the moon as
   * area index 4.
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

export interface Point {
  x: number
  z: number
}

/** The part of a planet that belongs to one area, in the planet's own frame. */
export interface AreaRegion {
  center: Point
  /** Planet or moon the area lies on. */
  disc: Point & { radius: number }
  /** Borders to the neighbouring areas, as unit vectors that point out of this one. All of them run
   *  through the planet's middle. */
  borders: Point[]
}

/** Share of the disc that can be stood on; the rest is its rim. */
const RIM_FRAC = 0.96
const MOON_RADIUS_FRAC = 0.54

export function areaRegion(
  areas: readonly AreaSnap[],
  index: number,
  discRadius: number,
): AreaRegion {
  const center = areas[index]!.local
  const onPlanet = (p: Point) => Math.hypot(p.x, p.z) < discRadius
  if (!onPlanet(center)) {
    return { center, disc: { ...center, radius: discRadius * MOON_RADIUS_FRAC }, borders: [] }
  }
  const own = unit(center)
  const borders = areas
    .filter((a) => a.index !== areas[index]!.index && onPlanet(a.local))
    .map((a) => {
      const other = unit(a.local)
      return unit({ x: other.x - own.x, z: other.z - own.z })
    })
  return { center, disc: { x: 0, z: 0, radius: discRadius * RIM_FRAC }, borders }
}

/** The planet is drawn a little larger than the disc its areas are laid out on. */
const DRAWN_FRAC = 1.2

/** The area a point in the planet's own frame lies in, or undefined beside the planet. */
export function areaIndexAt(
  areas: readonly AreaSnap[],
  p: Point,
  discRadius: number,
): number | undefined {
  return areas.find((_, i) => {
    const { disc, borders } = areaRegion(areas, i, discRadius)
    return (
      Math.hypot(p.x - disc.x, p.z - disc.z) <= disc.radius * DRAWN_FRAC &&
      borders.every((b) => b.x * p.x + b.z * p.z <= 0)
    )
  })?.index
}

function unit(p: Point): Point {
  const length = Math.hypot(p.x, p.z)
  return { x: p.x / length, z: p.z / length }
}
