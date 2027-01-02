import { describe, expect, it } from 'vitest'
import {
  TILE,
  TILE_SIZE,
  defaultLayout,
  layoutFor,
  tileFrame,
  wedgeContains,
  wedgeOf,
} from './planetLayout'

describe('the division of a planet', () => {
  it.each([2, 3, 4, 5, 6, 7])('gives each of %i areas a place by default', (count) => {
    const layout = defaultLayout(count)
    const wedges = Array.from({ length: count }, (_, i) => wedgeOf(layout, i))
    const onPlanet = wedges.filter((wedge) => wedge !== null)
    expect(onPlanet).toHaveLength(layout.moon ? count - 1 : count)
    expect(onPlanet.reduce((sum, { from, to }) => sum + to - from, 0)).toBeCloseTo(360)
  })

  it('takes the borders from the rules, area 0 starting at the last one', () => {
    const layout = layoutFor(3, { borders: [70, 165, 290], moon: false })
    expect(wedgeOf(layout, 0)).toEqual({ from: 290, to: 430 })
    expect(wedgeOf(layout, 1)).toEqual({ from: 70, to: 165 })
    expect(wedgeOf(layout, 2)).toEqual({ from: 165, to: 290 })
  })

  it('has no part of the disc for an area on the moon', () => {
    const layout = layoutFor(4, { borders: [70, 165, 290], moon: true })
    expect(layout.moon).toBe(true)
    expect(wedgeOf(layout, 3)).toBeNull()
  })

  it.each([
    ['no look', null],
    ['no borders', { borders: null, moon: null }],
    ['borders for another number of areas', { borders: [10, 20], moon: false }],
    ['a moon too many', { borders: [70, 165, 290], moon: true }],
  ])('keeps the printed division with %s', (_, look) => {
    expect(layoutFor(3, look)).toEqual(defaultLayout(3))
  })

  it('a single border makes one area of the whole disc', () => {
    expect(wedgeOf(layoutFor(1, { borders: [40] }), 0)).toEqual({ from: 40, to: 400 })
  })

  it('finds the area for an angle, also across the top', () => {
    const wedge = { from: 290, to: 430 }
    for (const inside of [290, 359, 0, 69.9, 360 + 20, -40])
      expect(wedgeContains(wedge, inside)).toBe(true)
    for (const outside of [70, 180, 289]) expect(wedgeContains(wedge, outside)).toBe(false)
  })

  it.each([false, true])('the tile fits on its picture (moon: %s)', (moon) => {
    const { unit, centreX, centreY } = tileFrame(moon)
    const left = centreX - TILE.connectorReach * unit
    const bottom = centreY + TILE.connectorReach * unit
    const far = moon ? TILE.moonCentre + TILE.moonRadius : TILE.connectorReach
    expect(left).toBeGreaterThanOrEqual(0)
    expect(bottom).toBeLessThanOrEqual(TILE_SIZE)
    expect(centreX + far * unit).toBeLessThanOrEqual(TILE_SIZE)
    expect(centreY - far * unit).toBeGreaterThanOrEqual(0)
  })
})
