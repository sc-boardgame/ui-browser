/**
 * combatRetreatOwed — *"does this seat owe a retreat right now?"*
 *
 * The one predicate both `CombatRetreatNotice` (what the player is told) and `CombatViewport`
 * (whether the viewport steps aside so the map is reachable) are driven by, so the two can never
 * disagree about who is being asked.
 */
import { combatRetreatDestinations } from '../../live/liveGestures'

export function combatRetreatOwed(live: boolean, spectator: boolean): boolean {
  // Mock mode is never a retreat: mock's viewport is client-local and has no server offers at all.
  // A spectator may watch but never act, and must never have the viewport hidden out from under them
  // for an obligation that is not theirs.
  if (!live || spectator) return false
  return combatRetreatDestinations().length > 0
}
