/**
 * setupPlacementCycle.test — pins the wheel-rotate feature's pure decision: grouping
 * `PlacementGhost`s by grid cell, and stepping within a group. See the module header for why
 * "rotate" means "select the next already-offered candidate", never a computed angle.
 */
import { describe, expect, it } from 'vitest'
import type { PlacementGhost } from '../state/setupPlacementStore'
import { candidateGridKey, cycleCandidateIndex, groupPlacementCandidates } from './setupPlacementCycle'

/** A minimal ghost — only `grid`/`quarterTurns` matter to this module; `key`/`commandIndex` are
 *  filled with something distinct per call so a mistaken index mix-up would fail loudly. */
function ghost(x: number, z: number, quarterTurns: number, commandIndex: number): PlacementGhost {
  return {
    key: `g${commandIndex}`,
    grid: { x, z },
    quarterTurns,
    rotationY: (quarterTurns * Math.PI) / 2,
    commandIndex,
  }
}

describe('groupPlacementCandidates', () => {
  it('groups ghosts sharing a grid cell, in candidate order, one group per distinct cell', () => {
    const ghosts = [
      ghost(1, 0, 0, 0), // cell A
      ghost(0, 1, 0, 1), // cell B
      ghost(1, 0, 1, 2), // cell A (2nd printed side)
      ghost(1, 0, 2, 3), // cell A (3rd printed side)
    ]
    const groups = groupPlacementCandidates(ghosts)
    expect(groups).toEqual([
      { key: candidateGridKey({ x: 1, z: 0 }), indices: [0, 2, 3] },
      { key: candidateGridKey({ x: 0, z: 1 }), indices: [1] },
    ])
  })

  it('is total: every ghost index appears in exactly one group', () => {
    const ghosts = [ghost(0, 0, 0, 0), ghost(0, 0, 1, 1), ghost(2, 2, 0, 2)]
    const groups = groupPlacementCandidates(ghosts)
    const seen = groups.flatMap((g) => g.indices)
    expect(seen.slice().sort((a, b) => a - b)).toEqual([0, 1, 2])
  })

  it('empty input yields no groups', () => {
    expect(groupPlacementCandidates([])).toEqual([])
  })
})

describe('cycleCandidateIndex', () => {
  it('a cell with a single candidate is a no-op in EITHER direction', () => {
    const ghosts = [ghost(1, 0, 0, 0), ghost(5, 5, 0, 1)]
    expect(cycleCandidateIndex(ghosts, 0, 1)).toBe(0)
    expect(cycleCandidateIndex(ghosts, 0, -1)).toBe(0)
  })

  it('steps forward through a group in candidate order and wraps around', () => {
    // Same cell, three printed-side alternatives (quarterTurns 0/1/2), one unrelated candidate.
    const ghosts = [ghost(3, 3, 0, 0), ghost(3, 3, 1, 1), ghost(3, 3, 2, 2), ghost(9, 9, 0, 3)]
    expect(cycleCandidateIndex(ghosts, 0, 1)).toBe(1)
    expect(cycleCandidateIndex(ghosts, 1, 1)).toBe(2)
    expect(cycleCandidateIndex(ghosts, 2, 1)).toBe(0) // wraps
  })

  it('steps backward as the exact reverse of forward', () => {
    const ghosts = [ghost(3, 3, 0, 0), ghost(3, 3, 1, 1), ghost(3, 3, 2, 2)]
    expect(cycleCandidateIndex(ghosts, 0, -1)).toBe(2) // wraps the other way
    expect(cycleCandidateIndex(ghosts, 2, -1)).toBe(1)
    expect(cycleCandidateIndex(ghosts, 1, -1)).toBe(0)
  })

  it('forward then backward returns to the start (opposite directions truly are opposite)', () => {
    const ghosts = [ghost(3, 3, 0, 0), ghost(3, 3, 1, 1), ghost(3, 3, 2, 2), ghost(3, 3, 3, 3)]
    let i = 0
    i = cycleCandidateIndex(ghosts, i, 1)
    i = cycleCandidateIndex(ghosts, i, 1)
    i = cycleCandidateIndex(ghosts, i, -1)
    i = cycleCandidateIndex(ghosts, i, -1)
    expect(i).toBe(0)
  })

  it('never invents an index outside the group — only ever selects among ghosts sharing the cell', () => {
    const ghosts = [ghost(3, 3, 0, 0), ghost(3, 3, 2, 1), ghost(7, 7, 0, 2)]
    for (let i = 0; i < 20; i++) {
      const next = cycleCandidateIndex(ghosts, 0, 1)
      expect([0, 1]).toContain(next) // never 2 — that's a different cell
    }
  })

  it('an out-of-range index is a no-op', () => {
    const ghosts = [ghost(0, 0, 0, 0)]
    expect(cycleCandidateIndex(ghosts, 5, 1)).toBe(5)
    expect(cycleCandidateIndex(ghosts, -1, 1)).toBe(-1)
  })

  it('an empty ghost list is a no-op', () => {
    expect(cycleCandidateIndex([], 0, 1)).toBe(0)
  })
})
