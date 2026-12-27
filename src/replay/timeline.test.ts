import { describe, expect, it } from 'vitest'
import type { CatalogIndex, PlayerView, RedactedEvent } from 'sc-console/core'
import { applyDelta, boardsOf, type RecordedStep, type Recording } from './recording'
import { linesAt, nextRound, previousRound, stepBack, stepForward, timelineOf } from './timeline'

describe('applyDelta', () => {
  it('changes, adds and removes fields, and cuts and grows arrays', () => {
    const before = { same: { deep: 1 }, gone: 1, list: [1, 2, 3], grown: ['a'] }
    const after = applyDelta(before, [
      1,
      { list: [2, 2, { 0: [0, 9] }], grown: [2, 2, { 1: [0, 'b'] }], added: [0, null] },
      ['gone'],
    ])
    expect(after).toEqual({ same: { deep: 1 }, list: [9, 2], grown: ['a', 'b'], added: null })
    expect(before).toEqual({ same: { deep: 1 }, gone: 1, list: [1, 2, 3], grown: ['a'] })
    expect((after as typeof before).same).toBe(before.same)
    expect(applyDelta(before, null)).toBe(before)
  })
})

const flow = (round: number, kind: string) => ({ round, stack: [{ '@kind': kind }] })
const placed: RedactedEvent = { '@kind': 'OrderPlaced', player: 'player1', planet: 'char' }
const silent: RedactedEvent = { '@kind': 'BuildStepAdvanced' }

function recording(): Recording {
  let seq = 0
  const step = (events: RedactedEvent[], round: number, kind: string): RecordedStep => ({
    seq: (seq += events.length),
    actor: 'player1',
    events,
    delta: [1, { state: [1, { flow: [0, flow(round, kind)] }] }],
  })
  return {
    format: 1,
    player: 'player1',
    start: { state: { flow: flow(1, 'SetupFrame') } } as unknown as PlayerView,
    steps: [
      step([placed], 1, 'SetupFrame'), // 1
      step([placed], 1, 'PlanningFrame'), // 2: round 1
      step([silent], 1, 'PlanningFrame'), // 3
      step([placed, placed], 1, 'BattleFrame'), // 4: battle
      step([silent], 1, 'BattleFrame'), // 5
      step([placed], 2, 'PlanningFrame'), // 6: round 2
      step([placed], 2, 'ExecutionFrame'), // 7
      step([silent], 2, 'GameOverFrame'), // 8
    ],
  }
}

const catalog = { planetName: (id: string) => id } as unknown as CatalogIndex

describe('timelineOf', () => {
  const timeline = timelineOf(recording(), catalog)

  it('has the board before the first step and after every one', () => {
    expect(boardsOf(recording())).toHaveLength(9)
    expect(timeline.moments).toHaveLength(9)
  })

  it('numbers the events and counts them up to each moment', () => {
    expect(timeline.events.map((e) => e.seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(timeline.moments.map((m) => m.eventCount)).toEqual([0, 1, 2, 3, 5, 6, 7, 8, 9])
    expect(timeline.moments[4]!.seq).toBe(5)
  })

  it('marks the rounds, without the setup, and the battles', () => {
    expect(timeline.rounds).toEqual([
      { round: 1, index: 2 },
      { round: 2, index: 6 },
    ])
    expect(timeline.battles).toEqual([{ from: 4, to: 5 }])
  })

  it('passes over bookkeeping quickly', () => {
    expect(timeline.moments[3]!.dwellMs).toBeLessThan(timeline.moments[2]!.dwellMs)
  })

  it('steps from one visible moment to the next, and to both ends', () => {
    expect(stepForward(timeline, 2)).toBe(4)
    expect(stepForward(timeline, 7)).toBe(8)
    expect(stepBack(timeline, 4)).toBe(2)
    expect(stepBack(timeline, 1)).toBe(0)
  })

  it('skips by round', () => {
    expect(nextRound(timeline, 0)).toBe(2)
    expect(nextRound(timeline, 3)).toBe(6)
    expect(nextRound(timeline, 7)).toBe(8)
    expect(previousRound(timeline, 8)).toBe(6)
    expect(previousRound(timeline, 6)).toBe(2)
    expect(previousRound(timeline, 2)).toBe(0)
  })

  it('keeps saying what happened last while nothing new does', () => {
    expect(linesAt(timeline, 0)).toEqual([])
    expect(linesAt(timeline, 3)).toEqual([
      { player: 'player1', text: 'You placed an order on char' },
    ])
    expect(linesAt(timeline, 5)).toHaveLength(2)
  })
})
