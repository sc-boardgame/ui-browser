import { describe, expect, it } from 'vitest'
import { planetId } from '../../engine/types'
import type { ResourceCardState } from '../../engine/types'
import {
  autoAllocateWorkers,
  availableFromStaging,
  resourceHeadroom,
  withSpecialOrderDiscount,
} from './buildResources'

function card(id: string, type: 'crystal' | 'gas'): ResourceCardState {
  return {
    id,
    planetId: planetId('tarsonis'),
    areaIndex: 0,
    type,
    value: 3,
    art: '',
    workersPlaced: 0,
  }
}

const cards: ResourceCardState[] = [
  card('res-tarsonis-1', 'crystal'),
  card('res-tarsonis-2', 'gas'),
  card('default-crystal', 'crystal'),
  card('default-gas', 'gas'),
]

describe('availableFromStaging — doc 03 §5', () => {
  it('empty staging → {0, 0}', () => {
    expect(availableFromStaging({}, cards)).toEqual({ crystal: 0, gas: 0 })
  })

  it('one worker on a card yields one resource of that card type', () => {
    expect(availableFromStaging({ 'res-tarsonis-1': 1 }, cards)).toEqual({ crystal: 1, gas: 0 })
  })

  it('sums per type across multiple staged cards, including the default headers', () => {
    const staged = {
      'res-tarsonis-1': 2,
      'res-tarsonis-2': 1,
      'default-crystal': 3,
      'default-gas': 1,
    }
    expect(availableFromStaging(staged, cards)).toEqual({ crystal: 5, gas: 2 })
  })

  it('ignores unknown/stale ui card ids rather than throwing', () => {
    expect(availableFromStaging({ 'res-stale-9': 4 }, cards)).toEqual({ crystal: 0, gas: 0 })
  })

  it('ignores non-positive entries', () => {
    expect(availableFromStaging({ 'res-tarsonis-1': 0 }, cards)).toEqual({ crystal: 0, gas: 0 })
  })

  it('no cards at all → {0, 0} regardless of staging', () => {
    expect(availableFromStaging({ 'res-tarsonis-1': 2 }, [])).toEqual({ crystal: 0, gas: 0 })
  })
})

describe("autoAllocateWorkers — the resource overview's Auto toggle", () => {
  function res(
    id: string,
    type: 'crystal' | 'gas',
    value: number,
    extra: Partial<ResourceCardState> = {},
  ): ResourceCardState {
    return { ...card(id, type), value, ...extra }
  }

  const board: ResourceCardState[] = [
    res('res-tarsonis-2', 'crystal', 2),
    res('res-tarsonis-1', 'crystal', 1),
    res('default-crystal', 'crystal', 1, { isDefault: true }),
    res('default-gas', 'gas', 1, { isDefault: true }),
    res('res-tarsonis-3', 'gas', 2),
  ]

  it('nothing requested stages nothing', () => {
    expect(autoAllocateWorkers({ crystal: 0, gas: 0 }, board, 8)).toEqual({})
  })

  it('fills the default resource first, then planet cards in ascending id order', () => {
    expect(autoAllocateWorkers({ crystal: 3, gas: 2 }, board, 8)).toEqual({
      'default-crystal': 1,
      'res-tarsonis-1': 1,
      'res-tarsonis-2': 1,
      'default-gas': 1,
      'res-tarsonis-3': 1,
    })
  })

  it('pays exactly what the payment composer will spend, so Available matches Requested', () => {
    const staged = autoAllocateWorkers({ crystal: 4, gas: 3 }, board, 8)
    expect(availableFromStaging(staged, board)).toEqual({ crystal: 4, gas: 3 })
  })

  it("never force mines: only the headroom left under each card's value is used", () => {
    const cards = [
      res('default-crystal', 'crystal', 1, { isDefault: true, workersPlaced: 1 }),
      res('res-a-1', 'crystal', 2, { workersPlaced: 1 }),
      res('res-a-2', 'crystal', 3, { depletionState: 'FULLY_DEPLETED' }),
    ]
    expect(autoAllocateWorkers({ crystal: 5, gas: 0 }, cards, 8)).toEqual({ 'res-a-1': 1 })
  })

  it("uses a partially depleted card's normal headroom", () => {
    const cards = [res('res-a-1', 'gas', 2, { depletionState: 'PARTIALLY_DEPLETED' })]
    expect(autoAllocateWorkers({ crystal: 0, gas: 2 }, cards, 8)).toEqual({ 'res-a-1': 2 })
  })

  it('never stages more workers than the pool holds, minerals first', () => {
    expect(autoAllocateWorkers({ crystal: 2, gas: 2 }, board, 3)).toEqual({
      'default-crystal': 1,
      'res-tarsonis-1': 1,
      'default-gas': 1,
    })
    expect(autoAllocateWorkers({ crystal: 2, gas: 2 }, board, 0)).toEqual({})
  })
})

describe('withSpecialOrderDiscount', () => {
  const cost = { crystal: 2, gas: 1 }

  it('takes a mineral off, unless only the gas is short', () => {
    expect(withSpecialOrderDiscount(cost, cost, { crystal: 0, gas: 0 })).toEqual({
      crystal: 1,
      gas: 1,
    })
    expect(withSpecialOrderDiscount(cost, cost, { crystal: 2, gas: 1 })).toEqual({
      crystal: 1,
      gas: 1,
    })
    expect(withSpecialOrderDiscount(cost, cost, { crystal: 2, gas: 0 })).toEqual({
      crystal: 2,
      gas: 0,
    })
  })

  it('takes a gas off what costs only gas, and nothing off what is free', () => {
    const gasOnly = { crystal: 0, gas: 2 }
    expect(withSpecialOrderDiscount(gasOnly, gasOnly, { crystal: 0, gas: 0 })).toEqual({
      crystal: 0,
      gas: 1,
    })
    const free = { crystal: 0, gas: 0 }
    expect(withSpecialOrderDiscount(free, free, free)).toEqual(free)
  })

  it('leaves the price of anything the discount does not cover', () => {
    expect(withSpecialOrderDiscount(cost, { crystal: 0, gas: 0 }, { crystal: 0, gas: 0 })).toEqual(
      cost,
    )
  })
})

describe('resourceHeadroom', () => {
  it('adds up the free places, none on a fully depleted card', () => {
    expect(
      resourceHeadroom([
        { ...card('a', 'crystal'), workersPlaced: 1 },
        { ...card('b', 'crystal'), depletionState: 'FULLY_DEPLETED' },
        card('c', 'gas'),
      ]),
    ).toEqual({ crystal: 2, gas: 3 })
  })
})
