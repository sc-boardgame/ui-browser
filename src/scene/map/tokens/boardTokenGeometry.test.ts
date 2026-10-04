import { describe, expect, it } from 'vitest'
import { DEPLETION_MARKER_OFFSET } from './depletionMarkerGeometry'
import {
  CONQUEST_POINT_TOKEN_OFFSET,
  GUARD_TOKEN_OFFSET,
  GUARD_TOKEN_SIZE,
  GUARD_TOKEN_STEP,
  conquestPointTokenPosition,
  guardTokenPosition,
  COIN_THICKNESS_RATIO,
  mindControlCoin,
} from './boardTokenGeometry'
import { TRANSPORT_COIN_DIAMETER } from '../../sceneConstants'

describe('board-token placement beside an area centroid', () => {
  const local = { x: 0.5, z: -0.25 }

  it('puts the conquest-point token on the free left side, the guard token below — never on the base', () => {
    expect(CONQUEST_POINT_TOKEN_OFFSET.x).toBeLessThan(0)
    expect(Math.sign(CONQUEST_POINT_TOKEN_OFFSET.x)).not.toBe(Math.sign(DEPLETION_MARKER_OFFSET.x))
    expect(GUARD_TOKEN_OFFSET.z).toBeGreaterThan(0)
    expect(conquestPointTokenPosition(local, 0.22)).toEqual([
      local.x + CONQUEST_POINT_TOKEN_OFFSET.x,
      0.22,
      local.z,
    ])
  })

  it('fans several guard tokens in one area out without overlap', () => {
    const [a, b] = [guardTokenPosition(local, 0.22, 0), guardTokenPosition(local, 0.22, 1)]
    expect(a).toEqual([local.x, 0.22, local.z + GUARD_TOKEN_OFFSET.z])
    expect(b[0] - a[0]).toBe(GUARD_TOKEN_STEP)
    expect(GUARD_TOKEN_STEP).toBeGreaterThan(GUARD_TOKEN_SIZE)
  })
})

describe('mind-control coin under a figure', () => {
  it('scales the coin to the requested radius and lifts the figure by its thickness', () => {
    const { scale, lift } = mindControlCoin(TRANSPORT_COIN_DIAMETER / 2)
    expect(scale).toBeCloseTo(1)
    expect(lift).toBeCloseTo(TRANSPORT_COIN_DIAMETER * COIN_THICKNESS_RATIO)
    expect(mindControlCoin(TRANSPORT_COIN_DIAMETER).scale).toBeCloseTo(2)
  })
})
