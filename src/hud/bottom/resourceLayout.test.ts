import { describe, expect, it } from 'vitest'
import { planetId } from '../../engine/types'
import type { ResourceCardState } from '../../engine/types'
import {
  depletionLabel,
  groupResources,
  RESOURCE_BLANK_ASSET_PX,
  RESOURCE_FIELD_ANCHORS,
  resourceFieldHeightPx,
  stackOffset,
  STRIP_HEIGHT_PX,
  UNAVAILABLE_WORKER_Y_OFFSET_FRACTION,
  unavailableWorkerYOffsetPx,
  WORKERPOOL_ASSET_PX,
  workerPoolHalfCenters,
  workerPoolHeightPx,
  worstDepletionOfType,
} from './resourceLayout'

function card(
  overrides: Partial<ResourceCardState> & Pick<ResourceCardState, 'id' | 'planetId' | 'type'>,
): ResourceCardState {
  return {
    areaIndex: 0,
    value: 1,
    art: '/assets/resources/placeholder.jpg',
    workersPlaced: 0,
    ...overrides,
  }
}

describe('groupResources', () => {
  it('partitions a planet with 2 crystals + 1 gas into one row: crystal column length 2, gas length 1', () => {
    const cards = [
      card({ id: 'a', planetId: planetId('bhekarro'), type: 'crystal' }),
      card({ id: 'b', planetId: planetId('bhekarro'), type: 'crystal' }),
      card({ id: 'c', planetId: planetId('bhekarro'), type: 'gas' }),
    ]

    const rows = groupResources(cards)

    expect(rows).toHaveLength(1)
    expect(rows[0].planetId).toBe(planetId('bhekarro'))
    const crystalCol = rows[0].columns.find((c) => c.type === 'crystal')
    const gasCol = rows[0].columns.find((c) => c.type === 'gas')
    expect(crystalCol?.cards).toHaveLength(2)
    expect(gasCol?.cards).toHaveLength(1)
  })

  it('does not overlap different planets — each gets its own row', () => {
    const cards = [
      card({ id: 'a', planetId: planetId('bhekarro'), type: 'crystal' }),
      card({ id: 'b', planetId: planetId('vyctorv'), type: 'gas' }),
    ]

    const rows = groupResources(cards)

    expect(rows).toHaveLength(2)
    expect(rows.map((r) => r.planetId)).toEqual([planetId('bhekarro'), planetId('vyctorv')])
  })

  it('row order is deterministic: first-appearance order of planetId in the input', () => {
    const cards = [
      card({ id: 'a', planetId: planetId('tarsonis'), type: 'crystal' }),
      card({ id: 'b', planetId: planetId('bhekarro'), type: 'crystal' }),
      card({ id: 'c', planetId: planetId('tarsonis'), type: 'gas' }),
      card({ id: 'd', planetId: planetId('vyctorv'), type: 'gas' }),
    ]

    const rows = groupResources(cards)

    expect(rows.map((r) => r.planetId)).toEqual([
      planetId('tarsonis'),
      planetId('bhekarro'),
      planetId('vyctorv'),
    ])
  })

  it('is stable across repeated calls with the same input (deterministic, not just non-crashing)', () => {
    const cards = [
      card({ id: 'a', planetId: planetId('tarsonis'), type: 'crystal' }),
      card({ id: 'b', planetId: planetId('bhekarro'), type: 'gas' }),
    ]

    const first = groupResources(cards).map((r) => r.planetId)
    const second = groupResources(cards).map((r) => r.planetId)

    expect(second).toEqual(first)
  })

  it('preserves per-column card order (stack order = input order, later input = higher in the stack)', () => {
    const cards = [
      card({ id: 'first', planetId: planetId('bhekarro'), type: 'crystal' }),
      card({ id: 'second', planetId: planetId('bhekarro'), type: 'crystal' }),
    ]

    const rows = groupResources(cards)
    const crystalCol = rows[0].columns.find((c) => c.type === 'crystal')

    expect(crystalCol?.cards.map((c) => c.id)).toEqual(['first', 'second'])
  })

  it('every row always has exactly a crystal column and a gas column, even if one is empty', () => {
    const cards = [card({ id: 'a', planetId: planetId('vyctorv'), type: 'gas' })]

    const rows = groupResources(cards)

    expect(rows[0].columns.map((c) => c.type)).toEqual(['crystal', 'gas'])
    expect(rows[0].columns.find((c) => c.type === 'crystal')?.cards).toHaveLength(0)
  })

  it('empty input yields no rows', () => {
    expect(groupResources([])).toEqual([])
  })
})

