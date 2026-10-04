/**
 * CombatCommands — the combat button area (doc 09 §2.3, doc 10 §2.9, item 9). Mounted once by
 * `CombatChrome` (**W2.0**, a composition point — see that file's header).
 *
 * Milestone **J.1**. Owns this file and `CombatCommands.css` beside it.
 *
 * ## H4 — why this is a sibling, not a reuse, of `src/live/hud/CommandsArea.tsx`
 *
 * Doc 10 §2.9 names `CommandsArea` as *the* button-area component in the repo (a case-insensitive
 * grep for `ActionBar|ButtonArea|ConfirmBar|PhaseBar|CommandBar` across `src/` returns zero other
 * matches) and gives four reasons it cannot be reused here. Re-verified directly by this milestone,
 * not taken on faith:
 *
 *  1. **It renders nothing outside live mode.** `src/live/hud/LiveHud.tsx:33` —
 *     `if (!live) return null` — gates the whole overlay, `CommandsArea` included, on
 *     `useIsLiveMode()`. The combat prototype is client-local with no seat (README D6): mounting
 *     `CommandsArea` here would render an empty div, forever.
 *  2. **The import boundary forbids the edge.** `CommandsArea.tsx` imports `labelCommand`,
 *     `recoverableCardChoices`, `withCards` directly from `sc-console/core`; the phase-wide rule in
 *     `src/live/importBoundary.test.ts` (*"scene/** and hud/** never import sc-console/core
 *     directly"*) forbids `hud/**` from taking on that import, even transitively through a shared
 *     component.
 *  3. **Every battle command is explicitly excluded from it.** `src/live/commandsArea.ts`'s
 *     `EXCLUDED_COMMAND_TYPES` lists all 25 `BattleFrame` command types with the reason
 *     `'BattleFrame — combat UI planned separately'` (`PairSkirmish`, `ConfirmArrangement`,
 *     `AssignSupport`, …, verified by reading that file directly), and that allowlist has its own
 *     drift-alarm test. Making it serve combat means editing an allowlist that isn't this
 *     milestone's file to own.
 *  4. **Its positioning is wrong for this layout.** `CommandsArea.css` is `position: fixed; bottom:
 *     var(--hud-safe-bottom); z-index: 60` — anchored to the page's own bottom-safe inset, not to
 *     `.hud-combat__chrome`'s band stack, and it sits above `--z-pop-raised` (the combat modal's own
 *     layer), the wrong side of the stack for a panel that must float *inside* the combat viewport.
 *
 * **Decision: a sibling, visually modelled on `.live-commands`'s skin, per doc 10 §2.9.** Not an
 * extraction — a shared presentational component could live in neither `hud/common/**` nor
 * `live/**` without inventing a third location for one small panel. `CombatCommands.css` duplicates
 * `.live-commands`'s panel/row/hover conventions (background, border, radius, hover tint) so the two
 * read as the same UI element, never a `sc-console`-facing stylesheet.
 *
 * ## Content (doc 10 J.1)
 *
 * - A **status line**: the acting player's battle side + resolved name, and what he is being asked
 *   to do — *"Attacker (Tassadar): pair front-line units"*. The hot seat's legibility requirement
 *   (doc 09 §2.3) — derived from `actingBattleSide`/`actingSide` (F.1), **never** from
 *   `state.awaiting`, which is stale during `ESTABLISH_SKIRMISHES` and `RESOLVE_SKIRMISHES`
 *   (doc 09 §1.2). This file does not read `state.awaiting` at all, on purpose.
 * - One **Confirm** button for turns 1–5, labelled per phase, calling `confirmPhase()` (F.2)
 *   unconditionally on click — **not** during turn 6 (`RESOLVE_SKIRMISHES`), which instead shows a
 *   resolved-row count; there is no Confirm command there (doc 09 §3.4).
 * - Confirm is **disabled with a visible reason** when the phase's completeness predicate (F.1:
 *   `arrangementComplete`/`supportAssignmentComplete`/`cardPlacementComplete`) is false. This is the
 *   D4 line, precisely: the predicate only decides whether the UI *offers* the gesture (`disabled`
 *   on the `<button>`); `confirmPhase()` itself is called with no completeness check at all, and the
 *   store still permits confirming an incomplete phase when called directly (F.2's own doc comment).
 *   A disabled native `<button>` never dispatches `click` — the gate lives here, in the affordance,
 *   never in the store.
 * - **Interaction-gating pass**: a spectator (`isSpectator(state)`, `state/combatModel.ts` — neither
 *   attacker nor defender) gets NO Confirm button at all during turns 1-5, not a disabled one — this
 *   file is the one interaction surface that does not already route through `canAct`
 *   (`CombatSkirmishClickTargets.tsx` does; `canDragUnit` does, for the staging/unit-slot surfaces),
 *   so it is the one place that needed its own `isSpectator` call. The status line and the turn-6
 *   resolved-row count are UNCHANGED for a spectator — both are read-only information, not an
 *   affordance, same reasoning that keeps the opponent's staging panel undimmed.
 *
 * ## CORRECTION + widening (Iteration 10, milestone S.3) — live mode, step 2, and the stall banner
 *
 * Three things changed here, and one thing deliberately did not.
 *
 * **1. This file now imports `src/live/**`.** The H4 header above argued at length that
 * `CommandsArea` could not be *reused* here, and that argument is unchanged — this is still a
 * sibling, not an extraction, and it still never names `sc-console/core`. But the file's own test
 * used to assert *"imports nothing under `src/live/**`"*, which was always stronger than the real
 * rule: `importBoundary.test.ts`'s own trailing note states the `hud → live` arrow is
 * **INTENTIONALLY allowed** (*"it is how the map reaches the bridge without touching
 * `sc-console/core`"*), and every other interaction surface in this directory already takes it
 * (`CombatDragContext.tsx`, `CombatViewport.tsx`). The assertion has been narrowed to the rule that
 * actually exists. See `CombatCommands.test.tsx`'s own CORRECTION block.
 *
 * **2. Step 2 has an affordance, and without it live combat cannot begin at all.** Measured against
 * `rulesEngine` HEAD, file:line, in `live/commandBridge.ts`'s S.2/S.4 section header:
 * `battleInitEvents` (`BattleDecider.java:99-112`) opens every battle at
 * `START_OF_BATTLE_ABILITIES` awaiting the ATTACKER and stops; `closeStartOfBattleTurn` (`:394-405`)
 * hands `awaiting` to the DEFENDER on the attacker's act and only then draws cards;
 * `autoTransition` (`:506-517`) has arms for steps 7/8/9 only; and
 * `drawCombatCardsForBattle`'s Javadoc-claimed auto-skip call site **does not exist**. So **both
 * sides must explicitly pass, in that order, in every single battle** — and `actingBattleSide`
 * returns `null` at that step (`combatModel.ts:294`, `default:`), so the old `if (battleSide ===
 * null) return null` made *the very first thing a player ever saw of live combat a modal with no
 * way out of it.* The bar now renders a **Pass** button for whichever seat `legal` offers
 * `PassStartOfBattleAbilities` to, and a *"waiting for the Attacker"* line for the other — the
 * awaited side read from `CombatState.awaiting`, which is SERVER state and is fresh at this step
 * (both emissions that set it, `BattleDecider.java:110` and `:398`, are on step 2's own path),
 * unlike the two steps `combatModel.ts`'s own header warns about.
 *
 * **3. The stall banner is keyed on `legal`, never on `pending`.** Three of the five ways a battle
 * stalls have `frame.pending === null` — the step-8 splash wait, `pendingAdaptiveDraw`, and steps
 * 2/3 — so a banner keyed on a pending flag would read *"nothing pending"* throughout a step-8
 * stall, which is the exact blank-bar defect this milestone exists to remove. It instead renders
 * `liveGestures.combatStalledOn()`: the set difference between what the server offered and what
 * this viewport has a gesture for (`commandBridge.ts`'s `undrivenBattleCommands`, with its own
 * compile-time and runtime drift alarms). **Nothing here re-derives legality, an actor, or a
 * quantity.**
 *
 * **And the one thing that did not change: the D4 line.** `disabled` on the Confirm button is still
 * computed from the three completeness predicates (`confirmGate` below), and the store still
 * permits `confirmPhase()` when called directly on the same incomplete phase — the gate is a UI
 * affordance and never a rulebook. What the click *does* is now mode-dependent (`handleConfirm`
 * below): live submits the server's own `Confirm*` verbatim through `submitCombatConfirm`, mock
 * keeps the local `confirmPhase()` path byte-identically. A spectator still gets **no button at
 * all**, not a disabled one, in both modes.
 *
 * **Mock mode is byte-identical.** `useIsLiveMode()` is false there, the early `return null` for a
 * step outside the four this viewport builds is unchanged, and no live call can fire (every
 * `liveGestures` entry point is itself gated on `liveModeActive()`).
 *
 * > **CORRECTION (hot-seat defect pass).** The paragraph above is no longer literally true AT STEP
 * > 2. `actingBattleSide` used to return `null` there unconditionally — the citation two paragraphs
 * > up (`combatModel.ts:294, default:`) was that old arm — and now returns `s.awaiting`, fresh in
 * > every mode, mock included (`combatModel.ts`'s own nine-step table). The early `if (!live &&
 * > acting === null) return null` guard is unchanged, but it simply no longer fires at step 2 in
 * > either mode: mock now renders the same status line a live viewer sees (*"Defender (Arcturus):
 * > use or pass start-of-battle abilities"*), with no Pass button (`canPass` is `live &&`-gated) and
 * > no waiting line (also live-only) — see `CombatCommands.test.tsx`'s own CORRECTION at that test.
 * > Every step outside step 2 is unaffected; the dead `acting ?? (... ? state.awaiting : null)`
 * > fallback this correction made possible to remove (it could never fire — `acting` already **is**
 * > `state.awaiting` at step 2) is gone from `handleConfirm`'s neighbourhood below.
 *
 * **Positioning — H7.** Absolutely positioned inside `.hud-combat__chrome`, horizontally centred and
 * pinned low, just above the viewport's own bottom edge (moved to the bottom-right corner by the
 * combat-hand unification task, then back to centred by this task's CORRECTION — `CombatCommands.css`'s
 * own CORRECTION block has the maintainer's verbatim ask and the misparse it fixes), taking
 * **no flow space**. It is not a sixth flex band — adding one would shrink band 3 and
 * invalidate the camera fit `combatSceneLayout.ts` was numerically re-solved against. Rendered as a
 * sibling of the five band containers (`CombatChrome.tsx`, frozen, not edited by this milestone), so
 * mounting/unmounting it can never affect any band's DOM or flex rules.
 *
 * ## Reactivity note
 *
 * Subscribes to the store with the identity selector (`(s) => s`) rather than several field
 * selectors. That is deliberately allocation-free (it returns `s` verbatim, the H3 discipline this
 * store's own header states), and it is what makes the bar re-render on every real state change —
 * completeness can flip from a `pairSkirmish`/`placeCombatCard` call that changes `skirmishes`'s
 * contents without changing its `.length`, so selecting only `.length` would miss it.
 *
 * ## ⚠⚠ CORRECTION (this task) — the terminal latch reaches this bar too, and the "0 of 1" line was
 * a symptom, not the disease
 *
 * A maintainer report: resolving the LAST skirmish makes `CombatViewport`'s banner say *"Battle
 * concluded"*, while this bar — one screen element down — kept showing *"0 of 1 skirmishes
 * resolved"* with no way to leave. Verified against the engine rather than assumed: this bar's
 * `state` comes from the SAME `combatStore` `CombatViewport` reads, and `useCombatLifecycle`'s own
 * terminal-latch CORRECTION (`live/liveReact.ts`) cites `Decider.runAutoTransitions`
 * (`Decider.java:116-130`) folding `RESOLVE_SKIRMISHES → RESOLVE_SPLASH_DAMAGE → RESOLVE_RETREATS →
 * concludeBattle` to a fixed point inside ONE command response, with no intermediate view emitted.
 * The reseed this hook sees for the player's own final-resolve click already carries no
 * `BattleFrame` at all — so the store LATCHES on the pre-cascade frame (still `RESOLVE_SKIRMISHES`,
 * still `resolvedRows: []`) and is never touched again. **The count was not stale by one tick; it
 * was frozen at the moment before the click's own resolution, permanently, for that battle.** No
 * read of `state` in this file could ever make it say anything truer than that — the count cannot be
 * salvaged, only replaced.
 *
 * **The fix: a `concluded` prop**, `true` once `useCombatLifecycle`'s latch has fired for the battle
 * this bar is showing (see that hook's own CORRECTION for the full mechanism). When it is `true`,
 * this component shows exactly one thing — a **"Leave combat area"** button that calls
 * `combatStore.close()`, the same close path `CombatViewport`'s `×`/Escape already use — and nothing
 * else from `state`: not the status line, not the resolve count, not Confirm/Pass/the stall banner.
 * Every one of those reads `state.step`/`state.awaiting`/`state.resolvedRows`/`legal`, and every one
 * of those is frozen mid-cascade for a concluded battle, per the paragraph above — showing any of
 * them would not be "slightly outdated UI copy", it would be asserting an already-false thing (a
 * task that is NOT still awaiting the Attacker, being described as awaiting the Attacker). The only
 * fact this component can vouch for once `concluded` is `true` is `concluded` itself.
 *
 * **The button is offered to a spectator too** — deliberately un-gated by `isSpectator`. Every other
 * gate in this file exists because the gated action is a battle command (`confirmPhase`, a
 * `Pass`/`Confirm*` submit) that only a participant may issue. Closing the viewport is not a battle
 * command; it never calls into `combatStore`'s battle fields, `liveGestures`, or the wire at all — a
 * spectator watching a concluded battle has exactly the same "there is nothing left to do here"
 * reason to leave that a participant does, so withholding the button from him would just be a second,
 * needless click through `×`/Escape for no protective reason.
 *
 * **Getting `concluded` here — the routing decision.** `useCombatLifecycle()` is a hook with a real
 * effect (it drives `combatStore`'s reseed via `openCombat`/`noteCombatReseed`), and its own header
 * in `live/liveReact.ts` states `CombatViewport` is its ONE call site by design (*"grep
 * useCombatLifecycle — nothing else calls it"*). Calling it a second time from this file would not
 * merely read `concluded`, it would run a SECOND copy of that effect — a second `openCombat` per
 * frame, a second `noteCombatReseed` bump, a second independent `useState` — which is a second
 * source of truth for "is this battle over" in every sense that matters (two effects, two
 * subscriptions, two places the answer is computed) even though the two booleans could never
 * actually disagree given identical inputs. So `concluded` is **prop-drilled**: `CombatViewport`
 * (the hook's one call site) passes its own `concluded` into `CombatChrome` (`CombatChromeProps`,
 * already a composition point that takes `panLimit` the same way) which passes it straight through
 * to this component. One boolean, one hook call, one source of truth — the cost is one prop at each
 * of two hops. `concluded` defaults to `false` here so every existing render/test that does not pass
 * it is unaffected (mock mode never sets it `true` — nothing in the debug menu ever leaves the wire
 * — so the default is also mock mode's own answer, not merely a placeholder for it).
 *
 * ## ⚠⚠ CORRECTION (this task) — "an undriven command exists" is not "the player is stalled"
 *
 * A maintainer report: the defender placing combat cards — an ordinary, fully-driveable drag onto a
 * skirmish row — saw the alarming *"This decision cannot be made in the combat view"* banner anyway.
 * Verified against the engine rather than assumed: at `PLACE_COMBAT_CARDS`,
 * `LegalCommandGenerator.legalPlaceCombatCardFromDeck`/`legalUseAdaptiveStrategy` offer
 * `PlaceCombatCardFromDeck`/`UseAdaptiveStrategy` — both classified `console`-only in
 * `commandBridge.ts`'s `CONSOLE_ONLY_BATTLE_COMMANDS` — **unconditionally alongside**
 * `PlaceStandardCard`/`PlaceReinforcementCard`, whenever a skirmish still needs a card. Both are
 * genuinely optional alternatives to the hand-card drag (a blind deck draw; an Adaptive-Strategy
 * peek), never the only way forward. `combatStalledOn()` (`undrivenBattleCommands` under it) was
 * always correct at its OWN job — *"list what `legal` offers that this viewport has no gesture
 * for"* — but this file treated ANY non-empty result as "the player is stalled", which is a
 * different, stronger claim that a set difference alone cannot support: a non-empty list is equally
 * produced by "nothing driveable exists" and by "something driveable exists, and the server also
 * offers an optional extra".
 *
 * **The fix distinguishes the two** via {@link combatHasDrivableAction} (`liveGestures.ts`, added by
 * this task, additive next to `combatStalledOn` and reading the same
 * `VIEWPORT_DRIVEN_BATTLE_COMMANDS` allowlist `undrivenBattleCommands`'s own arm 1 already
 * consults): a presence check over `legal` for a command type this viewport can already issue.
 *
 * **What renders when it is true (a driveable action exists) is NOT simply "nothing" — it is arm-
 * aware.** `combatStalledOn()`'s rows come from two different arms of `undrivenBattleCommands`, and
 * they earn different trust:
 *  - Arm 2 rows (`CONSOLE_ONLY_BATTLE_COMMANDS` — `PlaceCombatCardFromDeck`, `UseAdaptiveStrategy`,
 *    `WithdrawCloakedUnit`, …) are HAND-VERIFIED optional: every one of them was read against
 *    `LegalCommandGenerator` while classifying it, and none is ever the only way forward when a
 *    driveable command is also legal (this file's own "one skirmish resolves at a time" invariant,
 *    below, is why the three GENUINE stalls never overlap with a driveable action at all). These are
 *    suppressed outright when {@link combatHasDrivableAction} is `true` — deliberately not softened
 *    into a quieter note. A second, permanently-present line saying "you could ALSO open the console
 *    for X" is exactly the kind of notice a player trains himself to stop reading, and the option was
 *    never mandatory, so silence costs nothing. This is the same "prefer quiet" call this bar already
 *    makes for a spectator's Confirm button — an affordance that isn't needed is withheld outright,
 *    not shown in a softer form.
 *  - Arm 4 rows (an UNKNOWN type — nothing in this repo has classified it one way or the other) carry
 *    no such verification, and are never suppressed, regardless of `combatHasDrivableAction()`. An
 *    unrecognised command is exactly the "ResolveDrawnEventCard, unclassified since an upstream
 *    change" gap a concurrent milestone was closing while this fix was written — hiding that row
 *    whenever the player also happened to have something else legal would quietly defeat the one
 *    purpose arm 4 exists for (surfacing a real classification gap) in the one case, ordinary play,
 *    where it would most often apply. Silence is only ever earned by a row this repo has actually
 *    looked at.
 *
 * **Nothing about the three genuine stalls changes.** Cloak withdrawal, a splash casualty naming a
 * staged unit, and `ChooseAdaptiveStrategyCard` each fire while a battle-scoped sub-decision is
 * pending resolution (`frame.resolvingSkirmish`/`frame.pendingAdaptiveDraw`) — a state that, by
 * construction, has no OTHER battle command concurrently legal for this seat (this file's own
 * long-standing "one skirmish resolves at a time" invariant). `combatHasDrivableAction()` is `false`
 * throughout every one of them, so the banner is exactly as loud for these as it always was — this
 * correction narrows when the banner appears, it does not remove any case it used to correctly cover.
 */
