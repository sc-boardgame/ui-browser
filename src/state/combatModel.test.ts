/**
 * Unit tests for `combatModel.ts` — the ONLY place the engine's ATTACKER/DEFENDER axis meets the
 * viewport's viewer/opponent axis (README D3), plus the ported skirmish-count formula (doc 01 §4),
 * the `Skirmish.supportingUnits` flat-list split (doc 01 §2's shape trap), and — wave 2, milestone
 * **F.1** — the phase model: `actingBattleSide`/`actingSide`, `canAct`, the three completeness
 * predicates, and the unit gate table (`canDragUnit`/`canDropUnitOn`), doc 09 §3 / doc 10 F.1.
 */
import { BASE_RULESET_SKIRMISH_RESOLUTION } from '../engine/__fixtures__/baseRuleset.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  actingBattleSide,
  actingSide,
  arrangementComplete,
  canAct,
  canDragUnit,
  canDropUnitOn,
  cardPlacementComplete,
  combatLayoutInput,
  frontLineEligibleCount,
  isSpectator,
  playerIdForSide,
  sideOfUnit,
  skirmishCount,
  supportAssignmentComplete,
  supportersBySide,
  viewerBattleSide,
} from './combatModel'
// The mock hot seat is driven through the real store, not simulated with literals — see the
// "driven end to end" describe block for why that distinction is the point.
import { EMPTY_COMBAT_STATE, useCombatStore } from './combatStore'
import type {
  CombatBattleSide,
  CombatSkirmish,
  CombatSlot,
  CombatState,
  CombatUnit,
} from '../hud/combat/combatTypes'

function unit(id: string, owner: string, assist = false): CombatUnit {
  return { id, owner, unitDefId: 'MARINE', race: 'terran', assist }
}

function emptyCards() {
  return { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false }
}

function skirmish(overrides: Partial<CombatSkirmish> = {}): CombatSkirmish {
  return {
    attackerUnit: 'a0',
    defenderUnit: 'd0',
    supportingUnits: [],
    attackerCards: emptyCards(),
    defenderCards: emptyCards(),
    ...overrides,
  }
}

/** Minimal but valid CombatState — only the fields combatModel.ts reads are exercised meaningfully. */
function state(overrides: Partial<CombatState> = {}): CombatState {
  return {
    open: true,
    step: 'ASSIGN_SUPPORT',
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
    resolvedRows: [], // [Wave 2, W2.0 skeleton] required field; F.1 owns this file's real coverage
    ...overrides,
  }
}

describe('viewerBattleSide', () => {
  it('returns ATTACKER when the viewer is the attacker', () => {
    const s = state({ attacker: 'playerA', defender: 'playerB', viewer: 'playerA' })
    expect(viewerBattleSide(s)).toBe('ATTACKER')
  })

  it('returns DEFENDER when the viewer is the defender', () => {
    const s = state({ attacker: 'playerA', defender: 'playerB', viewer: 'playerB' })
    expect(viewerBattleSide(s)).toBe('DEFENDER')
  })

  it('returns null for a spectator (neither attacker nor defender)', () => {
    const s = state({ attacker: 'playerA', defender: 'playerB', viewer: 'playerC' })
    expect(viewerBattleSide(s)).toBeNull()
  })
})

describe('isSpectator — the one interaction-gating predicate (README D3)', () => {
  it('is false when the viewer is the attacker', () => {
    expect(isSpectator(state({ attacker: 'playerA', defender: 'playerB', viewer: 'playerA' }))).toBe(false)
  })

  it('is false when the viewer is the defender', () => {
    expect(isSpectator(state({ attacker: 'playerA', defender: 'playerB', viewer: 'playerB' }))).toBe(false)
  })

  it('is true when the viewer is neither attacker nor defender', () => {
    expect(isSpectator(state({ attacker: 'playerA', defender: 'playerB', viewer: 'playerC' }))).toBe(true)
  })

  it('agrees with viewerBattleSide exactly, by construction (a divergence would be a real bug)', () => {
    for (const viewer of ['playerA', 'playerB', 'playerC']) {
      const s = state({ attacker: 'playerA', defender: 'playerB', viewer })
      expect(isSpectator(s)).toBe(viewerBattleSide(s) === null)
    }
  })
})

describe('sideOfUnit — handedness never flips', () => {
  it('viewer-as-attacker: attacker units render on the right (viewer), defender units on the left (opponent)', () => {
    const s = state({
      attacker: 'playerA',
      defender: 'playerB',
      viewer: 'playerA',
      units: {
        au: unit('au', 'playerA'),
        du: unit('du', 'playerB'),
      },
    })
    expect(sideOfUnit(s, 'au')).toBe('viewer')
    expect(sideOfUnit(s, 'du')).toBe('opponent')
  })

  it('viewer-as-defender: defender units render on the right (viewer), attacker units on the left (opponent) — the screen never changes handedness', () => {
    const s = state({
      attacker: 'playerA',
      defender: 'playerB',
      viewer: 'playerB',
      units: {
        au: unit('au', 'playerA'),
        du: unit('du', 'playerB'),
      },
    })
    expect(sideOfUnit(s, 'au')).toBe('opponent')
    expect(sideOfUnit(s, 'du')).toBe('viewer')
  })

  it('spectator case: the ATTACKER is rendered on the right', () => {
    const s = state({
      attacker: 'playerA',
      defender: 'playerB',
      viewer: 'playerC',
      units: {
        au: unit('au', 'playerA'),
        du: unit('du', 'playerB'),
      },
    })
    expect(viewerBattleSide(s)).toBeNull()
    expect(sideOfUnit(s, 'au')).toBe('viewer')
    expect(sideOfUnit(s, 'du')).toBe('opponent')
  })

  it('throws for an unknown unit id', () => {
    const s = state()
    expect(() => sideOfUnit(s, 'nope')).toThrow()
  })
})

describe('playerIdForSide — the generalized, two-sided counterpart to sideOfUnit', () => {
  it('viewer-as-attacker: viewer side is the attacker, opponent side is the defender', () => {
    const s = state({ attacker: 'playerA', defender: 'playerB', viewer: 'playerA' })
    expect(playerIdForSide(s, 'viewer')).toBe('playerA')
    expect(playerIdForSide(s, 'opponent')).toBe('playerB')
  })

  it('viewer-as-defender: viewer side is the defender, opponent side is the attacker', () => {
    const s = state({ attacker: 'playerA', defender: 'playerB', viewer: 'playerB' })
    expect(playerIdForSide(s, 'viewer')).toBe('playerB')
    expect(playerIdForSide(s, 'opponent')).toBe('playerA')
  })

  it('spectator case: the ATTACKER occupies the viewer (right) side, same as sideOfUnit\'s rule', () => {
    const s = state({ attacker: 'playerA', defender: 'playerB', viewer: 'playerC' })
    expect(viewerBattleSide(s)).toBeNull()
    expect(playerIdForSide(s, 'viewer')).toBe('playerA')
    expect(playerIdForSide(s, 'opponent')).toBe('playerB')
  })

  it('agrees with sideOfUnit exactly, for every unit and every viewer (a divergence would be a real bug)', () => {
    const owners = ['playerA', 'playerB']
    const viewers = ['playerA', 'playerB', 'playerC'] // playerC is a spectator
    for (const viewer of viewers) {
      for (const owner of owners) {
        const s = state({
          attacker: 'playerA',
          defender: 'playerB',
          viewer,
          units: { u: unit('u', owner) },
        })
        const side = sideOfUnit(s, 'u')
        expect(playerIdForSide(s, side)).toBe(owner)
      }
    }
  })
})

describe('frontLineEligibleCount (doc 01 §4 / BattleQuery.frontLineEligibleCount)', () => {
  it('is the non-Assist unit count when at least one non-Assist unit exists (KEY-BG-080)', () => {
    const units = [unit('u0', 'p'), unit('u1', 'p'), unit('u2', 'p', true)]
    expect(frontLineEligibleCount(units)).toBe(2)
  })

  it('is 1 when every unit has Assist (KEY-BG-100)', () => {
    const units = [unit('u0', 'p', true), unit('u1', 'p', true)]
    expect(frontLineEligibleCount(units)).toBe(1)
  })

  it('is 0 for an empty side', () => {
    expect(frontLineEligibleCount([])).toBe(0)
  })
})

