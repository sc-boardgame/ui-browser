/**
 * CombatRetreatNotice — what the combat viewport says while a Step-9 retreat is owed. It says
 * **only that**: there is no destination to choose here, and no button that answers anything.
 *
 * ## What this replaces, and why
 *
 * This file is `CombatRetreatPrompt.tsx` rewritten, and the thing it drops is the whole point of the
 * change. The maintainer: *"When retreating units there still is the option IN the combat ui to
 * select where to retreat to — remove that! Retreating should only be happening via the map (drag
 * and drop)."*
 *
 * Two shipped answers stood here and are both gone:
 *  - **R.1's chooser** — a `[Choose where to retreat]` button that collapsed `legal` into one row per
 *    destination and let the player pick from a list.
 *  - **R.2's map pick** — the same button, rewired to arm `beginRetreatDestinationPick()` and light
 *    up clickable areas on the board (`scene/map/RetreatDestinationMarkers.tsx`, deleted with it).
 *
 * R.2 was already the maintainer's correction of R.1 (*"should open the map instead of selectable
 * buttons"*), and its own header described the goal as putting the destination question back on the
 * board *"WITHOUT reintroducing the drag"*. The drag is exactly what is wanted, so the reason that
 * section existed is the reason it went. What survives is the gesture that has shipped since
 * Iteration 6 and was never part of either: **drag a unit onto an area of the map**
 * (`liveGestures`' `matchRetreatDrop` entry in the unit-drop matcher list → `submitAndReport`'s
 * `Retreat` interception → the shipped `live/hud/RetreatPicker.tsx` for the WHICH-UNITS half).
 *
 * ## ⚠⚠ Why a notice has to exist at all, rather than nothing
 *
 * Deleting the prompt outright would have re-opened the defect R.1 was built to close, which is worth
 * stating plainly because it is not obvious: **the combat viewport is a full-screen modal over the
 * map.** With no affordance and no other change, a player owed a retreat would be looking at a battle
 * screen that cannot answer it, over a map they cannot reach, with the stall banner correctly
 * pointing at `'map'`.
 *
 * `CombatViewport` therefore gets out of the way by itself while a retreat is owed — the same
 * `hud-combat-modal--picking` hide R.2 already built, now driven by the obligation instead of by a
 * button press (see that file's header for why it HIDES and never CLOSES: answering a retreat
 * concludes the battle in the same call, and `useCombatLifecycle`'s terminal latch only fires if
 * `combatStore.open` was still `true` at that instant). This component is the one thing that stays
 * visible while that happens, so the board the player is suddenly looking at comes with a sentence
 * explaining why.
 *
 * **It is mounted OUTSIDE `.hud-combat`**, as a sibling, for the same reason `CombatRetreatPickBar`
 * was: the hide is `visibility: hidden` on `.hud-combat`, which makes every descendant invisible AND
 * un-hit-testable regardless of its own `pointer-events`.
 *
 * ## What it deliberately does NOT have
 *
 * No button, no destination list, no Cancel, no `role="button"`, nothing focusable. `role="status"`
 * only. A retreat is **mandatory** — `decideRetreat` is the last act of the battle, always
 * (`BattleDecider.java:2353-2431`) — so there is nothing to cancel and nothing to opt out of; an
 * affordance here could only ever be a second way to answer, which is the thing being removed.
 *
 * ## The gate is `isSpectator` and `legal`, never `canAct` and never `pending.side`
 *
 * Unchanged from the file this replaces, and still the subtle part:
 *
 *  - **`pending.Retreat.side` must not be compared against a derived battle side.** It does not have
 *    to be: `legalRetreats` (`LegalCommandGenerator.java:1547-1551`) returns `List.of()` outright to
 *    any player who is not the side `frame.pendingRetreat()` names, so the *presence* of a `Retreat`
 *    in this seat's `legal` **is** the server's own answer to "do I owe a retreat". That is what
 *    `combatRetreatDestinations()` reports, and it is now used only as that yes/no — never to offer a
 *    destination, which is why it kept its place in `liveGestures.ts` when the pick sections around
 *    it were deleted.
 *  - **`pending` is read for one purpose only — the count in the sentence** — and the notice renders
 *    with or without it. Nothing here decides anything from it.
 */
import { useCombatStore } from '../../state/combatStore'
import { isSpectator } from '../../state/combatModel'
// `hud/** -> live/**` is the allowed import edge (`live/importBoundary.test.ts`). `useIsLiveMode`
// is a reactive subscription; `useLiveLegalSeq` is the re-render trigger for the `getState()`-based
// read below — `CombatChoiceOverlay.tsx`'s own pairing, for the same reason.
import { useIsLiveMode, useLiveLegalSeq } from '../../live/liveReact'
import { combatRetreatOwed } from './combatRetreatOwed'
import './CombatRetreatNotice.css'

/** The obligation in words. `requiredCount` comes from the server (`PendingBattleDecision.Retreat`,
 *  projected by S.1); with no `pending` on the state the sentence simply drops the number rather
 *  than guessing one — the count is a rules quantity and doc 01 §E.1 forbids re-deriving it. */
function retreatSentence(requiredCount: number | null): string {
  if (requiredCount === null) return 'You must retreat units out of the contested area.'
  return `You must retreat ${requiredCount} unit${requiredCount === 1 ? '' : 's'} out of the contested area.`
}

export function CombatRetreatNotice() {
  const combat = useCombatStore()
  const live = useIsLiveMode()
  // Subscribed, not memoised away: `setLegal` runs on its own refetch, independent of the reseed
  // `combat` reacts to, and it is what changes the answer below.
  useLiveLegalSeq()

  if (!combatRetreatOwed(live, isSpectator(combat))) return null

  const pending = combat.pending
  const requiredCount = pending && pending['@kind'] === 'Retreat' ? pending.requiredCount : null

  return (
    <div className="hud-combat__retreat-notice" role="status">
      <p className="hud-combat-retreat-notice__title">{retreatSentence(requiredCount)}</p>
      <p className="hud-combat-retreat-notice__hint">
        Drag your units on the board into the area you want them to retreat to. The combat window is
        waiting behind it and comes back when the battle ends.
      </p>
    </div>
  )
}
