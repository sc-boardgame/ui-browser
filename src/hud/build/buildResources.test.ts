import { describe, expect, it } from 'vitest'
import { planetId } from '../../engine/types'
import type { ResourceCardState } from '../../engine/types'
import { availableFromStaging } from './buildResources'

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
    const staged = { 'res-tarsonis-1': 2, 'res-tarsonis-2': 1, 'default-crystal': 3, 'default-gas': 1 }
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
