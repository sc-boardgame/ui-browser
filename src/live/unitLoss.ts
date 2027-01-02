import { lossReason } from 'sc-console/core'
import type { UnitLossCause } from 'sc-console/core'
import type { CombatUnit } from '../state/combatTypes'
import { combatUnitId } from './projection/projectBattle'
import { getLiveSession } from './sessionRegistry'

export interface UnitLoss {
  /** The words after "destroyed", or null if the server gave no reason. */
  reason: string | null
  /** A supporter that died because the unit in front couldn't be attacked. */
  insteadOfFront: boolean
}

/** Why a unit of the battle was destroyed, in words for its skirmish box. */
export function unitLoss(
  unit: CombatUnit,
  losses: ReadonlyMap<string, UnitLossCause>,
  viewer: string,
): UnitLoss {
  const cause = unit.loss ?? losses.get(unit.id)
  const source = cause?.['@kind'] === 'CardEffect' ? cause.unit : null
  return {
    reason: lossReason(cause, {
      catalog: getLiveSession()?.catalog,
      unit: source && combatUnitId(source) === unit.id ? source : undefined,
      // The box shows attack and health anyway.
      values: false,
      whose: (id) => (id === viewer ? 'your' : `${id}'s`),
    }),
    insteadOfFront: cause?.['@kind'] === 'SkirmishHit' && cause.insteadOf !== null,
  }
}
