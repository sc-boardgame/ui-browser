/**
 * combatHalfExtent.test.ts — Iteration 8 part one, milestone **D.4** (doc 04 §8; doc 07 §3's D.4
 * row: *"This is the cross-module test; it is not optional."*)
 *
 * Every other milestone tested its own slice. This one drives the real chain across all four and
 * checks the modules agree with each other:
 *
 * ```
 * state/combatStore.ts        assignSupport(unitId, row) / unassignSupport(unitId)      (A.2)
 *        │  mutates CombatState.staging / .skirmishes
 *        ▼
 * state/combatModel.ts        supportersBySide(state, row)                              (A.1)
 *        │  splits the flat supportingUnits list by owner, per row
 *        ▼
 * hud/combat/combatSceneLayout.ts   combatSlots(layoutInput)                             (A.3)
 *        │  -> CombatSlotTable.halfExtentX / cardColumnX / the card slots themselves
 *        ▼
 * hud/combat/combatSceneLayout.ts   combatPanLimit(halfExtentX, aspect, distance)        (A.3)
 * ```
 *
 * `hud/combat/fixtures/exampleBattle.ts` (E.1) is not driven directly — its own `exampleBattle.test.ts`
 * already asserts `combatPanLimit > 0`/`=== 0` for its two fixtures — but this file's `makeBattle()`
 * produces the same *shape* of `CombatState` E.1 does (asymmetric supporter counts, a unit sitting in
 * staging waiting to be dragged), so the chain exercised here is the one E.1's fixtures actually run
 * through in the live app.
 *
 * ## Only relationships, never literals
 *
 * The geometry constants in `combatSceneLayout.ts` are being retuned concurrently (a camera-fit pass
 * on a different file). Every assertion below is either a real function call (never a copied literal)
 * or a relationship — "moved", "grew", "unchanged", "crossed from 0 to positive" — so a retune of
 * `ROW_PITCH`/`SUPPORT_PITCH`/`CARD_PITCH`/the camera constants cannot break this file. In particular,
 * the doc 03 §5.1 fact that "0–2 supporters pan not at all, 3+ do" is never hardcoded as the number 3
 * — `findPanCrossover()` below derives whatever that threshold currently is from the real functions.
 *
 * ## Negative controls (the point of the exercise)
 *
 * 1. **Per-row `cardColumnX` instead of battle-wide.** Mirrors A.3's own negative control
 *    (`combatSceneLayout.test.ts`), but applied to a `CombatSlotTable` produced by a REAL
 *    `assignSupport()` call rather than a hand-built `CombatLayoutInput` — i.e. it proves the whole
 *    chain, not just `combatSlots` in isolation, would disagree if the "battle-wide" rule were
 *    accidentally reimplemented per-row somewhere downstream. Disagrees on exactly 4 of 12 card slots
 *    (the two untouched rows' 2 card kinds each) — structurally guaranteed by which rows are/aren't
 *    the max, regardless of the constants' current values.
 * 2. **`halfExtentX` that omits the card columns.** Shows the omission always understates the
 *    battlefield (cards are always the outermost thing, per A.3's own "outermost thing IS a card"
 *    test) and, in at least one case in range, would leave the pan rail wrongly hidden — the exact
 *    defect class doc 04 §8's key fact warns about ("halfExtentX ... includes the card columns and is
 *    the pan bound's input").
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { supportersBySide } from '../../state/combatModel'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import {
  CARD_PITCH,
  cardColumnX,
  combatCameraDistance,
  combatPanLimit,
  combatSlots,
} from './combatSceneLayout'
import type {
  CombatLayoutInput,
  CombatSide,
  CombatSkirmish,
  CombatSlot,
  CombatSlotTable,
  CombatState,
  CombatUnit,
} from './combatTypes'

// -------------------------------------------------------------------------------------------
// Helpers
// -------------------------------------------------------------------------------------------

const ATTACKER = 'p1'
const DEFENDER = 'p2'
const ASPECT = 16 / 9

function unit(id: string, owner: string): CombatUnit {
  return { id, owner, unitDefId: 'MARINE', race: 'terran', assist: false }
}

function cards() {
  return { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false }
}

/**
 * Builds a real `CombatState`: `viewerCounts[row]`/`opponentCounts[row]` pre-placed supporters per
 * row (both arrays must be the same length, one entry per skirmish), plus `extraStagingViewerIds`
 * left in the viewer's staging area, ready for `assignSupport`. The viewer is the DEFENDER, matching
 * `exampleBattle.ts`'s own deliberate choice (README D3).
 */
