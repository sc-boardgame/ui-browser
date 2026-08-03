/**
 * combatDrop.test.ts — Iteration 8 wave 2, milestone **F.4** (doc 09 §3.3's gate table; doc 10 F.4's
 * row). Supersedes the part-one (D.2) suite, which tested a single un-phased gesture. Amended by
 * **iteration 9's B.1** (doc 01 §C.3): `canDropUnitOn` is no longer hard-wired into `combatDrop.ts` —
 * it is passed in as the `gate` parameter, so every case below now threads `mockGate(state)` through
 * explicitly.
 *
 * What this file proves:
 *  - `candidateSlotsFor`: doc 09 §3.3's gate table as a MATRIX — every phase × both payload kinds ×
 *    both sides (acting and non-acting), not three happy-path cases. `ESTABLISH_SKIRMISHES` only
 *    offers EMPTY front-line slots on the dragged unit's own side; `ASSIGN_SUPPORT` only offers the
 *    acting side's own prospective support slots to the acting side's OWN units; `PLACE_COMBAT_CARDS`
 *    only offers the acting side's card slots to a card payload; everything else is `[]`.
 *  - `resolveCombatRelease`: the release table, including the two NEW hit kinds (`pair`/`placeCard`)
 *    and two NEW miss kinds (`unpair`/`returnCard`), the front-line-origin-drag miss decision (a
 *    phase branch, not a `from.kind` branch — see `combatDrop.ts`'s header), and every degenerate
 *    input (`rowCount === 0`, an unknown unit id) degrading to a miss without throwing.
 *  - **A negative control**: a phase-blind `candidateSlotsFor` (D.2's literal pre-wave-2 body,
 *    hardcoded to the viewer side and blind to `state.step`) disagrees with the real, phase-aware
 *    function on a stated, non-zero number of a 16-case matrix, and the one case where they happen to
 *    coincide is characterised exactly, not hand-waved.
 *  - Two store-integration cases (as D.2 had for `ASSIGN_SUPPORT`): a front-line-origin miss really
 *    does return the unit to staging via `unpairSkirmish`, and a genuine staging-origin miss really is
 *    a referentially-unchanged no-op — proving the store's own idempotency is what closes the
 *    `from.kind` type gap, not a change to `combatTypes.ts` or `CombatUnitSlots.tsx`.
 *  - **[B.1, new]** `candidateSlotsFor` faithfully defers to WHATEVER gate it is given: a gate that
 *    always returns `false` yields `[]` even where the geometry/mock gate above would offer real
 *    candidates — proving live mode's `legal`-backed refusal outranks the client's own maths, the way
 *    the server's authority is supposed to (doc 01 §C.3).
 *
 * Doc 08 §5.2 / H5 discipline (as the D.2 suite already established): rowCount, per-row supporter
 * counts, which side/row a payload starts from, and now which PHASE is under test are all varied
 * throughout, never held at one symmetric default.
 */
import { describe, expect, it } from 'vitest'
import {
  COMBAT_SNAP_RADIUS,
  FRONTLINE_X,
  SUPPORT_PITCH,
  UNIT_SLOT_HALF,
  combatSlots,
  nearestSlot,
  rowZ,
  sideSign,
} from './combatSceneLayout'
import { candidateSlotsFor, resolveCombatRelease } from './combatDrop'
import type { CombatDropGate } from './combatDrop'
import type {
  CombatCardDragPayload,
  CombatDragPayload,
  CombatLayoutInput,
  CombatSkirmish,
  CombatSlot,
  CombatSlotTable,
  CombatState,
  CombatUnit,
  CombatUnitDragPayload,
} from './combatTypes'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { canDropUnitOn } from '../../state/combatModel'
import { cardId } from '../../engine/types'

/**
 * [B.1] The mock gate every pre-existing case below now passes explicitly — `(u, s) =>
 * canDropUnitOn(state, u, s)`, byte-identical to `combatDrop.ts`'s pre-B.1 hard-wired call. This is
 * the "explicitly passing `canDropUnitOn`" the milestone's acceptance line asks for: every case's
 * behaviour is unchanged, only the argument list grew by one.
 */
function mockGate(state: CombatState): CombatDropGate {
  return (u, s) => canDropUnitOn(state, u, s)
}

// -------------------------------------------------------------------------------------------
// Helpers
// -------------------------------------------------------------------------------------------

function unitPayload(overrides: Partial<CombatUnitDragPayload> = {}): CombatUnitDragPayload {
  return {
    kind: 'combatUnit',
    unitId: 'u1',
    from: { kind: 'staging' },
    unitDefId: 'MARINE',
    color: '#ff0000',
    ...overrides,
  }
}

