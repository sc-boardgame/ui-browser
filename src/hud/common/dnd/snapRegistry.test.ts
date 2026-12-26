/**
 * Unit tests for the reusable DOM DnD hit test (03 §4.3, 05 §4). Covers the pure
 * `nearestSnap` core (nearest-within-radius / deterministic tie-break / null-when-none) and
 * a couple of `SnapRegistry` register/unregister + live-center behaviors.
 */
import { describe, expect, it } from 'vitest'
import { nearestSnap, SnapRegistry } from './snapRegistry'
import type { SnapTarget } from './snapRegistry'

function target(id: string, x: number, y: number): SnapTarget {
  return { id, center: { x, y } }
}

describe('nearestSnap', () => {
  it('returns the nearest target center within the radius', () => {
    const targets = [target('a', 0, 0), target('b', 10, 0), target('c', 100, 0)]
    // point at (7,0): b (dist 3) beats a (dist 7); c is far away.
    expect(nearestSnap({ x: 7, y: 0 }, targets, 20)).toBe('b')
  })

  it('returns null when no target is within the radius', () => {
    const targets = [target('a', 0, 0), target('b', 50, 50)]
    expect(nearestSnap({ x: 25, y: 0 }, targets, 10)).toBeNull()
  })

  it('returns null for an empty target list', () => {
    expect(nearestSnap({ x: 0, y: 0 }, [], 100)).toBeNull()
  })

  it('includes a target exactly on the radius boundary (<= radius)', () => {
    const targets = [target('edge', 10, 0)]
    expect(nearestSnap({ x: 0, y: 0 }, targets, 10)).toBe('edge')
  })

  it('breaks exact ties deterministically in favor of the earlier target', () => {
    // Both equidistant from the origin (dist 5). Order in the array decides.
    const ab = [target('a', 5, 0), target('b', -5, 0)]
    expect(nearestSnap({ x: 0, y: 0 }, ab, 100)).toBe('a')
    // Reversed input -> the (now-first) 'b' wins: proves it's order-determined, not id-sorted.
    const ba = [target('b', -5, 0), target('a', 5, 0)]
    expect(nearestSnap({ x: 0, y: 0 }, ba, 100)).toBe('b')
  })

  it('uses 2D euclidean distance (both axes count)', () => {
    const targets = [target('a', 3, 4), target('b', 6, 0)]
    // a is dist 5, b is dist 6 -> a wins.
    expect(nearestSnap({ x: 0, y: 0 }, targets, 100)).toBe('a')
  })
})

describe('SnapRegistry', () => {
  const rect = (x: number, y: number, w = 20, h = 20): DOMRect =>
    ({
      left: x,
      top: y,
      width: w,
      height: h,
      right: x + w,
      bottom: y + h,
      x,
      y,
      toJSON: () => ({}),
    }) as DOMRect

  it('resolves the nearest registered target from live rects (center = rect middle)', () => {
    const reg = new SnapRegistry()
    reg.register('a', () => rect(0, 0)) // center (10,10)
    reg.register('b', () => rect(100, 100)) // center (110,110)
    expect(reg.resolve({ x: 12, y: 9 }, 30)).toBe('a')
  })

  it('unregister removes a target so it no longer resolves', () => {
    const reg = new SnapRegistry()
    const off = reg.register('a', () => rect(0, 0))
    expect(reg.resolve({ x: 10, y: 10 }, 5)).toBe('a')
    off()
    expect(reg.resolve({ x: 10, y: 10 }, 5)).toBeNull()
  })

  it('skips targets whose rect source reports null (unmounted)', () => {
    const reg = new SnapRegistry()
    reg.register('gone', () => null)
    reg.register('here', () => rect(0, 0))
    expect(reg.targets().map((t) => t.id)).toEqual(['here'])
  })
})
