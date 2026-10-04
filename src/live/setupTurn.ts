/**
 * setupTurn — the PURE "can I act in the Setup phase right now, or am I waiting on somebody else?"
 * predicate behind the staging area's *"Waiting for other player…"* veil.
 *
 * ## Why this cannot read a turn cursor, and what it reads instead
 *
 * There is no turn cursor to read. The wire `SetupFrame` carries `step`, `pendingBaseDecision` and
 * `pendingZAxisRoutePlacement` — and the engine's own `Frame.java` says why, in as many words:
 *
 *   *"No `player` field: several steps are nobody's individual turn, and the steps that are a turn
 *   cycle derive whose turn it is from `Flow.turnOrder`/`Flow.firstPlayer` plus who has already
 *   acted, never a stored cursor here."*
 *
 * Re-deriving that client-side — walk `turnOrder` from `firstPlayer`, work out who has already
 * placed — would be re-implementing a `rulesEngine` rule in the browser, which the hookup guide
 * §3.1 forbids outright and which would silently disagree with the server the first time a rule
 * edge (a bounced z-axis route, a declined base) moved the cursor in a way this copy didn't model.
 *
 * So the signal is the one the repo already calls **the turn signal (decision D1)**: a presence
 * check over `liveStore.legal`. `SetupStagingContext.hasLegalZAxisRoute` is the same read, one
 * command narrower, and its doc comment already establishes the precedent and the honesty rule this
 * module inherits.
 *
 * Every one of the four staging steps' legal-command generators opens with the same turn gate, so
 * an empty set is a real signal rather than an accident of enumeration:
 *
 *  | Step                       | Generator's first line (`LegalCommandGenerator.java`)            |
 *  |----------------------------|-----------------------------------------------------------------|
 *  | `PLACE_PLANETS_ROUND_1/2`  | `SetupQuery.currentPlanetPlacer(state) != player  → List.of()`   |
 *  | (its base sub-decision)    | `setupFrame.pendingBaseDecision().player != player → List.of()`  |
 *  | `PLACE_Z_AXIS_ROUTES`      | `SetupQuery.currentZAxisRoutePlacer(state) != player → List.of()`|
 *  | `PLACE_STARTING_FORCES`    | `SetupQuery.currentStartingForcesPlacer(...) != player → …`      |
 *
 * ## What the veil claims, and what it deliberately does NOT
 *
 * It claims **"you cannot act right now"** — nothing else. It is not a claim about *whose* turn it
 * is (unknowable here, and the copy says "other player", never a name), and it is not a claim that
 * the server is mid-turn-cycle. There are rarer ways to reach an empty set on your own turn — the
 * `GAL-BG-120` bounce (*"not enough slots for both ends ⇒ the route returns to the box"*), or a
 * starting-forces roster with no base planet yet — and those are **deliberately indistinguishable
 * from "not your turn"**, exactly as `SetupStagingContext.hasLegalZAxisRoute`'s doc comment already
 * requires: *"No 'could not be placed' message is ever written; that would be a client-side guess
 * about which of the two indistinguishable cases this is."* In every one of those cases the player
 * genuinely cannot act and play genuinely proceeds to somebody else, so *"Waiting for other
 * player…"* is true in all of them — it just isn't more specific than it can honestly be.
 *
 * ## Fail-open, in both unknown directions
 *
 * Two inputs can be *unknown* rather than *empty*, and both answer `false` (**not** waiting):
 *
 *  1. **`legal === null`** — the legal set has never been fetched, or was invalidated by a seat
 *     change (`liveStore.invalidateLegal`). Treating "not fetched yet" as "waiting" would flash the
 *     veil across every step transition, for one frame, on a staging area the player is about to
 *     use. Absence of an answer is not a negative answer.
 *  2. **a step with no row in this table** — the staging area is not mounted for those anyway, so
 *     an unrecognised step degrades toward a usable UI rather than toward a blocking overlay.
 *
 * The polarity is chosen once, here, and it is the safe one: a missed veil costs a moment of
 * confusion; a false veil greys out a staging area the player is supposed to be dragging from.
 *
 * No React, no store, no I/O — see the colocated `setupTurn.test.ts`.
 */
import type { Command, CommandType } from 'sc-console/core'
import type { SetupStep } from '../engine/types'

/**
 * Which command types mean *"I can act"* at each Setup step that has a staging row — a
 * hand-maintained allowlist, on `commandsArea.ts`'s `COMMANDS_AREA_TIERS` precedent, and NOT
 * derived from `COMMAND_SPECS.phase` (which would sweep in every other Setup-phase command
 * regardless of which step actually offers it).
 *
 * The two planet-placement steps list three types, not one: while another player owes the base
 * decision his `PlacePlanet` blocked, MY `PlacePlanet` is refused — I am waiting. But while *I* owe
 * it, `PlaceBase`/`DeclineBasePlacement` are mine to issue and the veil must lift, even though no
 * `PlacePlanet` is legal for me at that instant. Listing only `PlacePlanet` would grey the staging
 * area out at exactly the moment the player has to drop his own base onto it — the single most
 * likely way this feature ships wrong, and `setupTurn.test.ts` pins it by name.
 *
 * `CHOOSE_FACTIONS` and the five zero-agency steps are absent on purpose: `setupStepHasStagingRow`
 * already declines to mount the staging area for them, so a row here would be dead weight that
 * could only ever go stale (`FactionPicker` is its own surface with its own gating).
 */
export const SETUP_STEP_ACTIONABLE_COMMANDS: Readonly<Partial<Record<SetupStep, readonly CommandType[]>>> = {
  PLACE_PLANETS_ROUND_1: ['PlacePlanet', 'PlaceBase', 'DeclineBasePlacement'],
  PLACE_PLANETS_ROUND_2: ['PlacePlanet', 'PlaceBase', 'DeclineBasePlacement'],
  PLACE_Z_AXIS_ROUTES: ['PlaceZAxisRoute'],
  PLACE_STARTING_FORCES: ['PlaceStartingForces'],
}

