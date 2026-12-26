import { actingSide, arrangementComplete } from '../../state/combatModel'
import type { CombatBattleSide, CombatBattleStep, CombatState } from './combatTypes'

export interface Task {
  title: string
  sub?: string
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** What the viewer has to do in this step, and how far along they are. */
export function battleTask(state: CombatState, side: CombatBattleSide): Task {
  const total = state.skirmishes.length
  switch (state.step) {
    case 'START_OF_BATTLE_ABILITIES':
      return { title: 'Use an ability, or go on', sub: 'Some cards work before the fight.' }
    case 'ESTABLISH_SKIRMISHES': {
      const paired = state.skirmishes.filter(
        (sk) => sk.attackerUnit !== null && sk.defenderUnit !== null,
      ).length
      return arrangementComplete(state)
        ? { title: 'Every skirmish has its pair', sub: 'Confirm to go on.' }
        : {
            title: 'Choose who fights whom',
            sub: `Pick a unit, then its skirmish. ${paired} of ${total} paired.`,
          }
    }
    case 'ASSIGN_SUPPORT': {
      const left = state.staging[actingSide(state) ?? 'viewer'].length
      return left === 0
        ? { title: 'All your units are in', sub: 'Confirm to go on.' }
        : {
            title: 'Send in your support',
            sub: `Pick a unit, then a skirmish. ${plural(left, 'unit')} left.`,
          }
    }
    case 'PLACE_COMBAT_CARDS': {
      const field = side === 'ATTACKER' ? 'attackerCards' : 'defenderCards'
      const missing = state.skirmishes.filter(
        (sk) => sk[field].standard === null && !sk[field].standardFromDeck,
      ).length
      return missing === 0
        ? { title: 'Every skirmish has a card', sub: 'Add reinforcements, or confirm.' }
        : {
            title: 'Place your combat cards',
            sub: `Pick a card, then a skirmish. ${missing} to go.`,
          }
    }
    case 'RESOLVE_SKIRMISHES':
      return {
        title: 'Pick the next skirmish to reveal',
        sub: `${state.resolvedRows.length} of ${total} done. You choose the order.`,
      }
    case 'RESOLVE_RETREATS':
      return { title: 'Retreat your units', sub: 'Move them to a neighbouring area.' }
    default:
      return { title: 'The battle goes on' }
  }
}

/** What the viewer is waiting for. `who` is null while the game itself is working. */
export function battleWait(state: CombatState, who: string | null): Task {
  if (who === null) {
    switch (state.step) {
      case 'DRAW_COMBAT_CARDS':
        return { title: 'Combat cards are being drawn' }
      case 'RESOLVE_SKIRMISHES':
        return { title: 'A skirmish is being resolved' }
      case 'RESOLVE_SPLASH_DAMAGE':
        return { title: 'Splash damage is being resolved' }
      case 'RESOLVE_RETREATS':
        return { title: 'Units are retreating' }
      default:
        return { title: 'The battle is being set up' }
    }
  }
  const doing: Partial<Record<CombatBattleStep, string>> = {
    START_OF_BATTLE_ABILITIES: 'They may use an ability first.',
    ESTABLISH_SKIRMISHES: 'The attacker chooses who fights whom.',
    ASSIGN_SUPPORT: 'They are sending in support.',
    PLACE_COMBAT_CARDS: 'They are placing combat cards.',
    RESOLVE_SKIRMISHES: `The attacker chooses what to reveal. ${state.resolvedRows.length} of ${state.skirmishes.length} done.`,
    RESOLVE_RETREATS: 'They are retreating.',
  }
  return { title: `Waiting for ${who}`, sub: doing[state.step] }
}
