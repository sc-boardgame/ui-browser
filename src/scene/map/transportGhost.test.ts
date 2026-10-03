import { describe, expect, it } from 'vitest'
import { transportGhostUiRoutes } from './transportGhost'

// sc-boardgame/ui-browser#87: the provisional transport must show on both ends of a z-axis route.
describe('transportGhostUiRoutes', () => {
  const routeIdByUiRoute = new Map<string, number>([
    ['route-hydrax-abaddon', 1],
    ['zaxis-gehenna-D', 4],
    ['zaxis-hydrax-L', 4],
  ])

  it('returns both ends of a z-axis route, the dropped end first', () => {
    expect(transportGhostUiRoutes('zaxis-gehenna-D', routeIdByUiRoute)).toEqual([
      'zaxis-gehenna-D',
      'zaxis-hydrax-L',
    ])
    expect(transportGhostUiRoutes('zaxis-hydrax-L', routeIdByUiRoute)).toEqual([
      'zaxis-hydrax-L',
      'zaxis-gehenna-D',
    ])
  })

  it('returns just the one snap for a normal route', () => {
    expect(transportGhostUiRoutes('route-hydrax-abaddon', routeIdByUiRoute)).toEqual([
      'route-hydrax-abaddon',
    ])
  })

  it('falls back to the given snap without a projection index (mock mode) or for an unknown id', () => {
    expect(transportGhostUiRoutes('zaxis-x-U', undefined)).toEqual(['zaxis-x-U'])
    expect(transportGhostUiRoutes('zaxis-x-U', routeIdByUiRoute)).toEqual(['zaxis-x-U'])
  })
})
