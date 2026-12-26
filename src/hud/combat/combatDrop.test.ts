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
 *  - **[Iteration 8 CORRECTION, the RESOLVE_SKIRMISHES card-placement stall]** `combatCardPlacementSide`
 *    directly, across every admitting/refusing combination `state.pending` can take, AND
 *    `candidateSlotsFor`'s card branch now offering the viewer's card slots during `RESOLVE_SKIRMISHES`
 *    precisely when a Cancel-replacement is pending for the viewer's own battle side (never for the
 *    opponent's — see `combatDrop.ts`'s header for why `'viewer'` is hardcoded) — and a FULL PIPELINE
 *    case chaining `candidateSlotsFor` → `nearestSlot` → `resolveCombatRelease` → `matchPlaceCombatCard`
 *    (`commandBridge.ts`, imported read-only) and asserting `toBe` on the exact `legal` entry selected,
 *    proving the drag is driveable end to end in this second context without any change to the
 *    submit-side files. A companion case proves the negative: with no admitting `legal`/`pending`, no
 *    candidate is ever invented.
 *
 * Doc 08 §5.2 / H5 discipline (as the D.2 suite already established): rowCount, per-row supporter
 * counts, which side/row a payload starts from, and now which PHASE is under test are all varied
 * throughout, never held at one symmetric default.
 */
import { BASE_RULESET_SKIRMISH_RESOLUTION } from '../../engine/__fixtures__/baseRuleset.js'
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
import {
  candidateSlotsFor,
  combatCardPlacementSide,
  combatCardUnplaceLegal,
  combatCardUnplaceOpen,
  resolveCombatRelease,
} from './combatDrop'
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
import type { CombatPendingDecision } from '../../state/combatTypes'
import { cardId } from '../../engine/types'
// Read-only: proving the full pipeline's OUTPUT is exactly what the real, already-step-blind
// submit-side matcher needs (this file's header, new bullet) — never edited, `commandBridge.ts` is
// owned by a concurrent milestone.
import { matchPlaceCombatCard, matchUnplaceCombatCard } from '../../live/commandBridge'
import type { Command } from 'sc-console/core'

/** An aspect wide enough that nothing has to move closer together. */
const ROOMY = 8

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
  return combatSlots(input, ROOMY)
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

/** A `CombatPendingSkirmishResolution` naming exactly `awaitingCancelReplacement` and nothing else
 *  outstanding — the shape `live/projection/projectBattle.ts:467` copies straight off the server's
 *  own `pending` (`combatDrop.ts`'s `combatCardPlacementSide` doc comment). The other three
 *  concurrent facets are left at their "nothing owed" value; no test below needs them non-empty. */
function pendingCancelReplacement(
  awaitingCancelReplacement: Array<'ATTACKER' | 'DEFENDER'>,
  skirmishIndex = 0,
): CombatPendingDecision {
  return {
    '@kind': 'SkirmishResolution',
    skirmishIndex,
    awaitingCancelReplacement,
    awaitingTargetChoice: [],
    awaitingCloakWithdrawal: {},
    awaitingEndOfDestroyChoice: null,
    ...BASE_RULESET_SKIRMISH_RESOLUTION,
  }
}

/** A minimal wire `Command`, cast the same way `commandBridge.test.ts`'s own `cmd` helper does —
 *  `matchPlaceCombatCard` only ever reads `@type`/`skirmishIndex`/`card` off it. */
