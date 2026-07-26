import { describe, expect, it } from 'vitest'
import type { ResourceCardId, UnitId } from 'sc-console/core'
import { planetId } from '../engine/types'
import type { ResourceCardState, ResourceCost } from '../engine/types'
import type { ProjectionIndex } from './projection/projectView'
import { PLANET_ID_MAPPING } from './projection/planetIdMap'
import { stagedToPaymentWire } from './buildPayment'

const AREA_1: ResourceCardId = { '@kind': 'AreaResourceCardId', planet: 'tarsonis', areaIndex: 0 }
const AREA_2: ResourceCardId = { '@kind': 'AreaResourceCardId', planet: 'tarsonis', areaIndex: 1 }
const AREA_GAS: ResourceCardId = { '@kind': 'AreaResourceCardId', planet: 'braken', areaIndex: 0 }
const PERM_CRYSTAL: ResourceCardId = { '@kind': 'PermanentResourceId', owner: 'raynor', index: 0 }

function makeIndex(over: Partial<ProjectionIndex> = {}): ProjectionIndex {
  return {
    unitsByGroup: new Map<string, UnitId[]>(),
    uiRouteByRouteId: new Map(),
    routeIdByUiRoute: new Map(),
    planetIdMap: PLANET_ID_MAPPING,
    layout: {} as ProjectionIndex['layout'],
    resourceCardIdByUiId: new Map<string, ResourceCardId>([
      ['res-tarsonis-1', AREA_1],
      ['res-tarsonis-2', AREA_2],
      ['res-braken-1', AREA_GAS],
      ['default-crystal', PERM_CRYSTAL],
    ]),
    ...over,
  }
}

function card(over: Partial<ResourceCardState> & Pick<ResourceCardState, 'id' | 'type'>): ResourceCardState {
  return {
    planetId: planetId('tarsonis'),
    areaIndex: 0,
    value: 0,
    art: '',
    workersPlaced: 0,
    ...over,
  }
}

const CARDS: ResourceCardState[] = [
  card({ id: 'res-tarsonis-1', type: 'crystal' }),
  card({ id: 'res-tarsonis-2', type: 'crystal' }),
  card({ id: 'res-braken-1', type: 'gas' }),
  card({ id: 'default-crystal', type: 'crystal', isDefault: true }),
]

const ZERO: ResourceCost = { crystal: 0, gas: 0 }