function cardPayload(overrides: Partial<CombatCardDragPayload> = {}): CombatCardDragPayload {
  return {
    kind: 'combatCard',
    cardId: cardId(1),
    from: { kind: 'hand' },
    art: null,
    color: '#00ff00',
    ...overrides,
  }
}

function table(
  rowCount: number,
  viewerCounts: number[] = [],
  opponentCounts: number[] = [],
): CombatSlotTable {
  const input: CombatLayoutInput = {
    rowCount,
    supportCounts: { viewer: viewerCounts, opponent: opponentCounts },
  }
  return combatSlots(input)
}

function unit(id: string, owner: string): CombatUnit {
  return { id, owner, unitDefId: 'MARINE', race: 'terran', assist: false }
}

function emptyCards() {
  return { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false }
}

function skirmish(overrides: Partial<CombatSkirmish> = {}): CombatSkirmish {
  return {
    attackerUnit: null,
    defenderUnit: null,
    supportingUnits: [],
    attackerCards: emptyCards(),
    defenderCards: emptyCards(),
    ...overrides,
  }
}

/** Minimal but valid `CombatState` — the same shape `combatModel.test.ts`'s own `state()` builds,
 *  reproduced here (not imported — that file does not export it) so this suite has no cross-file test
 *  dependency. */
function baseState(overrides: Partial<CombatState> = {}): CombatState {
  return {
    open: true,
    step: 'ESTABLISH_SKIRMISHES',
    awaiting: null,
    planetId: 'p0',
    areaIndex: 0,
    attacker: 'playerA',
    defender: 'playerB',
    skirmishes: [],
    viewer: 'playerA',
    units: {},
    staging: { viewer: [], opponent: [] },
    hands: { viewer: [], opponentCount: 0 },
    modules: { viewer: [], opponent: [] },
    resolvedRows: [],
    ...overrides,
  }
}

/** The fixture the whole candidate-table matrix runs against: `playerA` = attacker = VIEWER,
 *  `playerB` = defender = opponent (so "acting side" and "viewer/opponent" line up predictably —
 *  the SAME fixture shape `combatModel.test.ts`'s own `canDragUnit`/`canDropUnitOn` matrix uses).
 *  Row 0 has the attacker's front line already paired (`a-front`) and one supporter per side
 *  already placed; row 1 is fully empty. Two rows, asymmetric occupancy — H5 discipline. */
function battle(step: CombatState['step'], awaiting: CombatState['awaiting']): CombatState {
  return baseState({
    step,
    awaiting,
    attacker: 'playerA',
    defender: 'playerB',
    viewer: 'playerA',
    units: {
      'a-front': unit('a-front', 'playerA'),
      'd-front': unit('d-front', 'playerB'),
      'a-staged': unit('a-staged', 'playerA'),
      'd-staged': unit('d-staged', 'playerB'),
      'a-support': unit('a-support', 'playerA'),
      'd-support': unit('d-support', 'playerB'),
    },
    staging: { viewer: ['a-staged'], opponent: ['d-staged'] },
    skirmishes: [
      skirmish({ attackerUnit: 'a-front', defenderUnit: null, supportingUnits: ['a-support', 'd-support'] }),
      skirmish(),
    ],
    hands: { viewer: [1, 2].map(cardId), opponentCount: 2 },
  })
}

/** `battle()`'s own 2-row slot table — built independently of any state so the candidate-table tests
 *  can assert on it directly. Zero pre-existing supporters IN THE TABLE (deliberately different from
 *  `battle()`'s own `skirmishes[0].supportingUnits`, which the candidate functions never read directly
 *  — only the table's OWN slot counts feed the "existing" index, exactly as doc 04 §4 already
 *  documents for the pre-wave-2 function; this cross-check is preserved unmodified). */
const T2 = table(2)

// -------------------------------------------------------------------------------------------
// candidateSlotsFor — the phase × kind × side matrix
// -------------------------------------------------------------------------------------------