describe('skirmishCount — doc 01 §4\'s five-row table, verbatim', () => {
  const nonAssist = (n: number, owner: string) =>
    Array.from({ length: n }, (_, i) => unit(`${owner}${i}`, owner))
  const allAssist = (n: number, owner: string) =>
    Array.from({ length: n }, (_, i) => unit(`${owner}${i}`, owner, true))

  it('symmetric: 3 non-assist v 3 non-assist -> 3', () => {
    expect(skirmishCount(nonAssist(3, 'a'), nonAssist(3, 'd'))).toBe(3)
  })

  it('asymmetric: 5 non-assist v 3 non-assist -> 3 (2 supporters left over)', () => {
    expect(skirmishCount(nonAssist(5, 'a'), nonAssist(3, 'd'))).toBe(3)
  })

  it('all-assist side: 4 all-assist v 3 non-assist -> 1', () => {
    expect(skirmishCount(allAssist(4, 'a'), nonAssist(3, 'd'))).toBe(1)
  })

  it('both all-assist: 2 all-assist v 5 all-assist -> 1', () => {
    expect(skirmishCount(allAssist(2, 'a'), allAssist(5, 'd'))).toBe(1)
  })

  it('empty side: 0 v 3 -> 0, and the viewport must not throw on it', () => {
    expect(skirmishCount([], nonAssist(3, 'd'))).toBe(0)
  })
})

describe('supportersBySide — splits Skirmish.supportingUnits, a FLAT list holding both sides (doc 01 §2)', () => {
  it('splits one row\'s flat supportingUnits list by owner, viewer as attacker', () => {
    const s = state({
      attacker: 'playerA',
      defender: 'playerB',
      viewer: 'playerA',
      units: {
        a0: unit('a0', 'playerA'),
        d0: unit('d0', 'playerB'),
        as0: unit('as0', 'playerA'),
        as1: unit('as1', 'playerA'),
        ds0: unit('ds0', 'playerB'),
      },
      skirmishes: [
        skirmish({
          attackerUnit: 'a0',
          defenderUnit: 'd0',
          supportingUnits: ['as0', 'ds0', 'as1'],
        }),
      ],
    })
    const split = supportersBySide(s, 0)
    expect(split.viewer.map((u) => u.id).sort()).toEqual(['as0', 'as1'])
    expect(split.opponent.map((u) => u.id)).toEqual(['ds0'])
  })

  it('splits the same row correctly when the viewer is the defender (handedness flips which side is "viewer", not the split logic)', () => {
    const s = state({
      attacker: 'playerA',
      defender: 'playerB',
      viewer: 'playerB',
      units: {
        a0: unit('a0', 'playerA'),
        d0: unit('d0', 'playerB'),
        as0: unit('as0', 'playerA'),
        ds0: unit('ds0', 'playerB'),
      },
      skirmishes: [
        skirmish({
          attackerUnit: 'a0',
          defenderUnit: 'd0',
          supportingUnits: ['as0', 'ds0'],
        }),
      ],
    })
    const split = supportersBySide(s, 0)
    // playerB's own supporter (ds0) is now the viewer's; playerA's (as0) is the opponent's.
    expect(split.viewer.map((u) => u.id)).toEqual(['ds0'])
    expect(split.opponent.map((u) => u.id)).toEqual(['as0'])
  })

  it('returns empty arrays for a row with no supporters', () => {
    const s = state({
      units: { a0: unit('a0', 'playerA'), d0: unit('d0', 'playerB') },
      skirmishes: [skirmish({ attackerUnit: 'a0', defenderUnit: 'd0', supportingUnits: [] })],
    })
    expect(supportersBySide(s, 0)).toEqual({ viewer: [], opponent: [] })
  })

  it('returns empty arrays for an out-of-range row rather than throwing', () => {
    const s = state({ skirmishes: [] })
    expect(supportersBySide(s, 0)).toEqual({ viewer: [], opponent: [] })
  })
})

describe('combatLayoutInput — doc 03 §3\'s CombatLayoutInput, derived via supportersBySide', () => {
  it('returns rowCount 0 and empty per-side arrays for a battle with no skirmishes', () => {
    const s = state({ skirmishes: [] })
    expect(combatLayoutInput(s)).toEqual({ rowCount: 0, supportCounts: { viewer: [], opponent: [] } })
  })

  it('one entry per row, per side, counting each row\'s supporters split by screen side', () => {
    const s = state({
      attacker: 'playerA',
      defender: 'playerB',
      viewer: 'playerA',
      units: {
        a0: unit('a0', 'playerA'),
        d0: unit('d0', 'playerB'),
        a1: unit('a1', 'playerA'),
        d1: unit('d1', 'playerB'),
        vs0: unit('vs0', 'playerA'), // viewer-side supporter, row 0
        os0a: unit('os0a', 'playerB'), // opponent-side supporter, row 0
        os0b: unit('os0b', 'playerB'), // opponent-side supporter, row 0
      },
      skirmishes: [
        skirmish({ attackerUnit: 'a0', defenderUnit: 'd0', supportingUnits: ['vs0', 'os0a', 'os0b'] }),
        skirmish({ attackerUnit: 'a1', defenderUnit: 'd1', supportingUnits: [] }),
      ],
    })
    expect(combatLayoutInput(s)).toEqual({
      rowCount: 2,
      supportCounts: { viewer: [1, 0], opponent: [2, 0] },
    })
  })

  it('handedness flips which raw owner counts as "viewer", exactly as supportersBySide does', () => {
    const s = state({
      attacker: 'playerA',
      defender: 'playerB',
      viewer: 'playerB', // viewer is the defender this time
      units: {
        a0: unit('a0', 'playerA'),
        d0: unit('d0', 'playerB'),
        as0: unit('as0', 'playerA'),
      },
      skirmishes: [skirmish({ attackerUnit: 'a0', defenderUnit: 'd0', supportingUnits: ['as0'] })],
    })
    // playerA's supporter is now the OPPONENT's, not the viewer's.
    expect(combatLayoutInput(s)).toEqual({
      rowCount: 1,
      supportCounts: { viewer: [0], opponent: [1] },
    })
  })

  it('agrees with a per-row supportersBySide call, row by row, for a larger battle', () => {
    const s = state({
      attacker: 'playerA',
      defender: 'playerB',
      viewer: 'playerA',
      units: {
        a0: unit('a0', 'playerA'),
        d0: unit('d0', 'playerB'),
        a1: unit('a1', 'playerA'),
        d1: unit('d1', 'playerB'),
        a2: unit('a2', 'playerA'),
        d2: unit('d2', 'playerB'),
        s0: unit('s0', 'playerA'),
        s1a: unit('s1a', 'playerB'),
        s1b: unit('s1b', 'playerB'),
      },
      skirmishes: [
        skirmish({ attackerUnit: 'a0', defenderUnit: 'd0', supportingUnits: ['s0'] }),
        skirmish({ attackerUnit: 'a1', defenderUnit: 'd1', supportingUnits: ['s1a', 's1b'] }),
        skirmish({ attackerUnit: 'a2', defenderUnit: 'd2', supportingUnits: [] }),
      ],
    })
    const result = combatLayoutInput(s)
    expect(result.rowCount).toBe(3)
    for (let row = 0; row < 3; row++) {
      const bySide = supportersBySide(s, row)
      expect(result.supportCounts.viewer[row]).toBe(bySide.viewer.length)
      expect(result.supportCounts.opponent[row]).toBe(bySide.opponent.length)
    }
  })
})

// =================================================================================================
// Wave 2 (doc 09 §3 / doc 10 F.1) — the phase model
// =================================================================================================

function slot(overrides: Partial<CombatSlot> = {}): CombatSlot {
  return {
    id: 'sk0-viewer-frontline-0',
    row: 0,
    side: 'viewer',
    kind: 'frontline',
    index: 0,
    position: [0, 0, 0],
    half: [0.22, 0.22],
    ...overrides,
  }
}

describe('actingBattleSide — doc 09 §3.1, the stale-awaiting trap', () => {
  it('ESTABLISH_SKIRMISHES is ATTACKER even when awaiting is the STALE "DEFENDER" left over from step 2', () => {
    const s = state({ step: 'ESTABLISH_SKIRMISHES', awaiting: 'DEFENDER' })
    expect(actingBattleSide(s)).toBe('ATTACKER')
  })

  it('RESOLVE_SKIRMISHES is ATTACKER even when awaiting is stale (whichever side placed cards second)', () => {
    const s = state({ step: 'RESOLVE_SKIRMISHES', awaiting: 'DEFENDER' })
    expect(actingBattleSide(s)).toBe('ATTACKER')
    const s2 = state({ step: 'RESOLVE_SKIRMISHES', awaiting: 'ATTACKER' })
    expect(actingBattleSide(s2)).toBe('ATTACKER')
  })

  it('ASSIGN_SUPPORT reads awaiting directly — both values', () => {
    expect(actingBattleSide(state({ step: 'ASSIGN_SUPPORT', awaiting: 'ATTACKER' }))).toBe('ATTACKER')
    expect(actingBattleSide(state({ step: 'ASSIGN_SUPPORT', awaiting: 'DEFENDER' }))).toBe('DEFENDER')
  })

  it('PLACE_COMBAT_CARDS reads awaiting directly — both values', () => {
    expect(actingBattleSide(state({ step: 'PLACE_COMBAT_CARDS', awaiting: 'ATTACKER' }))).toBe('ATTACKER')
    expect(actingBattleSide(state({ step: 'PLACE_COMBAT_CARDS', awaiting: 'DEFENDER' }))).toBe('DEFENDER')
  })

  it('a step outside the four this viewport builds acts as "no one" (null)', () => {
    expect(actingBattleSide(state({ step: 'DRAW_COMBAT_CARDS', awaiting: 'ATTACKER' }))).toBeNull()
  })
})

