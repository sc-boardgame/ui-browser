/**
 * webglContextBudget.test.ts — the WebGL context cap, as arithmetic.
 *
 * Every function under test is pure: a state in, a state out, no DOM, no GPU, no clock. That is the
 * whole reason the policy was written this way — jsdom has no WebGL at all, so a test can never see
 * a context be created or lost, and the only honest instrument is to prove the BOOKKEEPING is right
 * and say so. `useTileContextSlot`'s own test covers the React wiring; `StagingTile`'s covers the
 * component actually consulting it.
 *
 * The scenarios are the real ones from the module header: the build Inventory's Terran Units page
 * (9 tiles at once), the combat staging area's wide fixture (14), and the Android device that
 * answers by killing the map's context.
 */
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_TILE_CONTEXT_BUDGET,
  LOW_MEMORY_GIB,
  LOW_MEMORY_TILE_CONTEXT_BUDGET,
  MIN_TILE_CONTEXT_BUDGET,
  budgetAfterContextLoss,
  initialTileContextBudget,
  noteContextLost,
  releaseSlot,
  requestSlot,
  useTileContextBudget,
} from './webglContextBudget'
import type { TileContextBudgetState } from './webglContextBudget'

function state(
  budget: number,
  granted: string[] = [],
  waiting: string[] = [],
): TileContextBudgetState {
  return { budget, granted, waiting, losses: 0 }
}

/** Ask for `n` slots in order, from a fresh state. */
function requestAll(s: TileContextBudgetState, ids: string[]): TileContextBudgetState {
  return ids.reduce(requestSlot, s)
}

describe('the starting budget comes from a capability probe, never a device guess', () => {
  it('no reported deviceMemory (every WebKit browser) takes the generous default', () => {
    expect(initialTileContextBudget(undefined)).toBe(DEFAULT_TILE_CONTEXT_BUDGET)
  })

  it.each([1, 2, 4])('a device reporting %s GiB starts on the small budget', (gib) => {
    expect(gib).toBeLessThanOrEqual(LOW_MEMORY_GIB)
    expect(initialTileContextBudget(gib)).toBe(LOW_MEMORY_TILE_CONTEXT_BUDGET)
  })

  it.each([6, 8, 32])('a device reporting %s GiB takes the default', (gib) => {
    expect(initialTileContextBudget(gib)).toBe(DEFAULT_TILE_CONTEXT_BUDGET)
  })

  it.each([0, -1, NaN])(
    'a nonsense report (%s) is read as NO signal, not as a tiny device',
    (gib) => {
      // A value no real device reports must not be mistaken for a very constrained one — that would
      // turn a broken probe into a permanently degraded page.
      expect(initialTileContextBudget(gib)).toBe(DEFAULT_TILE_CONTEXT_BUDGET)
    },
  )
})

describe('admission — first come, refused rather than over-committed', () => {
  it('grants up to the budget and queues the rest', () => {
    const s = requestAll(state(3), ['a', 'b', 'c', 'd', 'e'])
    expect(s.granted).toEqual(['a', 'b', 'c'])
    expect(s.waiting).toEqual(['d', 'e'])
  })

  it('the Terran Units page under the low-memory budget: 6 of 9 tiles get a model', () => {
    const tiles = ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8', 'u9']
    const s = requestAll(state(LOW_MEMORY_TILE_CONTEXT_BUDGET), tiles)
    expect(s.granted).toHaveLength(LOW_MEMORY_TILE_CONTEXT_BUDGET)
    expect(s.waiting).toHaveLength(3)
    // The point of the cap, stated as an assertion: no tile is lost, only its canvas.
    expect([...s.granted, ...s.waiting].sort()).toEqual([...tiles].sort())
  })

  it('the same page under the default budget is entirely unaffected', () => {
    const s = requestAll(state(DEFAULT_TILE_CONTEXT_BUDGET), [
      'u1',
      'u2',
      'u3',
      'u4',
      'u5',
      'u6',
      'u7',
      'u8',
      'u9',
    ])
    expect(s.waiting).toEqual([])
  })

  it('a repeated request is a no-op — a re-render never re-queues a tile', () => {
    const once = requestAll(state(2), ['a', 'b', 'c'])
    expect(requestSlot(once, 'a')).toBe(once)
    expect(requestSlot(once, 'c')).toBe(once)
  })
})

