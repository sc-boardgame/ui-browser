/**
 * Unit tests for `combatModel.ts` — the ONLY place the engine's ATTACKER/DEFENDER axis meets the
 * viewport's viewer/opponent axis (README D3), plus the ported skirmish-count formula (doc 01 §4),
 * the `Skirmish.supportingUnits` flat-list split (doc 01 §2's shape trap), and — wave 2, milestone
 * **F.1** — the phase model: `actingBattleSide`/`actingSide`, `canAct`, the three completeness
 * predicates, and the unit gate table (`canDragUnit`/`canDropUnitOn`), doc 09 §3 / doc 10 F.1.
 */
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