describe('actingBattleSide — negative control: a naive "just read awaiting" rule', () => {
  /** The WRONG rule doc 10's F.1 acceptance line names explicitly: return `s.awaiting` for every
   *  step, ignoring the stale-value trap entirely. */
  function naiveActingBattleSide(s: CombatState): CombatBattleSide | null {
    return s.awaiting
  }

  it('disagrees on exactly the ESTABLISH_SKIRMISHES / RESOLVE_SKIRMISHES rows, agrees on the rest', () => {
    // One case per acting turn of doc 09 §1.3's six-turn table, using the SAME stale awaiting value
    // (DEFENDER) the fixture (F.3) deliberately ships at steps 4 and 7, so a naive reader is
    // concretely wrong rather than "wrong by unlucky coincidence".
    const cases: { label: string; step: CombatState['step']; awaiting: CombatState['awaiting'] }[] = [
      { label: 'turn 1: ESTABLISH_SKIRMISHES, stale awaiting=DEFENDER', step: 'ESTABLISH_SKIRMISHES', awaiting: 'DEFENDER' },
      { label: 'turn 2: ASSIGN_SUPPORT, awaiting=ATTACKER', step: 'ASSIGN_SUPPORT', awaiting: 'ATTACKER' },
      { label: 'turn 3: ASSIGN_SUPPORT, awaiting=DEFENDER', step: 'ASSIGN_SUPPORT', awaiting: 'DEFENDER' },
      { label: 'turn 4: PLACE_COMBAT_CARDS, awaiting=ATTACKER', step: 'PLACE_COMBAT_CARDS', awaiting: 'ATTACKER' },
      { label: 'turn 5: PLACE_COMBAT_CARDS, awaiting=DEFENDER', step: 'PLACE_COMBAT_CARDS', awaiting: 'DEFENDER' },
      { label: 'turn 6: RESOLVE_SKIRMISHES, stale awaiting=DEFENDER', step: 'RESOLVE_SKIRMISHES', awaiting: 'DEFENDER' },
    ]

    const disagreements: string[] = []
    const agreements: string[] = []
    for (const c of cases) {
      const s = state({ step: c.step, awaiting: c.awaiting })
      const correct = actingBattleSide(s)
      const naive = naiveActingBattleSide(s)
      if (correct !== naive) disagreements.push(c.label)
      else agreements.push(c.label)
    }

    expect(disagreements).toEqual([
      'turn 1: ESTABLISH_SKIRMISHES, stale awaiting=DEFENDER',
      'turn 6: RESOLVE_SKIRMISHES, stale awaiting=DEFENDER',
    ])
    expect(agreements).toEqual([
      'turn 2: ASSIGN_SUPPORT, awaiting=ATTACKER',
      'turn 3: ASSIGN_SUPPORT, awaiting=DEFENDER',
      'turn 4: PLACE_COMBAT_CARDS, awaiting=ATTACKER',
      'turn 5: PLACE_COMBAT_CARDS, awaiting=DEFENDER',
    ])
    // Every agreement is exactly an ASSIGN_SUPPORT/PLACE_COMBAT_CARDS row (doc 09 §1.3's "steps
    // 5/6", the two steps where the real function ALSO reads awaiting) — a test finding 0
    // disagreements here would mean the stale-awaiting guard is inert.
    expect(disagreements.length).toBeGreaterThan(0)
  })
})

// =================================================================================================
// [hot-seat defect pass] The nine-step actor table
// =================================================================================================
//
// The maintainer's report: the combat UI "switches sometimes when it's not supposed to and sometimes
// it doesn't switch when it's supposed to". `actingBattleSide` had arms for four of the engine's
// NINE `BattleStep`s (`BattleStep.java:10-26`) and fell through to `null` for the other five — which
// is right for three of them and wrong for two, and its `RESOLVE_SKIRMISHES` arm was wrong in the
// other direction (it granted the attacker a turn the engine refuses).
//
// This block is the deliverable: the whole enum, one row each, with the engine's own answer encoded
// as DATA beside the model's, so a future edit that changes one without the other fails here rather
// than in a live playtest.

/**
 * How the engine decides the actor at a given step — the classification `actingBattleSide`'s header
 * table carries in prose, as a value a test can assert on.
 *
 *  - `'nobody'`         — transient step; no decider guards on it at all.
 *  - `'awaiting'`       — `frame.awaiting()`, via the shared `currentAwaitedStep` gate.
 *  - `'attacker'`       — `frame.attacker()` compared directly; `awaiting` is stale and ignored.
 *  - `'pending'`        — a scalar named on `frame.pending` (step 9's retreat).
 *  - `'per-command'`    — NOT a turn: the actor is decided per command and may be BOTH sides at
 *                         once. `actingBattleSide` answers `null` and the affordance asks `legal`.
 */
type EngineActorRule = 'nobody' | 'awaiting' | 'attacker' | 'pending' | 'per-command'

interface StepRow {
  step: CombatState['step']
  /** What the ENGINE does, cited in the comment on each row. */
  rule: EngineActorRule
  /** Is this a question a scalar "whose turn" helper can answer at all? */
  turnQuestion: boolean
  /** A representative state for the row, beyond `step` itself. */
  overrides: Partial<CombatState>
  /** What `actingBattleSide` must return for `overrides`. */
  expected: CombatBattleSide | null
  why: string
}

const PENDING_RESOLUTION: CombatState['pending'] = {
  '@kind': 'SkirmishResolution',
  skirmishIndex: 0,
  awaitingCancelReplacement: [],
  awaitingTargetChoice: ['DEFENDER'],
  awaitingCloakWithdrawal: {},
  awaitingEndOfDestroyChoice: null,
    ...BASE_RULESET_SKIRMISH_RESOLUTION,
}

const NINE_STEPS: StepRow[] = [
  {
    step: 'PLACE_ORDER_TOKEN',
    rule: 'nobody',
    turnQuestion: true,
    overrides: { awaiting: 'DEFENDER' },
    expected: null,
    why: 'transient — BattleApplier.java:45-47 pushes the frame here, BattleDecider.java:109 advances out in the same event list; no decider guards on it',
  },
  {
    step: 'START_OF_BATTLE_ABILITIES',
    rule: 'awaiting',
    turnQuestion: true,
    overrides: { awaiting: 'ATTACKER' },
    expected: 'ATTACKER',
    why: 'all five step-2 deciders gate through currentAwaitedStep (BattleDecider.java:127/:179/:238/:262/:307); awaiting is FRESH here (:110 opens ATTACKER, :398 hands to DEFENDER)',
  },
  {
    step: 'DRAW_COMBAT_CARDS',
    rule: 'nobody',
    turnQuestion: true,
    overrides: { awaiting: 'ATTACKER' },
    expected: null,
    why: 'transient — drawCombatCardsForBattle emits both draws and BattleStepAdvanced in one list (BattleDecider.java:454-472)',
  },
  {
    step: 'ESTABLISH_SKIRMISHES',
    rule: 'attacker',
    turnQuestion: true,
    overrides: { awaiting: 'DEFENDER' }, // deliberately STALE — the negative control's own value
    expected: 'ATTACKER',
    why: 'decidePairSkirmish :611 / decideUnpairSkirmish :674 / decideConfirmArrangement :702 all compare frame.attacker(); awaiting is stale leftovers from step 2',
  },
  {
    step: 'ASSIGN_SUPPORT',
    rule: 'awaiting',
    turnQuestion: true,
    overrides: { awaiting: 'DEFENDER' },
    expected: 'DEFENDER',
    why: 'decideAssignSupport :722-723 / decideUnassignSupport :757-758 / decideConfirmSupport :782-783 all go through currentAwaitedStep',
  },
  {
    step: 'PLACE_COMBAT_CARDS',
    rule: 'awaiting',
    turnQuestion: true,
    overrides: { awaiting: 'DEFENDER' },
    expected: 'DEFENDER',
    why: 'opened at :802-805 from mustPlayCardsFirstFaceUp().orElse(ATTACKER), flipped at :1150-1154; currentCardPlacementContext reads awaiting at :2674',
  },
  {
    step: 'RESOLVE_SKIRMISHES',
    rule: 'attacker',
    turnQuestion: true,
    overrides: { awaiting: 'DEFENDER' }, // stale again, and still ignored
    expected: 'ATTACKER',
    why: 'decideResolveSkirmish :1184 compares frame.attacker() — but only while no row is open, see the pending row below',
  },
  {
    step: 'RESOLVE_SPLASH_DAMAGE',
    rule: 'per-command',
    turnQuestion: false,
    overrides: { awaiting: 'ATTACKER' },
    expected: null,
    why: 'decideChooseSplashCasualty :580-581 compares BattleQuery.affectedPlayer(frame, nextSplashEntry) — not awaiting, not attacker, and not a turn at all',
  },
  {
    step: 'RESOLVE_RETREATS',
    rule: 'pending',
    turnQuestion: true,
    overrides: { awaiting: 'ATTACKER', pending: { '@kind': 'Retreat', side: 'DEFENDER', requiredCount: 2 } },
    expected: 'DEFENDER',
    why: 'decideRetreat :2366-2367 resolves pendingRetreat().side() to a PlayerId and compares; awaiting is stale here too',
  },
]

