/**
 * Size-aware, collision-relaxed unit layout (three-independent, unit-tested). Replaces raw
 * `clusterOffsets` positioning for unit-model instances sharing an area: `clusterOffsets` alone
 * assumed every token was the same footprint, which reads fine for uniformly-scaled chips but
 * crowds the board now that `unitModelScale` (see `unitModels.ts`) makes some units (e.g. a
 * battlecruiser) visibly bigger than others (e.g. a vulture) — a fixed spacing sized for the
 * small units overlaps the big ones, and one sized for the big ones wastes space for the small
 * ones.
 *
 * `relaxUnitLayout` fixes this with an iterative circle-separation pass: seed every unit at an
 * initial (deterministic) position, then repeatedly push apart any pair whose footprint circles
 * overlap, along their center-to-center axis, splitting the overlap evenly; after every push,
 * clamp back inside the area's bounds so units never drift out of their wedge. Iterate until no
 * pair overlaps or a max-iteration cap is hit (always terminates — never an infinite loop).
 *
 * [Bounds model — circle vs. sector] An area is really a pie-slice wedge of the planet disc, and
 * an exact bounds check would clip to that sector. This module deliberately approximates the
 * area as a CIRCLE centered on the area centroid instead (`AreaBounds`): it is far simpler to
 * clamp against (`clampToBounds` is a single vector-rescale, no angle/wedge-edge math) and, for
 * the game's actual 2/3/4-area layouts with a bounds radius tuned to stay inside the narrowest
 * wedge (see `UNIT_AREA_BOUNDS_RADIUS` in `sceneConstants.ts`), keeps units comfortably inside
 * their real sector in practice. An exact pie-slice clamp is a nice-to-have future refinement
 * (tracked, not required) — the circular approximation is the documented, deliberate choice here.
 *
 * Pure / deterministic: no `Math.random()`. All coordinates are plain `{x,z}` numbers (no
 * `three` import), matching the style of `clusterLayout.ts` / `unitModelGeometry.ts`.
 */

export interface Point {
  x: number
  z: number
}

/** A unit's layout input: a stable `id` (used only as the returned Map's key — order in the
 *  input array is what breaks ties/determines iteration order, not the id's contents), a seed
 *  position, and its footprint `radius` (bigger radius = more room demanded around it).
 *
 *  `pinned` (default `false`): when a pinned unit overlaps a non-pinned one, only the
 *  non-pinned unit moves — by the FULL missing distance, not half — while the pinned unit's
 *  position never changes. Used by the free-drop feature (see `UnitGroupTokens.tsx`) to bias
 *  resolution toward keeping a just-dropped unit at (or very near) the point the player
 *  actually dropped it, and let any other units it now overlaps yield instead. Two pinned
 *  units that overlap each other are left exactly as seeded (neither can move to resolve it —
 *  by construction there is normally at most one pinned unit in a given `relaxUnitLayout` call). */
export interface LayoutUnit {
  id: string
  pos: Point
  radius: number
  pinned?: boolean
}

/** Circular approximation of an area's placeable region — see this module's header comment for
 *  why a circle (not an exact pie-slice sector) was chosen. */
export interface AreaBounds {
  center: Point
  radius: number
}

export interface RelaxOptions {
  /** Extra gap (world units) required BEYOND the two radii touching — i.e. two units are
   *  considered non-overlapping once `distance >= r1 + r2 + margin`. Default 0 (bare
   *  touching is acceptable). */
  margin?: number
  /** Hard cap on relaxation passes, so a pathological input (bounds far too small for the
   *  units it must hold) still terminates instead of looping forever. Default 60. */
  maxIterations?: number
}

const DEFAULT_MARGIN = 0
const DEFAULT_MAX_ITERATIONS = 60
/** Below this center-to-center distance, two units are treated as exactly coincident and
 *  pushed apart along a deterministic (index-derived, not random) direction instead of
 *  dividing by ~0. */
const COINCIDENT_EPS = 1e-9