function makeBattle(
  viewerCounts: number[],
  opponentCounts: number[],
  extraStagingViewerIds: string[] = [],
): CombatState {
  if (viewerCounts.length !== opponentCounts.length) {
    throw new Error('makeBattle: viewerCounts/opponentCounts must be the same length')
  }
  const rowCount = viewerCounts.length
  const units: Record<string, CombatUnit> = {}
  const skirmishes: CombatSkirmish[] = []

  for (let row = 0; row < rowCount; row++) {
    const aFront = `a-front-${row}`
    const dFront = `d-front-${row}`
    units[aFront] = unit(aFront, ATTACKER)
    units[dFront] = unit(dFront, DEFENDER)

    const supportingUnits: string[] = []
    for (let i = 0; i < viewerCounts[row]; i++) {
      const id = `v-sup-${row}-${i}`
      units[id] = unit(id, DEFENDER)
      supportingUnits.push(id)
    }
    for (let i = 0; i < opponentCounts[row]; i++) {
      const id = `a-sup-${row}-${i}`
      units[id] = unit(id, ATTACKER)
      supportingUnits.push(id)
    }

    skirmishes.push({
      attackerUnit: aFront,
      defenderUnit: dFront,
      supportingUnits,
      attackerCards: cards(),
      defenderCards: cards(),
    })
  }

  for (const id of extraStagingViewerIds) units[id] = unit(id, DEFENDER)

  return {
    ...EMPTY_COMBAT_STATE,
    open: true,
    attacker: ATTACKER,
    defender: DEFENDER,
    viewer: DEFENDER,
    skirmishes,
    units,
    staging: { viewer: [...extraStagingViewerIds], opponent: [] },
  }
}

/** The SAME `CombatLayoutInput` derivation `CombatViewport.tsx`/`CombatDragGhost.tsx`/
 *  `CombatDragContext.tsx` each independently re-derive from the store — built here from the real,
 *  already-shipped `supportersBySide` (A.1), so this is chain link 1 -> 2, not a stand-in for it. */
function layoutInputFromState(state: CombatState): CombatLayoutInput {
  const rowCount = state.skirmishes.length
  const supportCounts: Record<CombatSide, number[]> = { viewer: [], opponent: [] }
  for (let row = 0; row < rowCount; row++) {
    const bySide = supportersBySide(state, row)
    supportCounts.viewer.push(bySide.viewer.length)
    supportCounts.opponent.push(bySide.opponent.length)
  }
  return { rowCount, supportCounts }
}

/** Chain link 2 -> 3, read straight off the live store. */
function tableFromStore(): CombatSlotTable {
  return combatSlots(layoutInputFromState(useCombatStore.getState()))
}

const of = (slots: CombatSlot[], side: CombatSide, kind: CombatSlot['kind']): CombatSlot[] =>
  slots.filter((s) => s.side === side && s.kind === kind)

function cardAt(slots: CombatSlot[], side: CombatSide, row: number, kind: CombatSlot['kind']) {
  const found = of(slots, side, kind).find((s) => s.row === row)
  if (!found) throw new Error(`cardAt: no ${kind} slot for side=${side} row=${row}`)
  return found
}

/** Scans supporter counts from 0 up until `combatPanLimit` first turns positive, for a battle whose
 *  every row has `m` supporters on the viewer side (so the scan measures the same quantity
 *  `combatSlots` would see from any one row being the max). Derives doc 03 §5.1's crossover from the
 *  real, currently-live constants rather than hardcoding the number the doc's prose states for
 *  today's tuning — the concurrent camera-fit retune must not be able to break this. */