function wireCommand(o: Record<string, unknown>): Command {
  return o as unknown as Command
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

// CORRECTION (iteration 8): "RESOLVE_SKIRMISHES ... everything is []" was true unconditionally before
// this milestone. It still holds for a `combatUnit` payload (units never open during this step, in
// EITHER context — `RESOLVE_SKIRMISHES`'s own resolution gestures are clicks, not drags) and for a
// `combatCard` payload absent a pending Cancel-replacement (every case in THIS describe block: none
// of these fixtures ever sets `pending`, so it stays `undefined` throughout, exactly as before). The
// admitting case — `pending.awaitingCancelReplacement` naming the viewer — is its own describe block
// below, immediately after this one, rather than folded in here, so this block's name keeps meaning
// exactly what it says for the fixtures it actually uses.
describe('candidateSlotsFor — RESOLVE_SKIRMISHES and any other step: everything is [] absent a pending Cancel-replacement', () => {
  it.each(['ATTACKER', 'DEFENDER'] as const)('RESOLVE_SKIRMISHES, awaiting %s, no pending set', (awaiting) => {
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

// -------------------------------------------------------------------------------------------
// [Iteration 8 CORRECTION] combatCardPlacementSide — the RESOLVE_SKIRMISHES Cancel-replacement admit
// -------------------------------------------------------------------------------------------
//
// `BattleDecider.currentCardPlacementContext` (`BattleDecider.java:2661-2697`) admits card placement
// in TWO contexts, not one: `PLACE_COMBAT_CARDS` (`:2669-2677`, unchanged, covered above) and a
// `RESOLVE_SKIRMISHES` Cancel-replacement (`:2680-2690`), gated on `pending.awaitingCancelReplacement`
// naming the acting side — never on `actingSide`/`actingBattleSide`, which hardcode `'ATTACKER'` for
// this step for an unrelated reason (`combatModel.ts:292-293`, `combatDrop.ts`'s own doc comment on
// `combatCardPlacementSide` has the full argument). Exercised directly here (not only through
// `candidateSlotsFor`) because it is the one predicate `CombatHands.tsx` ALSO calls, so its contract
// deserves its own matrix independent of the slot geometry.

describe('combatCardPlacementSide — PLACE_COMBAT_CARDS is unchanged (acting side, canAct-gated)', () => {
  it('returns the acting side when canAct holds, flipping with awaiting exactly as candidateSlotsFor already proves above', () => {
    expect(combatCardPlacementSide(battle('PLACE_COMBAT_CARDS', 'ATTACKER'))).toBe('viewer')
    expect(combatCardPlacementSide(battle('PLACE_COMBAT_CARDS', 'DEFENDER'))).toBe('opponent')
  })
})

describe('combatCardPlacementSide — RESOLVE_SKIRMISHES: gated on pending.awaitingCancelReplacement, never on actingSide', () => {
  it("admits the viewer when pending names the viewer's own battle side (ATTACKER, per battle()'s fixture)", () => {
    const s = battle('RESOLVE_SKIRMISHES', 'ATTACKER')
    const withPending: CombatState = { ...s, pending: pendingCancelReplacement(['ATTACKER']) }
    expect(combatCardPlacementSide(withPending)).toBe('viewer')
  })

  it('admits the viewer even though actingBattleSide/actingSide would say something else entirely for this step ' +
    '(actingBattleSide hardcodes ATTACKER for RESOLVE_SKIRMISHES for the UNRELATED ResolveSkirmish-click reason) — ' +
    'proving this function does not reuse actingSide for the second context', () => {
    // awaiting is DEFENDER here, and actingBattleSide(RESOLVE_SKIRMISHES) ignores awaiting entirely
    // anyway (always 'ATTACKER') — neither knob changes the answer, only `pending` does.
    const s = battle('RESOLVE_SKIRMISHES', 'DEFENDER')
    const withPending: CombatState = { ...s, pending: pendingCancelReplacement(['ATTACKER']) }
    expect(combatCardPlacementSide(withPending)).toBe('viewer')
  })

  it("refuses when pending names only the OPPONENT's battle side (DEFENDER) — the viewer never drags for the opponent", () => {
    const s = battle('RESOLVE_SKIRMISHES', 'ATTACKER')
    const withPending: CombatState = { ...s, pending: pendingCancelReplacement(['DEFENDER']) }
    expect(combatCardPlacementSide(withPending)).toBeNull()
  })

  it('admits the viewer when BOTH sides are concurrently awaiting a replacement (the four-facets doc comment\'s own scenario)', () => {
    const s = battle('RESOLVE_SKIRMISHES', 'ATTACKER')
    const withPending: CombatState = { ...s, pending: pendingCancelReplacement(['ATTACKER', 'DEFENDER']) }
    expect(combatCardPlacementSide(withPending)).toBe('viewer')
  })

  it('refuses when awaitingCancelReplacement is empty (some OTHER facet of the same pending decision is outstanding)', () => {
    const s = battle('RESOLVE_SKIRMISHES', 'ATTACKER')
    const withPending: CombatState = { ...s, pending: pendingCancelReplacement([]) }
    expect(combatCardPlacementSide(withPending)).toBeNull()
  })

  it('refuses when pending is the OTHER union variant (Retreat) — never mistaken for a SkirmishResolution', () => {
    const s = battle('RESOLVE_SKIRMISHES', 'ATTACKER')
    const withPending: CombatState = {
      ...s,
      pending: { '@kind': 'Retreat', side: 'ATTACKER', requiredCount: 1 },
    }
    expect(combatCardPlacementSide(withPending)).toBeNull()
  })

  it('refuses when pending is null/undefined, unchanged from before this CORRECTION', () => {
    const s = battle('RESOLVE_SKIRMISHES', 'ATTACKER')
    expect(combatCardPlacementSide({ ...s, pending: null })).toBeNull()
    expect(combatCardPlacementSide({ ...s, pending: undefined })).toBeNull()
  })

  it('refuses a spectator outright, even with an otherwise-admitting pending — the screen-geometry ' +
    "ATTACKER default must never be read as a grant (mirrors canAct's own spectator refusal)", () => {
    const s: CombatState = { ...battle('RESOLVE_SKIRMISHES', 'ATTACKER'), viewer: 'playerC' } // neither attacker nor defender
    const withPending: CombatState = { ...s, pending: pendingCancelReplacement(['ATTACKER', 'DEFENDER']) }
    expect(combatCardPlacementSide(withPending)).toBeNull()
  })
})

describe('candidateSlotsFor — RESOLVE_SKIRMISHES with an admitting pending Cancel-replacement (the stall fix)', () => {
  it("offers the viewer's own standardCard AND reinforcementCard slots, every row — same shape as PLACE_COMBAT_CARDS' acting-side offer", () => {
    const s = battle('RESOLVE_SKIRMISHES', 'ATTACKER')
    const withPending: CombatState = { ...s, pending: pendingCancelReplacement(['ATTACKER']) }
    const candidates = candidateSlotsFor(cardPayload(), T2, withPending, mockGate(withPending))
    expect(candidates).toHaveLength(4) // 2 rows * 2 slot kinds, same as the PLACE_COMBAT_CARDS case above
    expect(candidates.every((c) => c.side === 'viewer')).toBe(true)
    expect(candidates.filter((c) => c.kind === 'standardCard')).toHaveLength(2)
    expect(candidates.filter((c) => c.kind === 'reinforcementCard')).toHaveLength(2)
  })

  it("does NOT invent an affordance for the opponent's own pending replacement — [] for a card payload when only the opponent is named", () => {
    const s = battle('RESOLVE_SKIRMISHES', 'ATTACKER')
    const withPending: CombatState = { ...s, pending: pendingCancelReplacement(['DEFENDER']) }
    expect(candidateSlotsFor(cardPayload(), T2, withPending, mockGate(withPending))).toEqual([])
  })

  it('a combatUnit payload STILL gets nothing here — the admit is card-only, units never open during RESOLVE_SKIRMISHES', () => {
    const s = battle('RESOLVE_SKIRMISHES', 'ATTACKER')
    const withPending: CombatState = { ...s, pending: pendingCancelReplacement(['ATTACKER']) }
    expect(candidateSlotsFor(unitPayload({ unitId: 'a-staged' }), T2, withPending, mockGate(withPending))).toEqual([])
  })
})

describe('the RESOLVE_SKIRMISHES card replacement, driven END TO END (the stall\'s acceptance line)', () => {
  it('candidateSlotsFor -> nearestSlot -> resolveCombatRelease -> matchPlaceCombatCard selects the exact legal command, by reference (toBe)', () => {
    const s = battle('RESOLVE_SKIRMISHES', 'ATTACKER')
    const withPending: CombatState = { ...s, pending: pendingCancelReplacement(['ATTACKER']) }
    const replacementCard = cardId(2) // one of battle()'s viewer hand cards

    // 1. The drag affordance exists at all: candidateSlotsFor offers a real card slot.
    const candidates = candidateSlotsFor(cardPayload({ cardId: replacementCard }), T2, withPending, mockGate(withPending))
    expect(candidates.length).toBeGreaterThan(0)
    const target = candidates.find((c) => c.row === 1 && c.kind === 'standardCard')!
    expect(target).toBeDefined()

    // 2. The drop hit-tests onto that exact slot (a real release, not a hand-picked literal).
    const slot = nearestSlot(target.position ? { x: target.position[0], z: target.position[2] } : { x: 0, z: 0 }, candidates, COMBAT_SNAP_RADIUS)
    expect(slot).toBe(target)

    // 3. The release resolves to a placeCard intent naming that row/card/slot.
    const release = resolveCombatRelease(cardPayload({ cardId: replacementCard }), slot, withPending)
    expect(release).toEqual({ kind: 'placeCard', cardId: replacementCard, row: 1, slot: 'standard' })
    if (release.kind !== 'placeCard') throw new Error('unreachable — asserted above')

    // 4. That intent is exactly what the ALREADY step-blind, unmodified `matchPlaceCombatCard`
    //    (`commandBridge.ts`) needs to select the real `legal` entry — proving the whole pipeline is
    //    driveable in this second context without touching a single submit-side file.
    const legal: Command[] = [
      wireCommand({ '@type': 'PlaceStandardCard', player: 'playerA', order: {}, skirmishIndex: 0, card: replacementCard }),
      wireCommand({ '@type': 'PlaceStandardCard', player: 'playerA', order: {}, skirmishIndex: release.row, card: replacementCard }),
      wireCommand({ '@type': 'PlaceReinforcementCard', player: 'playerA', order: {}, skirmishIndex: release.row, card: replacementCard }),
    ]
    const m = matchPlaceCombatCard(legal, {
      skirmishIndex: release.row,
      card: release.cardId,
      slot: release.slot === 'standard' ? 'STANDARD' : 'REINFORCEMENT',
    })
    expect(m.candidates).toHaveLength(1)
    expect(m.candidates[0]).toBe(legal[1]) // referential identity — SELECTED, not reconstructed
  })

  it('the negative: with no admitting pending, the whole pipeline stays a miss — no affordance is invented', () => {
    const s = battle('RESOLVE_SKIRMISHES', 'ATTACKER') // pending undefined
    const candidates = candidateSlotsFor(cardPayload(), T2, s, mockGate(s))
    expect(candidates).toEqual([])
    const slot = nearestSlot({ x: 0, z: 0 }, candidates, COMBAT_SNAP_RADIUS)
    expect(slot).toBeNull()
    // A card dragged from the hand that misses has nowhere to return from — `none`, not `placeCard`.
    expect(resolveCombatRelease(cardPayload(), slot, s)).toEqual({ kind: 'none' })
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

  // [This task] Dragging a PLACED card — the { kind: 'slot' } origin arm, constructed for the first
  // time by CombatCardSlots.tsx this task. See this file's header CORRECTION for the full argument.

  it('[this task] dropping a placed card back onto the EXACT slot it came from is a no-op — no command, not even a same-value placeCard resubmit', () => {
    const s = battle('PLACE_COMBAT_CARDS', 'ATTACKER')
    const slot: CombatSlot = { id: 'sk0-viewer-standardCard', row: 0, side: 'viewer', kind: 'standardCard', index: 0, position: [1, 0, 0], half: [0.3, 0.3] }
    const p = cardPayload({ cardId: cardId(7), from: { kind: 'slot', row: 0, slot: 'standard' } })
    expect(resolveCombatRelease(p, slot, s)).toEqual({ kind: 'none' })
  })

  it('[this task] dropping a placed card back onto its own slot but with a DIFFERENT card id — still a no-op, keyed on (row, slot), not on cardId', () => {
    // Guards against an accidental cardId-equality implementation: the no-op is "same origin slot",
    // not "same card", and a payload's own cardId always matches its own from-slot in practice
    // anyway (nothing else could be dragging out of that slot) — this proves the check reads
    // `payload.from`, never `payload.cardId`.
    const s = battle('PLACE_COMBAT_CARDS', 'ATTACKER')
    const slot: CombatSlot = { id: 'sk0-viewer-standardCard', row: 0, side: 'viewer', kind: 'standardCard', index: 0, position: [1, 0, 0], half: [0.3, 0.3] }
    const p = cardPayload({ cardId: cardId(99), from: { kind: 'slot', row: 0, slot: 'standard' } })
    expect(resolveCombatRelease(p, slot, s)).toEqual({ kind: 'none' })
  })

  it('[this task] a hit on a DIFFERENT slot from a slot-origin drag still resolves to placeCard, unconditionally — "moves it" (see header CORRECTION point 2 for why this stays a placeCard rather than being rerouted to returnCard)', () => {
    const s = battle('PLACE_COMBAT_CARDS', 'ATTACKER')
    // Started at row 0's standard slot, dropped on row 1's reinforcement slot.
    const target: CombatSlot = { id: 'sk1-viewer-reinforcementCard', row: 1, side: 'viewer', kind: 'reinforcementCard', index: 0, position: [1.6, 0, -1], half: [0.3, 0.3] }
    const p = cardPayload({ cardId: cardId(7), from: { kind: 'slot', row: 0, slot: 'standard' } })
    expect(resolveCombatRelease(p, target, s)).toEqual({
      kind: 'placeCard',
      cardId: cardId(7),
      row: 1,
      slot: 'reinforcement',
    })
  })

  it('[this task] a hand-origin drag onto a slot is unaffected by the new no-op check — from.kind !== "slot" can never match', () => {
    const s = battle('PLACE_COMBAT_CARDS', 'ATTACKER')
    const slot: CombatSlot = { id: 'sk0-viewer-standardCard', row: 0, side: 'viewer', kind: 'standardCard', index: 0, position: [1, 0, 0], half: [0.3, 0.3] }
    const p = cardPayload({ cardId: cardId(7), from: { kind: 'hand' } })
    expect(resolveCombatRelease(p, slot, s)).toEqual({
      kind: 'placeCard',
      cardId: cardId(7),
      row: 0,
      slot: 'standard',
    })
  })
})

// -------------------------------------------------------------------------------------------
// [This task] combatCardUnplaceOpen / combatCardUnplaceLegal — draggability's two mode-specific
// halves (the maintainer's "when not yet confirmed", gated on `legal`/state, never a bare step
// check at the call site — see this file's header CORRECTION, point 5).
// -------------------------------------------------------------------------------------------

describe('combatCardUnplaceOpen — mock mode: narrower than combatCardPlacementSide by design', () => {
  it('open exactly when it is PLACE_COMBAT_CARDS and the viewer is the acting, able side', () => {
    expect(combatCardUnplaceOpen(battle('PLACE_COMBAT_CARDS', 'ATTACKER'))).toBe(true) // viewer === attacker
    expect(combatCardUnplaceOpen(battle('PLACE_COMBAT_CARDS', 'DEFENDER'))).toBe(false) // not the viewer's turn
  })

  it('⚠⚠ CLOSED during RESOLVE_SKIRMISHES even with an admitting Cancel-replacement pending — the real engine asymmetry (decideUnplaceCombatCard has no such second context, unlike decidePlaceStandardCard)', () => {
    const s = battle('RESOLVE_SKIRMISHES', 'ATTACKER')
    const withPending: CombatState = { ...s, pending: pendingCancelReplacement(['ATTACKER']) }
    // The SAME state that makes combatCardPlacementSide admit a NEW placement...
    expect(combatCardPlacementSide(withPending)).toBe('viewer')
    // ...must NOT also open the unplace gesture — see the header's engine citation.
    expect(combatCardUnplaceOpen(withPending)).toBe(false)
  })

  it('closed for every other step', () => {
    for (const step of ['ESTABLISH_SKIRMISHES', 'ASSIGN_SUPPORT', 'RESOLVE_SKIRMISHES', 'DRAW_COMBAT_CARDS'] as const) {
      expect(combatCardUnplaceOpen(battle(step, 'ATTACKER'))).toBe(false)
    }
  })

  it('closed for a spectator, even with otherwise-admitting step/awaiting', () => {
    const s: CombatState = { ...battle('PLACE_COMBAT_CARDS', 'ATTACKER'), viewer: 'playerC' }
    expect(combatCardUnplaceOpen(s)).toBe(false)
  })
})

describe('combatCardUnplaceLegal — live mode: SELECTS from `legal` via the already-exported matchUnplaceCombatCard, never re-derives the rule', () => {
  it('true when legal names exactly (row, slot)', () => {
    const legal: Command[] = [wireCommand({ '@type': 'UnplaceCombatCard', skirmishIndex: 1, slot: 'REINFORCEMENT' })]
    expect(combatCardUnplaceLegal(legal, 1, 'reinforcement')).toBe(true)
  })

  it('false when legal names a different row', () => {
    const legal: Command[] = [wireCommand({ '@type': 'UnplaceCombatCard', skirmishIndex: 0, slot: 'STANDARD' })]
    expect(combatCardUnplaceLegal(legal, 1, 'standard')).toBe(false)
  })

  it('false when legal names a different slot on the same row', () => {
    const legal: Command[] = [wireCommand({ '@type': 'UnplaceCombatCard', skirmishIndex: 0, slot: 'REINFORCEMENT' })]
    expect(combatCardUnplaceLegal(legal, 0, 'standard')).toBe(false)
  })

  it('false for an empty legal set — a real, non-race outcome (decideUnplaceCombatCard refused this exact slot), not an error', () => {
    expect(combatCardUnplaceLegal([], 0, 'standard')).toBe(false)
  })

  it('false when legal is null (never fetched) — degrades, never throws', () => {
    expect(() => combatCardUnplaceLegal(null, 0, 'standard')).not.toThrow()
    expect(combatCardUnplaceLegal(null, 0, 'standard')).toBe(false)
  })

  it('does not confuse UnplaceCombatCard with a same-row PlaceStandardCard also sitting in legal', () => {
    const legal: Command[] = [
      wireCommand({ '@type': 'PlaceStandardCard', skirmishIndex: 0, card: cardId(1) }),
    ]
    expect(combatCardUnplaceLegal(legal, 0, 'standard')).toBe(false)
  })
})

// -------------------------------------------------------------------------------------------
// [This task] The drag-back, driven end to end — the mirror of the existing
// "driven END TO END" block above, proving `matchUnplaceCombatCard` selects (never constructs) the
// exact `legal` entry a `returnCard` release names.
// -------------------------------------------------------------------------------------------

describe('[this task] a placed-card drag-out, driven END TO END', () => {
  it('candidateSlotsFor -> nearestSlot (a miss) -> resolveCombatRelease -> matchUnplaceCombatCard selects the exact legal command, by reference (toBe)', () => {
    const s = battle('PLACE_COMBAT_CARDS', 'ATTACKER') // acting = viewer
    const placedCard = cardId(2)
    const p = cardPayload({ cardId: placedCard, from: { kind: 'slot', row: 1, slot: 'standard' } })

    // 1. Released with no slot (off the board entirely) — a genuine miss.
    const slot = nearestSlot({ x: 999, z: 999 }, candidateSlotsFor(p, T2, s, mockGate(s)), COMBAT_SNAP_RADIUS)
    expect(slot).toBeNull()

    // 2. The release resolves to returning the card, naming its ORIGIN row/slot (never the release
    //    point, which is nowhere in particular).
    const release = resolveCombatRelease(p, slot, s)
    expect(release).toEqual({ kind: 'returnCard', row: 1, slot: 'standard' })
    if (release.kind !== 'returnCard') throw new Error('unreachable — asserted above')

    // 3. That intent is exactly what `matchUnplaceCombatCard` (commandBridge.ts, unmodified) needs
    //    to select the real `legal` entry.
    const legal: Command[] = [
      wireCommand({ '@type': 'UnplaceCombatCard', skirmishIndex: 0, slot: 'STANDARD' }),
      wireCommand({ '@type': 'UnplaceCombatCard', skirmishIndex: release.row, slot: 'STANDARD' }),
      wireCommand({ '@type': 'UnplaceCombatCard', skirmishIndex: release.row, slot: 'REINFORCEMENT' }),
    ]
    const m = matchUnplaceCombatCard(legal, {
      skirmishIndex: release.row,
      slot: release.slot === 'standard' ? 'STANDARD' : 'REINFORCEMENT',
    })
    expect(m.candidates).toHaveLength(1)
    expect(m.candidates[0]).toBe(legal[1]) // referential identity — SELECTED, not reconstructed
  })

  it('the negative: with no matching legal UnplaceCombatCard, the pipeline stays honest — nothing is invented to submit', () => {
    const legal: Command[] = [wireCommand({ '@type': 'UnplaceCombatCard', skirmishIndex: 4, slot: 'STANDARD' })]
    const m = matchUnplaceCombatCard(legal, { skirmishIndex: 1, slot: 'STANDARD' })
    expect(m.candidates).toEqual([])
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
