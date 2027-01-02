import { describe, expect, it } from 'vitest'
import { cardId } from '../../engine/types'
import type { UnitDef } from '../../engine/types'
import type { SkirmishReveal } from '../../live/skirmishRevealLog'
import { EMPTY_COMBAT_STATE } from '../../state/combatStore'
import {
  battleStepIndex,
  boardRows,
  skirmishOutcome,
  supportColumns,
  supportGroups,
  supportLosses,
} from './combatBoardModel'
import type { BoardInput } from './combatBoardModel'
import { battleTask, battleWait } from './combatTask'
import type { CombatSkirmish, CombatState } from './combatTypes'

const NO_CARDS = { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false }

const skirmish = (over: Partial<CombatSkirmish> = {}): CombatSkirmish => ({
  attackerUnit: null,
  defenderUnit: null,
  supportingUnits: [],
  attackerCards: NO_CARDS,
  defenderCards: NO_CARDS,
  ...over,
})
const unit = (id: string, owner: string, destroyed = false) =>
  ({
    id,
    owner,
    unitDefId: id,
    race: 'terran',
    assist: false,
    destroyed,
  }) as CombatState['units'][string]

/** p1 attacks and is the viewer. */
function battle(over: Partial<CombatState> = {}): CombatState {
  return {
    ...EMPTY_COMBAT_STATE,
    open: true,
    step: 'ESTABLISH_SKIRMISHES',
    attacker: 'p1',
    defender: 'p2',
    viewer: 'p1',
    units: Object.fromEntries(
      [unit('marine', 'p1'), unit('medic', 'p1'), unit('hydralisk', 'p2')].map((u) => [u.id, u]),
    ),
    skirmishes: [skirmish({ attackerUnit: 'marine', defenderUnit: 'hydralisk' }), skirmish()],
    ...over,
  }
}

const rowsOf = (state: CombatState, over: Partial<BoardInput> = {}) =>
  boardRows({
    state,
    drafts: [],
    reveals: new Map(),
    placements: new Map(),
    trappedCloaks: new Set(),
    unitName: (id) => id.charAt(0).toUpperCase() + id.slice(1),
    ...over,
  })

const reveal = {
  attacker: { finalAttack: 7, finalHealth: 6, reinforcement: cardId(9) },
  defender: { finalAttack: 5, finalHealth: 5, reinforcement: null },
} as unknown as SkirmishReveal

describe('boardRows', () => {
  it('puts the viewer on their own side, attacking or defending', () => {
    expect(rowsOf(battle())[0]!.viewer.front?.name).toBe('Marine')
    expect(rowsOf(battle({ viewer: 'p2' }))[0]!.viewer.front?.name).toBe('Hydralisk')
  })

  it('shows a half-made pair as planned', () => {
    const row = rowsOf(battle(), {
      drafts: [
        { attackerUnit: null, defenderUnit: null },
        { attackerUnit: 'medic', defenderUnit: null },
      ],
    })[1]!
    expect(row.viewer).toMatchObject({ front: { name: 'Medic' }, planned: true })
    expect(row.opponent.front).toBeNull()
  })

  it('knows attack and health only once the cards are revealed', () => {
    expect(rowsOf(battle())[0]!.viewer).toMatchObject({ attack: null, health: null })
    expect(rowsOf(battle(), { reveals: new Map([[0, reveal]]) })[0]).toMatchObject({
      viewer: { attack: 7, health: 6, standardPlaced: true, reinforcementPlaced: true },
      opponent: { attack: 5, health: 5, standardPlaced: true, reinforcementPlaced: false },
    })
  })

  // bug-reports#8: Kerrigan (Infested Terran) against The Norad II
  it('says which side had enough attack but cannot hit the enemy in front', () => {
    const units = {
      marine: { type: 'FLYING', hits: ['GROUND', 'FLYING'] },
      hydralisk: { type: 'GROUND', hits: ['GROUND'] },
    } as unknown as Record<string, UnitDef>
    const values = (attack: number, health: number) => ({
      finalAttack: attack,
      finalHealth: health,
      reinforcement: null,
    })
    const row = (defenderAttack: number, attackerHealth: number) =>
      rowsOf(battle(), {
        unitDef: (id) => units[id],
        reveals: new Map([
          [
            0,
            {
              attacker: values(9, attackerHealth),
              defender: values(defenderAttack, 9),
            } as unknown as SkirmishReveal,
          ],
        ]),
      })[0]!
    expect(row(9, 9)).toMatchObject({
      viewer: { cannotHit: null },
      opponent: { cannotHit: "Can't hit flying units" },
    })
    // Too weak anyway: that alone explains why nothing was destroyed.
    expect(row(8, 9).opponent.cannotHit).toBeNull()
    expect(rowsOf(battle(), { unitDef: (id) => units[id] })[0]!.opponent.cannotHit).toBeNull()
  })

  it('counts the last skirmish as done when the battle is over', () => {
    const reveals = new Map([[0, reveal]])
    expect(rowsOf(battle(), { reveals })[0]!.resolved).toBe(false)
    expect(rowsOf(battle(), { reveals, concluded: true }).map((r) => r.resolved)).toEqual([
      true,
      false,
    ])
  })
})

