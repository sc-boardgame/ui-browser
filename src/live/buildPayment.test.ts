import { describe, expect, it } from 'vitest'
import type { ResourceCardId, UnitId } from 'sc-console/core'
import type { ProjectionIndex } from './projection/projectView'
import { PLANET_ID_MAPPING } from './projection/planetIdMap'
import { stagedToPaymentWire } from './buildPayment'

const AREA_CARD: ResourceCardId = { '@kind': 'AreaResourceCardId', planet: 'tarsonis', areaIndex: 0 }
const PERM_CRYSTAL: ResourceCardId = { '@kind': 'PermanentResourceId', owner: 'raynor', index: 0 }

function makeIndex(over: Partial<ProjectionIndex> = {}): ProjectionIndex {
  return {
    unitsByGroup: new Map<string, UnitId[]>(),
    uiRouteByRouteId: new Map(),
    routeIdByUiRoute: new Map(),
    planetIdMap: PLANET_ID_MAPPING,
    layout: {} as ProjectionIndex['layout'],
    resourceCardIdByUiId: new Map<string, ResourceCardId>([
      ['res-tarsonis-1', AREA_CARD],
      ['default-crystal', PERM_CRYSTAL],
    ]),
    ...over,
  }
}

describe('stagedToPaymentWire — doc 03 §7', () => {
  it('empty staging → empty wire', () => {
    expect(stagedToPaymentWire({}, makeIndex())).toEqual([])
  })

  it('maps a staged area card to its wire AreaResourceCardId', () => {
    expect(stagedToPaymentWire({ 'res-tarsonis-1': 2 }, makeIndex())).toEqual([
      { key: AREA_CARD, value: 2 },
    ])
  })

  it('maps a staged default header to its wire PermanentResourceId', () => {
    expect(stagedToPaymentWire({ 'default-crystal': 1 }, makeIndex())).toEqual([
      { key: PERM_CRYSTAL, value: 1 },
    ])
  })

  it('round-trips a hand-built index with several entries', () => {
    const staged = { 'res-tarsonis-1': 3, 'default-crystal': 1 }
    const wire = stagedToPaymentWire(staged, makeIndex())
    expect(wire).toHaveLength(2)
    expect(wire).toEqual(
      expect.arrayContaining([
        { key: AREA_CARD, value: 3 },
        { key: PERM_CRYSTAL, value: 1 },
      ]),
    )
  })

  it('drops non-positive entries', () => {
    expect(stagedToPaymentWire({ 'res-tarsonis-1': 0 }, makeIndex())).toEqual([])
    expect(stagedToPaymentWire({ 'res-tarsonis-1': -1 }, makeIndex())).toEqual([])
  })

  it('drops entries whose ui id is not in the index (a stale id after a re-seed)', () => {
    expect(stagedToPaymentWire({ 'res-stale-9': 5 }, makeIndex())).toEqual([])
  })

  it('mixes drops and keeps in one call', () => {
    const staged = { 'res-tarsonis-1': 2, 'res-stale-9': 5, 'default-crystal': 0 }
    expect(stagedToPaymentWire(staged, makeIndex())).toEqual([{ key: AREA_CARD, value: 2 }])
  })
})
