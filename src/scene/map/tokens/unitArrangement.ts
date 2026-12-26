import type { AreaRegion, Point } from '../areas'
import { clusterOffsets } from './clusterLayout'

export interface ArrangedUnit {
  radius: number
  /** Where the unit was put by hand, if it was. It starts there instead of at the area's centre. */
  at?: Point
}
export interface Obstacle extends Point {
  radius: number
}
export interface Arrangement {
  /** What to multiply every unit's own size with. */
  scale: number
  positions: Point[]
}

/** Free space around a unit, as a share of its radius. */
const GAP = 0.08
const SCALE_STEP = 0.05
/** Below this, units stand on the tokens in their area rather than shrink further. */
export const SCALE_MIN_BESIDE_TOKENS = 0.7
export const SCALE_MIN = 0.4
const DENSEST = 0.8
const ROUNDS = 90
const TOLERANCE = 0.004
/** The first cluster is the tidy one; the turned ones find room where that one gets stuck. */
const TURNS = [0, 0.5, 1, 1.6, 2.2, 2.8]

/**
 * Stands the units of one area side by side: as large as they fit, none inside another, all of them
 * inside the area, and beside the base and tokens there as long as that leaves them a good size.
 *
 * `rotationY` is the planet's own turn. The camera looks along world Z at an angle, so a unit hides
 * part of what stands behind it, and units keep more distance in that direction.
 */
export function arrangeUnits(
  units: readonly ArrangedUnit[],
  region: AreaRegion,
  obstacles: readonly Obstacle[],
  rotationY = 0,
): Arrangement {
  const apart = viewDistance(rotationY)
  if (units.length === 0) return { scale: 1, positions: [] }
  if (obstacles.length > 0) {
    const beside = largestFit(units, region, obstacles, apart, SCALE_MIN_BESIDE_TOKENS)
    if (beside.fits) return beside
  }
  return largestFit(units, region, [], apart, SCALE_MIN)
}

function largestFit(
  units: readonly ArrangedUnit[],
  region: AreaRegion,
  obstacles: readonly Obstacle[],
  apart: Distance,
  min: number,
): Arrangement & { fits: boolean } {
  let last: Point[] = []
  const start = roomFor(units, region)
  for (let scale = start; scale > min - SCALE_STEP / 2; scale -= SCALE_STEP) {
    for (const turn of TURNS) {
      const { positions, overlap } = settle(units, scale, turn, region, obstacles, apart)
      if (overlap <= TOLERANCE) return { scale, positions, fits: true }
      last = positions
    }
  }
  return { scale: min, positions: last, fits: false }
}

/** The first size worth trying: circles never cover more than this share of an area. */
function roomFor(units: readonly ArrangedUnit[], region: AreaRegion): number {
  const area = (Math.PI * region.disc.radius ** 2) / (region.borders.length + 1)
  const needed = units.reduce((sum, u) => sum + Math.PI * u.radius ** 2, 0)
  const scale = Math.sqrt((DENSEST * area) / needed)
  return scale >= 1 ? 1 : Math.max(SCALE_MIN, Math.floor(scale / SCALE_STEP) * SCALE_STEP)
}

function settle(
  units: readonly ArrangedUnit[],
  scale: number,
  turn: number,
  region: AreaRegion,
  obstacles: readonly Obstacle[],
  apart: Distance,
): { positions: Point[]; overlap: number } {
  const radii = units.map((u) => u.radius * scale * (1 + GAP))
  const step = (2 * radii.reduce((sum, r) => sum + r, 0)) / radii.length
  const cos = Math.cos(turn)
  const sin = Math.sin(turn)
  const cluster = clusterOffsets(units.length, step)
  const positions = units.map((u, i) => {
    const { x, z } = cluster[i]!
    return keepInside(
      u.at ?? {
        x: region.center.x + x * cos - z * sin,
        z: region.center.z + x * sin + z * cos,
      },
      radii[i]!,
      region,
    )
  })
  let overlap = 0
  for (let round = 0; round < ROUNDS; round++) {
    overlap = 0
    for (let i = 0; i < positions.length; i++) {
      for (const o of obstacles) {
        const need = radii[i]! + o.radius - distance(positions[i]!, o)
        if (need <= 0) continue
        overlap = Math.max(overlap, need)
        positions[i] = keepInside(pushed(positions[i]!, o, need, i, 0), radii[i]!, region)
      }
      for (let j = i + 1; j < positions.length; j++) {
        const need = radii[i]! + radii[j]! - apart(positions[i]!, positions[j]!)
        if (need <= 0) continue
        overlap = Math.max(overlap, need)
        const a = pushed(positions[i]!, positions[j]!, need / 2, i, j)
        const b = pushed(positions[j]!, positions[i]!, need / 2, j, i)
        positions[i] = keepInside(a, radii[i]!, region)
        positions[j] = keepInside(b, radii[j]!, region)
      }
    }
    if (overlap <= TOLERANCE) break
  }
  return { positions, overlap }
}

type Distance = (a: Point, b: Point) => number
const distance: Distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

/** How much of the distance along the line of sight counts. */
const DEPTH = 0.85

function viewDistance(rotationY: number): Distance {
  const cos = Math.cos(rotationY)
  const sin = Math.sin(rotationY)
  return (a, b) => {
    const dx = a.x - b.x
    const dz = a.z - b.z
    return Math.hypot(dx * cos + dz * sin, (dz * cos - dx * sin) * DEPTH)
  }
}

/** `p` moved away from `from`. Two pieces on one spot part in a direction their order decides. */
function pushed(p: Point, from: Point, by: number, i: number, j: number): Point {
  const d = distance(p, from)
  if (d > 1e-6) return { x: p.x + ((p.x - from.x) / d) * by, z: p.z + ((p.z - from.z) / d) * by }
  const angle = Math.min(i, j) * 2.4 + (i < j ? 0 : Math.PI)
  return { x: p.x + Math.cos(angle) * by, z: p.z + Math.sin(angle) * by }
}

/** The nearest spot where a circle of this radius lies inside the area. */
export function keepInside(p: Point, radius: number, region: AreaRegion): Point {
  let { x, z } = p
  // Two passes, because the rim can push a unit back over a border.
  for (let pass = 0; pass < 2; pass++) {
    for (const n of region.borders) {
      const over = x * n.x + z * n.z + radius
      if (over > 0) {
        x -= n.x * over
        z -= n.z * over
      }
    }
    const dx = x - region.disc.x
    const dz = z - region.disc.z
    const d = Math.hypot(dx, dz)
    const room = Math.max(0, region.disc.radius - radius)
    if (d > room) {
      x = region.disc.x + (dx / d) * room
      z = region.disc.z + (dz / d) * room
    }
  }
  return { x, z }
}
