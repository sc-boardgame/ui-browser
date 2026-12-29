/** Whom the game waits for, read off the frame on top of the engine's flow stack. */
import type { BattleFrame, BattleSide, Frame } from 'sc-console/core'
import { actingBattleSide } from '../../state/combatModel'

const other = (side: BattleSide): BattleSide => (side === 'ATTACKER' ? 'DEFENDER' : 'ATTACKER')

/** `frame.awaiting` alone won't do: in several steps it still names whoever acted in the last one. */
function sidesToMove(frame: BattleFrame): BattleSide[] {
  const { pending } = frame
  switch (pending?.['@kind']) {
    case 'SkirmishResolution': {
      // The opponent of an ability's owner picks the unit that is destroyed.
      const ability = pending.awaitingAbilityChoice
      return [
        ...pending.awaitingCancelReplacement,
        ...pending.awaitingTargetChoice,
        ...pending.awaitingCloakWithdrawal.map((entry) => entry.key),
        ...(ability ? [other(ability.side)] : []),
        ...(pending.awaitingRechargeChoice ? [pending.awaitingRechargeChoice] : []),
      ]
    }
    case 'StartOfBattleForcedDestroy':
      return [other(pending.abilityOwner)]
    case 'Retreat':
    case 'ExcessUnitLoss':
      return [pending.side]
    case 'InstallationSwapOffer':
      return [pending.holder]
  }

  // The attacker's entries come first in both of these.
  const first = (entries: readonly { side: BattleSide }[]): BattleSide | undefined =>
    entries.find((entry) => entry.side === 'ATTACKER')?.side ?? entries[0]?.side
  if (frame.step === 'RESOLVE_SPLASH_DAMAGE') {
    const side = first(frame.triggeredSplash)
    return side ? [other(side)] : []
  }
  if (
    frame.step === 'RESOLVE_SKIRMISHES' &&
    frame.skirmishes.every((s) => !s.attackerCards.standard && !s.defenderCards.standard)
  ) {
    const side = first(frame.triggeredCollateralDamage)
    if (side) return [side]
  }
  const side = actingBattleSide({ step: frame.step, awaiting: frame.awaiting, pending: null })
  return side ? [side] : []
}

/** Several players at once only where they decide independently; nobody in the steps for everyone. */
export function playersToMove(frame: Frame | undefined): string[] {
  switch (frame?.['@kind']) {
    case 'PlanningFrame': {
      if (frame.pendingPreemptiveActionChoices.length > 0)
        return frame.pendingPreemptiveActionChoices
      if (frame.pending.length > 0) return frame.pending.slice(0, 1)
      return frame.pendingUnexpectedActionChoices.length > 0
        ? frame.pendingUnexpectedActionChoices
        : frame.pendingOrderStackRotationChoices
    }
    case 'ExecutionFrame':
      return frame.pendingOrderRevealReactions.length > 0
        ? frame.pendingOrderRevealReactions
        : [frame.current]
    case 'BattleFrame':
      return [
        ...new Set(
          sidesToMove(frame).map((side) => (side === 'ATTACKER' ? frame.attacker : frame.defender)),
        ),
      ]
    case 'BuildFrame':
    case 'MobilizeFrame':
    case 'ResearchFrame':
      return [frame.order.owner]
    case 'DefendFrame':
    case 'HeroRetaliationFrame':
      return [frame.player]
    case 'SetupFrame': {
      const player =
        frame.pendingBaseDecision?.player ??
        frame.pendingZAxisRoutePlacement[0] ??
        frame.pendingStartingForces?.[0]?.player
      return player ? [player] : []
    }
    default:
      return []
  }
}
