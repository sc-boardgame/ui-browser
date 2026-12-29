import type { BattleResult } from '../../live/skirmishRevealLog'
import { actingSide, arrangementComplete } from '../../state/combatModel'
import type { CombatBattleSide, CombatBattleStep, CombatState } from './combatTypes'

export interface Task {
  title: string
  sub?: string
}

/** What the viewer has to do in this step, and how far along they are. */
export function battleTask(state: CombatState, side: CombatBattleSide): Task {
  const total = state.skirmishes.length
  switch (state.step) {
    case 'START_OF_BATTLE_ABILITIES':
      return { title: 'Use an ability?' }
    case 'ESTABLISH_SKIRMISHES': {
      const paired = state.skirmishes.filter(
        (sk) => sk.attackerUnit !== null && sk.defenderUnit !== null,
      ).length
      return arrangementComplete(state)
        ? { title: 'All paired' }
        : {
            title: 'Pair units',
            sub: `Pick a unit, then a skirmish. ${paired}/${total}`,
          }
    }
    case 'ASSIGN_SUPPORT': {
      const left = state.staging[actingSide(state) ?? 'viewer'].length
      return left === 0
        ? { title: 'All support placed' }
        : {
            title: 'Place support',
            sub: `Pick a unit, then a skirmish. ${left} left.`,
          }
    }
    case 'PLACE_COMBAT_CARDS': {
      const field = side === 'ATTACKER' ? 'attackerCards' : 'defenderCards'
      const missing = state.skirmishes.filter(
        (sk) => sk[field].standard === null && !sk[field].standardFromDeck,
      ).length
      return missing === 0
        ? { title: 'All cards placed', sub: 'Reinforce or confirm.' }
        : {
            title: 'Place cards',
            sub: `Pick a card, then a skirmish. ${missing} left.`,
          }
    }
    case 'RESOLVE_SKIRMISHES':
      return {
        title: 'Reveal a skirmish',
        sub: `${state.resolvedRows.length}/${total} done`,
      }
    case 'RESOLVE_RETREATS':
      return state.pending?.['@kind'] === 'Retreat'
        ? {
            title: `Retreat ${state.pending.requiredCount} unit${state.pending.requiredCount === 1 ? '' : 's'}`,
            sub: 'Choose where on the map.',
          }
        : { title: 'Retreat', sub: 'Choose where on the map.' }
    default:
      return { title: 'Battle' }
  }
}

/** How a finished battle went, in one short sentence. */
export function battleResult(
  result: BattleResult | null,
  nameOf: (side: CombatBattleSide) => string,
): string | undefined {
  switch (result) {
    case 'ATTACKER':
      return `${nameOf('ATTACKER')} took the area.`
    case 'DEFENDER':
      return `${nameOf('DEFENDER')} held the area.`
    case 'NOBODY':
      return 'Nobody survived.'
    case null:
      return undefined
  }
}

/** What the viewer is waiting for. `who` is null while the game itself is working. */
export function battleWait(state: CombatState, who: string | null): Task {
  if (who === null) {
    switch (state.step) {
      case 'DRAW_COMBAT_CARDS':
        return { title: 'Drawing cards' }
      case 'RESOLVE_SKIRMISHES':
        return { title: 'Resolving skirmish' }
      case 'RESOLVE_SPLASH_DAMAGE':
        return { title: 'Splash damage' }
      case 'RESOLVE_RETREATS':
        return { title: 'Retreating' }
      default:
        return { title: 'Setting up' }
    }
  }
  const doing: Partial<Record<CombatBattleStep, string>> = {
    START_OF_BATTLE_ABILITIES: 'Abilities',
    ESTABLISH_SKIRMISHES: 'Pairing units',
    ASSIGN_SUPPORT: 'Placing support',
    PLACE_COMBAT_CARDS: 'Placing cards',
    RESOLVE_SKIRMISHES: `Revealing, ${state.resolvedRows.length}/${state.skirmishes.length} done`,
    RESOLVE_RETREATS: 'Retreating',
  }
  const sub =
    state.pending?.['@kind'] === 'StartOfBattleForcedDestroy' ||
    state.pending?.['@kind'] === 'ExcessUnitLoss'
      ? 'Choosing a unit to lose'
      : state.pending?.['@kind'] === 'InstallationSwapOffer'
        ? 'Infest Command Center'
        : doing[state.step]
  return { title: `Waiting for ${who}`, sub }
}
