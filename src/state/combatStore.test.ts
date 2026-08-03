/**
 * combatStore.test.ts — Iteration 8 part one, milestone A.2 (doc 07 §3's A.2 row + doc 08 §5.1's
 * H3 mandate); extended in wave 2 by **F.2** (doc 09 §3.4 / doc 10 F.2).
 *
 * What this file proves, each pinned to a specific acceptance line:
 *  - `selectStaging`/`selectHand` return the exact same array reference across two calls against an
 *    unchanged store (H3 — the crash-class defect this milestone is most likely to ship), including
 *    after the wave-2 phase actions run.
 *  - `assignSupport` moving a unit already in another row is ONE store update, not two, asserted
 *    by counting subscriber notifications.
 *  - `assignSupport` re-dropping onto the row a unit is already in is a no-op: ZERO notifications
 *    and the state comes back referentially unchanged.
 *  - `close()` preserves every field but `open`, including the wave-2 phase fields.
 *  - `assignSupport`/`unassignSupport` round-trip, and a unit appears exactly once across
 *    staging + skirmishes at every step (CBT-BG-070's invariant).
 *  - **Wave 2:** `pairSkirmish`/`unpairSkirmish` (front-line placement, one update, displaced-unit
 *    bookkeeping); `placeCombatCard`/`unplaceCombatCard` (card placement, same one-update
 *    discipline); `resolveSkirmish` (idempotent, one row at a time); and the centerpiece —
 *    `confirmPhase()` driven through the full six-turn sequence of doc 09 §1.3's table, asserting
 *    `step`/`awaiting`/`actingBattleSide`/`actingSide` at every stage, including the deliberately
 *    stale `awaiting` doc 09 §1.2 documents.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CardId } from '../engine/types'
import { COMBAT_STEP6_FIRST_PLACER } from '../hud/combat/combatTypes'
import type {
  CombatBattleSide,
  CombatBattleStep,
  CombatSkirmish,
  CombatState,
  CombatUnit,
} from '../hud/combat/combatTypes'
import { actingBattleSide, actingSide, arrangementComplete } from './combatModel'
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

function emptyCards() {
  return { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false }
}

/**
 * [Wave 2, F.2] A self-consistent battle at the true start of the phased flow —
 * `ESTABLISH_SKIRMISHES`, nothing placed at all (doc 09 §3.2's *"no units or combat cards placed
 * by default"*): every unit sits in staging, both skirmish rows are fully empty (`attackerUnit`/
 * `defenderUnit` both `null`).
 *
 * Viewer is the DEFENDER, the same deliberate D3 stress case `makeBattle()`/`EXAMPLE_BATTLE` use —
 * so the attacker (who acts in 4 of the 6 turns, doc 09 §1.3) is the 'opponent' screen side, and
 * `awaiting` starts at the engine's own stale leftover value, `'DEFENDER'` (doc 09 §1.2), exactly as
 * `EXAMPLE_BATTLE` ships it: a live negative control for any code that reads `awaiting` naively.
 */
