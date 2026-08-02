/**
 * Unit tests for `combatModel.ts` — the ONLY place the engine's ATTACKER/DEFENDER axis meets the
 * viewport's viewer/opponent axis (README D3), plus the ported skirmish-count formula (doc 01 §4)
 * and the `Skirmish.supportingUnits` flat-list split (doc 01 §2's shape trap).
 */
import { describe, expect, it } from 'vitest'
import {
  frontLineEligibleCount,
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