import type { PlayerSummary } from '../../engine/types'
import { useCombatStore } from '../../state/combatStore'
import type { CombatState } from './combatTypes'
import { useGameStore } from '../../state/gameStore'
import {
  actingBattleSide,
  actingSide,
  arrangementComplete,
  cardPlacementComplete,
  isSpectator,
  supportAssignmentComplete,
  viewerBattleSide,
} from '../../state/combatModel'
import type { CombatBattleSide, CombatBattleStep } from './combatTypes'
// [Iteration 10, S.3] The `hud → live` arrow, which `importBoundary.test.ts`'s own trailing note
// records as INTENTIONALLY allowed — see this file's header CORRECTION. `sc-console/core` is still
// never named here, directly or transitively at the type level.
import { useIsLiveMode, useLiveLegalSeq } from '../../live/liveReact'
import {
  combatBattlePassCandidate,
  combatHasDrivableAction,
  combatStalledOn,
  combatStartOfBattleAbilities,
  submitCombatBattlePass,
  submitCombatConfirm,
  submitCombatStartOfBattleAbility,
} from '../../live/liveGestures'
import type { UndrivenBattleCommand } from '../../live/commandBridge'
// [this task] `CONSOLE_ONLY_BATTLE_COMMANDS` — read-only, to tell an arm-2 (hand-verified optional
// extra) stall row apart from an arm-4 (unknown type) one; see this file's header CORRECTION. Not
// an edit to `commandBridge.ts` — that file is under active edit elsewhere and is off-limits this
// task; this only consumes an export it already has.
import { CONSOLE_ONLY_BATTLE_COMMANDS } from '../../live/commandBridge'
// [start-of-battle abilities task] Step 2's Confirm/Cancel pair. The TILES live one component over
// (`CombatStartOfBattleAbilities.tsx`, mounted by `CombatChrome`); this bar owns only the two
// buttons that act on whichever tile is selected, which is the maintainer's own division: *"The
// button area should only be used for Cancel / Confirm (if there are cards to choose / a card is
// selected)."* Both files read the SAME selection out of the same small store, so they can never
// disagree about what Confirm would submit.
import { useStartOfBattleAbilityStore } from '../../live/hud/startOfBattleAbilityStore'
import './CombatCommands.css'

