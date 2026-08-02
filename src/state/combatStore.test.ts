/**
 * combatStore.test.ts — Iteration 8 part one, milestone A.2 (doc 07 §3's A.2 row + doc 08 §5.1's
 * H3 mandate).
 *
 * What this file proves, each pinned to a specific acceptance line:
 *  - `selectStaging`/`selectHand` return the exact same array reference across two calls against an
 *    unchanged store (H3 — the crash-class defect this milestone is most likely to ship).
 *  - `assignSupport` moving a unit already in another row is ONE store update, not two, asserted
 *    by counting subscriber notifications.
 *  - `assignSupport` re-dropping onto the row a unit is already in is a no-op: ZERO notifications
 *    and the state comes back referentially unchanged.
 *  - `close()` preserves every field but `open`.
 *  - `assignSupport`/`unassignSupport` round-trip, and a unit appears exactly once across
 *    staging + skirmishes at every step (CBT-BG-070's invariant).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CardId } from '../engine/types'
import type { CombatSkirmish, CombatState, CombatUnit } from '../hud/combat/combatTypes'
import { EMPTY_COMBAT_STATE, selectHand, selectStaging, useCombatStore } from './combatStore'

function unit(id: string, owner: string): CombatUnit {
  return { id, owner, unitDefId: 'MARINE', race: 'terran', assist: false }
}

function skirmish(
  attackerUnit: string,
  defenderUnit: string,
  supportingUnits: string[] = [],
): CombatSkirmish {
  return {
    attackerUnit,
    defenderUnit,
    supportingUnits,
    attackerCards: { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false },
    defenderCards: { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false },
  }
}

/** A small, self-consistent battle: 2 skirmish rows, 2 viewer supporters in staging, one
 *  opponent supporter pre-placed in row 0. Every unit id appears exactly once across
 *  staging + front line + supporters, mirroring the real fixture's invariant (CBT-BG-070) on a
 *  much smaller scale so tests stay easy to read. */
function makeBattle(): CombatState {
  const ATTACKER = 'p1'
  const DEFENDER = 'p2'
  return {
    open: true,
    step: 'ASSIGN_SUPPORT',
    awaiting: null,
    planetId: 'tarsonis',
    areaIndex: 0,
    attacker: ATTACKER,
    defender: DEFENDER,
    // Viewer is the defender, matching the real fixture's deliberate choice (README D3).
    viewer: DEFENDER,
    skirmishes: [
      skirmish('a-front-0', 'd-front-0', ['a-support-0']),
      skirmish('a-front-1', 'd-front-1', []),
    ],
    units: {
      'a-front-0': unit('a-front-0', ATTACKER),
      'a-front-1': unit('a-front-1', ATTACKER),
      'a-support-0': unit('a-support-0', ATTACKER),
      'd-front-0': unit('d-front-0', DEFENDER),
      'd-front-1': unit('d-front-1', DEFENDER),
      'd-staging-0': unit('d-staging-0', DEFENDER),
      'd-staging-1': unit('d-staging-1', DEFENDER),
    },
    staging: { viewer: ['d-staging-0', 'd-staging-1'], opponent: [] },
    hands: { viewer: [1 as CardId, 2 as CardId], opponentCount: 3 },
    modules: { viewer: [], opponent: [] },
    resolvedRows: [], // [Wave 2, W2.0 skeleton] required field; F.2 owns this file
  }
}

/** Every unit id in `units` appears in exactly one of: staging (either side), a front-line slot,
 *  or a supportingUnits list — CBT-BG-070's invariant, re-checked after every mutation below. */
function participationCounts(state: CombatState): Record<string, number> {
  const counts: Record<string, number> = {}
  // [Wave 2, W2.0 skeleton] `null` is now a legal front-line value (an unpaired row, doc 09 §3.2);
  // an unpaired slot participates zero times, which is what this invariant already means. F.2 owns
  // this file and its real phase coverage.
  const bump = (id: string | null) => {
    if (id === null) return
    counts[id] = (counts[id] ?? 0) + 1
  }
  state.staging.viewer.forEach(bump)
  state.staging.opponent.forEach(bump)
  for (const sk of state.skirmishes) {
    bump(sk.attackerUnit)
    bump(sk.defenderUnit)
    sk.supportingUnits.forEach(bump)
  }
  return counts
}

