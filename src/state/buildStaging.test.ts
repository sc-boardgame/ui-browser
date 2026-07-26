import { describe, expect, it } from 'vitest'
import { stageWorker } from './buildStaging'

describe('stageWorker — Iteration 4, doc 03 §3', () => {
  it('adds a first worker to an empty map', () => {
    expect(stageWorker({}, 'res-tarsonis-1', 1)).toEqual({ 'res-tarsonis-1': 1 })
  })

  it('increments an existing count', () => {
    expect(stageWorker({ 'res-tarsonis-1': 2 }, 'res-tarsonis-1', 1)).toEqual({ 'res-tarsonis-1': 3 })
  })

  it('decrements an existing count', () => {
    expect(stageWorker({ 'res-tarsonis-1': 2 }, 'res-tarsonis-1', -1)).toEqual({ 'res-tarsonis-1': 1 })
  })

  it('clamps at 0 and removes the key entirely rather than keeping a 0 entry', () => {
    expect(stageWorker({ 'res-tarsonis-1': 1 }, 'res-tarsonis-1', -1)).toEqual({})
  })

  it('clamps at 0 — decrementing an absent/zero card is a no-op result', () => {
    expect(stageWorker({}, 'res-tarsonis-1', -1)).toEqual({})
    expect(stageWorker({ other: 3 }, 'res-tarsonis-1', -1)).toEqual({ other: 3 })
  })

  it('has NO upper clamp — staging far beyond any plausible worker pool is allowed (the server validates)', () => {
    const result = stageWorker({ 'res-tarsonis-1': 998 }, 'res-tarsonis-1', 1)
    expect(result['res-tarsonis-1']).toBe(999)
  })

  it('never mutates the input map (returns a new object)', () => {
    const input = { 'res-tarsonis-1': 1 }
    const frozen = Object.freeze({ ...input })
    const result = stageWorker(frozen, 'res-tarsonis-1', 1)
    expect(frozen).toEqual({ 'res-tarsonis-1': 1 })
    expect(result).not.toBe(frozen)
    expect(result).toEqual({ 'res-tarsonis-1': 2 })
  })

  it('leaves other cards untouched', () => {
    const input = { a: 1, b: 2 }
    expect(stageWorker(input, 'a', 1)).toEqual({ a: 2, b: 2 })
  })
})
