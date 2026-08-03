/**
 * CombatRetreatPrompt — the Step-9 retreat handoff, from inside the combat viewport
 * (Iteration 10, stage 1, milestone **R.1**; docs `.../iteration10/02-milestones.md` §F.4, whose
 * chosen option this file CORRECTS — see below).
 *
 * ## What was broken
 *
 * Three of the five `BattleOutcome`s owe a retreat (`BattleDecider.retreatingSide:2270-2276`), and
 * the gesture that answers one has shipped since Iteration 6 — but it is a **map** drag
 * (`liveGestures.ts`'s `matchRetreatDrop` entry in the unit-drop matcher list → `submitAndReport`'s
 * `Retreat` branch → `live/hud/RetreatPicker.tsx`). The combat viewport is a full-screen modal over
 * the map. So a battle that reached a retreat outcome **could not be finished from the viewport**:
 * the stall banner correctly pointed at `'map'`, and the player could not get there.
 *
 * ## What this is
 *
 * One line of text and one button, floating over the viewport. The button asks the single question
 * the map drag used to answer spatially — **where to** — and hands the rest straight to the shipped
 * flow. It composes nothing:
 *
 * ```
 *  [Choose where to retreat]  →  liveGestures.submitCombatRetreat()
 *        → commandBridge.matchRetreatDestinations(legal)   one representative per (route, area)
 *        → submitCombatCandidates: 1 ⇒ submitAndReport · >1 ⇒ the shipped `CommandChooser`
 *        → submitAndReport's `Retreat` interception       (unchanged, Iteration 6)
 *        → live/hud/RetreatPicker.tsx                     ⭐ THE SHIPPED PICKER, REUSED
 *        → core's withRetreatUnits → submitRetreatFromPicker → submitDirect
 * ```
 *
 * **H4, taken literally.** The WHICH-UNITS half of a retreat already has a real component, with a
 * real argument in its own header for why it is *"a second SURFACE, not a second implementation"*.
 * That component is what answers this button, unmodified and unimported-from — the handoff happens
 * through `liveGestures`, one layer down, so this file never names it. A checkbox list here beside
 * that one would have been the failed milestone the hazard describes.
 *
 * **The picker is already visible over the viewport, and that is why this works at all.** Checked,
 * not assumed: `RetreatPicker` and `CommandChooser` both render inside `.live-hud-root`, which is
 * `z-index: 60` (`live/hud/LiveHud.css:11`); the viewport's `.hud-combat-modal` is `--z-pop-raised`
 * = 45 (`CombatViewport.css:58`, `index.css:35`). The live HUD has always floated above the modal.
 * Nothing about the layering had to change — the only thing missing was the question.
 *
 * ## ⚠ Why this does NOT step the viewport aside, which is what doc 02 §F.4 chose
 *
 * §F.4 picked option (a) — *"the observer stops opening the viewport until the obligation clears"* —
 * and dismissed the cost with: *"`decideRetreat` calls `concludeBattle` in the same call, so the
 * viewport would have nothing to come back to — stage 2's terminal state is what the player returns
 * to instead."* **That reasoning inverted when the terminal latch shipped.** Both halves re-measured
 * for this milestone:
 *
 *  1. `decideRetreat` (`BattleDecider.java:2353-2431`) ends in
 *     `Decided(concludeBattle(state, frame, events))`. A retreat is not answered mid-battle — it is
 *     the **last act of the battle**, every time.
 *  2. `useCombatLifecycle`'s latch (`live/liveReact.ts`) flips `concluded` only when a frame leaves
 *     the wire **while `combatStore.open` was already `true`**.
 *
 * Put together: a viewport that stepped aside for the retreat would be closed at precisely the
 * instant the frame vanished, so the latch could not fire. The player would answer his retreat on
 * the map and be shown **nothing whatsoever** about how the battle ended — and with the battle
 * marker gone too (`useBattleAreaMarker` reads live presence off `wireView`, so it disappears with
 * the frame), the marker's reopen click would have nothing to reopen. Option (a) does not just cost
 * the terminal state; it strands the player *and* defeats the latch.
 *
 * **So the viewport never moves, and the "how does he get back" question does not arise: he never
 * leaves.** He answers the retreat over the open viewport, the battle concludes in that same
 * response, the latch fires because `open` was `true` throughout, and the concluded banner appears
 * over the final position. The map gesture is untouched and still works for a player who dismissed
 * the viewport by hand — and for *that* player the marker's click is a sufficient way back in,
 * because the frame is still live while the retreat is owed.
 *
 * ## The gate is `isSpectator` and `legal`, never `canAct` and never `pending.side`
 *
 * Two traps, both live here:
 *
 *  - **`canAct` would hide this from the seat that owes the retreat.** It short-circuits on
 *    `actingSide(state) !== side`, and `actingBattleSide` returns `null` at `RESOLVE_RETREATS`
 *    (`state/combatModel.ts`'s step switch has no arm for it). `CombatChoiceOverlay` hit the same
 *    trap one step earlier and reached the same conclusion; this file follows it exactly.
 *  - **`pending.Retreat.side` must not be compared against a derived battle side either.** It does
 *    not have to be: `legalRetreats` (`LegalCommandGenerator.java:1547-1551`) returns `List.of()`
 *    outright to any player who is not the side `frame.pendingRetreat()` names, so the *presence*
 *    of a `Retreat` in this seat's `legal` **is** the server's own answer to "do I owe a retreat".
 *
 * `pending` is therefore read for **one purpose only — the count in the sentence** — and the button
 * renders with or without it. Nothing here decides anything from it.
 */
