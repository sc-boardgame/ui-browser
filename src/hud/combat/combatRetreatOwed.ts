/**
 * combatRetreatOwed — *"does this seat owe a retreat right now?"*
 *
 * The one predicate both `CombatRetreatNotice` (what the player is told) and `CombatViewport`
 * (whether the viewport steps aside so the map is reachable) are driven by, so the two can never
 * disagree about who is being asked. It lives in its own module rather than as a second export from
 * the component for two reasons: `react-refresh/only-export-components` (a component file that also
 * exports a plain function breaks fast refresh), and because the viewport wants ONLY this — it has
 * no business importing the notice's rendering to reach its gate.
 *
 * ## The gate is `legal`, never `canAct` and never `pending.side`
 *
 * `legalRetreats` (`LegalCommandGenerator.java:1547-1551`) returns `List.of()` outright to any player
 * who is not the side `frame.pendingRetreat()` names, so the mere PRESENCE of a `Retreat` in this
 * seat's `legal` **is** the server's own answer. No seat comparison is needed here, and adding a
 * "defensive" one would hide the obligation from the very seat the server is asking.
 *
 * `combatRetreatDestinations()` is what reports that presence. Since the in-combat destination pick
 * was removed (*"Retreating should only be happening via the map (drag and drop)"*) it is no longer
 * used to OFFER anything — this yes/no is its only remaining job, which is why it kept its place in
 * `liveGestures.ts` while the pick sections around it were deleted.
 *
 * ⚠ **Not a hook**, deliberately: it reads `useLiveStore.getState()` through
 * `combatRetreatDestinations()`. Every caller must therefore also call `useLiveLegalSeq()` for the
 * re-render trigger, exactly as every other `legal`-derived affordance in this layer does.
 *
 * ⚠ **Not a latch either**, and that is what makes the viewport's hide self-correcting: it is a pure
 * read of the current `legal`, so it falls to `false` on its own the moment the offer goes. The armed
 * pick flag it replaced needed a reconciling disarm effect precisely because it could outlive its
 * offer and open the next battle's viewport pre-hidden.
 */
import { combatRetreatDestinations } from '../../live/liveGestures'

export function combatRetreatOwed(live: boolean, spectator: boolean): boolean {
  // Mock mode is never a retreat: mock's viewport is client-local and has no server offers at all.
  // A spectator may watch but never act, and must never have the viewport hidden out from under them
  // for an obligation that is not theirs.
  if (!live || spectator) return false
  return combatRetreatDestinations().length > 0
}