/** Clamp `p` to lie within `bounds` (a circle): points already inside are returned unchanged;
 *  a point outside is rescaled back onto the circle along the same radial direction from
 *  `bounds.center`. A point exactly AT the center is left in place (no direction to rescale
 *  along) — it can't be outside a bounds with a non-negative radius anyway. */
export function clampToBounds(p: Point, bounds: AreaBounds): Point {
  const dx = p.x - bounds.center.x
  const dz = p.z - bounds.center.z
  const dist = Math.hypot(dx, dz)
  if (dist <= bounds.radius || dist === 0) return p
  const scale = bounds.radius / dist
  return { x: bounds.center.x + dx * scale, z: bounds.center.z + dz * scale }
}

/** Deterministic "spread" direction for two units seeded at (near-)identical positions —
 *  derived from their indices in the input array (NOT `Math.random()`), so the same input
 *  always separates the same way. Distinct (i, j) pairs get distinct angles via an
 *  irrational-ish step so they don't all shove in the same direction. */
function coincidentPushDirection(i: number, j: number): Point {
  const angle = (i + 1) * 2.399963229728653 + (j + 1) * 0.7853981633974483
  return { x: Math.cos(angle), z: Math.sin(angle) }
}

/**
 * Relax `units` into non-overlapping positions within `bounds`, seeded from each unit's own
 * `pos`. For every pair whose footprint circles overlap (`distance < r_i + r_j + margin`),
 * pushes both apart along their center-to-center axis by half the missing distance each, then
 * re-clamps both into `bounds`. Repeats until a full pass finds no overlapping pair, or
 * `maxIterations` is reached (whichever first) — always terminates.
 *
 * Deterministic: given the same `units` (same order, same values) and `bounds`/`opts`, always
 * returns the same result — there is no randomness anywhere in this function.
 *
 * Returns a `Map` from unit `id` to its relaxed `{x,z}` position (every input unit is present,
 * exactly once).
 */
export function relaxUnitLayout(
  units: LayoutUnit[],
  bounds: AreaBounds,
  opts?: RelaxOptions,
): Map<string, Point> {
  const margin = opts?.margin ?? DEFAULT_MARGIN
  const maxIterations = opts?.maxIterations ?? DEFAULT_MAX_ITERATIONS

  const positions = new Map<string, Point>()
  for (const u of units) positions.set(u.id, clampToBounds(u.pos, bounds))

  for (let iter = 0; iter < maxIterations; iter++) {
    let anyOverlap = false
    for (let i = 0; i < units.length; i++) {
      for (let j = i + 1; j < units.length; j++) {
        const a = units[i]
        const b = units[j]
        const pa = positions.get(a.id)!
        const pb = positions.get(b.id)!
        const dx = pb.x - pa.x
        const dz = pb.z - pa.z
        const dist = Math.hypot(dx, dz)
        const minDist = a.radius + b.radius + margin
        if (dist >= minDist) continue

        const aPinned = !!a.pinned
        const bPinned = !!b.pinned
        if (aPinned && bPinned) continue // neither can move — leave as seeded, not counted as "overlap to resolve"

        anyOverlap = true
        let ux: number
        let uz: number
        let effectiveDist: number
        if (dist < COINCIDENT_EPS) {
          const dir = coincidentPushDirection(i, j)
          ux = dir.x
          uz = dir.z
          effectiveDist = 0
        } else {
          ux = dx / dist
          uz = dz / dist
          effectiveDist = dist
        }
        const overlap = minDist - effectiveDist
        if (aPinned) {
          // only b moves, away from a, by the FULL missing distance
          positions.set(b.id, clampToBounds({ x: pb.x + ux * overlap, z: pb.z + uz * overlap }, bounds))
        } else if (bPinned) {
          positions.set(a.id, clampToBounds({ x: pa.x - ux * overlap, z: pa.z - uz * overlap }, bounds))
        } else {
          const push = overlap / 2
          positions.set(a.id, clampToBounds({ x: pa.x - ux * push, z: pa.z - uz * push }, bounds))
          positions.set(b.id, clampToBounds({ x: pb.x + ux * push, z: pb.z + uz * push }, bounds))
        }
      }
    }
    if (!anyOverlap) break
  }

  return positions
}