/** *"Attacker"* / *"Defender"* — the engine's own axis, capitalised for display. */
function battleSideLabel(side: CombatBattleSide): string {
  return side === 'ATTACKER' ? 'Attacker' : 'Defender'
}

/**
 * The acting player's display name — the same resolve-then-degrade-never-throw chain
 * `CombatHeader.tsx`'s `opponentDisplayName`/`viewerDisplayName` already use, generalised to
 * whichever battle side is acting (this bar's subject moves turn to turn; `CombatHeader`'s two
 * names don't). Resolved `PlayerSummary.name` -> the raw player id -> the battle side's own label
 * (`"Attacker"`/`"Defender"`), which is never blank and never the literal string
 * `"undefined"`/`"null"`.
 */
function actorDisplayName(
  id: string,
  players: readonly PlayerSummary[],
  battleSide: CombatBattleSide,
): string {
  const name = players.find((p) => p.id === id)?.name?.trim()
  if (name) return name
  if (id) return id
  return battleSideLabel(battleSide)
}

/** doc 09 §1.3's per-step task description, the same wording for both halves of a two-turn step
 *  (turns 2/3 are both "assign supporting units"; turns 4/5 are both "place combat cards") — only
 *  the acting side differs, and the status line's own name/side prefix already says who. */
function taskDescription(step: CombatBattleStep): string {
  switch (step) {
    // [S.3] Step 2 — BTL-BG-030. Both sides act here, one after the other, in EVERY battle
    // (`BattleDecider.java:99-112` / `:394-405`); see this file's header CORRECTION.
    case 'START_OF_BATTLE_ABILITIES':
      return 'use or pass start-of-battle abilities'
    case 'ESTABLISH_SKIRMISHES':
      return 'pair front-line units'
    case 'ASSIGN_SUPPORT':
      return 'assign supporting units'
    case 'PLACE_COMBAT_CARDS':
      return 'place combat cards'
    case 'RESOLVE_SKIRMISHES':
      return 'resolve skirmishes'
    default:
      return ''
  }
}