function findPanCrossover(rowCount: number, aspect: number): number {
  const distance = combatCameraDistance(rowCount)
  for (let m = 0; m <= 40; m++) {
    const t = combatSlots({
      rowCount,
      supportCounts: { viewer: Array(rowCount).fill(m), opponent: Array(rowCount).fill(0) },
    })
    if (combatPanLimit(t.halfExtentX, aspect, distance) > 0) return m
  }
  throw new Error(
    'findPanCrossover: combatPanLimit never exceeded 0 for m in [0, 40] — the geometry constants ' +
      'moved far enough that this test needs a wider scan range, not that the chain is broken.',
  )
}

const ROW_COUNT = 3

const INITIAL_SNAPSHOT = useCombatStore.getState()

beforeEach(() => {
  useCombatStore.setState(INITIAL_SNAPSHOT, true)
})

// -------------------------------------------------------------------------------------------
// The acceptance line, driven through the real store
// -------------------------------------------------------------------------------------------

describe('D.4 acceptance: assigning a third supporter to the widest row (doc 04 §8, doc 07 §3)', () => {
  it('moves cardColumnX battle-wide, moves the card slots of UNTOUCHED rows with it, and grows halfExtentX', () => {
    // Row 0 already has 2 viewer supporters and is the widest; rows 1/2 have none. One more viewer
    // unit sits in staging, ready to become the third. Opponent stays flat at 0 throughout, so the
    // viewer side alone drives halfExtentX both before and after.
    const before = makeBattle([2, 0, 0], [0, 0, 0], ['v-extra'])
    useCombatStore.getState().openCombat(before)

    const table0 = tableFromStore()
    expect(of(table0.slots, 'viewer', 'support')).toHaveLength(2)
    // Battle-wide alignment BEFORE the drop: rows 1 and 2 have zero supporters of their own, yet
    // their card columns already sit at cardColumnX(2) — the max, not their own row's count.
    for (const row of [0, 1, 2]) {
      expect(cardAt(table0.slots, 'viewer', row, 'standardCard').position[0]).toBeCloseTo(
        cardColumnX(2),
        10,
      )
    }

    useCombatStore.getState().assignSupport('v-extra', 0)

    const stateAfter = useCombatStore.getState()
    expect(stateAfter.staging.viewer).not.toContain('v-extra') // chain link 1: it left staging
    expect(stateAfter.skirmishes[0].supportingUnits).toContain('v-extra') // ...and joined row 0
    expect(supportersBySide(stateAfter, 0).viewer.map((u) => u.id)).toContain('v-extra') // chain link 2

    const table1 = tableFromStore()
    expect(of(table1.slots, 'viewer', 'support')).toHaveLength(3)

    // chain link 3: EVERY viewer row's card columns moved to cardColumnX(3) — including rows 1 and 2,
    // whose OWN supporter count never changed. This is the "battle-wide, not per-row" content of the
    // acceptance line; a per-row implementation would leave rows 1/2 exactly where they were.
    for (const row of [0, 1, 2]) {
      const std = cardAt(table1.slots, 'viewer', row, 'standardCard')
      const rei = cardAt(table1.slots, 'viewer', row, 'reinforcementCard')
      expect(std.position[0]).toBeCloseTo(cardColumnX(3), 10)
      expect(rei.position[0]).toBeCloseTo(cardColumnX(3) + CARD_PITCH, 10)
      // ...and moved outward relative to where it stood before, on the untouched rows too.
      const stdBefore = cardAt(table0.slots, 'viewer', row, 'standardCard')
      expect(std.position[0]).toBeGreaterThan(stdBefore.position[0])
    }

    // Opponent never changed — its card columns must not have moved at all.
    for (const row of [0, 1, 2]) {
      const before1 = cardAt(table0.slots, 'opponent', row, 'standardCard').position[0]
      const after1 = cardAt(table1.slots, 'opponent', row, 'standardCard').position[0]
      expect(after1).toBeCloseTo(before1, 12)
    }

    // halfExtentX grew, and combatPanLimit did not shrink.
    const distance = combatCameraDistance(table1.rowCount)
    const limit0 = combatPanLimit(table0.halfExtentX, ASPECT, distance)
    const limit1 = combatPanLimit(table1.halfExtentX, ASPECT, distance)
    expect(table1.halfExtentX).toBeGreaterThan(table0.halfExtentX)
    expect(limit1).toBeGreaterThanOrEqual(limit0)
  })

  it('NEGATIVE CONTROL: a per-row cardColumnX disagrees on 4 of the 12 card slots of the real post-drop state', () => {
    const before = makeBattle([2, 0, 0], [0, 0, 0], ['v-extra'])
    useCombatStore.getState().openCombat(before)
    useCombatStore.getState().assignSupport('v-extra', 0)

    const layoutInput = layoutInputFromState(useCombatStore.getState())
    const table = combatSlots(layoutInput)
    const cardSlots = table.slots.filter(
      (s) => s.kind === 'standardCard' || s.kind === 'reinforcementCard',
    )
    expect(cardSlots).toHaveLength(12) // 3 rows x 2 sides x 2 card kinds

    let disagreed = 0
    const agreedOn: CombatSlot[] = []
    for (const s of cardSlots) {
      const perRowCount = layoutInput.supportCounts[s.side][s.row]
      // The WRONG rule: per-row supporter count instead of the battle-wide max for that side.
      const wrong = s.kind === 'standardCard' ? cardColumnX(perRowCount) : cardColumnX(perRowCount) + CARD_PITCH
      if (Math.abs(Math.abs(s.position[0]) - wrong) > 1e-9) disagreed++
      else agreedOn.push(s)
    }

    expect(disagreed).toBe(4)
    expect(agreedOn).toHaveLength(8)
    // The agreements are exactly: the opponent's 6 card slots (flat at 0 supporters everywhere, so
    // per-row === battle-wide max there) and viewer row 0's 2 card slots (row 0 IS the widest row,
    // so per-row === battle-wide there too). If this test found 0 disagreements, the "battle-wide"
    // rule would be provably inert — see combatSceneLayout.test.ts's own version of this control.
    expect(agreedOn.filter((s) => s.side === 'opponent')).toHaveLength(6)
    expect(agreedOn.filter((s) => s.side === 'viewer' && s.row === 0)).toHaveLength(2)
    expect(agreedOn.some((s) => s.side === 'viewer' && s.row !== 0)).toBe(false)
  })
})