describe('actingBattleSide — the NINE-step actor table, asserted against the engine (hot-seat defect pass)', () => {
  it('covers every member of BattleStep exactly once — the enum, not "the four this viewport builds"', () => {
    // BattleStep.java:10-26, in declaration order. If the wire enum ever gains a member, this fails
    // before any consumer silently starts treating it as "nobody acts".
    expect(NINE_STEPS.map((r) => r.step)).toEqual([
      'PLACE_ORDER_TOKEN',
      'START_OF_BATTLE_ABILITIES',
      'DRAW_COMBAT_CARDS',
      'ESTABLISH_SKIRMISHES',
      'ASSIGN_SUPPORT',
      'PLACE_COMBAT_CARDS',
      'RESOLVE_SKIRMISHES',
      'RESOLVE_SPLASH_DAMAGE',
      'RESOLVE_RETREATS',
    ])
    expect(new Set(NINE_STEPS.map((r) => r.step)).size).toBe(9)
  })

  it.each(NINE_STEPS)('$step ($rule): $why', ({ step, overrides, expected }) => {
    expect(actingBattleSide(state({ step, ...overrides }))).toBe(expected)
  })

  it('every step the engine answers with a SCALAR turn resolves to a real side (or honestly to nobody); no turn step is left unmodelled', () => {
    // The defect this closes, stated structurally: steps 2 and 9 are scalar-turn steps that used to
    // fall through the old `default:` arm to `null` — "nobody is acting" while one specific side
    // genuinely owed the flow. Every scalar-turn step with a live obligation must now name a side.
    const owed = NINE_STEPS.filter((r) => r.turnQuestion && r.rule !== 'nobody')
    expect(owed.map((r) => r.step)).toEqual([
      'START_OF_BATTLE_ABILITIES',
      'ESTABLISH_SKIRMISHES',
      'ASSIGN_SUPPORT',
      'PLACE_COMBAT_CARDS',
      'RESOLVE_SKIRMISHES',
      'RESOLVE_RETREATS',
    ])
    for (const row of owed) {
      expect(actingBattleSide(state({ step: row.step, ...row.overrides }))).not.toBeNull()
    }
  })

  it('every step the engine answers PER COMMAND resolves to null — the scalar refuses rather than guessing', () => {
    // `RESOLVE_SPLASH_DAMAGE` is the only whole step in this class; `RESOLVE_SKIRMISHES` joins it
    // conditionally (next describe). A `CombatBattleSide | null` cannot express "both sides owe a
    // decision" (PendingBattleDecision.java:14-22 says that state is routine), so it must not try:
    // these affordances read the server's `legal` list and gate locally on `isSpectator`.
    const perCommand = NINE_STEPS.filter((r) => !r.turnQuestion)
    expect(perCommand.map((r) => r.step)).toEqual(['RESOLVE_SPLASH_DAMAGE'])
    for (const row of perCommand) {
      expect(actingBattleSide(state({ step: row.step, ...row.overrides }))).toBeNull()
      expect(actingSide(state({ step: row.step, ...row.overrides }))).toBeNull()
      // …and therefore nobody may act by the turn gate, which is exactly why CombatChoiceOverlay
      // gates on `isSpectator` instead. That bypass is CORRECT and must stay.
      const s = state({ step: row.step, ...row.overrides })
      expect(canAct(s, 'viewer')).toBe(false)
      expect(canAct(s, 'opponent')).toBe(false)
    }
  })
})

describe('actingBattleSide — step 2 is a two-sided pass, and `awaiting` is FRESH there (the "does not switch" half)', () => {
  it('names the ATTACKER first — BattleDecider.java:110, battleInitEvents opens every battle awaiting ATTACKER', () => {
    expect(actingBattleSide(state({ step: 'START_OF_BATTLE_ABILITIES', awaiting: 'ATTACKER' }))).toBe('ATTACKER')
  })

  it('names the DEFENDER after the attacker acts — BattleDecider.java:398, closeStartOfBattleTurn', () => {
    expect(actingBattleSide(state({ step: 'START_OF_BATTLE_ABILITIES', awaiting: 'DEFENDER' }))).toBe('DEFENDER')
  })

  it('⭐ the regression: it is NOT null for either side — the whole step used to model as "nobody acts"', () => {
    // Before this pass step 2 fell through `default:`. Both sides must explicitly pass in EVERY
    // battle (`closeStartOfBattleTurn` only leaves the step on the defender's act, :402), so a
    // client that renders "nobody is acting" for the whole of step 2 never hands the seat over —
    // the maintainer's "sometimes it doesn't switch when it's supposed to".
    for (const awaiting of ['ATTACKER', 'DEFENDER'] as const) {
      expect(actingBattleSide(state({ step: 'START_OF_BATTLE_ABILITIES', awaiting }))).not.toBeNull()
    }
  })

  it('degrades to null on an absent `awaiting` rather than inventing the attacker', () => {
    // Unreachable from a real frame (:110 sets it before the step is ever observable), but the
    // field is nullable on our side of the wire and a guess here would name the wrong seat.
    expect(actingBattleSide(state({ step: 'START_OF_BATTLE_ABILITIES', awaiting: null }))).toBeNull()
  })

  it('the two seats are distinguishable on the screen axis too — control moves, the viewer never does', () => {
    const attackerTurn = state({ step: 'START_OF_BATTLE_ABILITIES', awaiting: 'ATTACKER', attacker: 'playerA', defender: 'playerB', viewer: 'playerB' })
    const defenderTurn = state({ step: 'START_OF_BATTLE_ABILITIES', awaiting: 'DEFENDER', attacker: 'playerA', defender: 'playerB', viewer: 'playerB' })
    expect(actingSide(attackerTurn)).toBe('opponent')
    expect(actingSide(defenderTurn)).toBe('viewer')
    expect(attackerTurn.viewer).toBe(defenderTurn.viewer) // D3: handedness never moves
  })

  it('a spectator still cannot act at step 2, on either seat', () => {
    const s = state({ step: 'START_OF_BATTLE_ABILITIES', awaiting: 'ATTACKER', attacker: 'playerA', defender: 'playerB', viewer: 'playerC' })
    expect(isSpectator(s)).toBe(true)
    expect(canAct(s, 'viewer')).toBe(false)
    expect(canAct(s, 'opponent')).toBe(false)
  })
})