describe('skirmishOutcome', () => {
  const outcome = (lost: string[], resolved = true) => {
    const state = battle({ resolvedRows: resolved ? [0] : [] })
    for (const id of lost) state.units[id] = { ...state.units[id]!, destroyed: true }
    return skirmishOutcome(rowsOf(state)[0]!)
  }

  it('says who was destroyed', () => {
    expect(outcome([], false)).toBeNull()
    expect(outcome([])).toBe('Both survive')
    expect(outcome(['hydralisk'])).toBe('Hydralisk destroyed')
    expect(outcome(['marine', 'hydralisk'])).toBe('Both destroyed')
  })

  it('counts a lost supporter when both front units stand', () => {
    const state = battle({
      resolvedRows: [0],
      skirmishes: [
        skirmish({
          attackerUnit: 'marine',
          defenderUnit: 'hydralisk',
          supportingUnits: ['medic', 'ghost'],
        }),
      ],
    })
    state.units.medic = unit('medic', 'p1', true)
    state.units.ghost = unit('ghost', 'p1')
    expect(skirmishOutcome(rowsOf(state)[0]!)).toBe('Medic destroyed')
    state.units.ghost = unit('ghost', 'p1', true)
    expect(skirmishOutcome(rowsOf(state)[0]!)).toBe('2 units destroyed')
  })
})

describe('why units were destroyed', () => {
  const ids = ['zergling1', 'zergling2', 'queen']
  const state = battle({
    resolvedRows: [0],
    skirmishes: [
      skirmish({ attackerUnit: 'marine', defenderUnit: 'mutalisk', supportingUnits: ids }),
    ],
    units: Object.fromEntries(
      [
        unit('marine', 'p1', true),
        unit('mutalisk', 'p2'),
        ...ids.map((id) => unit(id, 'p2', id !== 'queen')),
      ].map((u) => [u.id, u]),
    ),
  })
  const reveals = new Map([[0, reveal]])
  const unitDef = (id: string) =>
    (({ marine: { hits: ['GROUND'] }, mutalisk: { type: 'FLYING' } }) as Record<string, unknown>)[
      id
    ] as UnitDef | undefined
  const unitName = (id: string) => id.replace(/\d/, '')

  it('has a line for the front unit and one for supporters that fell the same way', () => {
    const row = rowsOf(state, {
      unitName,
      lossOf: (u) => ({
        reason: u.id === 'marine' ? 'by mutalisk' : 'instead of mutalisk',
        insteadOfFront: u.id !== 'marine',
      }),
    })[0]!
    expect(row.viewer.front?.reason).toBe('by mutalisk')
    // The queen lives, so nothing is said about it.
    expect(supportLosses(row.opponent.support)).toEqual([
      '2 × zergling destroyed instead of mutalisk',
    ])
  })

  it('leaves the reason to the supporter that died instead', () => {
    const cannotHit = (insteadOfFront: boolean) =>
      rowsOf(state, { reveals, unitDef, lossOf: () => ({ reason: 'x', insteadOfFront }) })[0]!
        .viewer.cannotHit
    expect(cannotHit(false)).toBe("Can't hit flying units")
    expect(cannotHit(true)).toBeNull()
  })

  it('says nothing when the server gave no reason', () => {
    const row = rowsOf(state)[0]!
    expect(row.viewer.front?.reason).toBeNull()
    expect(supportLosses(row.opponent.support)).toEqual([])
  })
})

