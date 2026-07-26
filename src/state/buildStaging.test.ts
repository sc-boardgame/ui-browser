import { describe, expect, it } from 'vitest'
import { stageWorker } from './buildStaging'

describe('stageWorker — Iteration 4, doc 03 §3', () => {
  it('adds a first worker to an empty map', () => {
    expect(stageWorker({}, 'res-tarsonis-1', 1, 5)).toEqual({ 'res-tarsonis-1': 1 })
  })

  it('increments an existing count', () => {
    expect(stageWorker({ 'res-tarsonis-1': 2 }, 'res-tarsonis-1', 1, 5)).toEqual({ 'res-tarsonis-1': 3 })
  })

  it('decrements an existing count', () => {
    expect(stageWorker({ 'res-tarsonis-1': 2 }, 'res-tarsonis-1', -1, 5)).toEqual({ 'res-tarsonis-1': 1 })
  })

  it('clamps at 0 and removes the key entirely rather than keeping a 0 entry', () => {
    expect(stageWorker({ 'res-tarsonis-1': 1 }, 'res-tarsonis-1', -1, 5)).toEqual({})
  })

  it('clamps at 0 — decrementing an absent/zero card is a no-op result', () => {
    expect(stageWorker({}, 'res-tarsonis-1', -1, 5)).toEqual({})
    expect(stageWorker({ other: 3 }, 'res-tarsonis-1', -1, 5)).toEqual({ other: 3 })
  })

  it('never mutates the input map (returns a new object)', () => {
    const input = { 'res-tarsonis-1': 1 }
    const frozen = Object.freeze({ ...input })
    const result = stageWorker(frozen, 'res-tarsonis-1', 1, 5)
    expect(frozen).toEqual({ 'res-tarsonis-1': 1 })
    expect(result).not.toBe(frozen)
    expect(result).toEqual({ 'res-tarsonis-1': 2 })
  })

  it('leaves other cards untouched', () => {
    const input = { a: 1, b: 2 }
    expect(stageWorker(input, 'a', 1, 5)).toEqual({ a: 2, b: 2 })
  })

  describe('pool clamp (reversal — see the module header): total staged never exceeds `available`', () => {
    it('allows staging up to exactly `available`', () => {
      expect(stageWorker({ 'res-tarsonis-1': 2 }, 'res-tarsonis-2', 1, 3)).toEqual({
        'res-tarsonis-1': 2,
        'res-tarsonis-2': 1,
      })
    })

    it('refuses a stage that would push the total past `available` (no-op, unchanged map)', () => {
      const input = { 'res-tarsonis-1': 3 }
      expect(stageWorker(input, 'res-tarsonis-1', 1, 3)).toEqual({ 'res-tarsonis-1': 3 })
      expect(stageWorker(input, 'res-tarsonis-2', 1, 3)).toEqual({ 'res-tarsonis-1': 3 })
    })

    it('refusing a stage still returns a NEW object, not the same reference', () => {
      const input = { 'res-tarsonis-1': 3 }
      const result = stageWorker(input, 'res-tarsonis-1', 1, 3)
      expect(result).not.toBe(input)
      expect(result).toEqual(input)
    })

    it('the total is summed across ALL staged cards, not just the target card', () => {
      // 2 + 1 already staged = 3 = available; staging a 4th anywhere is refused.
      const input = { 'res-tarsonis-1': 2, 'res-tarsonis-2': 1 }
      expect(stageWorker(input, 'res-tarsonis-3', 1, 3)).toEqual(input)
    })

    it('decrementing below the cap frees room to stage again', () => {
      let staged: Record<string, number> = { 'res-tarsonis-1': 3 }
      staged = stageWorker(staged, 'res-tarsonis-1', 1, 3) // refused, still at the cap
      expect(staged).toEqual({ 'res-tarsonis-1': 3 })
      staged = stageWorker(staged, 'res-tarsonis-1', -1, 3) // back down to 2
      expect(staged).toEqual({ 'res-tarsonis-1': 2 })
      staged = stageWorker(staged, 'res-tarsonis-2', 1, 3) // room again, now at the cap on a 2nd card
      expect(staged).toEqual({ 'res-tarsonis-1': 2, 'res-tarsonis-2': 1 })
      staged = stageWorker(staged, 'res-tarsonis-1', 1, 3) // refused again — back at the cap
      expect(staged).toEqual({ 'res-tarsonis-1': 2, 'res-tarsonis-2': 1 })
    })

    it('an `available` of 0 refuses every stage (nothing to give)', () => {
      expect(stageWorker({}, 'res-tarsonis-1', 1, 0)).toEqual({})
    })

    it('the clamp never lets the total go negative regardless of `available`', () => {
      expect(stageWorker({}, 'res-tarsonis-1', -1, 0)).toEqual({})
    })
  })
})