describe('stackOffset', () => {
  it('stackOffset(0, stripHeight) === 0', () => {
    expect(stackOffset(0, 20)).toBe(0)
  })

  it('stackOffset(k, stripHeight) === k * stripHeight', () => {
    expect(stackOffset(3, 18)).toBe(54)
    expect(stackOffset(5, 12.5)).toBe(62.5)
  })

  it('is monotonically increasing in index', () => {
    const offsets = [0, 1, 2, 3, 4].map((i) => stackOffset(i, 22))
    for (let i = 1; i < offsets.length; i++) {
      expect(offsets[i]).toBeGreaterThan(offsets[i - 1])
    }
  })
})

describe('STRIP_HEIGHT_PX', () => {
  it('is derived per type and the two types differ (measured header heights differ: 208 vs 223)', () => {
    expect(STRIP_HEIGHT_PX.crystal).not.toBe(STRIP_HEIGHT_PX.gas)
    expect(STRIP_HEIGHT_PX.crystal).toBeGreaterThan(0)
    expect(STRIP_HEIGHT_PX.gas).toBeGreaterThan(0)
  })
})

// --- iteration 3: compact summary-panel field geometry (03 §3) ---
describe('workerPoolHeightPx', () => {
  it('is derived from the measured worker-pool aspect (height/width)', () => {
    const w = 300
    expect(workerPoolHeightPx(w)).toBeCloseTo(
      w * (WORKERPOOL_ASSET_PX.height / WORKERPOOL_ASSET_PX.width),
    )
  })

  it('scales linearly with the rendered width and keeps the asset un-stretched', () => {
    expect(workerPoolHeightPx(200) / workerPoolHeightPx(100)).toBeCloseTo(2)
    // aspect preserved: height/width equals the asset's own ratio
    expect(workerPoolHeightPx(140) / 140).toBeCloseTo(501 / 1415)
  })
})

describe('resourceFieldHeightPx', () => {
  it('is derived per type from the measured blank-card aspect', () => {
    const w = 120
    expect(resourceFieldHeightPx('crystal', w)).toBeCloseTo(
      w * (RESOURCE_BLANK_ASSET_PX.crystal.height / RESOURCE_BLANK_ASSET_PX.crystal.width),
    )
    expect(resourceFieldHeightPx('gas', w)).toBeCloseTo(
      w * (RESOURCE_BLANK_ASSET_PX.gas.height / RESOURCE_BLANK_ASSET_PX.gas.width),
    )
  })

  it('crystal and gas differ at the same width (measured heights differ: 208 vs 223)', () => {
    expect(resourceFieldHeightPx('gas', 100)).toBeGreaterThan(resourceFieldHeightPx('crystal', 100))
  })
})

describe('workerPoolHalfCenters', () => {
  it('centers each number in its half (¼ and ¾ of the strip width)', () => {
    const { unavailable, available } = workerPoolHalfCenters()
    expect(unavailable).toBeCloseTo(0.25)
    expect(available).toBeCloseTo(0.75)
  })

  it('is symmetric about the strip center (0.5)', () => {
    const { unavailable, available } = workerPoolHalfCenters()
    expect((unavailable + available) / 2).toBeCloseTo(0.5)
    expect(unavailable).toBeLessThan(available) // unavailable-workers half is the left one
  })
})