describe('release — a freed slot goes to the longest waiter, never to a latecomer', () => {
  it('releasing a granted id promotes the head of the queue', () => {
    const s = releaseSlot(requestAll(state(2), ['a', 'b', 'c', 'd']), 'a')
    expect(s.granted).toEqual(['b', 'c'])
    expect(s.waiting).toEqual(['d'])
  })

  it('releasing a WAITING id just removes it (a tile scrolled out before it was ever served)', () => {
    const s = releaseSlot(requestAll(state(1), ['a', 'b', 'c']), 'b')
    expect(s.granted).toEqual(['a'])
    expect(s.waiting).toEqual(['c'])
  })

  it('closing an overlay hands every slot back at once', () => {
    const tiles = ['t1', 't2', 't3', 't4']
    const open = requestAll(state(2), tiles)
    const closed = tiles.reduce(releaseSlot, open)
    expect(closed.granted).toEqual([])
    expect(closed.waiting).toEqual([])
  })

  it('releasing an id that holds nothing changes nothing at all', () => {
    const s = requestAll(state(4), ['a'])
    expect(releaseSlot(s, 'ghost')).toBe(s)
  })
})

describe('back-off — the device tells us the ceiling, and we believe it', () => {
  it('a loss drops the budget below the level that just failed', () => {
    expect(budgetAfterContextLoss(12, 9)).toBe(8)
  })

  it('a loss with FEWER tiles than the budget still tightens', () => {
    // The budget was never the binding constraint here (something else spent the contexts), so
    // backing off to `budget - 1` rather than to `granted - 1` would learn nothing.
    expect(budgetAfterContextLoss(12, 3)).toBe(2)
  })

  it('never backs off below the floor', () => {
    expect(budgetAfterContextLoss(3, 2)).toBe(MIN_TILE_CONTEXT_BUDGET)
    expect(budgetAfterContextLoss(2, 1)).toBe(MIN_TILE_CONTEXT_BUDGET)
    expect(budgetAfterContextLoss(MIN_TILE_CONTEXT_BUDGET, 0)).toBe(MIN_TILE_CONTEXT_BUDGET)
  })

  it('evicts the OLDEST grants down to the new budget, mirroring the browser itself', () => {
    const s = noteContextLost(requestAll(state(5), ['a', 'b', 'c', 'd', 'e']))
    expect(s.budget).toBe(4)
    expect(s.granted).toEqual(['b', 'c', 'd', 'e'])
    expect(s.waiting).toEqual(['a'])
  })

  it('an evicted tile goes to the FRONT of the queue, not the back', () => {
    // It held a slot a moment ago; sending it behind tiles that have never had one would make a
    // scroll-past tile outrank a tile the player is looking at.
    const s = noteContextLost(requestAll(state(3), ['a', 'b', 'c', 'd']))
    expect(s.waiting[0]).toBe('a')
    expect(s.waiting).toEqual(['a', 'd'])
  })

  it('the Android sequence: inventory opens, the map dies, the app tightens and stays tight', () => {
    const tiles = ['t1', 't2', 't3', 't4', 't5', 't6', 't7', 't8', 't9']
    const open = requestAll(state(DEFAULT_TILE_CONTEXT_BUDGET), tiles)
    expect(open.granted).toHaveLength(9) // over-committed — this is the state that kills the map

    const afterLoss = noteContextLost(open)
    expect(afterLoss.budget).toBe(8)
    expect(afterLoss.granted).toHaveLength(8)
    expect(afterLoss.losses).toBe(1)

    // Re-opening the same page later cannot re-create the situation: the budget is the app's now.
    const reopened = requestAll({ ...afterLoss, granted: [], waiting: [] }, tiles)
    expect(reopened.granted).toHaveLength(8)
    expect(reopened.waiting).toEqual(['t9'])
  })

  it('repeated losses converge on the floor instead of oscillating', () => {
    let s = requestAll(
      state(DEFAULT_TILE_CONTEXT_BUDGET),
      Array.from({ length: 12 }, (_, i) => `t${i}`),
    )
    for (let i = 0; i < 20; i++) s = noteContextLost(s)
    expect(s.budget).toBe(MIN_TILE_CONTEXT_BUDGET)
    expect(s.granted).toHaveLength(MIN_TILE_CONTEXT_BUDGET)
    // Nothing was dropped on the floor — every tile is still accounted for, just not all drawn.
    expect(s.granted.length + s.waiting.length).toBe(12)
  })
})

describe('the store wires the pure functions up without changing them', () => {
  it('request/release/reportContextLost drive the same transitions', () => {
    const store = useTileContextBudget
    store.getState().resetForTest(2)

    store.getState().request('a')
    store.getState().request('b')
    store.getState().request('c')
    expect(store.getState().granted).toEqual(['a', 'b'])
    expect(store.getState().waiting).toEqual(['c'])

    store.getState().release('a')
    expect(store.getState().granted).toEqual(['b', 'c'])

    store.getState().reportContextLost()
    expect(store.getState().budget).toBe(MIN_TILE_CONTEXT_BUDGET)
    expect(store.getState().losses).toBe(1)

    store.getState().resetForTest()
  })
})
