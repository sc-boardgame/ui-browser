/**
 * Z-axis route color assignment (see `docs/agents/tasks/iteration2/01-data-model-and-assets.md`
 * §4.2 for the source art; this task's own brief for the render-side requirements).
 *
 * A z-axis `NavigationRoute` links two planets via a `majorEnd`/`minorEnd` connector pair that
 * are NOT grid-adjacent. Each end renders as a colored half-disc marker
 * (`scene/map/tokens/ZAxisMarkers.tsx`) — **one pair, one color**: the two ends of the SAME
 * route share one distinct color, so a player can visually trace which connector leads to which.
 *
 * Pure and deterministic: same route-id SET → same assignment, independent of iteration/array
 * order (a `Map`/array built from wire data is not guaranteed to iterate in a stable order across
 * engines or reconnects). Routes are sorted by `RouteId` ascending before assigning, so a route's
 * color depends only on its own numeric id relative to the others, never on call-site ordering.
 *
 * `Z_AXIS_COLORS` mirrors the six real color jpgs shipped under
 * `assets/main/shared/marker/planetary/z-axis/` (`scripts/prep-assets.mjs` fixes that directory's
 * `pueple.jpg` source typo to the public `purple.jpg` name — see that script's own comment).
 * 'yellow' is listed first so the lowest-`RouteId` z-axis route gets yellow — matching the
 * iteration-2 mockup's own yellow markers (vyctorv's `D` connector / tarsonis's `U` connector,
 * seeded directly in `src/engine/fixtures/playerView.ts`).
 */
import type { RouteId } from 'sc-console/core'

export const Z_AXIS_COLORS = ['yellow', 'blue', 'green', 'orange', 'purple', 'white'] as const
export type ZAxisColorName = (typeof Z_AXIS_COLORS)[number]

/**
 * Assign each z-axis route (identified by its wire `RouteId`) a color: sort the ids ascending,
 * then `colorIndex = position in that sorted order`, wrapping modulo `Z_AXIS_COLORS.length` if
 * there are ever more than six z-axis routes in one game. Total and never throws; an empty input
 * yields an empty map.
 */
export function assignZAxisRouteColors(
  routeIds: readonly RouteId[],
): ReadonlyMap<RouteId, ZAxisColorName> {
  const sorted = [...routeIds].sort((a, b) => a - b)
  const byRoute = new Map<RouteId, ZAxisColorName>()
  sorted.forEach((id, i) => {
    byRoute.set(id, Z_AXIS_COLORS[i % Z_AXIS_COLORS.length])
  })
  return byRoute
}
