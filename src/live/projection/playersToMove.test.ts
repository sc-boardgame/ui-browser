import type { BattleFrame, Frame } from 'sc-console/core'
import { describe, expect, it } from 'vitest'
import {
  BASE_RULESET_BATTLE,
  BASE_RULESET_EXECUTION,
  BASE_RULESET_PLANNING,
  BASE_RULESET_SKIRMISH_RESOLUTION,
  forcedDestroyPause,
} from '../../engine/__fixtures__/baseRuleset'
import { playersToMove } from './playersToMove'

const order = { owner: 'me', type: 'MOBILIZE', special: false, index: 0 } as const

/** `awaiting` names the side that does NOT move, as it does after the step before. */
function battle(over: Partial<BattleFrame>): BattleFrame {
  return {
    '@kind': 'BattleFrame',
    step: 'ESTABLISH_SKIRMISHES',
    awaiting: null,
    order,
    planet: 'char',
    areaIndex: 0,
    attacker: 'ai',
    defender: 'me',
    skirmishes: [],
    pending: null,
    battleWideDetector: [],
    triggeredSplash: [],
    battleWideBonus: [],
    mustPlayCardsFirstFaceUp: null,
    pendingAdaptiveDraw: null,
    ...BASE_RULESET_BATTLE,
    ...over,
  }
}

const skirmish = (standard: number | null) =>
  ({ attackerCards: { standard }, defenderCards: { standard } }) as BattleFrame['skirmishes'][0]

const resolution = (over: object) =>
  ({
    '@kind': 'SkirmishResolution',
    skirmishIndex: 0,
    awaitingCancelReplacement: [],
    awaitingTargetChoice: [],
    awaitingCloakWithdrawal: [],
    ...BASE_RULESET_SKIRMISH_RESOLUTION,
    ...over,
  }) as BattleFrame['pending']

describe('playersToMove', () => {
  it('names whoever may react to a revealed order, then its owner', () => {
    const frame = (reactions: string[]): Frame => ({
      '@kind': 'ExecutionFrame',
      current: 'me',
      revealed: order,
      ...BASE_RULESET_EXECUTION,
      pendingOrderRevealReactions: reactions,
    })
    expect(playersToMove(frame(['ai']))).toEqual(['ai'])
    expect(playersToMove(frame([]))).toEqual(['me'])
  })

  it('names whoever may use a card before, or after, the orders are placed', () => {
    const frame = (over: object) =>
      ({
        '@kind': 'PlanningFrame',
        pending: [],
        pendingPreemptiveActionChoices: [],
        pendingUnexpectedActionChoices: [],
        ...BASE_RULESET_PLANNING,
        ...over,
      }) as Frame
    const pending = ['me', 'ai', 'me']
    expect(playersToMove(frame({ pending }))).toEqual(['me'])
    expect(playersToMove(frame({ pending, pendingPreemptiveActionChoices: ['ai'] }))).toEqual([
      'ai',
    ])
    expect(playersToMove(frame({ pendingUnexpectedActionChoices: ['ai'] }))).toEqual(['ai'])
    expect(playersToMove(frame({ pendingOrderStackRotationChoices: ['ai'] }))).toEqual(['ai'])
  })

  it('names the attacker while units are paired and skirmishes resolved', () => {
    expect(playersToMove(battle({ awaiting: 'DEFENDER' }))).toEqual(['ai'])
    const resolving = battle({
      step: 'RESOLVE_SKIRMISHES',
      awaiting: 'DEFENDER',
      skirmishes: [skirmish(4)],
    })
    expect(playersToMove(resolving)).toEqual(['ai'])
  })

  it('names the awaited side while support and cards are placed', () => {
    expect(playersToMove(battle({ step: 'ASSIGN_SUPPORT', awaiting: 'DEFENDER' }))).toEqual(['me'])
    expect(playersToMove(battle({ step: 'PLACE_COMBAT_CARDS', awaiting: 'ATTACKER' }))).toEqual([
      'ai',
    ])
  })

  it.each<[string, BattleFrame['pending'], string[]]>([
    ['a retreat', { '@kind': 'Retreat', side: 'ATTACKER', requiredCount: 1 }, ['ai']],
    ['excess units', { '@kind': 'ExcessUnitLoss', side: 'ATTACKER', requiredCount: 1 }, ['ai']],
    [
      'a forced loss at the start',
      { '@kind': 'StartOfBattleForcedDestroy', abilityOwner: 'DEFENDER', heroSource: null },
      ['ai'],
    ],
    ['an installation swap', { '@kind': 'InstallationSwapOffer', holder: 'ATTACKER' }, ['ai']],
    ['a target', resolution({ awaitingTargetChoice: ['ATTACKER'] }), ['ai']],
    ['a recharge', resolution({ awaitingRechargeChoice: 'ATTACKER' }), ['ai']],
    [
      'a forced loss in a skirmish',
      resolution({ awaitingAbilityChoice: forcedDestroyPause('DEFENDER') }),
      ['ai'],
    ],
    [
      'two cloaked units',
      resolution({
        awaitingCloakWithdrawal: [
          { key: 'ATTACKER', value: {} },
          { key: 'DEFENDER', value: {} },
        ],
      }),
      ['ai', 'me'],
    ],
  ])('names whoever decides on %s', (_, pending, expected) => {
    expect(playersToMove(battle({ awaiting: 'DEFENDER', pending }))).toEqual(expected)
  })

  it('names the victim of splash damage and the owner of collateral damage, attacker first', () => {
    const entry = (side: 'ATTACKER' | 'DEFENDER') => ({ skirmishIndex: 0, side })
    const splash = (side: 'ATTACKER' | 'DEFENDER') => ({ '@kind': 'ExtraCasualty', side }) as const
    const splashing = battle({
      step: 'RESOLVE_SPLASH_DAMAGE',
      awaiting: 'DEFENDER',
      triggeredSplash: [splash('DEFENDER')],
    })
    expect(playersToMove(splashing)).toEqual(['ai'])
    splashing.triggeredSplash.push(splash('ATTACKER'))
    expect(playersToMove(splashing)).toEqual(['me'])

    const collateral = battle({
      step: 'RESOLVE_SKIRMISHES',
      skirmishes: [skirmish(null)],
      triggeredCollateralDamage: [entry('DEFENDER')],
    })
    expect(playersToMove(collateral)).toEqual(['me'])
    collateral.skirmishes = [skirmish(null), skirmish(4)]
    expect(playersToMove(collateral)).toEqual(['ai'])
  })
})