describe('RESOURCE_FIELD_ANCHORS', () => {
  it('places the worker cluster left of the value, both inside the field (0..1)', () => {
    expect(RESOURCE_FIELD_ANCHORS.worker).toBeGreaterThan(0)
    expect(RESOURCE_FIELD_ANCHORS.worker).toBeLessThan(RESOURCE_FIELD_ANCHORS.value)
    expect(RESOURCE_FIELD_ANCHORS.value).toBeLessThan(1)
  })

  it('is symmetric about the field center (worker + value ≈ 1)', () => {
    expect(RESOURCE_FIELD_ANCHORS.worker + RESOURCE_FIELD_ANCHORS.value).toBeCloseTo(1)
  })
})

// --- iteration 3.1 fix pass item 3: unavailable-workers number sits lower ---
describe('unavailableWorkerYOffsetPx', () => {
  it('is derived from the measured fraction, scaled by the rendered strip height', () => {
    expect(unavailableWorkerYOffsetPx(100)).toBeCloseTo(100 * UNAVAILABLE_WORKER_Y_OFFSET_FRACTION)
  })

  it('is a positive (downward) offset', () => {
    expect(unavailableWorkerYOffsetPx(80)).toBeGreaterThan(0)
  })

  it('scales linearly with the rendered strip height', () => {
    expect(unavailableWorkerYOffsetPx(200) / unavailableWorkerYOffsetPx(100)).toBeCloseTo(2)
  })

  it('is a modest fraction of the strip height (a "small" offset, not a large one)', () => {
    expect(UNAVAILABLE_WORKER_Y_OFFSET_FRACTION).toBeGreaterThan(0)
    expect(UNAVAILABLE_WORKER_Y_OFFSET_FRACTION).toBeLessThan(0.5)
  })
})

// --- depletion indicators (sc-boardgame/ui-browser#9) ---
describe('depletionLabel', () => {
  it('is undefined for NONE — nothing to show, additive-only', () => {
    expect(depletionLabel('NONE')).toBeUndefined()
  })

  it('is undefined for undefined — same as NONE', () => {
    expect(depletionLabel(undefined)).toBeUndefined()
  })

  it('has a distinct label for PARTIALLY_DEPLETED', () => {
    expect(depletionLabel('PARTIALLY_DEPLETED')).toBe('Partially depleted')
  })

  it('has a distinct label for FULLY_DEPLETED', () => {
    expect(depletionLabel('FULLY_DEPLETED')).toBe('Fully depleted')
  })
})

describe('worstDepletionOfType', () => {
  it('is NONE for an empty card list', () => {
    expect(worstDepletionOfType([], 'crystal')).toBe('NONE')
  })

  it('is NONE when every card of that type is undepleted', () => {
    const cards = [
      card({ id: 'a', planetId: planetId('tarsonis'), type: 'crystal', depletionState: 'NONE' }),
      card({ id: 'b', planetId: planetId('tarsonis'), type: 'crystal' }), // depletionState absent
    ]
    expect(worstDepletionOfType(cards, 'crystal')).toBe('NONE')
  })

  it('reduces several same-type cards to the single worst state present', () => {
    const cards = [
      card({ id: 'a', planetId: planetId('tarsonis'), type: 'crystal', depletionState: 'NONE' }),
      card({ id: 'b', planetId: planetId('tarsonis'), type: 'crystal', depletionState: 'PARTIALLY_DEPLETED' }),
      card({ id: 'c', planetId: planetId('vyctorv'), type: 'crystal', depletionState: 'FULLY_DEPLETED' }),
    ]
    expect(worstDepletionOfType(cards, 'crystal')).toBe('FULLY_DEPLETED')
  })

  it('ignores cards of the other type', () => {
    const cards = [card({ id: 'a', planetId: planetId('tarsonis'), type: 'gas', depletionState: 'FULLY_DEPLETED' })]
    expect(worstDepletionOfType(cards, 'crystal')).toBe('NONE')
  })

  it('ignores isDefault (permanent-resource header) cards regardless of their own depletionState', () => {
    const cards = [
      card({ id: 'default-crystal', planetId: planetId(''), type: 'crystal', isDefault: true, depletionState: 'FULLY_DEPLETED' }),
    ]
    expect(worstDepletionOfType(cards, 'crystal')).toBe('NONE')
  })
})