describe('candidateSlotsFor — ESTABLISH_SKIRMISHES: empty frontline slots on the unit\'s OWN side', () => {
  it.each(['ATTACKER', 'DEFENDER'] as const)(
    'acts regardless of awaiting (%s) — actingBattleSide is always ATTACKER here',
    (awaiting) => {
      const s = battle('ESTABLISH_SKIRMISHES', awaiting)

      // a-staged (viewer/attacker-owned): row 0's viewer frontline is OCCUPIED (by a-front itself),
      // row 1 is empty -> exactly one candidate.
      const aCandidates = candidateSlotsFor(unitPayload({ unitId: 'a-staged' }), T2, s, mockGate(s))
      expect(aCandidates).toHaveLength(1)
      expect(aCandidates[0]).toMatchObject({ kind: 'frontline', side: 'viewer', row: 1 })

      // d-staged (opponent/defender-owned): row 0's opponent frontline is EMPTY (defenderUnit is
      // null), row 1 is empty too -> two candidates.
      const dCandidates = candidateSlotsFor(unitPayload({ unitId: 'd-staged' }), T2, s, mockGate(s))
      expect(dCandidates).toHaveLength(2)
      expect(dCandidates.map((c) => c.row).sort()).toEqual([0, 1])
      expect(dCandidates.every((c) => c.kind === 'frontline' && c.side === 'opponent')).toBe(true)
    },
  )

  it('a placed front-line unit (a-front) itself gets no candidate at its OWN occupied slot', () => {
    const s = battle('ESTABLISH_SKIRMISHES', 'DEFENDER')
    const candidates = candidateSlotsFor(unitPayload({ unitId: 'a-front' }), T2, s, mockGate(s))
    // a-front's own row (0) is excluded because it is OCCUPIED (by itself); row 1 is offered.
    expect(candidates).toHaveLength(1)
    expect(candidates[0].row).toBe(1)
  })

  it('once unpaired, the freed slot becomes a candidate again', () => {
    const paired = battle('ESTABLISH_SKIRMISHES', 'DEFENDER')
    const freed: CombatState = {
      ...paired,
      skirmishes: [skirmish({ attackerUnit: null, defenderUnit: null }), skirmish()],
    }
    const candidates = candidateSlotsFor(unitPayload({ unitId: 'a-staged' }), T2, freed, mockGate(freed))
    expect(candidates.map((c) => c.row).sort()).toEqual([0, 1])
  })

  it('an unknown unit id is a total miss, not a throw', () => {
    const s = battle('ESTABLISH_SKIRMISHES', 'DEFENDER')
    expect(() => candidateSlotsFor(unitPayload({ unitId: 'ghost' }), T2, s, mockGate(s))).not.toThrow()
    expect(candidateSlotsFor(unitPayload({ unitId: 'ghost' }), T2, s, mockGate(s))).toEqual([])
  })
})

describe('candidateSlotsFor — ASSIGN_SUPPORT: the acting side\'s own prospective slot per row', () => {
  it('acting = viewer (awaiting ATTACKER, playerA is attacker here): only the viewer-owned unit gets candidates', () => {
    const s = battle('ASSIGN_SUPPORT', 'ATTACKER')

    const own = candidateSlotsFor(unitPayload({ unitId: 'a-staged' }), T2, s, mockGate(s))
    expect(own).toHaveLength(2)
    expect(own.every((c) => c.kind === 'support' && c.side === 'viewer')).toBe(true)

    // The OTHER side's unit gets nothing — not offered as a drag source in practice, but the
    // predicate itself must still refuse it defensively.
    expect(candidateSlotsFor(unitPayload({ unitId: 'd-staged' }), T2, s, mockGate(s))).toEqual([])
  })

  it('acting = opponent (awaiting DEFENDER): the roles flip', () => {
    const s = battle('ASSIGN_SUPPORT', 'DEFENDER')

    const own = candidateSlotsFor(unitPayload({ unitId: 'd-staged' }), T2, s, mockGate(s))
    expect(own).toHaveLength(2)
    expect(own.every((c) => c.kind === 'support' && c.side === 'opponent')).toBe(true)

    expect(candidateSlotsFor(unitPayload({ unitId: 'a-staged' }), T2, s, mockGate(s))).toEqual([])
  })

  it('canDropUnitOn is agnostic to WHERE a unit currently sits — it only gates ownership + the ' +
    'destination, F.1\'s own contract; the reason a front-line unit never actually reaches this ' +
    'function with an ASSIGN_SUPPORT payload in practice is canDragUnit refusing it as a SOURCE ' +
    'upstream (G.1/X.1\'s job — already covered by combatModel.test.ts\'s own gate-table matrix), ' +
    'not something candidateSlotsFor re-derives or needs to guard against itself', () => {
    const s = battle('ASSIGN_SUPPORT', 'ATTACKER')
    const candidates = candidateSlotsFor(unitPayload({ unitId: 'a-front' }), T2, s, mockGate(s))
    expect(candidates).toHaveLength(2)
    expect(candidates.every((c) => c.kind === 'support' && c.side === 'viewer')).toBe(true)
  })

  it('the prospective index is read off the TABLE, appended after whatever that side already has', () => {
    const s = battle('ASSIGN_SUPPORT', 'ATTACKER')
    const t = table(2, [2, 0]) // row 0 already has 2 viewer supporters in the TABLE
    const candidates = candidateSlotsFor(unitPayload({ unitId: 'a-staged' }), t, s, mockGate(s))
    expect(candidates.map((c) => c.index)).toEqual([2, 0])
  })
})

