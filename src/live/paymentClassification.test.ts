import { describe, expect, it } from 'vitest'
import { planetId } from '../engine/types'
import type { ResourceCardState } from '../engine/types'
import { classifyStaging } from './paymentClassification'

function card(overrides: Partial<ResourceCardState> = {}): ResourceCardState {
  return {
    id: 'res-tarsonis-1',
    planetId: planetId('tarsonis'),
    areaIndex: 0,
    type: 'crystal',
    value: 3,
    art: '/assets/resources/placeholder.jpg',
    workersPlaced: 0,
    ...overrides,
  }
}

describe('classifyStaging — sc-console/core classifyPayment bridge (sc-boardgame/ui-browser#9)', () => {
  it('NORMAL: staying within printed capacity', () => {
    expect(classifyStaging(card({ value: 3, workersPlaced: 1 }), 1)).toBe('NORMAL')
  })

  it('NORMAL: exactly at capacity (the boundary itself is still normal)', () => {
    expect(classifyStaging(card({ value: 3, workersPlaced: 2 }), 1)).toBe('NORMAL')
  })

  it('SINGLE_FORCE_MINE: exactly one over capacity on an undepleted card', () => {
    expect(classifyStaging(card({ value: 3, workersPlaced: 0 }), 4)).toBe('SINGLE_FORCE_MINE')
  })

  it('SINGLE_FORCE_MINE counts `workersPlaced` (server-committed workers), not just `paying`', () => {
    // 2 already committed by the server + 2 now staged = 4 = capacity(3) + 1, same band as above —
    // this is the exact "silently compose a force mine caused by server-side workersPlaced" case
    // the buildStaging.ts fix was about: classifyStaging must see workersPlaced to catch it.
    expect(classifyStaging(card({ value: 3, workersPlaced: 2 }), 2)).toBe('SINGLE_FORCE_MINE')
  })

  it('DOUBLE_FORCE_MINE_FULL_DEPLETE: two over capacity on an undepleted card', () => {
    expect(classifyStaging(card({ value: 3, workersPlaced: 0 }), 5)).toBe(
      'DOUBLE_FORCE_MINE_FULL_DEPLETE',
    )
  })

  it('DOUBLE_FORCE_MINE_FULL_DEPLETE: one over on an already PARTIALLY_DEPLETED card (the 2nd force mine)', () => {
    expect(
      classifyStaging(
        card({ value: 3, workersPlaced: 3, depletionState: 'PARTIALLY_DEPLETED' }),
        1,
      ),
    ).toBe('DOUBLE_FORCE_MINE_FULL_DEPLETE')
  })

  it('ILLEGAL: more than two over capacity on an undepleted card', () => {
    expect(classifyStaging(card({ value: 3, workersPlaced: 0 }), 6)).toBe('ILLEGAL')
  })

  it('ILLEGAL: more than one over on an already PARTIALLY_DEPLETED card', () => {
    expect(
      classifyStaging(
        card({ value: 3, workersPlaced: 3, depletionState: 'PARTIALLY_DEPLETED' }),
        2,
      ),
    ).toBe('ILLEGAL')
  })

  it('ILLEGAL: a card already FULLY_DEPLETED can never be mined further, regardless of total', () => {
    expect(
      classifyStaging(card({ value: 3, workersPlaced: 0, depletionState: 'FULLY_DEPLETED' }), 1),
    ).toBe('ILLEGAL')
  })

  it('ILLEGAL: a permanent resource (isDefault) over capacity — RES-BG-060, never force-minable', () => {
    expect(
      classifyStaging(
        card({ id: 'default-crystal', isDefault: true, value: 4, workersPlaced: 4 }),
        1,
      ),
    ).toBe('ILLEGAL')
  })

  it('NORMAL: a permanent resource within capacity', () => {
    expect(
      classifyStaging(
        card({ id: 'default-crystal', isDefault: true, value: 4, workersPlaced: 3 }),
        1,
      ),
    ).toBe('NORMAL')
  })

  it('treats an undefined depletionState as NONE (no wire depletion cell read for this card)', () => {
    expect(
      classifyStaging(card({ value: 3, workersPlaced: 0, depletionState: undefined }), 4),
    ).toBe('SINGLE_FORCE_MINE')
  })

  it('a `value` of 0 (unresolved catalog def) is treated as zero capacity, never as "unknown" — matches ResourceCardState.value defaulting to 0 rather than undefined (projectView.ts)', () => {
    expect(classifyStaging(card({ value: 0, workersPlaced: 0 }), 0)).toBe('NORMAL')
    expect(classifyStaging(card({ value: 0, workersPlaced: 0 }), 1)).toBe('SINGLE_FORCE_MINE')
  })
})