// -------------------------------------------------------------------------------------------
// Non-identity: it matters WHICH row is widest
// -------------------------------------------------------------------------------------------

describe('non-identity: adding a supporter to a non-widest row does not move the card columns', () => {
  it('leaves cardColumnX, halfExtentX and combatPanLimit exactly unchanged', () => {
    // Row 0 is the widest (3); row 1 gains a supporter but stays below row 0's count.
    const before = makeBattle([3, 0, 0], [0, 0, 0], ['v-extra'])
    useCombatStore.getState().openCombat(before)
    const table0 = tableFromStore()
    const distance = combatCameraDistance(table0.rowCount)
    const limit0 = combatPanLimit(table0.halfExtentX, ASPECT, distance)

    useCombatStore.getState().assignSupport('v-extra', 1) // NOT the widest row

    const table1 = tableFromStore()
    expect(of(table1.slots, 'viewer', 'support').filter((s) => s.row === 1)).toHaveLength(1) // it did land

    for (const row of [0, 1, 2]) {
      const before1 = cardAt(table0.slots, 'viewer', row, 'standardCard').position[0]
      const after1 = cardAt(table1.slots, 'viewer', row, 'standardCard').position[0]
      expect(after1).toBeCloseTo(before1, 12)
    }
    expect(table1.halfExtentX).toBeCloseTo(table0.halfExtentX, 12)
    expect(combatPanLimit(table1.halfExtentX, ASPECT, distance)).toBeCloseTo(limit0, 12)
  })
})

