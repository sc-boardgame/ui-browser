import { describe, it, expect } from 'vitest'
import { wrapAzimuth, rotateOffsetDir, azimuthDelta } from './orbit'

describe('wrapAzimuth', () => {
  it('leaves an already-bounded angle untouched', () => {
    expect(wrapAzimuth(0)).toBeCloseTo(0)
    expect(wrapAzimuth(1)).toBeCloseTo(1)
    expect(wrapAzimuth(-1)).toBeCloseTo(-1)
  })

  it('wraps a full turn back to the start (0/2π boundary)', () => {
    expect(wrapAzimuth(Math.PI * 2)).toBeCloseTo(0)
    expect(wrapAzimuth(-Math.PI * 2)).toBeCloseTo(0)
  })

  it('wraps just past +π down into the negative range', () => {
    expect(wrapAzimuth(Math.PI + 0.1)).toBeCloseTo(-Math.PI + 0.1)
  })

  it('wraps just past -π up into the positive range', () => {
    expect(wrapAzimuth(-Math.PI - 0.1)).toBeCloseTo(Math.PI - 0.1)
  })

  it('stays bounded across many accumulated full turns (long-session drift)', () => {
    let a = 0
    for (let i = 0; i < 1000; i++) {
      a = wrapAzimuth(a + 0.7) // never a multiple of 2π, so it keeps moving
    }
    expect(a).toBeGreaterThanOrEqual(-Math.PI)
    expect(a).toBeLessThan(Math.PI)
  })

  it('result is always in [-π, π)', () => {
    for (const a of [0, 1, -1, 10, -10, 100.123, -100.123, Math.PI, -Math.PI]) {
      const w = wrapAzimuth(a)
      expect(w).toBeGreaterThanOrEqual(-Math.PI)
      expect(w).toBeLessThan(Math.PI)
    }
  })
})

describe('rotateOffsetDir', () => {
  const base = { x: 0, y: 9, z: 5.2 } // shape of the real CAMERA_OFFSET-derived base dir

  it('azimuth 0 returns the base direction unchanged (today\'s view)', () => {
    expect(rotateOffsetDir(base, 0)).toEqual({ x: 0, y: 9, z: 5.2 })
  })

  it('the Y (tilt) component is invariant under EVERY azimuth', () => {
    for (const az of [0, 0.001, 0.5, 1, Math.PI / 2, Math.PI, -1, -Math.PI / 2, 3.7, -12.34]) {
      expect(rotateOffsetDir(base, az).y).toBe(base.y)
    }
  })

  it('+π/2 swaps X/Z (with the rotateY sign convention) — magnitude preserved', () => {
    const r = rotateOffsetDir(base, Math.PI / 2)
    expect(r.x).toBeCloseTo(base.z)
    expect(r.z).toBeCloseTo(0)
  })

  it('-π/2 rotates the other way', () => {
    const r = rotateOffsetDir(base, -Math.PI / 2)
    expect(r.x).toBeCloseTo(-base.z)
    expect(r.z).toBeCloseTo(0)
  })

  it('a full turn (2π) returns to the base direction', () => {
    const r = rotateOffsetDir(base, Math.PI * 2)
    expect(r.x).toBeCloseTo(0)
    expect(r.z).toBeCloseTo(base.z)
    expect(r.y).toBe(base.y)
  })

  it('preserves the XZ vector length at every azimuth (pure rotation, no scaling)', () => {
    const xzLen = Math.hypot(base.x, base.z)
    for (const az of [0.3, 1.1, 2.9, -2.2]) {
      const r = rotateOffsetDir(base, az)
      expect(Math.hypot(r.x, r.z)).toBeCloseTo(xzLen)
    }
  })
})

describe('azimuthDelta', () => {
  it('dragging right (positive dx) produces a positive azimuth delta', () => {
    expect(azimuthDelta(10, 0.01)).toBeGreaterThan(0)
  })

  it('dragging left (negative dx) produces a negative azimuth delta', () => {
    expect(azimuthDelta(-10, 0.01)).toBeLessThan(0)
  })

  it('no travel produces no rotation', () => {
    expect(azimuthDelta(0, 0.01)).toBe(0)
  })

  it('scales linearly with sensitivity', () => {
    expect(azimuthDelta(10, 0.02)).toBeCloseTo(azimuthDelta(10, 0.01) * 2)
  })
})