// Captured once, before any test mutates the store — a full snapshot (state + actions) to reset
// to. `useCombatStore.setState(EMPTY_COMBAT_STATE, true)` would work for the STATE fields but
// would replace the actions away entirely (`EMPTY_COMBAT_STATE` is state-only), so resetting must
// go through a snapshot that still carries `openCombat`/`close`/`assignSupport`/`unassignSupport`.
const INITIAL_STORE_SNAPSHOT = useCombatStore.getState()

beforeEach(() => {
  useCombatStore.setState(INITIAL_STORE_SNAPSHOT, true)
})

describe('EMPTY_COMBAT_STATE / initial store', () => {
  it('starts closed', () => {
    expect(useCombatStore.getState().open).toBe(false)
  })
})

describe('openCombat / close', () => {
  it('openCombat seeds the whole state and forces open true', () => {
    const battle = makeBattle()
    useCombatStore.getState().openCombat({ ...battle, open: false })
    const state = useCombatStore.getState()
    expect(state.open).toBe(true)
    expect(state.planetId).toBe('tarsonis')
    expect(state.skirmishes).toBe(battle.skirmishes)
  })

  it('close() only flips open — every other field is preserved', () => {
    useCombatStore.getState().openCombat(makeBattle())
    useCombatStore.getState().assignSupport('d-staging-0', 0)
    const beforeClose = useCombatStore.getState()

    useCombatStore.getState().close()
    const afterClose = useCombatStore.getState()

    expect(afterClose.open).toBe(false)
    // Everything else is byte-identical, not just deep-equal — close() must not even touch these
    // fields, let alone recompute them.
    expect(afterClose.skirmishes).toBe(beforeClose.skirmishes)
    expect(afterClose.staging).toBe(beforeClose.staging)
    expect(afterClose.units).toBe(beforeClose.units)
    expect(afterClose.hands).toBe(beforeClose.hands)

    // "Reopening shows the board exactly as it was": reading the state again (without calling
    // openCombat again) shows the mutated board.
    expect(afterClose.skirmishes[0].supportingUnits).toContain('d-staging-0')
  })
})

describe('selectStaging — H3 referential equality', () => {
  it('returns the exact same array reference on two calls against an unchanged store', () => {
    useCombatStore.getState().openCombat(makeBattle())
    const state = useCombatStore.getState()

    const first = selectStaging(state, 'viewer')
    const second = selectStaging(state, 'viewer')
    expect(first).toBe(second)
    expect(first).toEqual([unit('d-staging-0', 'p2'), unit('d-staging-1', 'p2')])
  })

  it('recomputes only when the underlying id array actually changes', () => {
    useCombatStore.getState().openCombat(makeBattle())
    const before = selectStaging(useCombatStore.getState(), 'viewer')

    useCombatStore.getState().assignSupport('d-staging-0', 0)
    const after = selectStaging(useCombatStore.getState(), 'viewer')

    expect(after).not.toBe(before)
    expect(after.map((u) => u.id)).toEqual(['d-staging-1'])

    // The untouched side's staging array kept its identity, so its resolution is still cached —
    // proof the memoization is keyed per-array, not per-call.
    const opponentBefore = selectStaging(useCombatStore.getState(), 'opponent')
    const opponentAfter = selectStaging(useCombatStore.getState(), 'opponent')
    expect(opponentBefore).toBe(opponentAfter)
  })

  it('is stable for the shared empty-staging constant too', () => {
    const a = selectStaging(EMPTY_COMBAT_STATE, 'viewer')
    const b = selectStaging(EMPTY_COMBAT_STATE, 'viewer')
    expect(a).toBe(b)
    expect(a).toEqual([])
  })
})

describe('selectHand — H3 referential equality', () => {
  it('returns the exact same array reference on two calls against an unchanged store', () => {
    useCombatStore.getState().openCombat(makeBattle())
    const state = useCombatStore.getState()

    const first = selectHand(state)
    const second = selectHand(state)
    expect(first).toBe(second)
    expect(first).toEqual([1, 2])
  })
})