function phaseBattle(): CombatState {
  const ATTACKER = 'p1'
  const DEFENDER = 'p2'
  return {
    open: true,
    step: 'ESTABLISH_SKIRMISHES',
    awaiting: 'DEFENDER',
    planetId: 'tarsonis',
    areaIndex: 0,
    attacker: ATTACKER,
    defender: DEFENDER,
    viewer: DEFENDER,
    skirmishes: [
      {
        attackerUnit: null,
        defenderUnit: null,
        supportingUnits: [],
        attackerCards: emptyCards(),
        defenderCards: emptyCards(),
      },
      {
        attackerUnit: null,
        defenderUnit: null,
        supportingUnits: [],
        attackerCards: emptyCards(),
        defenderCards: emptyCards(),
      },
    ],
    units: {
      'a-front-0': unit('a-front-0', ATTACKER),
      'a-front-1': unit('a-front-1', ATTACKER),
      'a-supp-0': unit('a-supp-0', ATTACKER),
      'd-front-0': unit('d-front-0', DEFENDER),
      'd-front-1': unit('d-front-1', DEFENDER),
      'd-supp-0': unit('d-supp-0', DEFENDER),
    },
    staging: {
      viewer: ['d-front-0', 'd-front-1', 'd-supp-0'],
      opponent: ['a-front-0', 'a-front-1', 'a-supp-0'],
    },
    hands: { viewer: [10 as CardId, 11 as CardId], opponentCount: 2 },
    modules: { viewer: [], opponent: [] },
    resolvedRows: [],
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

  it('step cold-start is ESTABLISH_SKIRMISHES — a regression there would skip turn 1 silently', () => {
    expect(EMPTY_COMBAT_STATE.step).toBe('ESTABLISH_SKIRMISHES')
  })

  it('awaiting cold-start is null', () => {
    expect(EMPTY_COMBAT_STATE.awaiting).toBeNull()
  })

  it('resolvedRows cold-start is an empty array', () => {
    expect(EMPTY_COMBAT_STATE.resolvedRows).toEqual([])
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

// ===================================================================================================
// Wave 2 (doc 09 §3 / doc 10 F.2) — the phase actions
// ===================================================================================================

describe('pairSkirmish / unpairSkirmish — front-line placement (ESTABLISH_SKIRMISHES)', () => {
  it('moves a unit from staging into an empty front-line slot, one update', () => {
    useCombatStore.getState().openCombat(phaseBattle())
    const listener = vi.fn()
    const unsubscribe = useCombatStore.subscribe(listener)

    useCombatStore.getState().pairSkirmish('a-front-0', 0)

    unsubscribe()
    expect(listener).toHaveBeenCalledTimes(1)
    const state = useCombatStore.getState()
    expect(state.skirmishes[0].attackerUnit).toBe('a-front-0')
    expect(state.staging.opponent).not.toContain('a-front-0')
  })

  it('pairs a DEFENDER unit into defenderUnit, and an ATTACKER unit into attackerUnit, independently', () => {
    useCombatStore.getState().openCombat(phaseBattle())
    useCombatStore.getState().pairSkirmish('d-front-0', 0)
    useCombatStore.getState().pairSkirmish('a-front-0', 0)

    const state = useCombatStore.getState()
    expect(state.skirmishes[0].defenderUnit).toBe('d-front-0')
    expect(state.skirmishes[0].attackerUnit).toBe('a-front-0')
    expect(state.staging.viewer).not.toContain('d-front-0')
    expect(state.staging.opponent).not.toContain('a-front-0')
  })

  it('pairing into a row whose own side is already filled REPLACES that unit and returns the displaced one to its owner staging, in one update', () => {
    useCombatStore.getState().openCombat(phaseBattle())
    useCombatStore.getState().pairSkirmish('a-front-0', 0)

    const listener = vi.fn()
    const unsubscribe = useCombatStore.subscribe(listener)
    useCombatStore.getState().pairSkirmish('a-front-1', 0)
    unsubscribe()

    expect(listener).toHaveBeenCalledTimes(1)
    const state = useCombatStore.getState()
    expect(state.skirmishes[0].attackerUnit).toBe('a-front-1')
    expect(state.staging.opponent).toContain('a-front-0') // displaced back to ITS owner's staging
    expect(state.staging.opponent).not.toContain('a-front-1')
  })

  it('pairing a unit already at that exact row/side is a referentially-unchanged no-op', () => {
    useCombatStore.getState().openCombat(phaseBattle())
    useCombatStore.getState().pairSkirmish('a-front-0', 0)
    const before = useCombatStore.getState()

    const listener = vi.fn()
    const unsubscribe = useCombatStore.subscribe(listener)
    useCombatStore.getState().pairSkirmish('a-front-0', 0)
    unsubscribe()

    expect(listener).not.toHaveBeenCalled()
    expect(useCombatStore.getState()).toBe(before)
  })

  it('re-pairing an already-placed unit to a different row moves it, vacating the old row', () => {
    useCombatStore.getState().openCombat(phaseBattle())
    useCombatStore.getState().pairSkirmish('a-front-0', 0)

    useCombatStore.getState().pairSkirmish('a-front-0', 1)

    const state = useCombatStore.getState()
    expect(state.skirmishes[0].attackerUnit).toBeNull()
    expect(state.skirmishes[1].attackerUnit).toBe('a-front-0')
  })

  it('an out-of-range row is a no-op', () => {
    useCombatStore.getState().openCombat(phaseBattle())
    const before = useCombatStore.getState()
    useCombatStore.getState().pairSkirmish('a-front-0', 99)
    expect(useCombatStore.getState()).toBe(before)
  })

  it('unpairSkirmish returns a placed front-line unit to its own owner staging; an unplaced unit is a no-op', () => {
    useCombatStore.getState().openCombat(phaseBattle())
    useCombatStore.getState().pairSkirmish('d-front-0', 0)

    useCombatStore.getState().unpairSkirmish('d-front-0')
    const state = useCombatStore.getState()
    expect(state.skirmishes[0].defenderUnit).toBeNull()
    expect(state.staging.viewer).toContain('d-front-0')

    const before = useCombatStore.getState()
    const listener = vi.fn()
    const unsubscribe = useCombatStore.subscribe(listener)
    useCombatStore.getState().unpairSkirmish('d-front-0') // already unpaired
    unsubscribe()
    expect(listener).not.toHaveBeenCalled()
    expect(useCombatStore.getState()).toBe(before)
  })
})

describe('placeCombatCard / unplaceCombatCard — PLACE_COMBAT_CARDS', () => {
  function atCardPhase(awaiting: CombatBattleSide): CombatState {
    return { ...phaseBattle(), step: 'PLACE_COMBAT_CARDS', awaiting }
  }

  it('places on attackerCards when the acting side is ATTACKER', () => {
    useCombatStore.getState().openCombat(atCardPhase('ATTACKER'))
    useCombatStore.getState().placeCombatCard(99 as CardId, 0, 'standard')
    expect(useCombatStore.getState().skirmishes[0].attackerCards.standard).toBe(99)
  })

  it('places on defenderCards when the acting side is DEFENDER, and removes the card from hands.viewer', () => {
    useCombatStore.getState().openCombat(atCardPhase('DEFENDER'))
    useCombatStore.getState().placeCombatCard(10 as CardId, 0, 'standard')

    const state = useCombatStore.getState()
    expect(state.skirmishes[0].defenderCards.standard).toBe(10)
    expect(state.hands.viewer).not.toContain(10)
  })

  it('is a referentially-unchanged no-op when the card already sits at that exact row/slot', () => {
    useCombatStore.getState().openCombat(atCardPhase('DEFENDER'))
    useCombatStore.getState().placeCombatCard(10 as CardId, 0, 'standard')
    const before = useCombatStore.getState()

    const listener = vi.fn()
    const unsubscribe = useCombatStore.subscribe(listener)
    useCombatStore.getState().placeCombatCard(10 as CardId, 0, 'standard')
    unsubscribe()

    expect(listener).not.toHaveBeenCalled()
    expect(useCombatStore.getState()).toBe(before)
  })

  it('moves an already-placed card to a different slot in one update, vacating the old slot', () => {
    useCombatStore.getState().openCombat(atCardPhase('DEFENDER'))
    useCombatStore.getState().placeCombatCard(10 as CardId, 0, 'standard')

    const listener = vi.fn()
    const unsubscribe = useCombatStore.subscribe(listener)
    useCombatStore.getState().placeCombatCard(10 as CardId, 0, 'reinforcement')
    unsubscribe()

    expect(listener).toHaveBeenCalledTimes(1)
    const state = useCombatStore.getState()
    expect(state.skirmishes[0].defenderCards.standard).toBeNull()
    expect(state.skirmishes[0].defenderCards.reinforcement).toBe(10)
  })

  it('overwriting a slot that already holds a DIFFERENT card simply replaces it (D4: nothing enforced)', () => {
    useCombatStore.getState().openCombat(atCardPhase('DEFENDER'))
    useCombatStore.getState().placeCombatCard(10 as CardId, 0, 'standard')
    useCombatStore.getState().placeCombatCard(11 as CardId, 0, 'standard')

    expect(useCombatStore.getState().skirmishes[0].defenderCards.standard).toBe(11)
  })

  it('unplaceCombatCard clears the slot and, for the viewer-acting side, returns the card to hands.viewer', () => {
    useCombatStore.getState().openCombat(atCardPhase('DEFENDER'))
    useCombatStore.getState().placeCombatCard(10 as CardId, 0, 'standard')

    useCombatStore.getState().unplaceCombatCard(0, 'standard')

    const state = useCombatStore.getState()
    expect(state.skirmishes[0].defenderCards.standard).toBeNull()
    expect(state.hands.viewer).toContain(10)
  })

  it('unplaceCombatCard on an empty slot is a referentially-unchanged no-op', () => {
    useCombatStore.getState().openCombat(atCardPhase('DEFENDER'))
    const before = useCombatStore.getState()

    const listener = vi.fn()
    const unsubscribe = useCombatStore.subscribe(listener)
    useCombatStore.getState().unplaceCombatCard(0, 'standard')
    unsubscribe()

    expect(listener).not.toHaveBeenCalled()
    expect(useCombatStore.getState()).toBe(before)
  })

  it('an out-of-range row is a no-op for both actions', () => {
    useCombatStore.getState().openCombat(atCardPhase('DEFENDER'))
    const before = useCombatStore.getState()
    useCombatStore.getState().placeCombatCard(10 as CardId, 99, 'standard')
    expect(useCombatStore.getState()).toBe(before)
    useCombatStore.getState().unplaceCombatCard(99, 'standard')
    expect(useCombatStore.getState()).toBe(before)
  })
})

describe('resolveSkirmish — RESOLVE_SKIRMISHES (doc 09 §3.5, and nothing behind it)', () => {
  function atResolvePhase(): CombatState {
    const b = phaseBattle()
    return {
      ...b,
      step: 'RESOLVE_SKIRMISHES',
      skirmishes: b.skirmishes.map((sk) => ({
        ...sk,
        attackerCards: { ...sk.attackerCards, standard: 1 as CardId },
        defenderCards: { ...sk.defenderCards, standard: 2 as CardId },
      })),
    }
  }

  it('appends the row to resolvedRows and flips faceUp on BOTH placements of that row only', () => {
    useCombatStore.getState().openCombat(atResolvePhase())
    useCombatStore.getState().resolveSkirmish(0)

    const state = useCombatStore.getState()
    expect(state.resolvedRows).toEqual([0])
    expect(state.skirmishes[0].attackerCards.faceUp).toBe(true)
    expect(state.skirmishes[0].defenderCards.faceUp).toBe(true)
    expect(state.skirmishes[1].attackerCards.faceUp).toBe(false)
    expect(state.skirmishes[1].defenderCards.faceUp).toBe(false)
  })

  it('is idempotent for an already-resolved row: referentially-unchanged no-op', () => {
    useCombatStore.getState().openCombat(atResolvePhase())
    useCombatStore.getState().resolveSkirmish(0)
    const before = useCombatStore.getState()

    const listener = vi.fn()
    const unsubscribe = useCombatStore.subscribe(listener)
    useCombatStore.getState().resolveSkirmish(0)
    unsubscribe()

    expect(listener).not.toHaveBeenCalled()
    expect(useCombatStore.getState()).toBe(before)
  })

  it('rows resolve one at a time, in free order, and resolving both never changes step', () => {
    useCombatStore.getState().openCombat(atResolvePhase())
    useCombatStore.getState().resolveSkirmish(1)
    useCombatStore.getState().resolveSkirmish(0)

    const state = useCombatStore.getState()
    expect([...state.resolvedRows].sort()).toEqual([0, 1])
    expect(state.step).toBe('RESOLVE_SKIRMISHES')
  })

  it('an out-of-range row is a no-op', () => {
    useCombatStore.getState().openCombat(atResolvePhase())
    const before = useCombatStore.getState()
    useCombatStore.getState().resolveSkirmish(99)
    expect(useCombatStore.getState()).toBe(before)
  })
})

describe('confirmPhase — the full six-turn sequence, driven end to end (doc 09 §1.3 / §3.4)', () => {
  it('drives ESTABLISH_SKIRMISHES -> ASSIGN_SUPPORT -> PLACE_COMBAT_CARDS -> RESOLVE_SKIRMISHES, asserting step/awaiting/actingBattleSide/actingSide at every stage', () => {
    useCombatStore.getState().openCombat(phaseBattle())

    // --- Turn 1: ESTABLISH_SKIRMISHES, attacker pairs BOTH sides' front lines. `awaiting` starts
    // stale at 'DEFENDER' (the engine's own leftover, doc 09 §1.2) -- actingBattleSide must ignore
    // it and say ATTACKER anyway.
    let state = useCombatStore.getState()
    expect(state.step).toBe('ESTABLISH_SKIRMISHES')
    expect(state.awaiting).toBe('DEFENDER') // the stale negative control
    expect(actingBattleSide(state)).toBe('ATTACKER')
    expect(actingSide(state)).toBe('opponent') // viewer is DEFENDER, so the attacker is 'opponent'

    useCombatStore.getState().pairSkirmish('a-front-0', 0)
    useCombatStore.getState().pairSkirmish('d-front-0', 0)
    useCombatStore.getState().pairSkirmish('a-front-1', 1)
    useCombatStore.getState().pairSkirmish('d-front-1', 1)
    expect(arrangementComplete(useCombatStore.getState())).toBe(true)

    useCombatStore.getState().confirmPhase() // ConfirmArrangement — BattleDecider.java:710-711
    state = useCombatStore.getState()
    expect(state.step).toBe('ASSIGN_SUPPORT')
    expect(state.awaiting).toBe('ATTACKER')
    expect(actingBattleSide(state)).toBe('ATTACKER')
    expect(actingSide(state)).toBe('opponent')

    // --- Turn 2: ASSIGN_SUPPORT, attacker assigns his OWN leftover unit.
    useCombatStore.getState().assignSupport('a-supp-0', 0)
    useCombatStore.getState().confirmPhase() // ConfirmSupport, attacker half — :796
    state = useCombatStore.getState()
    expect(state.step).toBe('ASSIGN_SUPPORT') // step unchanged
    expect(state.awaiting).toBe('DEFENDER')
    expect(actingBattleSide(state)).toBe('DEFENDER')
    expect(actingSide(state)).toBe('viewer')

    // --- Turn 3: ASSIGN_SUPPORT, defender assigns his OWN leftover unit (from scratch, not a
    // "rearrange" — doc 09 §1.3's engine-vs-ask disagreement).
    useCombatStore.getState().assignSupport('d-supp-0', 0)
    useCombatStore.getState().confirmPhase() // ConfirmSupport, defender half, closes the step — :802-805
    state = useCombatStore.getState()
    expect(state.step).toBe('PLACE_COMBAT_CARDS')
    expect(state.awaiting).toBe(COMBAT_STEP6_FIRST_PLACER) // 'ATTACKER'
    expect(actingBattleSide(state)).toBe('ATTACKER')
    expect(actingSide(state)).toBe('opponent')

    // --- Turn 4: PLACE_COMBAT_CARDS, attacker (first placer) places on his own slots.
    useCombatStore.getState().placeCombatCard(77 as CardId, 0, 'standard')
    useCombatStore.getState().confirmPhase() // ConfirmCardPlacement, first placer — :1154
    state = useCombatStore.getState()
    expect(state.step).toBe('PLACE_COMBAT_CARDS')
    expect(state.awaiting).toBe('DEFENDER')
    expect(actingBattleSide(state)).toBe('DEFENDER')
    expect(actingSide(state)).toBe('viewer')

    // --- Turn 5: PLACE_COMBAT_CARDS, defender (second placer) places from his own real hand.
    expect(state.hands.viewer).toContain(10)
    useCombatStore.getState().placeCombatCard(10 as CardId, 0, 'standard')
    expect(useCombatStore.getState().hands.viewer).not.toContain(10)

    useCombatStore.getState().confirmPhase() // ConfirmCardPlacement, second placer — :1157-1158
    state = useCombatStore.getState()
    expect(state.step).toBe('RESOLVE_SKIRMISHES')
    // The faithful mirror (doc 09 §1.2/§3.4): the engine emits no BattleSideAwaited on this
    // transition, so `awaiting` is left exactly as turn 5 set it -- STALE, not tidied to null.
    expect(state.awaiting).toBe('DEFENDER')
    expect(actingBattleSide(state)).toBe('ATTACKER') // NOT 'DEFENDER' -- the stale-awaiting trap
    expect(actingSide(state)).toBe('opponent')

    // --- Turn 6: RESOLVE_SKIRMISHES, attacker clicks unresolved rows, free order.
    useCombatStore.getState().resolveSkirmish(1)
    useCombatStore.getState().resolveSkirmish(0)
    state = useCombatStore.getState()
    expect([...state.resolvedRows].sort()).toEqual([0, 1])
    expect(state.step).toBe('RESOLVE_SKIRMISHES') // resolving never auto-advances (doc 09 §3.5)

    // confirmPhase() here is a no-op -- there is no Confirm command at this step ("out of turn").
    const before = useCombatStore.getState()
    useCombatStore.getState().confirmPhase()
    expect(useCombatStore.getState()).toBe(before)
  })
})

describe('confirmPhase — never moves backwards', () => {
  const STEP_ORDER: CombatBattleStep[] = [
    'PLACE_ORDER_TOKEN',
    'START_OF_BATTLE_ABILITIES',
    'DRAW_COMBAT_CARDS',
    'ESTABLISH_SKIRMISHES',
    'ASSIGN_SUPPORT',
    'PLACE_COMBAT_CARDS',
    'RESOLVE_SKIRMISHES',
    'RESOLVE_SPLASH_DAMAGE',
    'RESOLVE_RETREATS',
  ]
  const stepIndex = (step: CombatBattleStep) => STEP_ORDER.indexOf(step)

  it('calling confirmPhase() repeatedly through all five confirmable positions never decreases the step index', () => {
    useCombatStore.getState().openCombat(phaseBattle())
    let lastIndex = stepIndex(useCombatStore.getState().step)

    // 5 real transitions (doc 09 §3.4's table) + 1 no-op call from RESOLVE_SKIRMISHES.
    for (let i = 0; i < 6; i++) {
      useCombatStore.getState().confirmPhase()
      const nextIndex = stepIndex(useCombatStore.getState().step)
      expect(nextIndex).toBeGreaterThanOrEqual(lastIndex)
      lastIndex = nextIndex
    }
    expect(useCombatStore.getState().step).toBe('RESOLVE_SKIRMISHES')
  })
})

describe('confirmPhase — permits confirming an incomplete phase (D4 as amended)', () => {
  it('ConfirmArrangement transitions even though no row is paired at all', () => {
    useCombatStore.getState().openCombat(phaseBattle())
    expect(arrangementComplete(useCombatStore.getState())).toBe(false)

    useCombatStore.getState().confirmPhase()

    const state = useCombatStore.getState()
    expect(state.step).toBe('ASSIGN_SUPPORT')
    expect(state.awaiting).toBe('ATTACKER')
  })

  it('ConfirmSupport transitions even with units left in staging', () => {
    useCombatStore.getState().openCombat({ ...phaseBattle(), step: 'ASSIGN_SUPPORT', awaiting: 'ATTACKER' })
    // a-supp-0 is still in staging.opponent -- supportAssignmentComplete would be false.
    expect(useCombatStore.getState().staging.opponent).toContain('a-supp-0')

    useCombatStore.getState().confirmPhase()
    expect(useCombatStore.getState().awaiting).toBe('DEFENDER')
  })
})

describe('H3 — selectStaging referential identity survives the wave-2 phase actions', () => {
  it('two calls against an unchanged store return the same reference after pairSkirmish/placeCombatCard/confirmPhase/resolveSkirmish', () => {
    useCombatStore.getState().openCombat(phaseBattle())
    useCombatStore.getState().pairSkirmish('a-front-0', 0)

    const afterPair = useCombatStore.getState()
    expect(selectStaging(afterPair, 'opponent')).toBe(selectStaging(afterPair, 'opponent'))
    // The untouched side kept its array identity.
    const viewerBefore = selectStaging(afterPair, 'viewer')

    useCombatStore.getState().pairSkirmish('d-front-0', 0)
    const afterSecondPair = useCombatStore.getState()
    expect(selectStaging(afterSecondPair, 'viewer')).not.toBe(viewerBefore)
    expect(selectStaging(afterSecondPair, 'viewer')).toBe(selectStaging(afterSecondPair, 'viewer'))

    useCombatStore.getState().confirmPhase()
    const afterFirstConfirm = useCombatStore.getState()
    // staging is untouched by confirmPhase -- same array, same resolved reference.
    expect(selectStaging(afterFirstConfirm, 'viewer')).toBe(selectStaging(afterSecondPair, 'viewer'))

    // --- placeCombatCard: move to PLACE_COMBAT_CARDS and place a card ---
    useCombatStore.getState().confirmPhase() // ASSIGN_SUPPORT attacker half
    useCombatStore.getState().confirmPhase() // ASSIGN_SUPPORT defender half
    const beforeCardPhase = useCombatStore.getState()
    expect(beforeCardPhase.step).toBe('PLACE_COMBAT_CARDS')
    useCombatStore.getState().placeCombatCard(77 as CardId, 0, 'standard')
    const afterPlace = useCombatStore.getState()
    // staging unchanged by placeCombatCard -- same resolved reference
    expect(selectStaging(afterPlace, 'viewer')).toBe(selectStaging(beforeCardPhase, 'viewer'))
    expect(selectStaging(afterPlace, 'viewer')).toBe(selectStaging(afterPlace, 'viewer'))

    // --- unplaceCombatCard: remove the card ---
    useCombatStore.getState().unplaceCombatCard(0, 'standard')
    const afterUnplace = useCombatStore.getState()
    // staging unchanged by unplaceCombatCard -- same resolved reference
    expect(selectStaging(afterUnplace, 'viewer')).toBe(selectStaging(afterPlace, 'viewer'))
    expect(selectStaging(afterUnplace, 'viewer')).toBe(selectStaging(afterUnplace, 'viewer'))

    // --- resolveSkirmish: move to RESOLVE_SKIRMISHES and resolve a row ---
    useCombatStore.getState().confirmPhase() // PLACE_COMBAT_CARDS first placer
    useCombatStore.getState().confirmPhase() // PLACE_COMBAT_CARDS second placer
    const beforeResolve = useCombatStore.getState()
    expect(beforeResolve.step).toBe('RESOLVE_SKIRMISHES')
    useCombatStore.getState().resolveSkirmish(0)
    const afterResolve = useCombatStore.getState()
    // staging unchanged by resolveSkirmish -- same resolved reference
    expect(selectStaging(afterResolve, 'viewer')).toBe(selectStaging(beforeResolve, 'viewer'))
    expect(selectStaging(afterResolve, 'viewer')).toBe(selectStaging(afterResolve, 'viewer'))
  })
})

describe('close() preserves the wave-2 phase fields too', () => {
  it('resolvedRows, step and awaiting survive close() byte-identically', () => {
    useCombatStore.getState().openCombat(phaseBattle())
    useCombatStore.getState().pairSkirmish('a-front-0', 0)
    useCombatStore.getState().confirmPhase()
    const beforeClose = useCombatStore.getState()

    useCombatStore.getState().close()
    const afterClose = useCombatStore.getState()

    expect(afterClose.open).toBe(false)
    expect(afterClose.step).toBe(beforeClose.step)
    expect(afterClose.awaiting).toBe(beforeClose.awaiting)
    expect(afterClose.resolvedRows).toBe(beforeClose.resolvedRows)
    expect(afterClose.skirmishes).toBe(beforeClose.skirmishes)
  })
})
