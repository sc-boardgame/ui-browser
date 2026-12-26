import { describe, expect, it } from 'vitest'
import type { PlanetState } from '../../../engine/types'
import { areaSnappoints } from '../areas'
import { areaObstacles } from './areaObstacles'

const areas = areaSnappoints(3, 1.7)
const planet = (over: object) =>
  ({ areas: [], bases: [], ...over }) as unknown as Pick<PlanetState, 'areas' | 'bases'>

describe('areaObstacles', () => {
  it('has nothing in empty areas', () => {
    expect(areaObstacles(planet({}), areas)).toEqual([[], [], []])
  })

  it('puts each marker in its own area', () => {
    const found = areaObstacles(
      planet({
        areas: [{ depletion: 'NONE' }, { depletion: 'FULLY_DEPLETED' }, {}],
        bases: [{ areaIndex: 2 }],
        installations: [{ areaIndex: 0 }],
        conquestPointTokens: [{ areaIndex: 0 }],
        guardTokens: [{ areaIndex: 1 }, { areaIndex: 1 }],
      }),
      areas,
    )
    expect(found.map((o) => o.length)).toEqual([2, 3, 1])
    expect(found[2]![0]).toMatchObject(areas[2]!.local)
    const [first, second] = found[1]!
    expect(first!.x).not.toBe(second!.x)
  })
})
