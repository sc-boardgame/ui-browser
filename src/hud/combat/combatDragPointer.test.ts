/**
 * combatDragPointer.test — the module-level pointer ref (doc 04 §3): round-trips the last written
 * position, never allocates on read, and never lets a non-finite write corrupt it.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { getCombatPointer, setCombatPointer } from './combatDragPointer'

beforeEach(() => {
  setCombatPointer(0, 0)
})

describe('combatDragPointer', () => {
  it('returns the last position written', () => {
    setCombatPointer(123, 456)
    expect(getCombatPointer()).toEqual({ clientX: 123, clientY: 456 })
  })

  it('returns the SAME object reference across repeated reads until the next write', () => {
    setCombatPointer(1, 2)
    const a = getCombatPointer()
    const b = getCombatPointer()
    expect(a).toBe(b)
  })

  it('a write with a new value produces a NEW snapshot object (never mutated in place)', () => {
    setCombatPointer(1, 2)
    const a = getCombatPointer()
    setCombatPointer(3, 4)
    const b = getCombatPointer()
    expect(b).not.toBe(a)
    expect(a).toEqual({ clientX: 1, clientY: 2 }) // the old snapshot is untouched
  })

  it('a non-finite value on one axis is ignored, keeping the last good value on THAT axis only', () => {
    setCombatPointer(10, 20)
    setCombatPointer(NaN, 30)
    expect(getCombatPointer()).toEqual({ clientX: 10, clientY: 30 })
    setCombatPointer(40, Infinity)
    expect(getCombatPointer()).toEqual({ clientX: 40, clientY: 30 })
    setCombatPointer(-Infinity, 50)
    expect(getCombatPointer()).toEqual({ clientX: 40, clientY: 50 })
  })
})
