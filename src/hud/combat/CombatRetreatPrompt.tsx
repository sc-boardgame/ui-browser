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
 * ## ⚠⚠⚠ CORRECTION (this task) — the button opens the MAP; the chooser step is gone
 *
 * The maintainer's verdict on the flow above: *"'Choose where to retreat' should open the map
 * instead of selectable buttons."* A retreat destination is a PLACE, and a chooser row spelled
 * `"Retreat · route 3 · area 2"` is a label standing in for a place the player is already looking
 * at. **The button now arms a destination pick on the board instead**, and everything from the
 * destination onward is unchanged:
 *
 * ```
 *  [Choose where to retreat]  →  liveGestures.beginRetreatDestinationPick()
 *        → the viewport HIDES — `visibility: hidden` + `pointer-events: none`, and
 *          `combatStore.open` stays TRUE throughout (see below; this is the whole design)
 *        → scene/map/RetreatDestinationMarkers.tsx        every offered area lights up, clickable
 *        → liveGestures.submitRetreatClick(planet, area)   ends the pick; viewport returns
 *        → exactly one candidate for this destination? ⇒ submitted DIRECTLY (see below)
 *        →                            otherwise         ⇒ submitAndReport's `Retreat` interception
 *        → live/hud/RetreatPicker.tsx                     ⭐ STILL THE SHIPPED PICKER, REUSED
 * ```
 *
 * ## ⚠⚠⚠ SECOND CORRECTION (this task) — the click is now the WHOLE answer, when it can be
 *
 * The maintainer, on the flow above: *"clicking that area should be enough — the units should
 * automatically be moved to that area then."* `liveGestures.submitRetreatClick`'s own header
 * carries the full derivation off `LegalCommandGenerator.legalRetreats:1538-1587` and
 * `PendingBattleDecision.Retreat` (`engine/state/PendingBattleDecision.java:116-127`); the short
 * version: a `BTL-BG-290` full mandatory retreat has exactly one legal unit combination per
 * destination, so the click already names every retreating unit and reaches the wire with no
 * second step at all. A `BTL-BG-260` excess-only retreat can have several same-size combinations
 * with no "largest" one to prefer — a real choice, and it still reaches `RetreatPicker`, unchanged.
 * **This component itself needed no code for that split** — arming the pick and showing Cancel is
 * still the whole of its job; the split lives entirely in `liveGestures.ts`, one layer down, which
 * is why the hint text below no longer promises a WHICH-UNITS step that may not happen.
 *
 * **`CombatRetreatPickBar` (below) is the second half of this component**, and it exists because
 * the first half is invisible while the pick runs: it is the "click a highlighted area / Cancel"
 * bar, and `CombatViewport` mounts it OUTSIDE the hidden subtree for exactly that reason. Cancel is
 * a plain `endRetreatDestinationPick()` — no command, no store write, straight back to the viewport.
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
 * > **CORRECTION (this task) — read "step aside" as "CLOSE" everywhere below, and the section still
 * > holds exactly as written.** What follows is the argument that a viewport which is CLOSED when
 * > the frame vanishes defeats the terminal latch. That argument is untouched and is why the
 * > destination pick below **hides** the viewport rather than closing it: `combatStore.open` stays
 * > `true` for the whole pick, nothing in this file or in `liveGestures`' pick section ever writes
 * > it, and the only thing that changes is whether the modal PAINTS and INTERCEPTS. The battle
 * > therefore still concludes while `open` is `true`, the latch still fires, and the viewport
 * > reappears over the final position. Doc 02 §F.4's option (a) and R.1's option (b) are BOTH
 * > superseded — see the CORRECTION block in that doc.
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
 *  - **`canAct` was broken at this step — but the fix has restored it.** Before: `actingBattleSide`
 *    returned `null`, so `canAct` refused both seats. Now: it returns the side named by `pending`
 *    at `RESOLVE_RETREATS` (`state/combatModel.ts` has the arm), so `canAct` correctly permits
 *    the retreating side. This component still gates on `isSpectator` by design (see below).
 *  - **`pending.Retreat.side` must not be compared against a derived battle side either.** It does
 *    not have to be: `legalRetreats` (`LegalCommandGenerator.java:1547-1551`) returns `List.of()`
 *    outright to any player who is not the side `frame.pendingRetreat()` names, so the *presence*
 *    of a `Retreat` in this seat's `legal` **is** the server's own answer to "do I owe a retreat".
 *
 * `pending` is therefore read for **one purpose only — the count in the sentence** — and the button
 * renders with or without it. Nothing here decides anything from it.
 */
import { useEffect, useSyncExternalStore } from 'react'
import { useCombatStore } from '../../state/combatStore'
import { isSpectator } from '../../state/combatModel'
// `hud/** -> live/**` is the allowed import edge (`live/importBoundary.test.ts`). `useIsLiveMode`
// is a reactive subscription; `useLiveLegalSeq` is the re-render trigger for the `getState()`-based
// read below — `CombatChoiceOverlay.tsx`'s own pairing, for the same reason.
import { useIsLiveMode, useLiveLegalSeq } from '../../live/liveReact'
import {
  beginRetreatDestinationPick,
  combatRetreatDestinations,
  endRetreatDestinationPick,
  retreatDestinationPickActive,
  subscribeRetreatDestinationPick,
} from '../../live/liveGestures'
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
        onClick={() => beginRetreatDestinationPick()}
      >
        Choose where to retreat
      </button>
      <p className="hud-combat-retreat__hint">
        The board opens so you can click where to retreat. Retreating ends the battle.
      </p>
    </div>
  )
}

/**
 * The bar that stands in for this component while the board is open (see the CORRECTION in this
 * file's header). Two jobs, and no third: say what the player is being asked to do, and let him
 * back out.
 *
 * **Mounted OUTSIDE `.hud-combat`**, by `CombatViewport`, and that placement is the whole point —
 * the destination pick hides `.hud-combat` (`visibility: hidden`, which also makes every descendant
 * un-hit-testable regardless of its own `pointer-events`), so a Cancel rendered inside it would be
 * neither visible nor clickable. It is mounted UNCONDITIONALLY and gates itself to `null`, this
 * repo's standing shape (`CombatViewport`/`BuildOverlay`/`FactionPicker` headers, doc 08 §8's
 * *"a component gated on a condition that was never true never appears at all"*).
 *
 * **Escape cancels the pick, and does not close the viewport.** `CombatViewport` passes
 * `dismissOnEscape={false}` to `Modal` while a pick is running precisely so this handler owns the
 * key: closing the combat window on Escape mid-pick would leave `combatStore.open` false while the
 * battle concluded, which is the one outcome this whole design exists to prevent.
 */
export function CombatRetreatPickBar() {
  const picking = useSyncExternalStore(
    subscribeRetreatDestinationPick,
    retreatDestinationPickActive,
    retreatDestinationPickActive,
  )
  // Subscribed for the same reason the prompt above is: the snapshot's second half is `legal`, and
  // `setLegal` runs on its own refetch.
  useLiveLegalSeq()

  useEffect(() => {
    if (!picking) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') endRetreatDestinationPick()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [picking])

  if (!picking) return null

  return (
    <div className="hud-combat__retreat-pick" role="status">
      <p className="hud-combat-retreat__title">Click a highlighted area to retreat into it.</p>
      <p className="hud-combat-retreat__hint">
        The combat window is waiting behind the board — it comes back either way.
      </p>
      <button
        type="button"
        className="hud-combat-retreat__btn hud-combat-retreat-pick__cancel"
        onClick={() => endRetreatDestinationPick()}
      >
        Cancel
      </button>
    </div>
  )
}
