/**
 * Unit tests for `combatModel.ts` — the ONLY place the engine's ATTACKER/DEFENDER axis meets the
 * viewport's viewer/opponent axis (README D3), plus the ported skirmish-count formula (doc 01 §4)
 * and the `Skirmish.supportingUnits` flat-list split (doc 01 §2's shape trap).
 */
import { describe, expect, it } from 'vitest'
import {
  combatLayoutInput,
  frontLineEligibleCount,
  playerIdForSide,
  sideOfUnit,
  skirmishCount,
  supportersBySide,
  viewerBattleSide,
} from './combatModel'
import type { CombatSkirmish, CombatState, CombatUnit } from '../hud/combat/combatTypes'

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