describe('stagedToPaymentWire — doc 03 §7, live defect fix (surplus payment rejected)', () => {
  it('empty staging against a zero cost → ok with an empty wire', () => {
    expect(stagedToPaymentWire({}, CARDS, ZERO, makeIndex())).toEqual({ kind: 'ok', wire: [], spent: {} })
  })

  // ── the reported bug: staged EXCEEDS cost ──────────────────────────────────────────────────
  it('staged exceeds cost → sends ONLY the cost, not the whole staged set', () => {
    const staged = { 'res-tarsonis-1': 5 }
    const cost: ResourceCost = { crystal: 2, gas: 0 }
    const result = stagedToPaymentWire(staged, CARDS, cost, makeIndex())
    expect(result).toEqual({
      kind: 'ok',
      wire: [{ key: AREA_1, value: 2 }],
      spent: { 'res-tarsonis-1': 2 },
    })
  })

  // ── staged exactly equal to cost ───────────────────────────────────────────────────────────
  it('staged exactly equals cost → the whole staged amount is spent', () => {
    const staged = { 'res-tarsonis-1': 3 }
    const cost: ResourceCost = { crystal: 3, gas: 0 }
    expect(stagedToPaymentWire(staged, CARDS, cost, makeIndex())).toEqual({
      kind: 'ok',
      wire: [{ key: AREA_1, value: 3 }],
      spent: { 'res-tarsonis-1': 3 },
    })
  })

  // ── staged insufficient for cost ───────────────────────────────────────────────────────────
  it('staged insufficient for cost → reports insufficiency instead of a short payment', () => {
    const staged = { 'res-tarsonis-1': 1 }
    const cost: ResourceCost = { crystal: 3, gas: 0 }
    expect(stagedToPaymentWire(staged, CARDS, cost, makeIndex())).toEqual({
      kind: 'insufficient',
      needed: cost,
      available: { crystal: 1, gas: 0 },
    })
  })

  it('insufficient in gas alone still reports insufficient even if crystal is covered', () => {
    const staged = { 'res-tarsonis-1': 5, 'res-braken-1': 1 }
    const cost: ResourceCost = { crystal: 2, gas: 2 }
    expect(stagedToPaymentWire(staged, CARDS, cost, makeIndex())).toEqual({
      kind: 'insufficient',
      needed: cost,
      available: { crystal: 5, gas: 1 },
    })
  })

  // ── multi-type: minerals + gas drawn from different cards ─────────────────────────────────
  it('draws minerals and gas independently from different cards', () => {
    const staged = { 'res-tarsonis-1': 4, 'res-braken-1': 3 }
    const cost: ResourceCost = { crystal: 2, gas: 2 }
    expect(stagedToPaymentWire(staged, CARDS, cost, makeIndex())).toEqual({
      kind: 'ok',
      wire: expect.arrayContaining([
        { key: AREA_1, value: 2 },
        { key: AREA_GAS, value: 2 },
      ]),
      spent: { 'res-tarsonis-1': 2, 'res-braken-1': 2 },
    })
  })

  // ── deterministic selection order: ascending ui card id ───────────────────────────────────
  it('draws ascending by ui card id, spending the lower id first and leaving the rest on the higher one', () => {
    const staged = { 'res-tarsonis-2': 3, 'res-tarsonis-1': 3 } // insertion order deliberately reversed
    const cost: ResourceCost = { crystal: 4, gas: 0 }
    const result = stagedToPaymentWire(staged, CARDS, cost, makeIndex())
    expect(result).toEqual({
      kind: 'ok',
      wire: expect.arrayContaining([
        { key: AREA_1, value: 3 },
        { key: AREA_2, value: 1 },
      ]),
      spent: { 'res-tarsonis-1': 3, 'res-tarsonis-2': 1 }, // res-tarsonis-1 < res-tarsonis-2
    })
  })

  it('is stable across repeated calls with the same input (same input ⇒ same output)', () => {
    const staged = { 'res-tarsonis-2': 2, 'res-tarsonis-1': 2, 'default-crystal': 2 }
    const cost: ResourceCost = { crystal: 3, gas: 0 }
    const first = stagedToPaymentWire(staged, CARDS, cost, makeIndex())
    const second = stagedToPaymentWire(staged, CARDS, cost, makeIndex())
    expect(second).toEqual(first)
    // 'default-crystal' < 'res-tarsonis-1' < 'res-tarsonis-2' lexicographically.
    expect(first).toEqual({
      kind: 'ok',
      wire: expect.arrayContaining([
        { key: PERM_CRYSTAL, value: 2 },
        { key: AREA_1, value: 1 },
      ]),
      spent: { 'default-crystal': 2, 'res-tarsonis-1': 1 },
    })
  })

  // ── surplus left over: only the drawn ids appear in `spent` ───────────────────────────────
  it('a card staged beyond what the cost needs never appears in `spent` at all', () => {
    const staged = { 'res-tarsonis-1': 2, 'res-tarsonis-2': 5 }
    const cost: ResourceCost = { crystal: 2, gas: 0 }
    const result = stagedToPaymentWire(staged, CARDS, cost, makeIndex())
    expect(result.kind).toBe('ok')
    expect(result).toEqual({ kind: 'ok', wire: [{ key: AREA_1, value: 2 }], spent: { 'res-tarsonis-1': 2 } })
    // res-tarsonis-2's 5 staged workers are untouched by this composition.
    expect((result as { spent: Record<string, number> }).spent['res-tarsonis-2']).toBeUndefined()
  })

  // ── degrade-gracefully cases ────────────────────────────────────────────────────────────────
  it('ignores a staged card with a non-positive amount', () => {
    const result = stagedToPaymentWire({ 'res-tarsonis-1': 0 }, CARDS, ZERO, makeIndex())
    expect(result).toEqual({ kind: 'ok', wire: [], spent: {} })
  })

  it('ignores a staged id the index has no wire mapping for (stale after a re-seed)', () => {
    const staged = { 'res-stale-9': 5 }
    const cost: ResourceCost = { crystal: 5, gas: 0 }
    // unusable — the card can't be sent even though it's "staged", so this reads as insufficient.
    expect(stagedToPaymentWire(staged, CARDS, cost, makeIndex())).toEqual({
      kind: 'insufficient',
      needed: cost,
      available: { crystal: 0, gas: 0 },
    })
  })

  it('ignores a staged id with no matching card (unknown type)', () => {
    const staged = { 'res-unknown-1': 5 }
    const index = makeIndex({
      resourceCardIdByUiId: new Map<string, ResourceCardId>([['res-unknown-1', AREA_1]]),
    })
    const cost: ResourceCost = { crystal: 5, gas: 0 }
    expect(stagedToPaymentWire(staged, CARDS, cost, index)).toEqual({
      kind: 'insufficient',
      needed: cost,
      available: { crystal: 0, gas: 0 },
    })
  })
})
