/** Every ui snap id that names the same wire route as `uiRouteId`, `uiRouteId` itself first. A
 *  z-axis route has two (one per end), so the provisional transport is drawn on both ends like a
 *  placed one (`projectView.ts`'s minor-end twin, #29; sc-boardgame/ui-browser#87). A normal route,
 *  or no projection index (mock mode), gives just `uiRouteId`. */
export function transportGhostUiRoutes(
  uiRouteId: string,
  routeIdByUiRoute: ReadonlyMap<string, number> | undefined,
): string[] {
  const routeId = routeIdByUiRoute?.get(uiRouteId)
  if (routeId === undefined || !routeIdByUiRoute) return [uiRouteId]
  const out = [uiRouteId]
  for (const [ui, id] of routeIdByUiRoute) if (id === routeId && ui !== uiRouteId) out.push(ui)
  return out
}
