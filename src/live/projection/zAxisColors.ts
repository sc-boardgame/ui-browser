/**
 * Z-axis route color assignment.
 *
 * A z-axis `NavigationRoute` links two planets via a `majorEnd`/`minorEnd` connector pair that
 * are NOT grid-adjacent.
 *
 * Routes are sorted by `RouteId` ascending before assigning, so a route's color depends only on
 * its own numeric id relative to the others, never on call-site ordering.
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
