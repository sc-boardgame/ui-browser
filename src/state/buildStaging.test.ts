import { describe, expect, it } from 'vitest'
import {
  consumeStaged,
  stagedTokens,
  stagedWorkerTotal,
  stageToken,
  stageWorker,
} from './buildStaging'

describe('stageWorker — Iteration 4, doc 03 §3', () => {
  it('adds a first worker to an empty map', () => {
    expect(stageWorker({}, 'res-tarsonis-1', 1, 5)).toEqual({ 'res-tarsonis-1': 1 })
  })

  it('increments an existing count', () => {
    expect(stageWorker({ 'res-tarsonis-1': 2 }, 'res-tarsonis-1', 1, 5)).toEqual({
      'res-tarsonis-1': 3,
    })
  })

  it('decrements an existing count', () => {
    expect(stageWorker({ 'res-tarsonis-1': 2 }, 'res-tarsonis-1', -1, 5)).toEqual({
      'res-tarsonis-1': 1,
    })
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

describe('consumeStaged — Iteration 4 live-defect fix (partial consumption, buildPayment.ts §*)', () => {
  it('removes exactly the spent amount, leaving the surplus staged', () => {
    expect(consumeStaged({ 'res-tarsonis-1': 5 }, { 'res-tarsonis-1': 2 })).toEqual({
      'res-tarsonis-1': 3,
    })
  })

  it('a card fully spent is removed entirely, not left at 0', () => {
    expect(consumeStaged({ 'res-tarsonis-1': 2 }, { 'res-tarsonis-1': 2 })).toEqual({})
  })

  it('leaves cards not present in `spent` completely untouched', () => {
    const staged = { 'res-tarsonis-1': 3, 'res-tarsonis-2': 4 }
    expect(consumeStaged(staged, { 'res-tarsonis-1': 1 })).toEqual({
      'res-tarsonis-1': 2,
      'res-tarsonis-2': 4,
    })
  })

  it('handles several cards spent at once (multi-type payment)', () => {
    const staged = { 'res-tarsonis-1': 3, 'res-braken-1': 2, 'default-crystal': 1 }
    const spent = { 'res-tarsonis-1': 3, 'res-braken-1': 1 }
    expect(consumeStaged(staged, spent)).toEqual({ 'res-braken-1': 1, 'default-crystal': 1 })
  })

  it('an empty `spent` map is a no-op (still a new object)', () => {
    const staged = { 'res-tarsonis-1': 3 }
    const result = consumeStaged(staged, {})
    expect(result).toEqual(staged)
    expect(result).not.toBe(staged)
  })

  it('never mutates the input `staged` map', () => {
    const staged = Object.freeze({ 'res-tarsonis-1': 5 })
    consumeStaged(staged, { 'res-tarsonis-1': 2 })
    expect(staged).toEqual({ 'res-tarsonis-1': 5 })
  })

  it('is total against an over-large spend: clamps at 0 rather than going negative', () => {
    expect(consumeStaged({ 'res-tarsonis-1': 2 }, { 'res-tarsonis-1': 9 })).toEqual({})
  })

  it('ignores a non-positive spent entry', () => {
    expect(consumeStaged({ 'res-tarsonis-1': 3 }, { 'res-tarsonis-1': 0 })).toEqual({
      'res-tarsonis-1': 3,
    })
  })
})

describe('stageWorker — deliberately no per-card capacity clamp (sc-boardgame/ui-browser#9, see the module header)', () => {
  it('permits staging a count that would force-mine or fully deplete a card — this reducer knows nothing about capacity at all, by design', () => {
    // A hypothetical 3-capacity card, already at capacity server-side, staged 2 MORE on top —
    // a real caller would go on to surface this via `classifyStaging`/`stagingForceMineHint`
    // (ResourceModal's staging mode), never refuse the stage itself here.
    let staged: Record<string, number> = {}
    staged = stageWorker(staged, 'res-tarsonis-1', 1, 5)
    staged = stageWorker(staged, 'res-tarsonis-1', 1, 5)
    expect(staged).toEqual({ 'res-tarsonis-1': 2 })
  })

  it('the only limit this module enforces is the pool total (`available`) — never a per-card cap', () => {
    // 5 workers staged onto ONE card, all within the pool's own `available` of 5 — no per-card
    // capacity check exists to refuse this, however small that card's real printed capacity is.
    let staged: Record<string, number> = {}
    for (let i = 0; i < 5; i += 1) staged = stageWorker(staged, 'res-tarsonis-1', 1, 5)
    expect(staged).toEqual({ 'res-tarsonis-1': 5 })
  })
})

describe('resource tokens in the staging map (RES-BW-105)', () => {
  it('stageToken marks up to what is held and unmarks back to nothing', () => {
    let staged = stageToken({}, 'crystal', 1, 2)
    staged = stageToken(staged, 'crystal', 1, 2)
    expect(stageToken(staged, 'crystal', 1, 2)).toEqual({ 'token:crystal': 2 })
    expect(stageToken(stageToken(staged, 'crystal', -1, 2), 'crystal', -1, 2)).toEqual({})
    expect(stageToken({}, 'gas', 1, 0)).toEqual({})
  })

  it('tokens are not workers: the pool clamp and the worker total ignore them', () => {
    const staged = { 'token:gas': 3, 'res-tarsonis-1': 1 }
    expect(stagedWorkerTotal(staged)).toBe(1)
    expect(stageWorker(staged, 'res-tarsonis-1', 1, 2)).toEqual({
      'token:gas': 3,
      'res-tarsonis-1': 2,
    })
    expect(stagedTokens(staged)).toEqual({ crystal: 0, gas: 3 })
  })

  it('consumeStaged removes spent tokens like spent workers', () => {
    expect(
      consumeStaged({ 'token:crystal': 2, 'res-tarsonis-1': 1 }, { 'token:crystal': 1 }),
    ).toEqual({
      'token:crystal': 1,
      'res-tarsonis-1': 1,
    })
  })
})