/**
 * Whether the viewer can currently issue ANY command this Setup step is about.
 *
 * `legal` is `liveStore.legal` verbatim — `null` while unfetched. A plain presence check: this
 * function never inspects a command's fields, never counts, and never asks whether a particular
 * placement would be accepted. It only asks whether the server is offering anything at all.
 */
export function canActInSetupStep(step: SetupStep, legal: readonly Command[] | null): boolean {
  const types = SETUP_STEP_ACTIONABLE_COMMANDS[step]
  // An unrecognised step has no veil (see the header's fail-open rule 2) — reported as "can act"
  // so `setupAwaitingOtherPlayer` below answers `false` without a second special case.
  if (!types) return true
  if (legal === null) return true // unfetched ⇒ unknown ⇒ never a veil (fail-open rule 1)
  return legal.some((c) => types.includes(c['@type']))
}

/**
 * Whether the staging area should show its *"Waiting for other player…"* veil — the exact inverse
 * of {@link canActInSetupStep}, named positively so the component reads as what it renders.
 *
 * Kept as its own one-line export rather than leaving the `!` at the call site: the component, the
 * hook and the tests all state the same condition, and a negation is the easiest thing in this
 * whole feature to get backwards.
 */
export function setupAwaitingOtherPlayer(step: SetupStep, legal: readonly Command[] | null): boolean {
  return !canActInSetupStep(step, legal)
}

/** The veil's copy. UI chrome, not command text, and exported so the component and its tests read
 *  the SAME string — the convention `eventCardPlay.ts`'s `HINT_*`/`LABEL_*` constants set.
 *
 *  Says "other player", never a name: this module cannot know whose turn it is (see the header),
 *  and inventing a name would be the client-side guess the whole module exists to avoid. */
export const WAITING_FOR_OTHER_PLAYER = 'Waiting for other player...'

/**
 * ## The one case where "waiting" is a LIE, and what is said instead
 *
 * The veil above claims *"you cannot act right now"*, and every case in this module's header makes
 * that true. There is one that does not, and it is not a rule edge — it is a whole command with no
 * board surface yet.
 *
 * Under Brood War, two Stage I Leadership cards (the Overmind's *The Overmind*, and the Protoss
 * *Warp Gate*) place an installation token **after** their holder's starting units land:
 * `SetupDecider.decidePlaceStartingForces` emits an `InstallationDecisionPending` alongside the
 * placement, and while that decision stands `SetupQuery.currentStartingForcesPlacer` returns
 * nothing — so `PlaceStartingForces` is offered to NOBODY and every seat's staging area veils. For
 * five of six seats that is honest. For the one seat the decision names it is exactly backwards:
 * the game is waiting for **him**, `PlaceInstallation` is legal for him and nobody else, and the
 * board is telling him to sit still.
 *
 * [sc-boardgame/ui-browser#100 — resolved] That command WAS console-only when this was written; it
 * now has its own staging tile and area tap, and its row below is gone. What follows is kept as the
 * mechanism's rationale. It was deliberately console-only (`commandsArea.ts`'s own Brood War block:
 * it needed a Setup area click, "exactly like PlaceBase", which did not exist yet). The fix is not to
 * pretend the staging area can issue it — {@link canActInSetupStep} rightly still says no, so the
 * tiles stay inert — but to stop mis-stating WHY the veil is up. This is the same move the combat
 * viewport already makes with `commandBridge.ts`'s `CONSOLE_ONLY_BATTLE_COMMANDS`: when the only
 * thing on offer is a command this surface cannot issue, NAME it and point at the console, rather
 * than render a bar that looks like nothing is happening.
 *
 * The table is keyed by step and command type, so a second console-only Setup command gets its own
 * line rather than widening one message into a vague one; the label completes the sentence in
 * {@link setupConsoleOnlyNotice}. When `PlaceInstallation` gets its map gesture, its row moves out
 * of here and the notice stops rendering with no other change.
 */
export const SETUP_CONSOLE_ONLY_COMMANDS: Readonly<
  Partial<Record<SetupStep, Readonly<Record<string, string>>>>
> = {
  // [sc-boardgame/ui-browser#100] `PlaceInstallation`'s row moved out, exactly as planned above: the
  // owed token now has its own staging tile (`hud/installation/InstallationStaging.tsx`, a drag or
  // a tap on a lit area), and `SetupStaging` steps aside for it while the placement is owed — so
  // this veil is never on screen for that seat at all. The table stays, empty, for the next Setup
  // command that ships without a board surface.
}

/**
 * The veil's copy when the reason it is up is a console-only command legal for THIS seat — `null`
 * when it is not, which is every base-game state and every ordinary Brood War one, so the caller
 * falls back to {@link WAITING_FOR_OTHER_PLAYER} unchanged.
 *
 * A presence check over `legal` like everything else here: it reads `@type` only, never a field,
 * and it asks the same question in the same way {@link canActInSetupStep} does. `legal === null`
 * (unfetched) yields `null` — the same fail-open polarity the header sets out, and moot anyway
 * since an unfetched set lifts the veil entirely.
 */
export function setupConsoleOnlyNotice(
  step: SetupStep,
  legal: readonly Command[] | null,
): string | null {
  const table = SETUP_CONSOLE_ONLY_COMMANDS[step]
  if (!table || legal === null) return null
  for (const command of legal) {
    const label = table[command['@type']]
    if (label) return `Your turn: ${label} — use the console panel (the board has no surface for it yet).`
  }
  return null
}