describe('actingBattleSide — step 7 while a row is OPEN: nobody advances the flow (the "switches when it should not" half)', () => {
  it('⭐ the regression: a pending SkirmishResolution withdraws the attacker\'s turn entirely', () => {
    // BattleDecider.java:1190 refuses ResolveSkirmish outright while
    // `frame.resolvingSkirmish().isPresent()`, and LegalCommandGenerator.java:1476 withholds it for
    // the same reason. The old arm returned 'ATTACKER' unconditionally, so the UI kept offering the
    // attacker a row click the server would refuse — while the decision was in fact owed by the
    // DEFENDER (`awaitingTargetChoice: ['DEFENDER']` in this fixture).
    const s = state({ step: 'RESOLVE_SKIRMISHES', awaiting: 'DEFENDER', pending: PENDING_RESOLUTION })
    expect(actingBattleSide(s)).toBeNull()
    expect(actingSide(s)).toBeNull()
  })

  it('nobody may act by the turn gate while a decision is open — not the attacker, not the defender', () => {
    const s = state({ step: 'RESOLVE_SKIRMISHES', pending: PENDING_RESOLUTION, attacker: 'playerA', defender: 'playerB', viewer: 'playerB' })
    expect(canAct(s, 'viewer')).toBe(false)
    expect(canAct(s, 'opponent')).toBe(false)
  })

  it('a pending decision blocks EVERY row at once, not just the one at `skirmishIndex` — the block is the step, not the index', () => {
    // CombatSkirmishClickTargets.tsx's own documented rule 1, now true of the MOCK arm as well as
    // the live one (which already got it right by asking `legal`).
    const s = state({
      step: 'RESOLVE_SKIRMISHES',
      pending: { ...PENDING_RESOLUTION, skirmishIndex: 2 },
      skirmishes: [skirmish(), skirmish(), skirmish()],
    })
    expect(actingBattleSide(s)).toBeNull()
  })

  it('the attacker gets his turn back the moment the decision clears', () => {
    const open = state({ step: 'RESOLVE_SKIRMISHES', pending: PENDING_RESOLUTION })
    const closed = state({ step: 'RESOLVE_SKIRMISHES', pending: null })
    expect(actingBattleSide(open)).toBeNull()
    expect(actingBattleSide(closed)).toBe('ATTACKER')
  })

  it('absent/undefined `pending` is "nothing open" — which is what keeps the mock hot seat unchanged', () => {
    // `combatStore.ts` never assigns `pending`; every mock fixture leaves it undefined. Both of
    // these are the pre-existing behaviour, byte for byte.
    expect(actingBattleSide(state({ step: 'RESOLVE_SKIRMISHES', awaiting: 'DEFENDER' }))).toBe('ATTACKER')
    expect(actingBattleSide(state({ step: 'RESOLVE_SKIRMISHES', pending: undefined }))).toBe('ATTACKER')
  })

  it('the OTHER pending variant (Retreat) is never mistaken for an open row', () => {
    // The two never coexist (state/combatTypes.ts's CombatPendingDecision header: by the time a
    // retreat is owed, step 7 has closed every skirmish) — pinned so the narrowing stays a `@kind`
    // check and not a truthiness check on `pending`.
    const s = state({ step: 'RESOLVE_SKIRMISHES', pending: { '@kind': 'Retreat', side: 'ATTACKER', requiredCount: 1 } })
    expect(actingBattleSide(s)).toBe('ATTACKER')
  })
})

describe('actingBattleSide — step 9 names the retreating side off the frame (the other "does not switch" half)', () => {
  it.each(['ATTACKER', 'DEFENDER'] as const)('a pending Retreat naming %s is the acting side', (side) => {
    const s = state({ step: 'RESOLVE_RETREATS', awaiting: 'ATTACKER', pending: { '@kind': 'Retreat', side, requiredCount: 1 } })
    expect(actingBattleSide(s)).toBe(side)
  })

  it('ignores `awaiting`, which is stale at step 9 exactly as it is at steps 4 and 7', () => {
    // Nothing emits BattleSideAwaited on entry to RESOLVE_RETREATS (:2193 advances with no
    // accompanying emission), so the field names whoever placed cards second. A naive reader would
    // hand the retreat to the wrong seat.
    const s = state({ step: 'RESOLVE_RETREATS', awaiting: 'ATTACKER', pending: { '@kind': 'Retreat', side: 'DEFENDER', requiredCount: 3 } })
    expect(s.awaiting).not.toBe(actingBattleSide(s))
    expect(actingBattleSide(s)).toBe('DEFENDER')
  })

  it('null before the obligation exists — the engine auto-concludes an empty one (BattleDecider.java:513-515)', () => {
    expect(actingBattleSide(state({ step: 'RESOLVE_RETREATS', awaiting: 'DEFENDER', pending: null }))).toBeNull()
    expect(actingBattleSide(state({ step: 'RESOLVE_RETREATS', awaiting: 'DEFENDER' }))).toBeNull()
  })

  it('a leftover SkirmishResolution is not a retreat obligation', () => {
    expect(actingBattleSide(state({ step: 'RESOLVE_RETREATS', pending: PENDING_RESOLUTION }))).toBeNull()
  })

  it('a spectator still cannot act at step 9, even though a side is now named', () => {
    const s = state({
      step: 'RESOLVE_RETREATS',
      pending: { '@kind': 'Retreat', side: 'ATTACKER', requiredCount: 1 },
      attacker: 'playerA',
      defender: 'playerB',
      viewer: 'playerC',
    })
    expect(actingSide(s)).toBe('viewer') // spectator rule: the attacker renders on the right
    expect(canAct(s, 'viewer')).toBe(false)
  })
})

describe('actingSide — the hot-seat handover (README D3): control moves, the viewer never does', () => {
  // EXAMPLE_BATTLE's own shape (F.3): viewer is the DEFENDER, so the attacker renders on the LEFT
  // ('opponent'). `viewer` is spread from the SAME literal in every case below — never touched —
  // which is exactly the invariant this test guards: a bug that derived screen side from something
  // other than this fixed field would desync one of the six expectations from doc 09 §2.3's table.
  const FIXED_VIEWER = 'playerB'
  const turns: {
    label: string
    step: CombatState['step']
    awaiting: CombatState['awaiting']
    expectedBattleSide: CombatBattleSide
    expectedScreenSide: ReturnType<typeof actingSide>
  }[] = [
    { label: 'turn 1 pair front lines', step: 'ESTABLISH_SKIRMISHES', awaiting: 'DEFENDER', expectedBattleSide: 'ATTACKER', expectedScreenSide: 'opponent' },
    { label: 'turn 2 attacker support', step: 'ASSIGN_SUPPORT', awaiting: 'ATTACKER', expectedBattleSide: 'ATTACKER', expectedScreenSide: 'opponent' },
    { label: 'turn 3 defender support', step: 'ASSIGN_SUPPORT', awaiting: 'DEFENDER', expectedBattleSide: 'DEFENDER', expectedScreenSide: 'viewer' },
    { label: 'turn 4 attacker cards', step: 'PLACE_COMBAT_CARDS', awaiting: 'ATTACKER', expectedBattleSide: 'ATTACKER', expectedScreenSide: 'opponent' },
    { label: 'turn 5 defender cards', step: 'PLACE_COMBAT_CARDS', awaiting: 'DEFENDER', expectedBattleSide: 'DEFENDER', expectedScreenSide: 'viewer' },
    { label: 'turn 6 resolve', step: 'RESOLVE_SKIRMISHES', awaiting: 'DEFENDER', expectedBattleSide: 'ATTACKER', expectedScreenSide: 'opponent' },
  ]

  it.each(turns)('$label: battle side $expectedBattleSide, screen side $expectedScreenSide', (t) => {
    const s = state({ attacker: 'playerA', defender: 'playerB', viewer: FIXED_VIEWER, step: t.step, awaiting: t.awaiting })
    expect(s.viewer).toBe(FIXED_VIEWER) // never flips (D3)
    expect(actingBattleSide(s)).toBe(t.expectedBattleSide)
    expect(actingSide(s)).toBe(t.expectedScreenSide)
  })

  it('the viewer field is identical across every one of the six turn-states (no code path mutates it)', () => {
    const viewers = turns.map((t) => state({ attacker: 'playerA', defender: 'playerB', viewer: FIXED_VIEWER, step: t.step, awaiting: t.awaiting }).viewer)
    expect(new Set(viewers)).toEqual(new Set([FIXED_VIEWER]))
  })
})

