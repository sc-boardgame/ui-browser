/**
 * Pure route-snappoint geometry (three-independent, unit-tested). A route snappoint sits on
 * each real connection at the midpoint of the two planets' centers — exactly where their
 * stubs meet, since GRID_SPACING = 2·STUB_REACH. See docs/agents/tasks/iteration2/02 §3.
 *
 * Endpoints not present in `planets` (an id this layout does not hold) yield no snap.
 */
import type { Direction } from '../../engine/types'
import { DIRECTION_AXIS, STUB_REACH, gridToWorld } from '../constants'

export interface RouteSnap {
  id: string
  world: { x: number; z: number }
  /** Whether the route runs along X (an L/R link) or Z (a U/D link) — orients a marker. */
  axis: 'x' | 'z'
}

/**
 * [Iteration 3, A5] Pure lookup: the world position of the route snappoint currently
 * identified by `routeId` (== that snap's own `RouteSnap.id`, e.g. `route-<a>-<b>`), or
 * `null` if no current snappoint has that id (e.g. a placeholder's route dropped out of
 * the connection graph). Used to place a draggable route-marker token (RouteMarkerToken)
 * at its current route — see RouteMarkers.tsx / gameStore's `routeMarkers`.
 */
export function routeMarkerWorldPosition(
  routeId: string,
  snaps: RouteSnap[],
): { x: number; z: number } | null {
  return snaps.find((s) => s.id === routeId)?.world ?? null
}

export function routeSnappoints(
  planets: { id: string; world: { x: number; z: number } }[],
  connections: [string, string][],
): RouteSnap[] {
  const byId = new Map(planets.map((p) => [p.id, p.world]))
  const snaps: RouteSnap[] = []
  for (const [a, b] of connections) {
    const wa = byId.get(a)
    const wb = byId.get(b)
    if (!wa || !wb) continue // endpoint excluded -> no route snap
    const world = { x: (wa.x + wb.x) / 2, z: (wa.z + wb.z) / 2 }
    const axis: 'x' | 'z' = Math.abs(wb.x - wa.x) >= Math.abs(wb.z - wa.z) ? 'x' : 'z'
    snaps.push({ id: `route-${a}-${b}`, world, axis })
  }
  return snaps
}

/** Rotate a planet-local {x,z} about Y by `phi` (three RotationY convention) — mirrors
 *  AreaMarkers.tsx's own `rotateY` helper verbatim (kept local/pure here so this module stays
 *  three-independent and unit-testable without a scene tree). */
function rotateY(p: { x: number; z: number }, phi: number): { x: number; z: number } {
  if (!phi) return p
  const c = Math.cos(phi)
  const s = Math.sin(phi)
  return { x: p.x * c + p.z * s, z: -p.x * s + p.z * c }
}

/**
 * Pure z-axis connector snappoint geometry — one snap per planet's `zAxisRouteMarkers` entry,
 * at the world position of that connector's stub tip (the same STUB_REACH a normal route
 * snappoint sits at the midpoint of, per the module header). A z-axis route attaches to a
 * single planet's connector, so — unlike `routeSnappoints`, which averages two planets'
 * centers — this is one planet's center plus its stub offset in the given `direction`,
 * rotated by that planet's own `rotationY` (planet-local direction -> world axis; see
 * scene/constants.ts's DIRECTION_AXIS convention and AreaMarkers.tsx's identical rotateY use
 * for a drop-target world anchor).
 *
 * `id` follows the established `zAxisSnapId` convention (`zaxis-<planetId>-<direction>`, see
 * live/projection/galaxyLayout.ts) so a live-mode transport's `routeId` (already built via that
 * same convention) resolves directly via `routeMarkerWorldPosition` once these snaps are merged
 * into the snap set RouteMarkers.tsx uses.
 */
export function zAxisSnappoints(
  planets: {
    id: string
    pos: { x: number; z: number }
    rotationY?: number
    zAxisRouteMarkers?: { direction: Direction }[]
  }[],
): RouteSnap[] {
  const snaps: RouteSnap[] = []
  for (const planet of planets) {
    const markers = planet.zAxisRouteMarkers
    if (!markers || markers.length === 0) continue
    const center = gridToWorld(planet.pos.x, planet.pos.z)
    const rotationY = planet.rotationY ?? 0
    for (const { direction } of markers) {
      const axisVec = DIRECTION_AXIS[direction]
      const local = { x: axisVec.x * STUB_REACH, z: axisVec.z * STUB_REACH }
      const r = rotateY(local, rotationY)
      const world = { x: center.x + r.x, z: center.z + r.z }
      const axis: 'x' | 'z' = direction === 'L' || direction === 'R' ? 'x' : 'z'
      snaps.push({ id: `zaxis-${planet.id}-${direction}`, world, axis })
    }
  }
  return snaps
}
