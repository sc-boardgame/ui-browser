import { describe, expect, it } from 'vitest'
import type { AreaCount } from '../../../engine/types'
import { PLANET_DISC_RADIUS } from '../../constants'
import { areaRegion, areaSnappoints } from '../areas'
import { arrangeUnits, keepInside, SCALE_MIN, SCALE_MIN_BESIDE_TOKENS } from './unitArrangement'
import type { Obstacle } from './unitArrangement'
import { unitFootprintRadius } from './unitModels'

const SETS: Record<string, string[]> = {
  one: ['marine'],
  'the usual four': ['marine', 'siegetank', 'wraith', 'goliath'],
  'the four largest': ['ultralisk', 'ultralisk', 'battlecruiser', 'carrier'],
  'a large battle': [
    ...['ultralisk', 'ultralisk', 'guardian', 'queen'],
    ...['battlecruiser', 'siegetank', 'goliath', 'valkyrie', 'marine', 'marine', 'marine'],
  ],
}
const AREAS = ([2, 3, 4, 5] as AreaCount[]).flatMap((count) => {
  const areas = areaSnappoints(count, PLANET_DISC_RADIUS)
  return areas.map((a) => ({
    name: `area ${a.index + 1} of ${count}`,
    at: a.local,
    region: areaRegion(areas, a.index, PLANET_DISC_RADIUS),
  }))
})
const CASES = AREAS.flatMap((area) =>
  Object.entries(SETS).map(([set, ids]) => ({ ...area, set, ids })),
)
const units = (ids: string[]) => ids.map((id) => ({ radius: unitFootprintRadius(id) }))
const gap = (a: { x: number; z: number }, b: { x: number; z: number }) =>
  Math.hypot(a.x - b.x, a.z - b.z)

describe('arrangeUnits', () => {
  it.each(CASES)('keeps $set apart and inside $name', ({ ids, region }) => {
    const { scale, positions } = arrangeUnits(units(ids), region, [], 0.7)
    const radii = units(ids).map((u) => u.radius * scale)
    expect(scale).toBeGreaterThanOrEqual(SCALE_MIN)
    positions.forEach((p, i) => {
      for (let j = i + 1; j < positions.length; j++)
        expect(gap(p, positions[j]!)).toBeGreaterThanOrEqual(radii[i]! + radii[j]!)
      const inside = keepInside(p, radii[i]!, region)
      expect(gap(p, inside)).toBeLessThan(0.02)
    })
  })

  it.each(AREAS)('draws the usual four at full size in $name', ({ region }) => {
    expect(arrangeUnits(units(SETS['the usual four']!), region, []).scale).toBe(1)
  })

  it.each(AREAS)('leaves the base and a token in $name visible', ({ at, region }) => {
    const obstacles: Obstacle[] = [
      { ...at, radius: 0.22 },
      { x: at.x, z: at.z + 0.29, radius: 0.145 },
    ]
    const ids = SETS['the usual four']!
    const { scale, positions } = arrangeUnits(units(ids), region, obstacles)
    expect(scale).toBeGreaterThanOrEqual(SCALE_MIN_BESIDE_TOKENS)
    positions.forEach((p, i) => {
      for (const o of obstacles)
        expect(gap(p, o)).toBeGreaterThanOrEqual(units(ids)[i]!.radius * scale + o.radius - 0.005)
    })
  })

  it('stands on the tokens rather than shrink too far', () => {
    const { at, region } = AREAS[5]!
    const { scale } = arrangeUnits(units(SETS['a large battle']!), region, [{ ...at, radius: 0.5 }])
    expect(scale).toBe(arrangeUnits(units(SETS['a large battle']!), region, []).scale)
  })

  it('keeps a unit where it was put by hand', () => {
    const { at, region } = AREAS[0]!
    const spot = { x: at.x + 0.2, z: at.z - 0.3 }
    expect(arrangeUnits([{ radius: 0.2, at: spot }], region, []).positions).toEqual([spot])
  })

  it('gives the same answer every time', () => {
    const { region } = AREAS[6]!
    const run = () => arrangeUnits(units(SETS['a large battle']!), region, [])
    expect(run()).toEqual(run())
  })
})