describe('battleTask', () => {
  it('counts the pairs, and only whole ones', () => {
    expect(battleTask(battle(), 'ATTACKER').sub).toMatch(/ 1\/2$/)
    const half = battle({ skirmishes: [skirmish({ attackerUnit: 'marine' }), skirmish()] })
    expect(battleTask(half, 'ATTACKER').sub).toMatch(/ 0\/2$/)
  })

  it('counts the cards still missing on the player’s own side', () => {
    const state = battle({
      step: 'PLACE_COMBAT_CARDS',
      skirmishes: [
        skirmish({ attackerCards: { ...NO_CARDS, standard: cardId(1) } }),
        skirmish({ defenderCards: { ...NO_CARDS, standardFromDeck: true } }),
      ],
    })
    expect(battleTask(state, 'ATTACKER').sub).toMatch(/1 left/)
    expect(battleTask(state, 'DEFENDER').sub).toMatch(/1 left/)
  })

  it('has a title for every step', () => {
    for (const step of [
      'START_OF_BATTLE_ABILITIES',
      'ASSIGN_SUPPORT',
      'RESOLVE_SKIRMISHES',
      'RESOLVE_RETREATS',
    ] as const) {
      expect(battleTask(battle({ step }), 'ATTACKER').title).not.toBe('Battle')
    }
  })
})

describe('battleWait', () => {
  it('names who the battle waits for, and what they are doing', () => {
    expect(battleWait(battle({ step: 'ASSIGN_SUPPORT' }), 'Jonas')).toEqual({
      title: 'Waiting for Jonas',
      sub: 'Placing support',
    })
  })

  it('names nobody while the game itself is at work', () => {
    expect(battleWait(battle({ step: 'DRAW_COMBAT_CARDS' }), null).title).toBe('Drawing cards')
  })
})

describe('battleStepIndex', () => {
  it('is off the strip before the pairing starts', () => {
    expect(battleStepIndex('START_OF_BATTLE_ABILITIES')).toBe(-1)
    expect(battleStepIndex('ESTABLISH_SKIRMISHES')).toBe(0)
    expect(battleStepIndex('RESOLVE_RETREATS')).toBe(3)
  })
})

describe('support in a skirmish panel', () => {
  const of = (id: string, name: string, destroyed = false) => ({
    id,
    name,
    destroyed,
    reason: null,
  })

  it('groups units by kind, and keeps the destroyed ones apart', () => {
    const groups = supportGroups([
      of('1', 'Marine'),
      of('2', 'Ghost'),
      of('3', 'Marine'),
      of('4', 'Marine', true),
    ])
    expect(groups.map((g) => [g.name, g.destroyed, g.units.map((u) => u.id)])).toEqual([
      ['Marine', false, ['1', '3']],
      ['Ghost', false, ['2']],
      ['Marine', true, ['4']],
    ])
  })

  it.each([
    [0, 1],
    [2, 1],
    [3, 2],
    [4, 2],
    [5, 3],
    [9, 3],
  ])('gives %i kinds %i columns', (kinds, columns) => {
    expect(supportColumns(kinds)).toBe(columns)
  })
})