describe('candidateSlotsFor — PLACE_COMBAT_CARDS: only the acting side\'s card slots, a card payload only', () => {
  it('offers every row\'s standardCard AND reinforcementCard slot, on the acting side only', () => {
    const s = battle('PLACE_COMBAT_CARDS', 'ATTACKER') // acting = viewer
    const candidates = candidateSlotsFor(cardPayload(), T2, s, mockGate(s))
    expect(candidates).toHaveLength(4) // 2 rows * 2 slot kinds
    expect(candidates.every((c) => c.side === 'viewer')).toBe(true)
    expect(candidates.filter((c) => c.kind === 'standardCard')).toHaveLength(2)
    expect(candidates.filter((c) => c.kind === 'reinforcementCard')).toHaveLength(2)
  })

  it('flips to the opponent side when the opponent is the acting side', () => {
    const s = battle('PLACE_COMBAT_CARDS', 'DEFENDER') // acting = opponent
    const candidates = candidateSlotsFor(cardPayload(), T2, s, mockGate(s))
    expect(candidates).toHaveLength(4)
    expect(candidates.every((c) => c.side === 'opponent')).toBe(true)
  })

  it('a combatUnit payload gets nothing in this step, on either side of the board', () => {
    const s = battle('PLACE_COMBAT_CARDS', 'ATTACKER')
    expect(candidateSlotsFor(unitPayload({ unitId: 'a-staged' }), T2, s, mockGate(s))).toEqual([])
    expect(candidateSlotsFor(unitPayload({ unitId: 'd-staged' }), T2, s, mockGate(s))).toEqual([])
  })
})

describe('candidateSlotsFor — RESOLVE_SKIRMISHES and any other step: everything is []', () => {
  it.each(['ATTACKER', 'DEFENDER'] as const)('RESOLVE_SKIRMISHES, awaiting %s', (awaiting) => {
    const s = battle('RESOLVE_SKIRMISHES', awaiting)
    expect(candidateSlotsFor(unitPayload({ unitId: 'a-staged' }), T2, s, mockGate(s))).toEqual([])
    expect(candidateSlotsFor(cardPayload(), T2, s, mockGate(s))).toEqual([])
  })

  it('a step outside the four this viewport builds (actingSide === null) yields []', () => {
    const s = battle('DRAW_COMBAT_CARDS', null)
    expect(candidateSlotsFor(unitPayload({ unitId: 'a-staged' }), T2, s, mockGate(s))).toEqual([])
    expect(candidateSlotsFor(cardPayload(), T2, s, mockGate(s))).toEqual([])
  })
})

describe('candidateSlotsFor — totality on degenerate input', () => {
  it('rowCount === 0 is [] in every phase, never a throw', () => {
    const t = table(0)
    for (const step of ['ESTABLISH_SKIRMISHES', 'ASSIGN_SUPPORT', 'PLACE_COMBAT_CARDS', 'RESOLVE_SKIRMISHES'] as const) {
      const s = battle(step, 'ATTACKER')
      expect(() => candidateSlotsFor(unitPayload({ unitId: 'a-staged' }), t, s, mockGate(s))).not.toThrow()
      expect(candidateSlotsFor(unitPayload({ unitId: 'a-staged' }), t, s, mockGate(s))).toEqual([])
      expect(() => candidateSlotsFor(cardPayload(), t, s, mockGate(s))).not.toThrow()
      expect(candidateSlotsFor(cardPayload(), t, s, mockGate(s))).toEqual([])
    }
  })
})

// -------------------------------------------------------------------------------------------
// [Iteration 9, B.1] The gate is a parameter — a gate that refuses everything wins over geometry
// -------------------------------------------------------------------------------------------

describe('candidateSlotsFor — the gate parameter, doc 01 §C.3', () => {
  it('a gate returning false yields [] even where the mock gate (canDropUnitOn) would offer real candidates', () => {
    const alwaysRefuse: CombatDropGate = () => false

    // ESTABLISH_SKIRMISHES: `mockGate` offers a real candidate here (see the very first describe
    // block above, same fixture/unit) — the geometry is fine, it is the gate that must win.
    const establish = battle('ESTABLISH_SKIRMISHES', 'DEFENDER')
    expect(candidateSlotsFor(unitPayload({ unitId: 'a-staged' }), T2, establish, mockGate(establish)).length).toBeGreaterThan(0)
    expect(candidateSlotsFor(unitPayload({ unitId: 'a-staged' }), T2, establish, alwaysRefuse)).toEqual([])

    // ASSIGN_SUPPORT: same story — the acting side's own unit gets real candidates from the mock
    // gate, and none from a gate that refuses unconditionally.
    const support = battle('ASSIGN_SUPPORT', 'ATTACKER')
    expect(candidateSlotsFor(unitPayload({ unitId: 'a-staged' }), T2, support, mockGate(support)).length).toBeGreaterThan(0)
    expect(candidateSlotsFor(unitPayload({ unitId: 'a-staged' }), T2, support, alwaysRefuse)).toEqual([])
  })

  it('a gate returning true for everything is bounded by the phase/kind table regardless — the gate only NARROWS, it never widens what the phase offers', () => {
    const alwaysAccept: CombatDropGate = () => true
    const s = battle('PLACE_COMBAT_CARDS', 'ATTACKER')
    // A combatUnit payload still gets nothing during PLACE_COMBAT_CARDS, even against a gate that
    // accepts everything — the phase/kind switch in candidateSlotsFor runs BEFORE the gate is ever
    // consulted for a combatUnit payload.
    expect(candidateSlotsFor(unitPayload({ unitId: 'a-staged' }), T2, s, alwaysAccept)).toEqual([])
  })
})