/**
 * [S.3] What the battle is doing, in plain words, for the steps that have **no acting side this
 * viewport can honestly name** — step 3's automatic draw, step 8's splash, step 9's retreat. A
 * narration of `BattleFrame.step`, which is server state; it names no player and asks no rule.
 *
 * ⚠ Step 8 in particular must NOT name a side. Who owes a splash casualty is derived per call from
 * `frame.triggeredSplash` by `BattleQuery.nextSplashEntry` (`:294-303`) and is not on the frame at
 * all; `frame.awaiting` is stale from step 6 throughout. The stall banner names the *decision*
 * instead, and only for the seat whose own `legal` carries it.
 */
function stepNarration(step: CombatBattleStep): string {
  switch (step) {
    case 'PLACE_ORDER_TOKEN':
      return 'the battle is being set up'
    case 'DRAW_COMBAT_CARDS':
      return 'combat cards are being drawn'
    case 'RESOLVE_SPLASH_DAMAGE':
      return 'splash damage is being resolved'
    case 'RESOLVE_RETREATS':
      return 'retreats are being resolved'
    default:
      return 'the battle is in progress'
  }
}

/** doc 10 J.1's three Confirm labels, one per confirmable step. */
function confirmLabel(step: CombatBattleStep): string {
  switch (step) {
    case 'ESTABLISH_SKIRMISHES':
      return 'Confirm pairings'
    case 'ASSIGN_SUPPORT':
      return 'Confirm support'
    case 'PLACE_COMBAT_CARDS':
      return 'Confirm cards'
    default:
      return 'Confirm'
  }
}