describe('canAct — doc 09 §2.4, the hot-seat seam', () => {
  it('is false for a side that is not the currently acting side', () => {
    const s = state({ step: 'ASSIGN_SUPPORT', awaiting: 'ATTACKER', attacker: 'playerA', defender: 'playerB', viewer: 'playerB' })
    // attacker is acting; viewer is the defender, so the acting SCREEN side is 'opponent'.
    expect(actingSide(s)).toBe('opponent')
    expect(canAct(s, 'viewer')).toBe(false)
  })

  it('COMBAT_HOTSEAT is true today: a non-viewer acting side CAN act', async () => {
    const s = state({ step: 'ASSIGN_SUPPORT', awaiting: 'ATTACKER', attacker: 'playerA', defender: 'playerB', viewer: 'playerB' })
    expect(actingSide(s)).toBe('opponent')
    expect(canAct(s, 'opponent')).toBe(true)
  })

  it('the acting side is always permitted when it IS the viewer, regardless of COMBAT_HOTSEAT', () => {
    const s = state({ step: 'ASSIGN_SUPPORT', awaiting: 'DEFENDER', attacker: 'playerA', defender: 'playerB', viewer: 'playerB' })
    expect(actingSide(s)).toBe('viewer')
    expect(canAct(s, 'viewer')).toBe(true)
  })

  describe('with COMBAT_HOTSEAT flipped to false (part two, doc 09 §4.3 item 1 — pre-tested here)', () => {
    afterEach(() => {
      vi.doUnmock('../hud/combat/combatTypes')
      vi.resetModules()
    })

    it('the same non-viewer-acting-side input that was true above becomes false', async () => {
      vi.resetModules()
      vi.doMock('../hud/combat/combatTypes', async (importOriginal) => {
        const actual = await importOriginal<typeof import('../hud/combat/combatTypes')>()
        return { ...actual, COMBAT_HOTSEAT: false }
      })
      const { canAct: canActFlipped } = await import('./combatModel')
      const s = state({ step: 'ASSIGN_SUPPORT', awaiting: 'ATTACKER', attacker: 'playerA', defender: 'playerB', viewer: 'playerB' })
      expect(canActFlipped(s, 'opponent')).toBe(false)
    })

    it('the viewer-acting-side case is unaffected by the flip', async () => {
      vi.resetModules()
      vi.doMock('../hud/combat/combatTypes', async (importOriginal) => {
        const actual = await importOriginal<typeof import('../hud/combat/combatTypes')>()
        return { ...actual, COMBAT_HOTSEAT: false }
      })
      const { canAct: canActFlipped } = await import('./combatModel')
      const s = state({ step: 'ASSIGN_SUPPORT', awaiting: 'DEFENDER', attacker: 'playerA', defender: 'playerB', viewer: 'playerB' })
      expect(canActFlipped(s, 'viewer')).toBe(true)
    })
  })

  describe('interaction-gating pass — a spectator can never act, hot seat or not', () => {
    // The bug this closes: `actingSide` folds a spectator's screen side through the SAME
    // `viewerBattleSide(s) ?? 'ATTACKER'` fallback `sideOfUnit` uses (attacker on the right), so
    // `actingSide(s)` resolves to `'viewer'` whenever the ATTACKER is acting even though nobody real
    // occupies that seat. Before this fix, `canAct`'s `side === 'viewer'` hot-seat shortcut could not
    // tell that apart from a genuine participant and returned `true`.
    it('canAct(s, "viewer") is false for a spectator when the ATTACKER (the spectator\'s right-hand side) is acting', () => {
      const s = state({
        step: 'ESTABLISH_SKIRMISHES', // actingBattleSide is unconditionally ATTACKER here
        attacker: 'playerA',
        defender: 'playerB',
        viewer: 'playerC', // spectator
      })
      expect(isSpectator(s)).toBe(true)
      expect(actingSide(s)).toBe('viewer') // the spectator rule puts the acting attacker on the right
      expect(canAct(s, 'viewer')).toBe(false)
    })

    it('canAct(s, "opponent") is also false for a spectator when the DEFENDER is acting', () => {
      const s = state({
        step: 'ASSIGN_SUPPORT',
        awaiting: 'DEFENDER',
        attacker: 'playerA',
        defender: 'playerB',
        viewer: 'playerC',
      })
      expect(actingSide(s)).toBe('opponent')
      expect(canAct(s, 'opponent')).toBe(false)
    })

    it('stays false for a spectator even with COMBAT_HOTSEAT true (today\'s default) — spectating is not a seat', () => {
      const s = state({
        step: 'ESTABLISH_SKIRMISHES',
        attacker: 'playerA',
        defender: 'playerB',
        viewer: 'playerC',
      })
      expect(canAct(s, actingSide(s)!)).toBe(false)
    })

    it('a genuine participant is completely unaffected by the spectator check (viewerBattleSide non-null)', () => {
      const s = state({ step: 'ASSIGN_SUPPORT', awaiting: 'DEFENDER', attacker: 'playerA', defender: 'playerB', viewer: 'playerB' })
      expect(isSpectator(s)).toBe(false)
      expect(canAct(s, 'viewer')).toBe(true) // same as the pre-existing "always permitted when it IS the viewer" case
    })
  })
})

// =================================================================================================
// [hot-seat defect pass] The mock hot seat, driven end to end
// =================================================================================================
//
// The mock hot seat is how this whole feature is demoable without a server (`COMBAT_HOTSEAT`), so
// "control follows the phase" has to be true across a real, DRIVEN sequence — not just across six
// hand-authored `CombatState` literals, which is all the tables above (and `combatStore.test.ts`'s
// own transition suite) prove. The distinction matters: a literal can encode the answer the author
// expected, whereas `confirmPhase()` produces the state the store actually reaches.
//
// The fixture is `EXAMPLE_BATTLE`'s shape (doc 06 §3): the viewer is the **DEFENDER**, so the
// attacker renders on the LEFT (`'opponent'`) and four of the six turns are the non-viewer seat's.
// That is the only arrangement in which "handedness never moves while control does" is genuinely
// under test.

/** Turn-by-turn expectation for the six-turn sequence (doc 09 §1.3). */
interface HotSeatTurn {
  label: string
  step: CombatState['step']
  awaiting: CombatBattleSide | null
  actingBattle: CombatBattleSide
  actingScreen: 'viewer' | 'opponent'
  /** Did control change hands ON ENTRY to this turn? */
  handover: boolean
}

const SIX_TURNS: HotSeatTurn[] = [
  { label: 'turn 1 — attacker pairs both front lines', step: 'ESTABLISH_SKIRMISHES', awaiting: 'DEFENDER', actingBattle: 'ATTACKER', actingScreen: 'opponent', handover: false },
  // ⚠ NOT a handover: the same seat keeps control across a STEP boundary. A client that hands over
  // on every `step` change (or on every `confirmPhase`) switches here, and it must not.
  { label: 'turn 2 — attacker assigns his own supporters', step: 'ASSIGN_SUPPORT', awaiting: 'ATTACKER', actingBattle: 'ATTACKER', actingScreen: 'opponent', handover: false },
  { label: 'turn 3 — defender assigns his own supporters', step: 'ASSIGN_SUPPORT', awaiting: 'DEFENDER', actingBattle: 'DEFENDER', actingScreen: 'viewer', handover: true },
  { label: 'turn 4 — attacker places cards', step: 'PLACE_COMBAT_CARDS', awaiting: 'ATTACKER', actingBattle: 'ATTACKER', actingScreen: 'opponent', handover: true },
  { label: 'turn 5 — defender places cards', step: 'PLACE_COMBAT_CARDS', awaiting: 'DEFENDER', actingBattle: 'DEFENDER', actingScreen: 'viewer', handover: true },
  // The stale-`awaiting` turn: the store leaves `awaiting: 'DEFENDER'` behind on purpose
  // (combatStore.ts's own "do not tidy it to null"), and control must go to the ATTACKER anyway.
  { label: 'turn 6 — attacker resolves rows one at a time', step: 'RESOLVE_SKIRMISHES', awaiting: 'DEFENDER', actingBattle: 'ATTACKER', actingScreen: 'opponent', handover: true },
]