// -------------------------------------------------------------------------------------------
// Negative control — a phase-blind candidateSlotsFor (D.2's literal pre-wave-2 body)
// -------------------------------------------------------------------------------------------

/** D.2's ORIGINAL function, unchanged: always the VIEWER's one prospective support slot per row,
 *  for a `combatUnit` payload, regardless of `state.step` and regardless of which unit is being
 *  dragged (part one never had an opponent-side drag source, so it never needed an ownership check
 *  either). If this agreed with the real, phase-aware `candidateSlotsFor` everywhere, the phase gate
 *  would be provably doing nothing. */
function candidateSlotsForIgnoringPhase(payload: CombatDragPayload, t: CombatSlotTable): CombatSlot[] {
  if (payload.kind !== 'combatUnit') return []
  const candidates: CombatSlot[] = []
  const sign = sideSign('viewer')
  for (let row = 0; row < t.rowCount; row++) {
    const existing = t.slots.filter((s) => s.row === row && s.side === 'viewer' && s.kind === 'support').length
    candidates.push({
      id: `sk${row}-viewer-support-${existing}`,
      row,
      side: 'viewer',
      kind: 'support',
      index: existing,
      position: [sign * (FRONTLINE_X + SUPPORT_PITCH * (existing + 1)), 0, rowZ(row, t.rowCount)],
      half: [UNIT_SLOT_HALF, UNIT_SLOT_HALF],
    })
  }
  return candidates
}

describe('negative control: a phase-blind candidateSlotsFor disagrees almost everywhere', () => {
  it('disagrees on 15 of 16 cases; the sole agreement is ASSIGN_SUPPORT with the acting side = viewer, for the viewer-owned unit', () => {
    const steps: CombatState['step'][] = [
      'ESTABLISH_SKIRMISHES',
      'ASSIGN_SUPPORT',
      'PLACE_COMBAT_CARDS',
      'RESOLVE_SKIRMISHES',
    ]
    const awaitings: Array<'ATTACKER' | 'DEFENDER'> = ['ATTACKER', 'DEFENDER']
    const unitIds: Array<[string, string]> = [
      ['a-staged', 'viewer/attacker-owned'],
      ['d-staged', 'opponent/defender-owned'],
    ]

    let disagreements = 0
    const agreements: string[] = []
    const disagreeingCases: string[] = []

    for (const step of steps) {
      for (const awaiting of awaitings) {
        const s = battle(step, awaiting)
        for (const [unitId, label] of unitIds) {
          const p = unitPayload({ unitId })
          const real = candidateSlotsFor(p, T2, s, mockGate(s)).map((c) => c.id).sort()
          const blind = candidateSlotsForIgnoringPhase(p, T2).map((c) => c.id).sort()
          const caseLabel = `${step}/awaiting=${awaiting}/${label}`
          if (JSON.stringify(real) === JSON.stringify(blind)) {
            agreements.push(caseLabel)
          } else {
            disagreements++
            disagreeingCases.push(caseLabel)
          }
        }
      }
    }

    // 4 steps * 2 awaitings * 2 units = 16 cases total.
    expect(disagreements).toBe(15)
    expect(agreements).toEqual(['ASSIGN_SUPPORT/awaiting=ATTACKER/viewer/attacker-owned'])
    // A test finding 0 disagreements (or 16) would mean the phase/ownership gate is inert or the
    // control is not actually different from the real function — neither is the case here.
    expect(disagreements).toBeGreaterThan(0)
    expect(disagreements).toBeLessThan(16)
  })
})

// -------------------------------------------------------------------------------------------
// resolveCombatRelease — the release table
// -------------------------------------------------------------------------------------------