/**
 * Whether the current phase is complete, and — when it isn't — the visible reason, per doc 10 J.1's
 * three worked examples (*"2 of 4 rows still unpaired"*, *"3 units still in the staging area"*, *"1
 * row still needs a card"*). This is an AFFORDANCE computation only: it decides what the button
 * SHOWS, never whether `confirmPhase()` may be called (that D4 line is drawn at `handleConfirm`
 * below, not here).
 */
function confirmGate(
  state: CombatState,
  step: CombatBattleStep,
  battleSide: CombatBattleSide,
): { complete: boolean; reason: string | null } {
  switch (step) {
    case 'ESTABLISH_SKIRMISHES': {
      const complete = arrangementComplete(state)
      if (complete) return { complete, reason: null }
      const total = state.skirmishes.length
      const unpaired = state.skirmishes.filter(
        (sk) => sk.attackerUnit === null || sk.defenderUnit === null,
      ).length
      return { complete, reason: `${unpaired} of ${total} rows still unpaired` }
    }
    case 'ASSIGN_SUPPORT': {
      const complete = supportAssignmentComplete(state, battleSide)
      if (complete) return { complete, reason: null }
      const side = actingSide(state)
      const count = side === null ? 0 : state.staging[side].length
      return {
        complete,
        reason: `${count} unit${count === 1 ? '' : 's'} still in the staging area`,
      }
    }
    case 'PLACE_COMBAT_CARDS': {
      const complete = cardPlacementComplete(state, battleSide)
      if (complete) return { complete, reason: null }
      const cardsField = battleSide === 'ATTACKER' ? 'attackerCards' : 'defenderCards'
      const count = state.skirmishes.filter((sk) => sk[cardsField].standard === null).length
      return {
        complete,
        reason: `${count} row${count === 1 ? '' : 's'} still need${count === 1 ? 's' : ''} a card`,
      }
    }
    default:
      return { complete: true, reason: null }
  }
}

