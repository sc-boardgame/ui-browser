/** Areas of planets with borders of their own. */
import { describe, expect, it } from 'vitest'
import { defaultLayout, type PlanetLayout } from '../../drawn'
import type { AreaCount } from '../../engine/types'
import { PLANET_DISC_RADIUS as R } from '../constants'
import { areaIndexAt, areaRegion, areaSnappoints } from './areas'

const at = (degrees: number, distance = R * 0.6) => ({
  x: Math.sin((degrees * Math.PI) / 180) * distance,
  z: -Math.cos((degrees * Math.PI) / 180) * distance,
})
const areasOf = (count: number, layout: PlanetLayout) =>
  areaSnappoints(count as AreaCount, R, layout)

const LAYOUTS: [number, PlanetLayout][] = [
  [2, { borders: [100, 200], moon: false }],
  [3, { borders: [70, 165, 290], moon: false }],
  [4, { borders: [70, 165, 290], moon: true }],
  [4, { borders: [30, 120, 200, 300], moon: false }],
  [5, { borders: [20, 60, 100, 300, 340], moon: false }],
  [6, { borders: [0, 60, 120, 180, 240, 300], moon: false }],
]

describe('areas between own borders', () => {
  it.each(LAYOUTS)('%i areas: each middle lies in its own area (%j)', (count, layout) => {
    const areas = areasOf(count, layout)
    expect(areas.map((area) => area.index)).toEqual(Array.from({ length: count }, (_, i) => i))
    for (const { index, local } of areas) expect(areaIndexAt(areas, local, R)).toBe(index)
  })

  it.each(LAYOUTS)(
    '%i areas: every direction belongs to the area the picture shows',
    (_, layout) => {
      const count = layout.borders.length + (layout.moon ? 1 : 0)
      const areas = areasOf(count, layout)
      for (let degrees = 1; degrees < 360; degrees += 3) {
        if (layout.borders.includes(degrees)) continue
        const next = layout.borders.findIndex((border) => degrees < border)
        expect(areaIndexAt(areas, at(degrees), R)).toBe(next === -1 ? 0 : next)
      }
    },
  )

  it('an area on the moon is hit on the moon only', () => {
    const areas = areasOf(4, { borders: [70, 165, 290], moon: true })
    expect(areaIndexAt(areas, areas[3]!.local, R)).toBe(3)
    expect(areaIndexAt(areas, { x: 20, z: 20 }, R)).toBeUndefined()
  })

  it('units may stand anywhere inside both borders, in a wide area in its middle half', () => {
    const areas = areasOf(2, { borders: [100, 200], moon: false })
    const inside = (index: number, degrees: number) =>
      areaRegion(areas, index, R).borders.every(
        (b) => b.x * at(degrees).x + b.z * at(degrees).z <= 0,
      )
    // Area 1 runs from 100 to 200 degrees, area 0 over the other 260.
    expect([105, 150, 195].map((degrees) => inside(1, degrees))).toEqual([true, true, true])
    expect([95, 205, 330].map((degrees) => inside(1, degrees))).toEqual([false, false, false])
    expect([250, 330, 50].map((degrees) => inside(0, degrees))).toEqual([true, true, true])
    expect([150, 90].map((degrees) => inside(0, degrees))).toEqual([false, false])
  })
})

it('printed planets don’t use any of this', () => {
  for (const count of [2, 3, 4, 5] as const) {
    for (const area of areaSnappoints(count, R)) expect(area.wedge).toBeUndefined()
  }
  // Their default borders in a drawn tile agree with the printed order of the areas.
  for (const count of [2, 3, 4, 5] as const) {
    const printed = areaSnappoints(count, R)
    for (const { index, local } of areasOf(count, defaultLayout(count))) {
      expect(areaIndexAt(printed, local, R)).toBe(index)
    }
  }
})
