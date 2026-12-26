import { describe, it, expect } from 'vitest'
import { alphaForLuminance, applyLumaAlphaKey, luminance } from './lumaAlphaKey'

describe('luminance', () => {
  it('is 0 for black and ~1 for white', () => {
    expect(luminance(0, 0, 0)).toBe(0)
    expect(luminance(255, 255, 255)).toBeCloseTo(1, 9)
  })

  it('weights green highest, blue lowest (Rec. 709)', () => {
    const fromGreen = luminance(0, 255, 0)
    const fromBlue = luminance(0, 0, 255)
    const fromRed = luminance(255, 0, 0)
    expect(fromGreen).toBeGreaterThan(fromRed)
    expect(fromRed).toBeGreaterThan(fromBlue)
  })
})

describe('alphaForLuminance', () => {
  it('keys anything below the threshold to fully transparent (0)', () => {
    expect(alphaForLuminance(0.01, 0.06)).toBe(0)
    expect(alphaForLuminance(0.05, 0.06)).toBe(0)
  })

  it('keys anything at or above the threshold to fully opaque (255)', () => {
    expect(alphaForLuminance(0.06, 0.06)).toBe(255)
    expect(alphaForLuminance(0.5, 0.06)).toBe(255)
    expect(alphaForLuminance(1, 0.06)).toBe(255)
  })
})

describe('applyLumaAlphaKey', () => {
  it("rewrites alpha in place from each texel's own luminance, leaving RGB untouched", () => {
    // pixel 0: near-black background -> keyed transparent. pixel 1: bright yellow disc pixel ->
    // stays opaque. Alpha channel starts at an arbitrary non-zero value to prove it gets rewritten.
    const rgba = new Uint8ClampedArray([
      2,
      2,
      2,
      77, // background
      255,
      220,
      0,
      77, // disc (yellow-ish)
    ])
    applyLumaAlphaKey(rgba, 0.06)
    expect([...rgba]).toEqual([2, 2, 2, 0, 255, 220, 0, 255])
  })

  it('never throws on a buffer length not a multiple of 4 (defensive)', () => {
    const rgba = new Uint8ClampedArray([1, 2, 3])
    expect(() => applyLumaAlphaKey(rgba, 0.06)).not.toThrow()
  })

  it('handles an empty buffer', () => {
    const rgba = new Uint8ClampedArray([])
    expect(() => applyLumaAlphaKey(rgba, 0.06)).not.toThrow()
  })
})