describe('non-identity: which row counts as "the widest" changes as supporters are added', () => {
  it('tracks whichever row currently holds the max, not a fixed row', () => {
    // Row 2 starts as the widest (3); row 0 starts behind (1) and receives three drops in a row,
    // one at a time, from staging. cardColumnX must track max(row0, 3) at every step — including
    // the step where row 0 overtakes row 2 as the new widest row.
    const before = makeBattle([1, 0, 3], [0, 0, 0], ['x0', 'x1', 'x2'])
    useCombatStore.getState().openCombat(before)

    const expectRowsAt = (expectedMax: number) => {
      const t = tableFromStore()
      for (const row of [0, 1, 2]) {
        expect(cardAt(t.slots, 'viewer', row, 'standardCard').position[0]).toBeCloseTo(
          cardColumnX(expectedMax),
          10,
        )
      }
    }

    expectRowsAt(3) // row 2 (3) still the max; row 0 (1) hasn't caught up yet

    useCombatStore.getState().assignSupport('x0', 0) // row 0: 1 -> 2, row 2 (3) still the max
    expectRowsAt(3)

    useCombatStore.getState().assignSupport('x1', 0) // row 0: 2 -> 3, TIES row 2
    expectRowsAt(3)

    useCombatStore.getState().assignSupport('x2', 0) // row 0: 3 -> 4, now the NEW widest row
    expectRowsAt(4)
  })
})

// -------------------------------------------------------------------------------------------
// Asymmetric sides: a viewer-only change must not disturb the opponent's geometry
// -------------------------------------------------------------------------------------------

describe('asymmetric sides: the opponent is untouched by a viewer-only assignSupport', () => {
  it('opponent card slot positions are bit-for-bit unchanged while the viewer\'s move', () => {
    // Opponent has its OWN asymmetric shape (row 2 is its widest, at 2) that never changes.
    const before = makeBattle([2, 0, 0], [1, 0, 2], ['v-extra'])
    useCombatStore.getState().openCombat(before)
    const table0 = tableFromStore()

    useCombatStore.getState().assignSupport('v-extra', 0)
    const table1 = tableFromStore()

    for (const row of [0, 1, 2]) {
      for (const kind of ['standardCard', 'reinforcementCard'] as const) {
        const before1 = cardAt(table0.slots, 'opponent', row, kind).position
        const after1 = cardAt(table1.slots, 'opponent', row, kind).position
        expect(after1[0]).toBeCloseTo(before1[0], 12)
        expect(after1[2]).toBeCloseTo(before1[2], 12)
      }
    }
    // Contrast: the viewer's DID move, so this isn't just "nothing in the whole table changed".
    const viewerBefore = cardAt(table0.slots, 'viewer', 1, 'standardCard').position[0]
    const viewerAfter = cardAt(table1.slots, 'viewer', 1, 'standardCard').position[0]
    expect(viewerAfter).toBeGreaterThan(viewerBefore)
  })
})

// -------------------------------------------------------------------------------------------
// Monotonic direction, and full reversibility through unassignSupport
// -------------------------------------------------------------------------------------------

describe('monotonic direction: more supporters -> halfExtentX/combatPanLimit non-decreasing, and reversible', () => {
  it('assignSupport five times grows both values monotonically; unassignSupport in reverse restores them exactly', () => {
    const extras = ['x0', 'x1', 'x2', 'x3', 'x4']
    const before = makeBattle(
      Array(ROW_COUNT).fill(0),
      Array(ROW_COUNT).fill(0),
      extras,
    )
    useCombatStore.getState().openCombat(before)
    const distance = combatCameraDistance(ROW_COUNT)

    const halfExtents: number[] = [tableFromStore().halfExtentX]
    const panLimits: number[] = [combatPanLimit(halfExtents[0], ASPECT, distance)]

    for (const id of extras) {
      useCombatStore.getState().assignSupport(id, 0)
      const t = tableFromStore()
      halfExtents.push(t.halfExtentX)
      panLimits.push(combatPanLimit(t.halfExtentX, ASPECT, distance))
    }

    for (let i = 1; i < halfExtents.length; i++) {
      expect(halfExtents[i]).toBeGreaterThanOrEqual(halfExtents[i - 1])
      expect(panLimits[i]).toBeGreaterThanOrEqual(panLimits[i - 1])
    }
    expect(halfExtents[halfExtents.length - 1]).toBeGreaterThan(halfExtents[0]) // genuine growth, not a flat line

    // Now reverse it, one unassignSupport at a time, in the opposite order.
    const halfExtentsBack: number[] = [halfExtents[halfExtents.length - 1]]
    const panLimitsBack: number[] = [panLimits[panLimits.length - 1]]
    for (const id of [...extras].reverse()) {
      useCombatStore.getState().unassignSupport(id)
      const t = tableFromStore()
      halfExtentsBack.push(t.halfExtentX)
      panLimitsBack.push(combatPanLimit(t.halfExtentX, ASPECT, distance))
    }

    for (let i = 1; i < halfExtentsBack.length; i++) {
      expect(halfExtentsBack[i]).toBeLessThanOrEqual(halfExtentsBack[i - 1])
      expect(panLimitsBack[i]).toBeLessThanOrEqual(panLimitsBack[i - 1])
    }
    // Full round trip lands EXACTLY back where it started.
    expect(halfExtentsBack[halfExtentsBack.length - 1]).toBeCloseTo(halfExtents[0], 12)
    expect(panLimitsBack[panLimitsBack.length - 1]).toBeCloseTo(panLimits[0], 12)

    const finalState = useCombatStore.getState()
    expect(finalState.skirmishes[0].supportingUnits).toEqual([])
    for (const id of extras) expect(finalState.staging.viewer).toContain(id)
  })
})