describe('assignSupport — one update, not remove-then-add', () => {
  it('moving a unit already in another row notifies subscribers exactly once', () => {
    useCombatStore.getState().openCombat(makeBattle())
    // a-support-0 starts in row 0; move it to row 1.
    const listener = vi.fn()
    const unsubscribe = useCombatStore.subscribe(listener)

    useCombatStore.getState().assignSupport('a-support-0', 1)

    unsubscribe()
    expect(listener).toHaveBeenCalledTimes(1)

    const state = useCombatStore.getState()
    expect(state.skirmishes[0].supportingUnits).not.toContain('a-support-0')
    expect(state.skirmishes[1].supportingUnits).toContain('a-support-0')
  })

  it('moving a unit out of staging into a row notifies subscribers exactly once', () => {
    useCombatStore.getState().openCombat(makeBattle())
    const listener = vi.fn()
    const unsubscribe = useCombatStore.subscribe(listener)

    useCombatStore.getState().assignSupport('d-staging-0', 1)

    unsubscribe()
    expect(listener).toHaveBeenCalledTimes(1)

    const state = useCombatStore.getState()
    expect(state.staging.viewer).not.toContain('d-staging-0')
    expect(state.skirmishes[1].supportingUnits).toContain('d-staging-0')
  })

  it('re-dropping onto the row a unit is already in is a referentially-unchanged no-op', () => {
    useCombatStore.getState().openCombat(makeBattle())
    const before = useCombatStore.getState()
    const listener = vi.fn()
    const unsubscribe = useCombatStore.subscribe(listener)

    useCombatStore.getState().assignSupport('a-support-0', 0)

    unsubscribe()
    expect(listener).not.toHaveBeenCalled()
    expect(useCombatStore.getState()).toBe(before)
  })

  it('permits a third supporter into a row — D4, nothing is enforced', () => {
    useCombatStore.getState().openCombat(makeBattle())
    useCombatStore.getState().assignSupport('d-staging-0', 0)
    useCombatStore.getState().assignSupport('d-staging-1', 0)

    const row0 = useCombatStore.getState().skirmishes[0]
    expect(row0.supportingUnits).toEqual(
      expect.arrayContaining(['a-support-0', 'd-staging-0', 'd-staging-1']),
    )
    expect(row0.supportingUnits).toHaveLength(3)
  })
})

describe('assignSupport / unassignSupport — round trip and the participation invariant', () => {
  it('round-trips a unit from staging to a row and back', () => {
    useCombatStore.getState().openCombat(makeBattle())
    const initialCounts = participationCounts(useCombatStore.getState())
    expect(Object.values(initialCounts).every((n) => n === 1)).toBe(true)

    useCombatStore.getState().assignSupport('d-staging-0', 1)
    let state = useCombatStore.getState()
    expect(state.staging.viewer).not.toContain('d-staging-0')
    expect(state.skirmishes[1].supportingUnits).toContain('d-staging-0')
    expect(Object.values(participationCounts(state)).every((n) => n === 1)).toBe(true)

    useCombatStore.getState().unassignSupport('d-staging-0')
    state = useCombatStore.getState()
    expect(state.staging.viewer).toContain('d-staging-0')
    expect(state.skirmishes[1].supportingUnits).not.toContain('d-staging-0')
    expect(Object.values(participationCounts(state)).every((n) => n === 1)).toBe(true)
  })

  it('unassignSupport moves a pre-placed opponent supporter back to the opponent staging side', () => {
    useCombatStore.getState().openCombat(makeBattle())
    useCombatStore.getState().unassignSupport('a-support-0')

    const state = useCombatStore.getState()
    expect(state.staging.opponent).toContain('a-support-0')
    expect(state.skirmishes[0].supportingUnits).not.toContain('a-support-0')
  })

  it('unassignSupport on a unit that is not a placed supporter is a referentially-unchanged no-op', () => {
    useCombatStore.getState().openCombat(makeBattle())
    const before = useCombatStore.getState()
    const listener = vi.fn()
    const unsubscribe = useCombatStore.subscribe(listener)

    useCombatStore.getState().unassignSupport('d-staging-0') // already in staging

    unsubscribe()
    expect(listener).not.toHaveBeenCalled()
    expect(useCombatStore.getState()).toBe(before)
  })

  it('moving between two rows keeps untouched rows referentially unchanged', () => {
    useCombatStore.getState().openCombat(makeBattle())
    const before = useCombatStore.getState()

    useCombatStore.getState().assignSupport('d-staging-0', 1)
    const after = useCombatStore.getState()

    // Row 0 was neither the source nor the target of this move.
    expect(after.skirmishes[0]).toBe(before.skirmishes[0])
    expect(after.skirmishes[1]).not.toBe(before.skirmishes[1])
  })
})