import { useCombatStore } from '../../state/combatStore'
import { isSpectator } from '../../state/combatModel'
// `hud/** -> live/**` is the allowed import edge (`live/importBoundary.test.ts`). `useIsLiveMode`
// is a reactive subscription; `useLiveLegalSeq` is the re-render trigger for the `getState()`-based
// read below — `CombatChoiceOverlay.tsx`'s own pairing, for the same reason.
import { useIsLiveMode, useLiveLegalSeq } from '../../live/liveReact'
import { combatRetreatDestinations, submitCombatRetreat } from '../../live/liveGestures'
import './CombatRetreatPrompt.css'

/** The obligation in words. `requiredCount` comes from the server (`PendingBattleDecision.Retreat`,
 *  projected by S.1); with no `pending` on the state the sentence simply drops the number rather
 *  than guessing one — the count is a rules quantity and doc 01 §E.1 forbids re-deriving it. */
function retreatSentence(requiredCount: number | null): string {
  if (requiredCount === null) return 'You must retreat units out of the contested area.'
  return `You must retreat ${requiredCount} unit${requiredCount === 1 ? '' : 's'} out of the contested area.`
}

export function CombatRetreatPrompt() {
  const combat = useCombatStore()
  const live = useIsLiveMode()
  // Subscribed, not memoised away: `setLegal` runs on its own refetch, independent of the reseed
  // `combat` reacts to, and it is what changes the answer below.
  useLiveLegalSeq()

  // Mock mode renders nothing at all (a live-only branch, never a replacement for anything mock
  // mode does — mock's viewport is client-local and has no server offers to retreat with). A
  // spectator may watch but never act. Everything else comes from `legal`; see the header.
  const offered = live && !isSpectator(combat) ? combatRetreatDestinations() : []
  if (offered.length === 0) return null

  const pending = combat.pending
  const requiredCount = pending && pending['@kind'] === 'Retreat' ? pending.requiredCount : null

  return (
    <div className="hud-combat__retreat" role="status">
      <p className="hud-combat-retreat__title">{retreatSentence(requiredCount)}</p>
      <button
        type="button"
        className="hud-combat-retreat__btn"
        onClick={() => submitCombatRetreat()}
      >
        Choose where to retreat
      </button>
      <p className="hud-combat-retreat__hint">
        Pick a destination, then choose which units go. Retreating ends the battle.
      </p>
    </div>
  )
}