/**
 * The Confirm click. **The D4 line is unchanged**: this call site never re-checks completeness; the
 * `disabled` attribute on the button (below) is the only thing standing between a click and this
 * call, and a disabled native <button> never dispatches `click`. Calling `confirmPhase()` directly
 * (bypassing the button entirely, as F.2's own `combatStore.test.ts` does) always succeeds,
 * incomplete phase or not — that split is the whole point of D4 as amended.
 *
 * [S.3] What the click DOES is now mode-dependent, and nothing else about it is:
 *  - **live** — `submitCombatConfirm(step)` (`liveGestures.ts`, A.4), which SELECTS the server's own
 *    `Confirm*` out of `legal` and submits it verbatim, and writes **nothing** to `combatStore`; the
 *    §E reseed is the only writer in live mode (README E2). An absent candidate (a reseed landed
 *    between render and click) degrades to a silent no-op inside that function, matching every
 *    other gate-pre-checked combat gesture.
 *  - **mock** — the local `confirmPhase()`, byte-identical to before, which is what keeps
 *    `EXAMPLE_BATTLE` a driveable client-local demo.
 */
function handleConfirm(live: boolean, step: CombatBattleStep): void {
  if (live) {
    submitCombatConfirm(step)
    return
  }
  useCombatStore.getState().confirmPhase()
}

/** Stable empty stall list — a fresh `[]` per render would be a needless allocation on the mock
 *  path, which never has a stall to report (H3's discipline, applied to a plain value). */
const NO_STALL: readonly UndrivenBattleCommand[] = []

/** The three steps that have a Confirm command at all (doc 09 §3.4). Everything else — step 2's
 *  Pass, step 6's row clicks, and the steps this viewport does not drive — has none, and must not
 *  be offered a stray "Confirm" button. */
function isConfirmStep(step: CombatBattleStep): boolean {
  return (
    step === 'ESTABLISH_SKIRMISHES' || step === 'ASSIGN_SUPPORT' || step === 'PLACE_COMBAT_CARDS'
  )
}

/** Which `PlayerId` sits on a battle side — the direct read, with no detour through the screen
 *  axis. Agrees with `playerIdForSide(s, actingSide(s))` by construction for every step that HAS an
 *  acting side (both fold the same two fields). */
function playerIdForBattleSide(state: CombatState, side: CombatBattleSide): string {
  return side === 'ATTACKER' ? state.attacker : state.defender
}

export interface CombatCommandsProps {
  /**
   * [this task] `true` once `useCombatLifecycle`'s terminal latch has fired for the battle this bar
   * is showing — see this file's header CORRECTION for the full mechanism and why it is prop-drilled
   * rather than read from a second `useCombatLifecycle()` call here. Optional/defaulted to `false`
   * so every pre-existing call site (mock mode, and every test that mounts `<CombatCommands />` with
   * no props) is unaffected.
   */
  concluded?: boolean
}