describe('resolveCombatRelease — ESTABLISH_SKIRMISHES', () => {
  it('a hit pairs the unit onto that row, regardless of the (stopgapped) `from`', () => {
    const s = battle('ESTABLISH_SKIRMISHES', 'DEFENDER')
    const slot: CombatSlot = { id: 'sk1-viewer-frontline', row: 1, side: 'viewer', kind: 'frontline', index: 0, position: [FRONTLINE_X, 0, 0], half: [UNIT_SLOT_HALF, UNIT_SLOT_HALF] }

    expect(resolveCombatRelease(unitPayload({ unitId: 'a-staged', from: { kind: 'staging' } }), slot, s)).toEqual({
      kind: 'pair',
      unitId: 'a-staged',
      row: 1,
    })
    // A front-line-origin drag is stopgapped as `{ kind: 'staging' }` too (G.1's CORRECTION) — a HIT
    // must resolve identically either way, since `pairSkirmish` re-derives position from state.
    expect(resolveCombatRelease(unitPayload({ unitId: 'a-front', from: { kind: 'staging' } }), slot, s)).toEqual({
      kind: 'pair',
      unitId: 'a-front',
      row: 1,
    })
  })

  it('a miss from a GENUINE staging origin resolves to unpair (a no-op once applied — see the integration test below)', () => {
    const s = battle('ESTABLISH_SKIRMISHES', 'DEFENDER')
    expect(resolveCombatRelease(unitPayload({ unitId: 'a-staged', from: { kind: 'staging' } }), null, s)).toEqual({
      kind: 'unpair',
      unitId: 'a-staged',
    })
  })

  it('a miss from a PLACED front-line unit (stopgapped as `{ kind: "staging" }`) ALSO resolves to unpair — this is the from.kind gap fix', () => {
    const s = battle('ESTABLISH_SKIRMISHES', 'DEFENDER')
    expect(resolveCombatRelease(unitPayload({ unitId: 'a-front', from: { kind: 'staging' } }), null, s)).toEqual({
      kind: 'unpair',
      unitId: 'a-front',
    })
  })

  it('rowCount === 0: the whole pipeline is a miss and never throws', () => {
    const s = battle('ESTABLISH_SKIRMISHES', 'DEFENDER')
    const t = table(0)
    expect(() => {
      const candidates = candidateSlotsFor(unitPayload({ unitId: 'a-staged' }), t, s, mockGate(s))
      const slot = nearestSlot({ x: 0, z: 0 }, candidates, COMBAT_SNAP_RADIUS)
      resolveCombatRelease(unitPayload({ unitId: 'a-staged' }), slot, s)
    }).not.toThrow()
    expect(resolveCombatRelease(unitPayload({ unitId: 'a-staged' }), null, s)).toEqual({
      kind: 'unpair',
      unitId: 'a-staged',
    })
  })
})

describe('resolveCombatRelease — ASSIGN_SUPPORT (unchanged pre-wave-2 shape)', () => {
  it('a hit assigns to that row', () => {
    const s = battle('ASSIGN_SUPPORT', 'ATTACKER')
    const slot: CombatSlot = { id: 'sk1-viewer-support-0', row: 1, side: 'viewer', kind: 'support', index: 0, position: [1.05, 0, -1.05], half: [0.22, 0.22] }
    expect(resolveCombatRelease(unitPayload({ unitId: 'a-support' }), slot, s)).toEqual({
      kind: 'assign',
      unitId: 'a-support',
      row: 1,
    })
  })

  it('a miss started from a support row returns to staging (unassign)', () => {
    const s = battle('ASSIGN_SUPPORT', 'ATTACKER')
    expect(
      resolveCombatRelease(unitPayload({ unitId: 'a-support', from: { kind: 'support', row: 0 } }), null, s),
    ).toEqual({ kind: 'unassign', unitId: 'a-support' })
  })

  it('a miss started from staging is a silent no-op (kind: none)', () => {
    const s = battle('ASSIGN_SUPPORT', 'ATTACKER')
    expect(
      resolveCombatRelease(unitPayload({ unitId: 'a-staged', from: { kind: 'staging' } }), null, s),
    ).toEqual({ kind: 'none' })
  })
})

describe('resolveCombatRelease — PLACE_COMBAT_CARDS', () => {
  it('a hit over a standardCard slot places the card there', () => {
    const s = battle('PLACE_COMBAT_CARDS', 'ATTACKER')
    const slot: CombatSlot = { id: 'sk0-viewer-standardCard', row: 0, side: 'viewer', kind: 'standardCard', index: 0, position: [1, 0, 0], half: [0.3, 0.3] }
    expect(resolveCombatRelease(cardPayload({ cardId: cardId(7) }), slot, s)).toEqual({
      kind: 'placeCard',
      cardId: cardId(7),
      row: 0,
      slot: 'standard',
    })
  })

  it('a hit over a reinforcementCard slot places it there instead', () => {
    const s = battle('PLACE_COMBAT_CARDS', 'ATTACKER')
    const slot: CombatSlot = { id: 'sk0-viewer-reinforcementCard', row: 0, side: 'viewer', kind: 'reinforcementCard', index: 0, position: [1.6, 0, 0], half: [0.3, 0.3] }
    expect(resolveCombatRelease(cardPayload({ cardId: cardId(7) }), slot, s)).toEqual({
      kind: 'placeCard',
      cardId: cardId(7),
      row: 0,
      slot: 'reinforcement',
    })
  })

  it('a miss having started from a placed slot returns the card to the hand', () => {
    const s = battle('PLACE_COMBAT_CARDS', 'ATTACKER')
    const p = cardPayload({ cardId: cardId(7), from: { kind: 'slot', row: 0, slot: 'standard' } })
    expect(resolveCombatRelease(p, null, s)).toEqual({ kind: 'returnCard', row: 0, slot: 'standard' })
  })

  it('a miss having started from the hand is a silent no-op — it never left the hand', () => {
    const s = battle('PLACE_COMBAT_CARDS', 'ATTACKER')
    expect(resolveCombatRelease(cardPayload({ from: { kind: 'hand' } }), null, s)).toEqual({ kind: 'none' })
  })
})

