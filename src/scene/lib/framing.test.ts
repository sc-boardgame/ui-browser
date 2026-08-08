import { describe, it, expect } from 'vitest'
import { FRAMING_REF_ASPECT, framingDistance } from './framing'

describe('framingDistance — doc 03 §7 / M6 done-when #2', () => {
  it('is the identity at the reference aspect (16:9), exactly', () => {
    expect(framingDistance(15, FRAMING_REF_ASPECT)).toBe(15)
    expect(framingDistance(22, 16 / 9)).toBe(22)
  })

  it('is unchanged at any aspect AT OR ABOVE the reference (wider than 16:9)', () => {
    expect(framingDistance(15, 2)).toBe(15) // ultra-wide
    expect(framingDistance(15, 4)).toBe(15)
  })

  it('scales the base distance up at a portrait aspect, matching doc 03 §7\'s worked example', () => {
    // 393x852 canvas, aspect ~0.46 -> 15 * (16/9)/0.46 ~= 58 (doc: "~58").
    const d = framingDistance(15, 393 / 852)
    expect(d).toBeGreaterThan(57)
    expect(d).toBeLessThan(59)
  })

  it('scales CAMERA_MAX_DISTANCE (22) the same way, so it never clamps away the framed distance', () => {
    const aspect = 393 / 852
    const dist = framingDistance(15, aspect)
    const maxDist = framingDistance(22, aspect)
    expect(maxDist).toBeGreaterThan(dist) // the clamp must stay above what it would clamp
  })

  it('monotonically increases as aspect narrows (gets taller/narrower)', () => {
    const wide = framingDistance(15, 16 / 9)
    const square = framingDistance(15, 1)
    const tall = framingDistance(15, 0.5)
    expect(square).toBeGreaterThan(wide)
    expect(tall).toBeGreaterThan(square)
  })

  it('never returns less than base, even at an absurdly wide aspect', () => {
    expect(framingDistance(15, 100)).toBe(15)
  })

  it('is robust to a degenerate (zero-height) aspect measurement — no Infinity/NaN', () => {
    const d = framingDistance(15, 0)
    expect(Number.isFinite(d)).toBe(true)
    expect(d).toBeGreaterThan(0)
  })

  it('scales linearly in base for a fixed aspect', () => {
    const aspect = 0.5
    const d1 = framingDistance(10, aspect)
    const d2 = framingDistance(20, aspect)
    expect(d2).toBeCloseTo(d1 * 2)
  })
})
