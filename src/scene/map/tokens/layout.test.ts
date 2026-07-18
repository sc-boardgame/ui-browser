import { describe, it, expect } from 'vitest'
import { rowOffsets, orderStackY } from './layout'

describe('rowOffsets', () => {
  it('returns [] for n <= 0', () => {
    expect(rowOffsets(0, 1)).toEqual([])
    expect(rowOffsets(-2, 1)).toEqual([])
  })
  it('centers a single item on 0', () => {
    expect(rowOffsets(1, 1)).toEqual([0])
  })
  it('spreads evenly and symmetrically about 0', () => {
    expect(rowOffsets(2, 2)).toEqual([-1, 1])
    expect(rowOffsets(3, 1)).toEqual([-1, 0, 1])
  })
})

describe('orderStackY — exact stacked pile (02 §4.2)', () => {
  it('the base marker sits at baseY', () => {
    expect(orderStackY(0, 0.22, 0.06)).toBeCloseTo(0.22, 9)
  })
  it('each subsequent marker is lifted by exactly i·stackDy', () => {
    expect(orderStackY(1, 0.22, 0.06)).toBeCloseTo(0.28, 9)
    expect(orderStackY(3, 0.22, 0.06)).toBeCloseTo(0.4, 9)
  })
  it('spacing between consecutive markers is constant', () => {
    const dy = orderStackY(5, 0.22, 0.06) - orderStackY(4, 0.22, 0.06)
    expect(dy).toBeCloseTo(0.06, 9)
  })
})