describe('resolveCombatRelease — a combatUnit release during PLACE_COMBAT_CARDS is a miss everywhere', () => {
  it.each(['ATTACKER', 'DEFENDER'] as const)('awaiting %s', (awaiting) => {
    const s = battle('PLACE_COMBAT_CARDS', awaiting)
    const t = table(2)
    const anyRealCardSlot: CombatSlot = { id: 'x', row: 0, side: 'viewer', kind: 'standardCard', index: 0, position: [0, 0, 0], half: [0.3, 0.3] }

    // No candidates ever exist for a unit payload here, so the real pipeline always resolves via a
    // null slot: staging-origin -> none, support-origin -> unassign. Neither is a placement.
    for (const from of [{ kind: 'staging' as const }, { kind: 'support' as const, row: 0 }]) {
      const p = unitPayload({ unitId: 'a-staged', from })
      const candidates = candidateSlotsFor(p, t, s, mockGate(s))
      expect(candidates).toEqual([])
      const release = resolveCombatRelease(p, null, s)
      expect(release.kind === 'assign' || release.kind === 'pair').toBe(false)
    }
    // Even forcing a non-null "slot" argument that could never actually occur (candidates are always
    // [] here, so nearestSlot could never return this) must not accidentally look like a card action.
    const forced = resolveCombatRelease(unitPayload({ unitId: 'a-staged' }), anyRealCardSlot, s)
    expect(forced.kind).not.toBe('placeCard')
  })
})

describe('resolveCombatRelease — totality on degenerate input', () => {
  it('rowCount === 0 never throws, in any phase, for either payload kind', () => {
    const t = table(0)
    for (const step of ['ESTABLISH_SKIRMISHES', 'ASSIGN_SUPPORT', 'PLACE_COMBAT_CARDS', 'RESOLVE_SKIRMISHES'] as const) {
      const s = battle(step, 'ATTACKER')
      expect(() => {
        const candidates = candidateSlotsFor(unitPayload({ unitId: 'a-staged' }), t, s, mockGate(s))
        const slot = nearestSlot({ x: 0, z: 0 }, candidates, COMBAT_SNAP_RADIUS)
        resolveCombatRelease(unitPayload({ unitId: 'a-staged' }), slot, s)
      }).not.toThrow()
      expect(() => resolveCombatRelease(cardPayload(), null, s)).not.toThrow()
    }
  })

  it('an unknown unit id degrades to a miss release, not a throw', () => {
    const s = battle('ESTABLISH_SKIRMISHES', 'DEFENDER')
    expect(() => resolveCombatRelease(unitPayload({ unitId: 'ghost' }), null, s)).not.toThrow()
    expect(resolveCombatRelease(unitPayload({ unitId: 'ghost' }), null, s)).toEqual({
      kind: 'unpair',
      unitId: 'ghost',
    })
  })
})

// -------------------------------------------------------------------------------------------
// Geometry cross-checks preserved from D.2 — nearestSlot ties/boundary, now phase-aware
// -------------------------------------------------------------------------------------------

describe('nearestSlot integration, preserved from D.2: boundary and tie-break behaviour still hold', () => {
  it('release exactly AT the snap-radius boundary is a hit (nearestSlot uses <=)', () => {
    const s = battle('ASSIGN_SUPPORT', 'ATTACKER')
    const candidates = candidateSlotsFor(unitPayload({ unitId: 'a-staged' }), T2, s, mockGate(s))
    const target = candidates[0]
    const boundaryPoint = { x: target.position[0] + COMBAT_SNAP_RADIUS, z: target.position[2] }
    expect(nearestSlot(boundaryPoint, candidates, COMBAT_SNAP_RADIUS)?.id).toBe(target.id)

    const justBeyond = { x: target.position[0] + COMBAT_SNAP_RADIUS + 1e-6, z: target.position[2] }
    expect(nearestSlot(justBeyond, candidates, COMBAT_SNAP_RADIUS)).toBeNull()
  })

  it('the opponent half has no candidate slots for a viewer-owned unit, even at ESTABLISH_SKIRMISHES', () => {
    const s = battle('ESTABLISH_SKIRMISHES', 'DEFENDER')
    const candidates = candidateSlotsFor(unitPayload({ unitId: 'a-staged' }), T2, s, mockGate(s))
    expect(candidates.every((c) => c.side === 'viewer')).toBe(true)
    const opponentPoint = { x: -FRONTLINE_X, z: rowZ(1, 2) }
    expect(nearestSlot(opponentPoint, candidates, COMBAT_SNAP_RADIUS)).toBeNull()
  })
})

