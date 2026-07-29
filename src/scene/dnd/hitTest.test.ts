import { describe, it, expect } from 'vitest'
import { nearestTarget, nearestValidTarget, type HitTestTarget } from './hitTest'
import type { DragPayload } from './types'

const acceptAll = () => true

function target(id: string, x: number, z: number, accepts = acceptAll): HitTestTarget {
  return { id, anchor: { x, z }, accepts }
}

const payload: DragPayload = { kind: 'unitGroup', id: 'ug1', from: 'origin' }

describe('nearestValidTarget', () => {
  const targets = [target('a', 0, 0), target('b', 10, 0), target('c', 10, 10)]

  it('picks the nearest target within range', () => {
    expect(nearestValidTarget({ x: 9, z: 1 }, targets, payload, 2.5)).toBe('b')
  })

  it('returns null when nothing is within range', () => {
    expect(nearestValidTarget({ x: 100, z: 100 }, targets, payload, 2.5)).toBeNull()
  })

  it('skips the payload origin so an in-place drop snaps back', () => {
    const t = [target('origin', 0, 0), target('b', 10, 0)]
    expect(nearestValidTarget({ x: 0, z: 0 }, t, payload, 2.5)).toBeNull()
  })

  it('skips targets that reject the payload', () => {
    const t = [target('a', 0, 0, () => false), target('b', 1, 0)]
    expect(nearestValidTarget({ x: 0, z: 0 }, t, payload, 2.5)).toBe('b')
  })
})

// [Iter. 6, A2] `nearestTarget` — same distance search as `nearestValidTarget`, but
// accepts-blind and with no origin-skip, so a release nothing would accept can still be named.
describe('nearestTarget', () => {
  it('returns a target that nearestValidTarget rejects (accepts() false)', () => {
    const t = [target('a', 0, 0, () => false)]
    expect(nearestValidTarget({ x: 0, z: 0 }, t, payload, 2.5)).toBeNull()
    expect(nearestTarget({ x: 0, z: 0 }, t, 2.5)).toBe('a')
  })

  it('returns the drag origin, unlike nearestValidTarget which skips it', () => {
    const t = [target('origin', 0, 0)]
    expect(nearestValidTarget({ x: 0, z: 0 }, t, payload, 2.5)).toBeNull()
    expect(nearestTarget({ x: 0, z: 0 }, t, 2.5)).toBe('origin')
  })

  it('picks the nearest of several candidates, ignoring accepts entirely', () => {
    const t = [target('a', 0, 0, () => false), target('b', 10, 0, () => false)]
    expect(nearestTarget({ x: 9, z: 0 }, t, 2.5)).toBe('b')
  })

  it('returns null past maxDist, same as nearestValidTarget', () => {
    const t = [target('a', 100, 100)]
    expect(nearestTarget({ x: 0, z: 0 }, t, 2.5)).toBeNull()
  })
})