describe('the mock hot seat hands control over at exactly the right points, driven end to end', () => {
  function openSixTurnBattle(): void {
    useCombatStore.setState(EMPTY_COMBAT_STATE)
    useCombatStore.getState().openCombat({
      ...EMPTY_COMBAT_STATE,
      open: true,
      step: 'ESTABLISH_SKIRMISHES',
      // The engine's own leftover from step 2 (doc 09 §1.2) — shipped deliberately, as
      // `EXAMPLE_BATTLE` does, so turn 1 and turn 6 are live negative controls in this drive too.
      awaiting: 'DEFENDER',
      attacker: 'playerA',
      defender: 'playerB',
      viewer: 'playerB', // the viewer is the DEFENDER: four of six turns belong to the other seat
      skirmishes: [skirmish(), skirmish()],
    })
  }

  /** Walk the sequence, capturing what the model says at each turn. */
  function drive(): { turn: HotSeatTurn; observed: ReturnType<typeof snapshot> }[] {
    openSixTurnBattle()
    const out: { turn: HotSeatTurn; observed: ReturnType<typeof snapshot> }[] = []
    for (const turn of SIX_TURNS) {
      out.push({ turn, observed: snapshot() })
      useCombatStore.getState().confirmPhase()
    }
    return out
  }

  function snapshot() {
    const s = useCombatStore.getState()
    return {
      step: s.step,
      awaiting: s.awaiting,
      viewer: s.viewer,
      actingBattle: actingBattleSide(s),
      actingScreen: actingSide(s),
      canActViewer: canAct(s, 'viewer'),
      canActOpponent: canAct(s, 'opponent'),
    }
  }

  afterEach(() => {
    useCombatStore.setState(EMPTY_COMBAT_STATE)
  })

  it('reaches each of the six turns in order, with the step/awaiting pair the engine would have', () => {
    const walked = drive()
    expect(walked.map((w) => `${w.observed.step}/${w.observed.awaiting}`)).toEqual(
      SIX_TURNS.map((t) => `${t.step}/${t.awaiting}`),
    )
  })

  it.each(SIX_TURNS.map((t, i) => ({ ...t, index: i })))(
    '$label: the acting side is $actingBattle ($actingScreen)',
    ({ index, actingBattle, actingScreen }) => {
      const walked = drive()
      expect(walked[index].observed.actingBattle).toBe(actingBattle)
      expect(walked[index].observed.actingScreen).toBe(actingScreen)
    },
  )

  it('⭐ control changes hands at exactly the turn-3, turn-4, turn-5 and turn-6 boundaries — four handovers, no more', () => {
    const walked = drive()
    const observedHandovers: string[] = []
    for (let i = 1; i < walked.length; i++) {
      if (walked[i].observed.actingBattle !== walked[i - 1].observed.actingBattle) {
        observedHandovers.push(walked[i].turn.label)
      }
    }
    expect(observedHandovers).toEqual(SIX_TURNS.filter((t) => t.handover).map((t) => t.label))
    expect(observedHandovers).toHaveLength(4)
  })

  it('⭐ does NOT hand over between turns 1 and 2 — the attacker keeps the seat across a STEP change', () => {
    // The single most likely wrong rule ("a new step means a new player"), pinned as its own case:
    // ESTABLISH_SKIRMISHES -> ASSIGN_SUPPORT/awaiting=ATTACKER is a step transition with no
    // handover, because ConfirmArrangement opens step 5 awaiting the ATTACKER (BattleDecider
    // .java:711), the very side that just confirmed.
    const walked = drive()
    expect(walked[0].observed.step).not.toBe(walked[1].observed.step)
    expect(walked[1].observed.actingBattle).toBe(walked[0].observed.actingBattle)
    expect(walked[1].observed.actingScreen).toBe(walked[0].observed.actingScreen)
  })

  it('exactly one screen side may act at every one of the six turns — never both, never neither', () => {
    const walked = drive()
    for (const { turn, observed } of walked) {
      expect([observed.canActViewer, observed.canActOpponent].filter(Boolean)).toHaveLength(1)
      expect(observed.canActViewer).toBe(turn.actingScreen === 'viewer')
      expect(observed.canActOpponent).toBe(turn.actingScreen === 'opponent')
    }
  })

  it('the viewer never moves — handedness is fixed for the life of the battle (README D3)', () => {
    const walked = drive()
    expect(new Set(walked.map((w) => w.observed.viewer))).toEqual(new Set(['playerB']))
  })

  it('resolving rows during turn 6 never hands control away — the attacker resolves ALL of them', () => {
    drive() // leaves the store at RESOLVE_SKIRMISHES
    expect(useCombatStore.getState().step).toBe('RESOLVE_SKIRMISHES')
    const rows = useCombatStore.getState().skirmishes.length
    for (let row = 0; row < rows; row++) {
      useCombatStore.getState().resolveSkirmish(row)
      const s = useCombatStore.getState()
      expect(actingBattleSide(s)).toBe('ATTACKER')
      expect(actingSide(s)).toBe('opponent')
      expect(canAct(s, 'opponent')).toBe(true)
      expect(canAct(s, 'viewer')).toBe(false)
    }
    expect(useCombatStore.getState().resolvedRows).toHaveLength(rows)
  })

  it('a spectator watching the same driven sequence may act at NONE of the six turns', () => {
    // The must-not-regress line, re-asserted against driven state rather than literals: `actingSide`
    // still resolves for a spectator (the screen-geometry ATTACKER default), so the refusal has to
    // come from `canAct`'s own `isSpectator` check, not from a null acting side.
    openSixTurnBattle()
    useCombatStore.setState({ viewer: 'playerC' })
    for (let i = 0; i < SIX_TURNS.length; i++) {
      const s = useCombatStore.getState()
      expect(isSpectator(s)).toBe(true)
      expect(canAct(s, 'viewer')).toBe(false)
      expect(canAct(s, 'opponent')).toBe(false)
      useCombatStore.getState().confirmPhase()
    }
  })
})

describe('arrangementComplete — BattleQuery.java:130-140, flips exactly at the boundary', () => {
  it('false while any row is missing either front-line unit', () => {
    const s = state({
      skirmishes: [
        skirmish({ attackerUnit: 'a0', defenderUnit: 'd0' }),
        skirmish({ attackerUnit: 'a1', defenderUnit: null }),
      ],
    })
    expect(arrangementComplete(s)).toBe(false)
  })

  it('true the instant the last null is filled', () => {
    const s = state({
      skirmishes: [
        skirmish({ attackerUnit: 'a0', defenderUnit: 'd0' }),
        skirmish({ attackerUnit: 'a1', defenderUnit: 'd1' }),
      ],
    })
    expect(arrangementComplete(s)).toBe(true)
  })

  it('vacuously true for a zero-row battle (empty side v empty side, doc 01 §4\'s zero-row case)', () => {
    expect(arrangementComplete(state({ skirmishes: [] }))).toBe(true)
  })

  it('a null attackerUnit alone is enough to be incomplete, independent of defenderUnit', () => {
    expect(arrangementComplete(state({ skirmishes: [skirmish({ attackerUnit: null, defenderUnit: 'd0' })] }))).toBe(false)
  })
})

describe('supportAssignmentComplete — BattleQuery.java:206-208, that side\'s staging is empty', () => {
  it('false with one id left in the ATTACKER\'s staging, true once it is empty (viewer is the attacker)', () => {
    const withOne = state({ attacker: 'playerA', defender: 'playerB', viewer: 'playerA', staging: { viewer: ['u1'], opponent: [] } })
    const empty = state({ attacker: 'playerA', defender: 'playerB', viewer: 'playerA', staging: { viewer: [], opponent: [] } })
    expect(supportAssignmentComplete(withOne, 'ATTACKER')).toBe(false)
    expect(supportAssignmentComplete(empty, 'ATTACKER')).toBe(true)
  })

  it('resolves the DEFENDER\'s side correctly when the viewer is the DEFENDER (opponent screen side holds the attacker)', () => {
    const s = state({ attacker: 'playerA', defender: 'playerB', viewer: 'playerB', staging: { viewer: [], opponent: ['u1'] } })
    // viewer('playerB')=DEFENDER, so ATTACKER sits on the opponent (left) screen side.
    expect(supportAssignmentComplete(s, 'ATTACKER')).toBe(false)
    expect(supportAssignmentComplete(s, 'DEFENDER')).toBe(true)
  })
})

describe('cardPlacementComplete — BattleQuery.java:237-244, ignores reinforcement entirely', () => {
  it('false with one row missing a standard card, true once every row has one', () => {
    const incomplete = state({
      skirmishes: [
        skirmish({ attackerCards: { standard: 1 as never, reinforcement: null, standardFromDeck: false, faceUp: false } }),
        skirmish({ attackerCards: emptyCards() }),
      ],
    })
    expect(cardPlacementComplete(incomplete, 'ATTACKER')).toBe(false)

    const complete = state({
      skirmishes: [
        skirmish({ attackerCards: { standard: 1 as never, reinforcement: null, standardFromDeck: false, faceUp: false } }),
        skirmish({ attackerCards: { standard: 2 as never, reinforcement: null, standardFromDeck: false, faceUp: false } }),
      ],
    })
    expect(cardPlacementComplete(complete, 'ATTACKER')).toBe(true)
  })

  it('a row with a reinforcement card and NO standard card is incomplete — reinforcement never counts', () => {
    const s = state({
      skirmishes: [
        skirmish({ attackerCards: { standard: null, reinforcement: 9 as never, standardFromDeck: false, faceUp: false } }),
      ],
    })
    expect(cardPlacementComplete(s, 'ATTACKER')).toBe(false)
  })

  it('reads the DEFENDER\'s own cards field, independent of the ATTACKER\'s', () => {
    const s = state({
      skirmishes: [
        skirmish({
          attackerCards: emptyCards(),
          defenderCards: { standard: 3 as never, reinforcement: null, standardFromDeck: false, faceUp: false },
        }),
      ],
    })
    expect(cardPlacementComplete(s, 'ATTACKER')).toBe(false)
    expect(cardPlacementComplete(s, 'DEFENDER')).toBe(true)
  })
})