// -------------------------------------------------------------------------------------------
// Integration: resolveCombatRelease feeding state/combatStore.ts — the front-line miss/store
// idempotency that closes the `from.kind` type gap (see combatDrop.ts's header).
// -------------------------------------------------------------------------------------------

function miniBattle(): CombatState {
  return {
    ...EMPTY_COMBAT_STATE,
    open: true,
    step: 'ESTABLISH_SKIRMISHES',
    attacker: 'p1',
    defender: 'p2',
    viewer: 'p2',
    skirmishes: [
      skirmish({ attackerUnit: 'a-front', defenderUnit: 'd-front', supportingUnits: ['d-support-0'] }),
      skirmish(),
    ],
    units: {
      'a-front': unit('a-front', 'p1'),
      'd-front': unit('d-front', 'p2'),
      'd-support-0': unit('d-support-0', 'p2'),
      'd-staging-0': unit('d-staging-0', 'p2'),
    },
    staging: { viewer: ['d-staging-0'], opponent: [] },
  }
}

describe('integration: a front-line-origin miss really unpairs, via the real store', () => {
  const INITIAL_SNAPSHOT = useCombatStore.getState()

  it('a-front, dragged and missed, is returned to its OWNER\'s staging panel', () => {
    useCombatStore.setState(INITIAL_SNAPSHOT, true)
    useCombatStore.getState().openCombat(miniBattle())
    const state = useCombatStore.getState()

    const release = resolveCombatRelease(unitPayload({ unitId: 'a-front', from: { kind: 'staging' } }), null, state)
    expect(release).toEqual({ kind: 'unpair', unitId: 'a-front' })

    if (release.kind === 'unpair') useCombatStore.getState().unpairSkirmish(release.unitId)
    const after = useCombatStore.getState()
    expect(after.skirmishes[0].attackerUnit).toBeNull()
    expect(after.staging.opponent).toContain('a-front') // a-front's owner (p1) is the opponent here
  })

  it('a GENUINE staging-origin unit, dragged and missed, is a referentially-unchanged no-op', () => {
    useCombatStore.setState(INITIAL_SNAPSHOT, true)
    useCombatStore.getState().openCombat(miniBattle())
    const state = useCombatStore.getState()

    const release = resolveCombatRelease(
      unitPayload({ unitId: 'd-staging-0', from: { kind: 'staging' } }),
      null,
      state,
    )
    expect(release).toEqual({ kind: 'unpair', unitId: 'd-staging-0' })

    const before = useCombatStore.getState()
    if (release.kind === 'unpair') useCombatStore.getState().unpairSkirmish(release.unitId)
    // d-staging-0 was never paired, so `unpairSkirmish` finds nowhere to remove it FROM: `fromRow`
    // stays -1 and the action returns the state object unchanged (combatStore.ts's own no-op
    // contract) — this is what lets `resolveCombatRelease` return the SAME `unpair` shape for both
    // a genuine staging-origin miss and a front-line-origin one without distinguishing them.
    expect(useCombatStore.getState()).toBe(before)
  })

  it('a hit on another front-line slot moves the unit there, displacing correctly', () => {
    useCombatStore.setState(INITIAL_SNAPSHOT, true)
    useCombatStore.getState().openCombat(miniBattle())

    const release = resolveCombatRelease(
      unitPayload({ unitId: 'a-front', from: { kind: 'staging' } }),
      { id: 'sk1-opponent-frontline', row: 1, side: 'opponent', kind: 'frontline', index: 0, position: [-FRONTLINE_X, 0, 0], half: [UNIT_SLOT_HALF, UNIT_SLOT_HALF] },
      useCombatStore.getState(),
    )
    expect(release).toEqual({ kind: 'pair', unitId: 'a-front', row: 1 })

    if (release.kind === 'pair') useCombatStore.getState().pairSkirmish(release.unitId, release.row)
    const after = useCombatStore.getState()
    expect(after.skirmishes[0].attackerUnit).toBeNull()
    expect(after.skirmishes[1].attackerUnit).toBe('a-front')
  })
})
