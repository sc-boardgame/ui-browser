import type { RedactedEvent } from 'sc-console/core'
import { describe, expect, it } from 'vitest'
import { eventLogText, tidyConsoleLine } from './eventLogText'

const text = (event: Record<string, unknown>) =>
  eventLogText(event as unknown as RedactedEvent, { viewer: 'Mira' })?.text

describe('tidyConsoleLine', () => {
  it.each([
    ['deplete char/a2', 'Deplete char area 3'],
    ['skirmish 0 resolved', 'Skirmish 1 resolved'],
    ['Jonas gained 1 worker(s)', 'Jonas gained 1 worker'],
    ['Jonas gained 2 combat card(s)', 'Jonas gained 2 combat cards'],
    ['revealed a MOBILIZE order', 'Revealed a Mobilize order'],
    ['chose HEALTH_BONUS', 'Chose health bonus'],
    ['Stage II of the EMP Shockwave', 'Stage II of the EMP Shockwave'],
    ['you is first', 'You are first'],
  ])('%s', (line, expected) => {
    expect(tidyConsoleLine(line)).toBe(expected)
  })
})

describe('eventLogText', () => {
  it('names the health a guard token gives', () => {
    const bonus = { '@kind': 'GrantsBattleWideBonus', attackBonus: 0, healthBonus: 2 }
    expect(text({ '@kind': 'GuardTokenDiscardedForHealthBonus', player: 'Jonas', bonus })).toBe(
      'Jonas spent a guard token for +2 health',
    )
  })

  it('speaks to the viewer, and names everybody else', () => {
    expect(text({ '@kind': 'OrderPlaced', player: 'Mira', planet: 'Char' })).toBe(
      'You placed an order on Char',
    )
    expect(text({ '@kind': 'OrderPlaced', player: 'Jonas', planet: 'Char' })).toBe(
      'Jonas placed an order on Char',
    )
  })

  it('says which order was revealed', () => {
    expect(
      text({
        '@kind': 'OrderRevealed',
        planet: 'Char',
        order: { owner: 'Jonas', type: 'BUILD', special: true },
      }),
    ).toBe('Jonas revealed a special Build order on Char')
  })

  it('does not make a finished order sound like a retreat', () => {
    expect(text({ '@kind': 'OrderReturned', owner: 'Jonas', planet: 'Char' })).toBe(
      'Jonas took their order token back from Char',
    )
    expect(text({ '@kind': 'OrderReturned', owner: 'Mira', planet: 'Char' })).toBe(
      'You took your order token back from Char',
    )
  })

  it('announces the phases in one short sentence', () => {
    expect(
      tidyConsoleLine('Planning phase began — Jonas goes first (12 order placement(s) scheduled)'),
    ).toBe('The planning phase began, Jonas goes first')
    expect(tidyConsoleLine('Regrouping phase began')).toBe('The regrouping phase began')
  })

  it('says who loses a unit at the start of a battle', () => {
    expect(
      text({ '@kind': 'StartOfBattleForcedDestroyChoiceAwaited', abilityOwner: 'ATTACKER' }),
    ).toBe('The defender must choose a unit to lose')
    expect(
      text({ '@kind': 'StartOfBattleForcedDestroyChoiceAwaited', abilityOwner: 'DEFENDER' }),
    ).toBe('The attacker must choose a unit to lose')
  })

  it('says why the attacker loses a unit after a Retreat card', () => {
    expect(text({ '@kind': 'ExcessUnitLossPending', side: 'ATTACKER', requiredCount: 1 })).toBe(
      'Too many units in the area: the attacker must choose a unit to lose',
    )
    expect(text({ '@kind': 'ExcessUnitLossPending', side: 'ATTACKER', requiredCount: 2 })).toBe(
      'Too many units in the area: the attacker must choose 2 units to lose',
    )
  })

  it('says why a unit was destroyed', () => {
    const unit = (owner: string, type: string) => ({ owner, type, index: 0 })
    const line = (owner: string, insteadOf: unknown) =>
      text({
        '@kind': 'UnitDestroyed',
        player: owner,
        unit: unit(owner, 'Zergling'),
        cause: {
          '@kind': 'SkirmishHit',
          skirmishIndex: 0,
          by: unit('Jonas', 'Vulture'),
          attack: 10,
          health: 7,
          insteadOf,
        },
      })
    expect(line('Mira', null)).toBe(
      'Zergling (you) was destroyed by Vulture (10 attack against 7 health)',
    )
    expect(line('Mira', unit('Mira', 'Mutalisk'))).toBe(
      "Zergling (you) was destroyed instead of Mutalisk, which Vulture can't hit (10 attack against 7 health)",
    )
  })

  it('leaves out bookkeeping the screen already shows', () => {
    expect(text({ '@kind': 'SplashTriggerCredited' })).toBeUndefined()
    expect(text({ '@kind': 'BattleStepAdvanced' })).toBeUndefined()
  })
})