export function CombatCommands({ concluded = false }: CombatCommandsProps = {}) {
  // Identity selector — allocation-free (H3), and it is what makes this component re-render on
  // every real state change, including ones that don't touch `.length` on any array (see this
  // file's header, "Reactivity note").
  const state = useCombatStore((s) => s)
  const players = useGameStore((s) => s.players)
  // [S.3] The live-mode branch, and the re-render trigger for everything read out of `legal` below.
  // Both hooks run unconditionally, in this order, on every render — only the ANSWERS branch, the
  // same discipline `useCombatUnitDraggable` follows one layer down.
  const live = useIsLiveMode()
  useLiveLegalSeq()
  // [start-of-battle abilities task] Step 2's selection cursor, shared with the card surface that
  // renders the tiles (`CombatStartOfBattleAbilities.tsx`). Hooks, so they run unconditionally here
  // — above every early return below — exactly like the two above them; what is CONDITIONAL is only
  // what is done with them further down. Both are `null`/inert in mock mode and at every step but
  // 2, because nothing ever writes the store there.
  const selectedAbilityKey = useStartOfBattleAbilityStore((s) => s.selectedKey)
  const clearAbilitySelection = useStartOfBattleAbilityStore((s) => s.clearSelection)
  const retreatDest = useStartOfBattleAbilityStore((s) => s.retreatDest)
  // The card surface's own show/hide flag, read here for ONE reason: the hint below says where to
  // look, and "the card above" is a false statement while the cards are hidden. Reading the flag is
  // cheaper — and more honest — than a hint that points at something the player has put away.
  const abilitiesHidden = useStartOfBattleAbilityStore((s) => s.hidden)

  // [this task] The terminal latch, above everything else this component would otherwise compute.
  // Once the battle has left the wire, `state` is frozen on the pre-cascade frame (this file's own
  // header CORRECTION has the full citation) — every field below (`state.step`, `resolvedRows`,
  // `awaiting`, `legal` via `live`) describes a moment already superseded by events this client
  // never saw, so NONE of it is shown. The one fact this component can vouch for is `concluded`
  // itself: a single "Leave combat area" button, reusing the exact close path `CombatViewport`'s
  // `×`/Escape already use (`combatStore.close()` — never a second exit mechanism), offered to
  // every viewer including a spectator (see the header CORRECTION for why closing is not gated the
  // way a battle command is).
  if (concluded) {
    return (
      <div className="hud-combat__commands">
        <button
          type="button"
          className="hud-combat-commands__leave"
          onClick={() => useCombatStore.getState().close()}
        >
          Leave combat area
        </button>
      </div>
    )
  }

  const acting = actingBattleSide(state)
  // MOCK IS UNCHANGED: self-gates to nothing, the same discipline `CombatPanRail`/
  // `CombatSkirmishClickTargets` follow — a step outside the four this viewport builds has no
  // acting side and nothing to show. In LIVE mode this bar must never render nothing (that is the
  // dead-modal defect this milestone exists to remove), so the gate is mock-only.
  if (!live && acting === null) return null

  const battleSide = acting

  const playerName =
    battleSide === null
      ? ''
      : actorDisplayName(playerIdForBattleSide(state, battleSide), players, battleSide)
  const statusLine =
    battleSide === null
      ? stepNarration(state.step)
      : `${battleSideLabel(battleSide)} (${playerName}): ${taskDescription(state.step)}`

  const isResolveStep = state.step === 'RESOLVE_SKIRMISHES'
  const confirmStep = isConfirmStep(state.step)
  const { complete, reason } =
    confirmStep && battleSide !== null
      ? confirmGate(state, state.step, battleSide)
      : { complete: true, reason: null }

  const resolvedCount = state.resolvedRows.length
  const rowCount = state.skirmishes.length

  // A spectator (`isSpectator`, `state/combatModel.ts`) gets no Confirm affordance at all — not a
  // disabled button — matching `StagingTile`'s "no handler, not a disabled one" contract the rest of
  // this surface already follows (`CombatStagingArea.tsx`/`CombatUnitSlots.tsx`). The status line
  // stays: it is information a spectator is entitled to see, same as the board itself. [S.3] The
  // step-2 Pass button takes exactly the same rule.
  const spectating = isSpectator(state)

  // ── [S.3] The three live-only reads. All three are presence checks over the server's own `legal`
  // set; not one of them evaluates a rule, and every one is `false`/empty in mock mode.
  //
  // [this task] The banner no longer shows every `combatStalledOn()` row unconditionally. When
  // `combatHasDrivableAction()` says a viewport gesture is available, the hand-verified optional
  // extras (`CONSOLE_ONLY_BATTLE_COMMANDS` — arm 2) are dropped; an unrecognised type (arm 4) never
  // is. See this file's own header CORRECTION for the maintainer report this fixes and the full
  // arm-by-arm justification.
  const rawStall = live ? combatStalledOn() : NO_STALL
  const stall =
    rawStall.length > 0 && live && combatHasDrivableAction()
      ? rawStall.filter(
          (s) => !Object.prototype.hasOwnProperty.call(CONSOLE_ONLY_BATTLE_COMMANDS, s.type),
        )
      : rawStall
  const canPass =
    live &&
    state.step === 'START_OF_BATTLE_ABILITIES' &&
    !spectating &&
    combatBattlePassCandidate() !== null
  // ── [start-of-battle abilities task] Step 2's Confirm/Cancel pair ────────────────────────────
  //
  // Both are reads of the SAME two facts the card surface renders from — the offer list and the
  // selection cursor — so the buttons and the tiles can never disagree. Neither evaluates a rule:
  // `combatStartOfBattleAbilities()` is a pure function of `legal` behind its own live/spectator
  // gates (`liveGestures.ts`), and the selection is a bare store read.
  //
  // ⚠ The selection is validated against the CURRENT offer list here, not merely read. The card
  // surface drops a stale key in an effect, but an effect runs AFTER the render that produced it —
  // so for one frame after a reseed withdraws the selected offer, `selectedKey` still names it.
  // Trusting it would paint a Confirm button whose click could only ever no-op silently, which is a
  // worse thing to show than no button. `abilitySelected` is therefore "selected AND still on
  // offer", and it is what both buttons are gated on.
  //
  // The three store reads are hooks and therefore live at the TOP of this component, above every
  // early return (`selectedAbilityKey`/`clearAbilitySelection`/`abilitiesHidden`); only the
  // derivations are here.
  // Called unconditionally — unlike `combatStalledOn()` above, this one carries its OWN
  // `liveModeActive()` gate and returns a stable module-level empty array in mock mode
  // (`liveGestures.ts`), so there is no `live ?` ternary to write and no second empty constant to
  // keep in sync here.
  const abilityOffers = combatStartOfBattleAbilities()
  const abilitySelected =
    selectedAbilityKey !== null && abilityOffers.some((o) => o.key === selectedAbilityKey)
  // A Retreat card needs its destination picked before Confirm can send anything (ui-browser#97).
  const abilityNeedsRetreatDest =
    abilityOffers.find((o) => o.key === selectedAbilityKey)?.retreat != null && retreatDest === null
  // Nothing to choose ⇒ nothing changes about this bar at all: `canPass` alone still drives it,
  // byte-identically to before this task, which is what every battle without a start-of-battle
  // ability (the overwhelming majority) sees.
  // In LIVE mode the Confirm button is this seat's only when this seat is the acting side. That is a
  // read of `step` + `awaiting` (the same server state the status line already displays), never a
  // legality derivation — and it is what stops the non-acting participant from being shown a live
  // button that could only ever no-op. In MOCK mode the hot seat drives both sides, so presence
  // stays exactly as it was.
  const showConfirm =
    confirmStep && !spectating && (!live || viewerBattleSide(state) === battleSide)
  const waiting =
    live && !canPass && !showConfirm && !isResolveStep && stall.length === 0 && !abilitySelected

  return (
    <div className="hud-combat__commands">
      <div className="hud-combat-commands__status">{statusLine}</div>
      {isResolveStep && (
        <div className="hud-combat-commands__resolve-count">
          {resolvedCount >= rowCount
            ? 'All skirmishes resolved'
            : `${resolvedCount} of ${rowCount} skirmishes resolved`}
        </div>
      )}
      {/* [start-of-battle abilities task] Step 2's three controls, mutually exclusive by
          construction. While a tile is selected the player is mid-decision, so the bar shows only
          Confirm + Cancel; with nothing selected it shows Pass, which is the engine's own decline
          and the ONLY way step 2 ever closes (`BattleDecider.java:394-405` — there is no auto-skip,
          so both sides must act in every single battle). Cancel is what makes that reachable again
          after a selection, which is why it is not optional — the same contract
          `EventCardOptionsRow`'s own header states for its Cancel. */}
      {canPass && !abilitySelected && (
        <>
          <button
            type="button"
            className="hud-combat-commands__pass"
            onClick={submitCombatBattlePass}
          >
            Pass start-of-battle abilities
          </button>
          {abilityOffers.length > 0 && (
            <div className="hud-combat-commands__hint">
              {abilitiesHidden
                ? `Or show the ${abilityOffers.length === 1 ? 'card' : `${abilityOffers.length} cards`} above to use an ability.`
                : abilityOffers.length === 1
                  ? 'Or select the card above to use its ability.'
                  : `Or select one of the ${abilityOffers.length} cards above to use its ability.`}
            </div>
          )}
        </>
      )}
      {/* No `!spectating` term here, deliberately: the gate is at the SOURCE —
          `combatStartOfBattleOffers()` returns nothing for a spectator (`liveGestures.ts`), so
          `abilitySelected` is already `false` for one. One gate, in the one place both this bar and
          the card surface read through, rather than two that could drift apart. */}
      {abilitySelected && (
        <>
          <button
            type="button"
            className="hud-combat-commands__ability-confirm"
            onClick={submitCombatStartOfBattleAbility}
            disabled={abilityNeedsRetreatDest}
          >
            {abilityNeedsRetreatDest ? 'Pick a retreat area first' : 'Use selected ability'}
          </button>
          <button
            type="button"
            className="hud-combat-commands__ability-cancel"
            onClick={clearAbilitySelection}
          >
            Cancel
          </button>
        </>
      )}
      {showConfirm && (
        <>
          <button
            type="button"
            className="hud-combat-commands__confirm"
            disabled={!complete}
            onClick={() => handleConfirm(live, state.step)}
          >
            {confirmLabel(state.step)}
          </button>
          {!complete && reason !== null && (
            <div className="hud-combat-commands__reason">{reason}</div>
          )}
        </>
      )}
      {waiting && (
        <div className="hud-combat-commands__waiting">
          {battleSide === null
            ? 'Waiting — nothing to do here right now.'
            : `Waiting for the ${battleSideLabel(battleSide)}${playerName ? ` (${playerName})` : ''}.`}
        </div>
      )}
      {stall.length > 0 && (
        <div className="hud-combat-commands__stall" role="status">
          <div className="hud-combat-commands__stall-title">
            This decision cannot be made in the combat view:
          </div>
          <ul className="hud-combat-commands__stall-list">
            {stall.map((s) => (
              <li key={s.type} className="hud-combat-commands__stall-item">
                {s.label}
                <span className="hud-combat-commands__stall-where">
                  {s.where === 'map' ? ' — use the map' : ' — use the console panel'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