// -------------------------------------------------------------------------------------------
// The pan crossover — derived, never hardcoded (doc 04 §8's explicit instruction)
// -------------------------------------------------------------------------------------------

describe('combatPanLimit crosses from 0 to positive at a threshold DERIVED from the live geometry', () => {
  it('crossing the derived threshold on the widest row flips the pan rail from hidden to visible', () => {
    const crossover = findPanCrossover(ROW_COUNT, ASPECT)
    // An empty/tiny battle never needs to pan — if this ever failed, MIN_HALF_EXTENT or
    // COMBAT_PAN_MARGIN moved into genuinely strange territory, worth knowing about on its own.
    expect(crossover).toBeGreaterThan(0)

    const before = makeBattle([crossover - 1, 0, 0], [0, 0, 0], ['v-extra'])
    useCombatStore.getState().openCombat(before)
    const table0 = tableFromStore()
    const distance = combatCameraDistance(table0.rowCount)
    expect(combatPanLimit(table0.halfExtentX, ASPECT, distance)).toBe(0)

    useCombatStore.getState().assignSupport('v-extra', 0) // row 0 now has exactly `crossover` supporters
    const table1 = tableFromStore()
    expect(combatPanLimit(table1.halfExtentX, ASPECT, distance)).toBeGreaterThan(0)
  })
})

// -------------------------------------------------------------------------------------------
// Negative control: halfExtentX that omits the card columns
// -------------------------------------------------------------------------------------------

describe('NEGATIVE CONTROL: halfExtentX computed from units alone, omitting the card columns', () => {
  it('always understates the battlefield, and would leave the pan rail wrongly hidden in at least one case', () => {
    const distance = combatCameraDistance(ROW_COUNT)
    let disagreements = 0
    let foundHiddenRailCase = false

    for (let m = 0; m <= 12; m++) {
      const t = combatSlots({
        rowCount: ROW_COUNT,
        supportCounts: { viewer: Array(ROW_COUNT).fill(m), opponent: Array(ROW_COUNT).fill(0) },
      })
      const unitOnlyHalfExtent = Math.max(
        ...t.slots
          .filter((s) => s.kind === 'frontline' || s.kind === 'support')
          .map((s) => Math.abs(s.position[0]) + s.half[0]),
      )
      expect(unitOnlyHalfExtent).toBeLessThan(t.halfExtentX)
      disagreements++

      const correctLimit = combatPanLimit(t.halfExtentX, ASPECT, distance)
      const wrongLimit = combatPanLimit(unitOnlyHalfExtent, ASPECT, distance)
      expect(wrongLimit).toBeLessThanOrEqual(correctLimit) // the wrong rule never OVER-states the need to pan
      if (correctLimit > 0 && wrongLimit === 0) foundHiddenRailCase = true
    }

    expect(disagreements).toBe(13) // every m from 0 to 12 disagrees — cards are always the outermost thing
    expect(foundHiddenRailCase).toBe(true) // proof this is a materially wrong pan decision, not just a smaller number
  })
})
