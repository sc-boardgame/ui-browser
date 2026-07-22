import { describe, it, expect } from 'vitest'
import { playerId, unitDefId, type UnitGroup } from '../../../engine/types'
import { expandUnitInstances } from './unitInstances'

function group(overrides: Partial<UnitGroup> & { id: string; count: number }): UnitGroup {
  return {
    ownerId: playerId('p1'),
    areaIndex: 0,
    ...overrides,
  }
}

describe('expandUnitInstances', () => {
  it('a group of count 3 yields 3 instances, all carrying its groupId/ownerId/unitDefId', () => {
    const g = group({ id: 'g1', count: 3, unitDefId: unitDefId('marine') })
    const out = expandUnitInstances([g])
    expect(out).toHaveLength(3)
    for (const inst of out) {
      expect(inst).toEqual({ groupId: 'g1', ownerId: g.ownerId, unitDefId: g.unitDefId })
    }
  })

  it('count 0 yields no instances', () => {
    const g = group({ id: 'g1', count: 0 })
    expect(expandUnitInstances([g])).toEqual([])
  })

  it('multiple groups in an area sum correctly, preserving group order', () => {
    const g1 = group({ id: 'g1', count: 2 })
    const g2 = group({ id: 'g2', count: 3, ownerId: playerId('p2') })
    const out = expandUnitInstances([g1, g2])
    expect(out).toHaveLength(5)
    expect(out.slice(0, 2).every((i) => i.groupId === 'g1')).toBe(true)
    expect(out.slice(2, 5).every((i) => i.groupId === 'g2')).toBe(true)
  })

  it('returns [] for an empty group list', () => {
    expect(expandUnitInstances([])).toEqual([])
  })
})
