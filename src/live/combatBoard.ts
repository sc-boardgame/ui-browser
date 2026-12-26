import type { CardId } from 'sc-console/core'
import { matchPlaceCombatCard, matchUnpairSkirmish } from './commandBridge'
import { liveModeActive } from './liveGestures'
import { useLiveStore } from './liveStore'

/** Whether the server would take this card on this skirmish, in this slot. */
export function combatAcceptsCard(
  skirmishIndex: number,
  card: CardId,
  slot: 'standard' | 'reinforcement',
): boolean {
  const { legal } = useLiveStore.getState()
  if (!liveModeActive() || !legal) return false
  return (
    matchPlaceCombatCard(legal, {
      skirmishIndex,
      card,
      slot: slot === 'standard' ? 'STANDARD' : 'REINFORCEMENT',
    }).candidates.length > 0
  )
}

/** Whether the server would split this pair up again. */
export function combatAcceptsUnpair(skirmishIndex: number): boolean {
  const { legal } = useLiveStore.getState()
  if (!liveModeActive() || !legal) return false
  return matchUnpairSkirmish(legal, { skirmishIndex }).candidates.length > 0
}
