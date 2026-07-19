/**
 * Pure route-snappoint geometry (three-independent, unit-tested). A route snappoint sits on
 * each real connection at the midpoint of the two planets' centers — exactly where their
 * stubs meet, since GRID_SPACING = 2·STUB_REACH. See docs/agents/tasks/iteration2/02 §3.
 *
 * Endpoints not present in `planets` (e.g. the excluded moria/typhon) yield no snap.
 */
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
