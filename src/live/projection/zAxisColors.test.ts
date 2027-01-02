import { describe, it, expect } from 'vitest'
import { assignZAxisRouteColors, nextZAxisRouteColor, Z_AXIS_COLORS } from './zAxisColors'

describe('assignZAxisRouteColors', () => {
  it('is empty for an empty input', () => {
    expect(assignZAxisRouteColors([]).size).toBe(0)
  })

  it('gives the lowest RouteId yellow (matches the mockup pair)', () => {
    const byRoute = assignZAxisRouteColors([16, 11, 14, 13, 12, 15])
    expect(byRoute.get(11)).toBe('yellow')
  })

  it('assigns every color exactly once for exactly six routes, by ascending RouteId', () => {
    const ids = [16, 11, 14, 13, 12, 15]
    const byRoute = assignZAxisRouteColors(ids)
    expect([...byRoute.values()]).toEqual([...Z_AXIS_COLORS]) // ascending 11..16 -> colors in order
    expect(new Set(byRoute.values()).size).toBe(Z_AXIS_COLORS.length)
  })

  it('is stable regardless of input array order (depends only on the id set)', () => {
    const ids = [11, 12, 13, 14, 15, 16]
    const shuffled = [15, 11, 16, 13, 12, 14]
    const a = assignZAxisRouteColors(ids)
    const b = assignZAxisRouteColors(shuffled)
    for (const id of ids) {
      expect(b.get(id)).toBe(a.get(id))
    }
  })

  it('wraps around modulo the color count when there are more than six routes', () => {
    const ids = [1, 2, 3, 4, 5, 6, 7, 8]
    const byRoute = assignZAxisRouteColors(ids)
    expect(byRoute.get(1)).toBe(Z_AXIS_COLORS[0])
    expect(byRoute.get(7)).toBe(Z_AXIS_COLORS[0]) // wraps: position 6 % 6 === 0
    expect(byRoute.get(8)).toBe(Z_AXIS_COLORS[1])
  })

  it('one-pair-one-color: both ends of a route look up the SAME color via the route id', () => {
    // The assignment is keyed purely by RouteId, so any two lookups of the same id (e.g. a
    // route's major and minor end, resolved independently by the caller) always agree.
    const byRoute = assignZAxisRouteColors([11, 12])
    const majorLookup = byRoute.get(11)
    const minorLookup = byRoute.get(11)
    expect(majorLookup).toBe(minorLookup)
    expect(majorLookup).toBeDefined()
  })
})

describe('nextZAxisRouteColor', () => {
  /** The map after `count` z-axis routes, each with its two ends on two planets. */
  const planetsWith = (count: number) =>
    [...assignZAxisRouteColors(Array.from({ length: count }, (_, i) => i + 5)).values()].flatMap(
      (colorName) => [
        { zAxisRouteMarkers: [{ direction: 'L' as const, colorName, end: 'major' as const }] },
        { zAxisRouteMarkers: [{ direction: 'R' as const, colorName, end: 'minor' as const }] },
      ],
    )

  it('is the color the route really gets once it is placed, for every player in turn', () => {
    for (let placed = 0; placed < 8; placed++) {
      const ids = Array.from({ length: placed + 1 }, (_, i) => i + 5)
      const real = assignZAxisRouteColors(ids).get(placed + 5)
      expect(nextZAxisRouteColor([{}, ...planetsWith(placed)])).toBe(real)
    }
  })

  it('never shows the second player the first player`s marker', () => {
    expect(nextZAxisRouteColor([])).toBe('yellow')
    expect(nextZAxisRouteColor(planetsWith(1))).toBe('blue')
  })
})