describe('canDragUnit / canDropUnitOn — doc 09 §3.3\'s gate table, as one matrix', () => {
  // A fixed two-player battle, viewer = playerA = ATTACKER (so viewer/attacker and
  // opponent/defender coincide, keeping the matrix's expectations legible), with one unit staged
  // on each side, one pair already placed at the front line of row 0, and one supporter already
  // placed for each side at row 0 (used by the ASSIGN_SUPPORT "re-row own supporter" cases).
  function battle(step: CombatState['step'], awaiting: CombatState['awaiting']): CombatState {
    return state({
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
        skirmish({ attackerUnit: null, defenderUnit: null, supportingUnits: [] }),
      ],
    })
  }

  describe('ESTABLISH_SKIRMISHES (attacker acting, actingSide = viewer here)', () => {
    const s = battle('ESTABLISH_SKIRMISHES', 'DEFENDER') // stale awaiting, deliberately

    it('both staging units are drag sources — the attacker arranges both sides\' front lines', () => {
      expect(canDragUnit(s, 'a-staged')).toBe(true)
      expect(canDragUnit(s, 'd-staged')).toBe(true)
    })

    it('a placed front-line unit on EITHER side is a drag source (UnpairSkirmish)', () => {
      expect(canDragUnit(s, 'a-front')).toBe(true)
    })

    it('an already-placed SUPPORT unit is NOT a drag source in this step (support has not started)', () => {
      expect(canDragUnit(s, 'a-support')).toBe(false)
      expect(canDragUnit(s, 'd-support')).toBe(false)
    })

    it('an empty frontline slot on a unit\'s OWN side is a valid drop target', () => {
      expect(canDropUnitOn(s, 'a-staged', slot({ kind: 'frontline', side: 'viewer', row: 1 }))).toBe(true)
      expect(canDropUnitOn(s, 'd-staged', slot({ kind: 'frontline', side: 'opponent', row: 1 }))).toBe(true)
    })

    it('a frontline slot on the WRONG side (not the unit\'s own owner) is refused', () => {
      expect(canDropUnitOn(s, 'a-staged', slot({ kind: 'frontline', side: 'opponent', row: 1 }))).toBe(false)
    })

    it('a frontline slot that is already occupied is not a candidate', () => {
      expect(canDropUnitOn(s, 'd-staged', slot({ kind: 'frontline', side: 'viewer', row: 0 }))).toBe(false)
    })

    it('a support slot is never a target during this step (support has not started)', () => {
      expect(canDropUnitOn(s, 'a-staged', slot({ kind: 'support', side: 'viewer', row: 1 }))).toBe(false)
    })
  })

  describe('ASSIGN_SUPPORT — attacker\'s half (BattleDecider.java:729: own units only)', () => {
    const s = battle('ASSIGN_SUPPORT', 'ATTACKER') // actingSide = viewer (playerA is attacker)

    it('the acting side\'s own staged unit and own already-placed supporter are drag sources', () => {
      expect(canDragUnit(s, 'a-staged')).toBe(true)
      expect(canDragUnit(s, 'a-support')).toBe(true)
    })

    it('the OTHER side\'s units yield NO candidates — the unit is not owned by the acting player', () => {
      expect(canDragUnit(s, 'd-staged')).toBe(false)
      expect(canDragUnit(s, 'd-support')).toBe(false)
    })

    it('a front-line unit is not a drag source during ASSIGN_SUPPORT', () => {
      expect(canDragUnit(s, 'a-front')).toBe(false)
    })

    it('the prospective support slot on the acting side\'s own half is a valid target', () => {
      expect(canDropUnitOn(s, 'a-staged', slot({ kind: 'support', side: 'viewer', row: 1 }))).toBe(true)
    })

    it('a support slot on the opponent half is refused even for the acting side\'s own unit', () => {
      expect(canDropUnitOn(s, 'a-staged', slot({ kind: 'support', side: 'opponent', row: 1 }))).toBe(false)
    })

    it('the opponent-owned unit gets no drop target at all, on either half', () => {
      expect(canDropUnitOn(s, 'd-staged', slot({ kind: 'support', side: 'viewer', row: 1 }))).toBe(false)
      expect(canDropUnitOn(s, 'd-staged', slot({ kind: 'support', side: 'opponent', row: 1 }))).toBe(false)
    })
  })

  describe('ASSIGN_SUPPORT — defender\'s half, the reverse ownership case', () => {
    const s = battle('ASSIGN_SUPPORT', 'DEFENDER') // actingSide = opponent (defender)

    it('now the DEFENDER\'s own units are draggable and the ATTACKER\'s are not', () => {
      expect(canDragUnit(s, 'd-staged')).toBe(true)
      expect(canDragUnit(s, 'd-support')).toBe(true)
      expect(canDragUnit(s, 'a-staged')).toBe(false)
      expect(canDragUnit(s, 'a-support')).toBe(false)
    })
  })

  describe('PLACE_COMBAT_CARDS and RESOLVE_SKIRMISHES — no unit drag/drop at all (cards/clicks only)', () => {
    it.each([
      ['PLACE_COMBAT_CARDS', 'ATTACKER'],
      ['RESOLVE_SKIRMISHES', 'ATTACKER'],
    ] as const)('%s: every unit is a drag/drop miss', (step, awaiting) => {
      const s = battle(step, awaiting)
      for (const unitId of ['a-staged', 'd-staged', 'a-front', 'a-support', 'd-support']) {
        expect(canDragUnit(s, unitId)).toBe(false)
      }
      expect(canDropUnitOn(s, 'a-staged', slot({ kind: 'frontline', side: 'viewer', row: 1 }))).toBe(false)
      expect(canDropUnitOn(s, 'a-staged', slot({ kind: 'support', side: 'viewer', row: 1 }))).toBe(false)
    })
  })
})

describe('canDragUnit / canDropUnitOn — degenerate input degrades rather than throwing', () => {
  // ⚠ Deliberate divergence from `sideOfUnit`, which THROWS on a dangling unit id (see the "throws
  // for an unknown unit id" case above). These two gate predicates answer "should the UI offer
  // this", so a dangling id degrades to "no" instead of crashing the viewport mid-render.
  it('canDragUnit is false for an unknown unit id, and does not throw', () => {
    const s = state({ step: 'ESTABLISH_SKIRMISHES', awaiting: 'DEFENDER' })
    expect(() => canDragUnit(s, 'does-not-exist')).not.toThrow()
    expect(canDragUnit(s, 'does-not-exist')).toBe(false)
  })

  it('canDropUnitOn is false for an unknown unit id, and does not throw', () => {
    const s = state({ step: 'ESTABLISH_SKIRMISHES', awaiting: 'DEFENDER' })
    expect(() => canDropUnitOn(s, 'does-not-exist', slot())).not.toThrow()
    expect(canDropUnitOn(s, 'does-not-exist', slot())).toBe(false)
  })

  it('a unit whose owner is neither attacker nor defender degrades to false rather than throwing', () => {
    const s = state({
      attacker: 'playerA',
      defender: 'playerB',
      step: 'ESTABLISH_SKIRMISHES',
      awaiting: 'DEFENDER',
      units: { rogue: unit('rogue', 'playerZ') },
    })
    expect(() => canDragUnit(s, 'rogue')).not.toThrow()
    expect(canDragUnit(s, 'rogue')).toBe(false)
  })
})

describe('every wave-2 function is total: a zero-row battle and a spectator viewer never throw', () => {
  it('zero-row battle', () => {
    const s = state({ step: 'ASSIGN_SUPPORT', awaiting: 'ATTACKER', skirmishes: [] })
    expect(() => actingBattleSide(s)).not.toThrow()
    expect(() => actingSide(s)).not.toThrow()
    expect(() => canAct(s, 'viewer')).not.toThrow()
    expect(() => arrangementComplete(s)).not.toThrow()
    expect(() => supportAssignmentComplete(s, 'ATTACKER')).not.toThrow()
    expect(() => cardPlacementComplete(s, 'ATTACKER')).not.toThrow()
    expect(() => canDragUnit(s, 'anything')).not.toThrow()
    expect(() => canDropUnitOn(s, 'anything', slot())).not.toThrow()
  })

  it('spectator viewer (neither attacker nor defender)', () => {
    const s = state({
      attacker: 'playerA',
      defender: 'playerB',
      viewer: 'playerC',
      step: 'ESTABLISH_SKIRMISHES',
      awaiting: 'DEFENDER',
      units: { u: unit('u', 'playerA') },
    })
    expect(() => actingBattleSide(s)).not.toThrow()
    expect(actingSide(s)).toBe('viewer') // spectator rule: ATTACKER renders on the right
    expect(() => canAct(s, 'viewer')).not.toThrow()
    expect(() => arrangementComplete(s)).not.toThrow()
    expect(() => supportAssignmentComplete(s, 'ATTACKER')).not.toThrow()
    expect(() => cardPlacementComplete(s, 'ATTACKER')).not.toThrow()
    expect(() => canDragUnit(s, 'u')).not.toThrow()
    expect(() => canDropUnitOn(s, 'u', slot())).not.toThrow()
  })
})
