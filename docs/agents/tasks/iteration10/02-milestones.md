# 02 — Execution: two stages, the waves, and what will stay unverified

---

## §F — Execution

### F.1 The staging decision, and read this before anything else

**This is two iterations of work and it is staged as two branches with a merge between them.**
README **R9** argues the size; this section is the mechanics.

| Stage | Goal | Ships when | Rough size |
|---|---|---|---|
| **Stage 1 — UNBLOCK** | A battle can be **played to its conclusion without leaving the viewport**. Every stall either has an affordance or an honest explanation. | 13 milestones, 5 waves | ≈ iteration 9 |
| **Stage 2 — SHOW** | The player can **see what happened**: the reveal, the casualties, the outcome, and a terminal state that survives the frame's disappearance. | 10 milestones, 5 waves | smaller in count, larger in risk |

**They are not interchangeable and stage 1 comes first.** A battle that resolves invisibly is a
playable game; a battle that stalls with no explanation is not. Every ranking in this plan follows
from that.

> ### ⚠⚠ **H20 — iteration 9 is not finished, and its `X` series owns the first file stage 1 needs.**
>
> At plan time `B.4`–`B.8`, `X.1`–`X.4`, `V.1` and `MK.6` are **unstarted**, and iteration 9's
> `X.1` owns `src/state/combatTypes.ts` — which stage 1's **S.0** must amend, and which iteration 9
> already flags as *"the one file with two owners, deliberately… **No third milestone touches
> it**"* (`../iteration9/02-milestones.md` §4.1).
>
> **Rule: iteration 10 W0 does not begin until iteration 9 has merged.** Ownership in this repo is
> per-iteration and resets at a merge; that is the only reason iteration 10 may touch
> `projectBattle.ts` (A.1's), `commandBridge.ts` (A.2's), `liveGestures.ts`/`liveReact.ts` (A.4's),
> `CombatCommands.tsx` (B.7's), `combatDrop.ts` (B.1's) and `CombatViewport.tsx` (E.1's) at all.
> **The same rule separates stage 1 from stage 2** — stage 2 may re-own a stage-1 file only after
> stage 1 has merged. An agent that finds two live milestones on one file has found a plan error;
> stop and write a `CORRECTION`.

### F.2 File ownership — the collision map

**Every file has exactly one owning milestone within its stage. No file appears twice in a stage.**

#### Stage 1

| File | Owner | Notes |
|---|---|---|
| `src/state/combatTypes.ts` | **S.0** | The pending/splash/adaptive/detector declarations. **Types only, no behaviour.** Blocks everything. |
| `src/live/projection/projectBattle.ts` (+test) | **S.1** | Projects them; deletes the `ProjectedCombatState` intersection (`projectBattle.ts:144-152` says to). |
| ~~`src/live/battleAffordances.ts` **(new)** (+test)~~ → `src/live/commandBridge.ts` | **S.2** | The allowlist + `undrivenBattleCommands` + the drift alarm. **CORRECTION, as built — the new file was never created; S.2 landed in `commandBridge.ts`'s own append-only S.2/S.4 section, which S.4 also owns.** See §F.2's note below and doc 01 §A.4's CORRECTION. |
| `src/live/commandBridge.ts` (+test) | **S.4** | Append-only headed section: six new matchers. **CORRECTION, as built: S.2 and S.4 shipped as ONE section of this file, and S.4's first matcher — the only one a battle cannot start without — is `matchPassStartOfBattleAbilities`.** |
| `src/live/liveGestures.ts` (+test) | **S.3** *(partly)* | **CORRECTION, as built:** S.3 needed a getState wrapper for its own affordances, so it appended `combatBattlePassCandidate` / `submitCombatBattlePass` / `combatStalledOn` to this file's own headed section. C.3 still owns the file for `submitCombatChoice`/`submitBattlePass` — **note that C.3's `submitBattlePass` is now redundant and must not be written a second time**; C.3's remaining scope here is `submitCombatChoice` plus `liveReact.ts`'s two hooks. Both sections are append-only, so the two milestones do not collide. |
| ~~`src/hud/combat/combatChoice.ts` **(new)** (+test)~~ → `src/live/commandBridge.ts` | **C.2** | Pure candidate derivation from `legal`. No React, no THREE. **CORRECTION, as built — the new file was never created; C.2 landed in `commandBridge.ts`'s own append-only "step-7/8 UNIT choosers" section**, for exactly the reason S.2's `battleAffordances.ts` did (doc 01 §A.4's CORRECTION, item 1): that file is already *the* pure `legal`-reading module, with the matcher discipline and the `toBe`-referential-identity test convention this derivation inherits — and a `legal`-reading module under `hud/**` would sit on the wrong side of the `live/**` boundary. Three exports: `combatChoiceCommandsByUnit`, `combatChoiceCandidateIds`, `matchCombatChoice`. |
| `src/hud/combat/CombatCommands.tsx` + `.css` | **S.3** | The stall banner and the zero-argument battle-command bar (step 2's Pass). |
| `src/live/liveGestures.ts` (+test) **and** `src/live/liveReact.ts` (+test) | **C.3** | Both, one milestone — **exactly iteration 9 A.4's shape**, append-only headed sections. `submitCombatChoice`, `submitBattlePass`; `useCombatChoice`, `useCombatRetreatHandoff`. |
| `src/hud/combat/CombatChoiceOverlay.tsx` + `.css` **(new)** | **C.1** | The one chooser primitive, three bindings. |
| `src/hud/combat/CombatStagingArea.tsx` | **C.5** | Staging tiles become pickable while a choice is active (splash candidates outside any skirmish). |
| `src/hud/combat/combatDrop.ts` (+test) | **K.1** | The step-7 Cancel-replacement gate. |
| ~~`src/hud/combat/CombatScene.tsx`~~ → `src/hud/combat/CombatSkirmishRows.tsx` | **C.6** | **A composition point.** Mounts `CombatChoiceOverlay` and edits nothing else. **CORRECTION, as built — the mount is `CombatSkirmishRows.tsx`, as a fifth child, not `CombatScene.tsx`.** The overlay positions its highlights and pick targets off the `CombatSlotTable`, and `CombatSkirmishRows` is where that table already is; `CombatScene` would have had to be handed a prop it does not otherwise hold, i.e. a signature change, which §F.5's *"no wave in this plan has a deliberate breakage"* rule exists to avoid. It is also a per-row, per-slot scene element exactly like that composition point's other four children. One line, plus the colocated composition test's fifth stub — both files carry the matching CORRECTION. |
| `src/hud/combat/CombatViewport.tsx` | **R.1** | The retreat handoff (§F.4). **CORRECTION, as built (R.1):** the milestone also owns `CombatRetreatPrompt.tsx` **(new)** + `.css` + test, and append-only sections of `commandBridge.ts`/`liveGestures.ts` — see §F.3's R.1 row. **SECOND CORRECTION (R.2, the destination pick):** it additionally owns `CombatViewport.css` (the hide class) and `scene/map/RetreatDestinationMarkers.tsx` **(new)** + test + one mount line in `scene/map/Planet.tsx` — see §F.3's R.2 row and §F.4's SECOND CORRECTION. |
| `src/hud/combat/fixtures/exampleBattle.ts` (+test) | **X.1** | New fields + a pending fixture + a splash fixture. |
| `src/state/combatStore.ts` (+test) | **X.2** | `EMPTY_COMBAT_STATE`'s new fields; comment corrections. |

#### Stage 2

| File | Owner | Notes |
|---|---|---|
| `src/state/combatLogTypes.ts` **(new)** | **L.0** | The log's declarations. Lives in `state/` for **exactly** iteration 9 E1's reason: `hud/**` must name the type and `live/** → hud/**` is forbidden (`importBoundary.test.ts:94`). |
| `src/live/projection/battleEvents.ts` **(new)** (+test) | **L.1** | The validating parse layer — `unknown → typed \| null`, one narrow total parser per kind. |
| `src/live/projection/projectBattleLog.ts` **(new)** (+test) | **L.2** | The `seq` window + the log projection. Pure. |
| `src/live/liveReact.ts` (+test) | **L.3** | `useCombatLog()`, memoised behind the single-entry identity cache (`liveReact.ts:374-384`). |
| `src/state/combatTerminalStore.ts` **(new)** (+test) | **T.1** | The terminal latch (§D.2). |
| `src/hud/combat/CombatResolutionLog.tsx` + `.css` **(new)** | **L.4** | The reveal / casualty / outcome surface. |
| `src/hud/combat/CombatViewport.tsx` | **T.2** | Mounts the terminal state; the explicit dismissal. |
| `src/hud/combat/CombatChrome.tsx` | **T.3** | **A composition point.** Mounts `CombatResolutionLog` and edits nothing else. |
| `src/live/projection/__fixtures__/battleEvents.*.json` **(new)** (+test) | **V.1** | Captured real event bursts (§G tier 1). **Distinct from iteration 9's V.1**, which captured *views*. |

**Not on either list, and therefore not to be touched:** everything under `src/scene/**`,
`src/console/**`, `src/hud/build/**`, `src/hud/common/**`, `src/engine/**`, `../ui-console`,
`rulesEngine`, and `src/hud/combat/combatSceneLayout.ts` / `combatLayout.ts` / `combatPan.ts` /
`combatCardGeometry.ts` / `combatCardFace.ts` / `combatCardPreview*` / `CombatHeader.tsx` /
`CombatCameraRig.tsx` / `CombatBackdrop.tsx` / `CombatPanRail.tsx` / `CombatModulesStrip.tsx` /
`CombatSkirmishRows.tsx` / `CombatCardSlots.tsx` / `CombatUnitSlots.tsx` / `CombatHands.tsx` /
`CombatDragContext.tsx` / `CombatSkirmishClickTargets.tsx` / `CombatSlotHighlights.tsx` /
`CombatDragGhost.tsx`. **If a milestone finds itself editing one, stop** — either the plan is wrong
(write a `CORRECTION`) or the milestone has grown.

⚠ `combatCardFace.ts` is on that list **deliberately** — README **R7** and doc 01 §E.2: the reveal
is a log surface, never a board mutation. A stage-2 milestone that edits `combatCardFace.ts` has
misread the whole architecture.

> ### ⭐ CORRECTION (implemented — "resolved skirmish cards stay visible and revealed")
>
> **`combatCardFace.ts` was NOT edited, and that turned out to be the load-bearing detail rather
> than a restriction to work around.** The maintainer's ask (*"when skirmishes are resolved, the
> cards just disappear; they should stay and be revealed for all players"*) reaches the screen
> through `CombatCardSlots.tsx` as a **new branch placed ahead of** `combatCardFace()`, never as a
> change to it:
>
> - A row **with** a `SkirmishCardsRevealed` event in the current battle's window renders both
>   sides' cards face-up from the **event's own ids**, for every viewer including a spectator.
> - A row **without** one takes the pre-existing `combatCardFace()` path byte-identically, in both
>   `redactable` regimes, on both sides — hidden cards stay hidden, unplayed slots stay unplayed.
>
> That split is exactly H14's line drawn in the renderer: a *revealed* card and a *hidden* card are
> different facts, and the only thing that can promote one to the other is the server having said
> so. The revealed `CardId` reaches `<CardMarker textureUrl>` and stops there — it is never written
> into `CombatState`, never merged into a `CardPlacement`, never passed to `combatCardFace()`, and
> (a deliberate, conservative call) not even into `combatCardPreviewStore`: a revealed card gets no
> hover/click handler at all, the same treatment a card back already gets, so *"the log writes to no
> store"* is literally true rather than nearly true.
>
> **H14 is pinned by a test, not by this paragraph.** `src/live/skirmishRevealLog.test.ts`'s
> `describe('⚠⚠ THE GUARD …')` scans `src/**` at test time and asserts that the module has exactly
> one non-test importer (`hud/combat/CombatCardSlots.tsx`), that no store / projection / gate /
> gesture / command builder mentions it, that its own import list is a fixed allowlist which cannot
> reach a writer, and that it contains no `setState`/`getState` at all. The named-file list includes
> `combatCardFace.ts` itself, so the boundary this section draws in prose now fails a test if it is
> crossed. **H21's mandatory `seq` sort is implemented and covered** by a deliberately out-of-order
> fixture.

### F.3 Milestones and acceptance

Doc 07 §3's style: one testable line each, asserted against behaviour, never against a literal.

#### Stage 1

| # | Milestone | Acceptance |
|---|---|---|
| **S.0** | `state/combatTypes.ts` — `CombatPendingDecision` (the two variants, all four facets), `CombatTriggeredSplash`, `CombatAdaptiveDraw`, `CombatSkirmish.splashTriggeredBy`, and `CombatState.pending` / `triggeredSplash` / `pendingAdaptiveDraw` / `battleWideDetector` **(as built: folded into S.1 — see that row's CORRECTION)** | **Zero behaviour change.** The full suite passes with **no test edited** except literals that must gain the new fields; a new test asserts a `live/**` file can name `CombatPendingDecision` from `state/`. `pendingDecision: boolean` is **deleted** from the type, not kept alongside — two spellings of one fact is how they drift. |
| **S.1** | `projectBattle` carries the pending shape | A frame whose `pending` is a `SkirmishResolution` with **all four facets populated at once** projects all four (the H5 non-identity case — a fixture with one facet proves nothing, doc 01 §A.1). A `Retreat` pending projects `side`/`requiredCount`. A frame at `RESOLVE_SPLASH_DAMAGE` with a non-empty `triggeredSplash` and `pending === null` projects the queue **in wire order**. `ProjectedCombatState`'s intersection arm is gone and `projectBattle` returns `Omit<CombatState,'open'>`. |
| | | > ### ⚠ CORRECTION (as built) — **S.0's scope was executed by the S.1 agent, in one pass, and two of this row's acceptance clauses are only partly true as a result.**<br>> **One agent, both halves.** The task brief handed to the S.1 agent scoped `state/combatTypes.ts` as an owned file too — "the pending-related types only" — rather than waiting on a separate S.0. This repeats the pattern `hands.opponent`'s deletion already set (jumped its own queue ahead of iteration 9's X.1, for the same reason: the real shape was needed now). `combatTypes.ts`'s own header carries the matching CORRECTION.<br>> **The new fields are OPTIONAL, not required — a deliberate deviation from S.0's own acceptance line** ("no test edited except literals that must gain the new fields"). `CombatState.pending?/triggeredSplash?/pendingAdaptiveDraw?/battleWideDetector?` and `CombatSkirmish.splashTriggeredBy?` are all `?:`. A required field would have forced `combatStore.ts`'s `EMPTY_COMBAT_STATE`, `fixtures/exampleBattle.ts`, and roughly two dozen hand-authored `CombatState`/`CombatSkirmish` test literals across `hud/combat/**` to gain them or fail to compile — every one of those files belongs to a different, concurrently-running milestone (X.1, X.2, or simply outside S.1's owned-files list) that this task's hard rules forbid touching. `projectBattle` itself always populates all five with real values, never `undefined`; tightening the fields to required, once every literal producer has a value to put there, is X.2's or a follow-up's call.<br>> **`ProjectedCombatState`'s intersection arm is NOT fully gone** — `mustPlayCardsFirstFaceUp` stays in it. That field is unrelated to `pending` (the M11.1 reconnaissance constraint, not a resolution facet) and is still iteration 9's X.1 to land on `CombatState`; S.1's brief scoped `combatTypes.ts` to "pending-related types only," which excludes it. `pendingDecision` itself IS fully gone from the intersection and from the codebase (`grep -rn pendingDecision src/` returns doc/comment text only, no live reads — checked). |
| **S.2** | `battleAffordances` **(as built: `commandBridge.ts`'s S.2/S.4 section)** | Given a `legal` containing `ChooseSplashCasualty` and an allowlist that excludes it, `undrivenBattleCommands` returns exactly one row for `ChooseSplashCasualty` (`{type, label, where}` — see doc 01 §A.4's CORRECTION for why not a bare string). A drift-alarm test asserts the allowlist ∪ the deferred set **equals** `commandsArea.ts`'s 25 battle types — so a command added upstream fails loudly here instead of silently producing a blank bar. Zero rule logic: asserted by a test in which `legal` is empty and the result is `[]` **regardless of `step`, `pending` or `awaiting`**. |
| **S.3** | The commands bar | At `START_OF_BATTLE_ABILITIES` with a legal `PassStartOfBattleAbilities`, a button renders and submits exactly that command; with none, the bar renders the stall banner naming the *other* side, **not `null`** (the `CombatCommands.tsx:206` regression). At `RESOLVE_SPLASH_DAMAGE` with `pending === null` and a legal `ChooseSplashCasualty` for the other seat, the banner explains the wait — the **H17** guard, and a test that keys on `pendingDecision` instead fails it. |
| | | > ### ⚠ CORRECTION (as built) — **this row conflates two different surfaces, and `legal` is per-seat.**<br>> **The stall banner cannot name the other side, ever.** It is a set difference over **this seat's** `legal`; a seat that is not awaited has *nothing* in `legal` to difference, so there is nothing for the banner to report. Trying to make it report the other seat's obligation would mean deriving an actor from `awaiting`/`pending`/`triggeredSplash` — exactly the rulebook doc 01 §A.3's ⚠ box forbids (`awaitingEndOfDestroyChoice` names the ability OWNER, whose *opponent* must act).<br>> **As built there are two surfaces, and the distinction is load-bearing:**<br>> • a **waiting line** (`.hud-combat-commands__waiting`) — *"Waiting for the Attacker (Tassadar)."* — rendered when this seat has no affordance, from `CombatState.awaiting`, which is **server state** and is fresh at step 2 (doc 01 §A.7's RE-MEASURED box). At a step with no honestly-nameable actor (3, 8, 9) it degrades to a step narration and **names no player at all**.<br>> • a **stall banner** (`.hud-combat-commands__stall`) — rendered only when *this* seat's `legal` holds a battle command the viewport cannot issue, naming the decision in plain words and the surface that can answer it.<br>> The `RESOLVE_SPLASH_DAMAGE` half of the row is therefore tested **for the seat that owes the choice** (banner) and, separately, for a seat that does not (waiting line + step narration). Both are asserted; the H17 guard is asserted twice over — once by example, and once structurally, by a source-text test that the component reads no pending flag at all. |
| **S.4** | The six matchers **(as built: one so far — `matchPassStartOfBattleAbilities`, the only one a battle cannot start without; the five chooser matchers stay open for C.2/C.3)** | Each has a colocated `commandBridge.test.ts` case proving it **only ever selects, never constructs** — pinned by referential identity (`toBe` against an entry in `legal`), never `toEqual`. One test asserts `commandTypeNeedsConfirm(t) === false` for all six, so a future `editable` aspect upstream fails loudly rather than silently skipping the confirm mailbox. An unresolvable unit id degrades to **zero candidates**, matching A.2's shipped convention. |
| **C.2** | `combatChoice` | For a `legal` holding three `ChooseSkirmishTarget`s on row 2 and two on row 3, the candidate set for row 2 is exactly those three units, by `CombatUnit.id`, resolved through `BattleProjectionIndex`. A `ChooseSplashCasualty` (which carries **no `skirmishIndex`**) yields a **battle-scoped** set that includes a unit in no skirmish. An empty `legal` yields no active choice. |
| **C.1** | `CombatChoiceOverlay` | The highlighted set equals `combatChoice`'s candidate set — asserted structurally, so the overlay can never offer a unit the submit would refuse (guide §5.2's invariant, applied to a choice instead of a drop). Click meshes are `opacity: 0` with **no `alphaTest`** and are pickable (the `CombatSkirmishClickTargets.tsx:34-49` contract). **A text list of unit names is a failed milestone (H4/H16).** |
| | | > ### ⚠ CORRECTION (as built, C.1/C.2/C.3) — **three choosers shipped, one deferred, and one of the three keeps its banner row.**<br>> **Built:** `ChooseSkirmishTarget`, `ChooseEndOfDestroyUnitsCasualty` and `ChooseSplashCasualty` — all three in ONE overlay, off ONE derivation (`combatChoiceCommandsByUnit`), because all three carry the chosen unit in the same `target: UnitId` field.<br>> **Deferred, explicitly:** `WithdrawCloakedUnit`/`DeclineCloakWithdrawal`. It is a **destination-area** choice, not a unit pick — the unit is named by the server (`pending.awaitingCloakWithdrawal`'s map value) and the player supplies a `destAreaIndex`. **H16's own corollary says not to force it in**, and no viewport surface picks an area of the battle's planet (the map that could is occluded by the modal). It stays in `CONSOLE_ONLY_BATTLE_COMMANDS` and the S.3 banner keeps naming it. A battle that reaches a cloak withdrawal is still finishable — through the console, with an explanation — which is stage 1's own bar.<br>> **`ChooseSkirmishTarget` and `ChooseEndOfDestroyUnitsCasualty` MOVED to `VIEWPORT_DRIVEN_BATTLE_COMMANDS`; `ChooseSplashCasualty` deliberately did NOT.** The first two can only ever name a front-line or supporting unit of the resolving skirmish, i.e. always rendered at a `combatSlots()` position, so the overlay covers them completely and leaving them in the banner would have told the player to *"open the console panel"* at the moment the scene was highlighting the answer. `ChooseSplashCasualty` is battle-scoped (no `skirmishIndex`) and `BattleQuery.splashCasualtyCandidates` can name units in **no skirmish at all** — units this viewport draws in `CombatStagingArea`'s 2D panels, which **C.5** owns. The overlay places what it can and never guesses a position for what it cannot, so removing that banner row before C.5 lands would leave a staged-only splash choice with no affordance AND no explanation — the exact silent stall this iteration exists to remove. **When C.5 lands, move the entry and delete the paragraph in `commandBridge.ts` that says so.**<br>> **The `.css` file in the C.1 ownership row was not created** — the overlay is entirely scene geometry (two `ringGeometry` cues and one `planeGeometry` pick target); it renders no DOM and therefore has no stylesheet.<br>> **The gate is `isSpectator`, NOT `canAct`.** `canAct` short-circuits on `actingSide(state) !== side`, and `actingBattleSide` is unconditionally `ATTACKER` at `RESOLVE_SKIRMISHES` and `null` at `RESOLVE_SPLASH_DAMAGE` — so routing this component through it would have hidden the chooser from the very seat that owes the decision (a target choice is owed by the side whose unit is about to die, routinely the DEFENDER). Everything except *"is this viewer a participant"* comes from `legal`.
| **C.3** | `liveGestures` + `liveReact` | `submitCombatChoice` routes through `submitAndReport`, calls **no** `combatStore` action (asserted by spying on all eight), and an over-stale pick — the unit vanished between render and click — produces `reportUnitDropMiss`'s honest toast, **never a silent no-op**. `useCombatChoice` returns `null` in mock mode. `useCombatRetreatHandoff` fires only for the seat named by `pending.Retreat.side`. |
| **C.5** | Staging tiles pickable | With a battle-scoped choice active, a staging tile for a candidate attaches `onPress`; a non-candidate tile attaches **no handler at all** (`StagingTile`'s own contract). With no choice active, **both** panels are byte-identical to today (snapshot). |
| **K.1** | The Cancel-replacement gate | A card drop at `RESOLVE_SKIRMISHES` yields candidate slots **iff** `pending.awaitingCancelReplacement` contains the viewer's battle side **and** the row index matches `pending.skirmishIndex`; otherwise `[]`, exactly as today. Every pre-existing `combatDrop.test.ts` case passes unmodified — proving the widening is additive, the way `buildDrop.test.ts` proved `sceneDrop`'s. |
| **C.6** | Mount | ~~`CombatScene`~~ **`CombatSkirmishRows`** renders `CombatChoiceOverlay` and is otherwise byte-identical (the colocated composition test's fifth prop-recording stub). With no choice active the overlay renders `null` and adds no mesh to the scene graph — asserted as `container.innerHTML === ''`, five different ways (mock mode, no `legal`, empty `legal`, only non-choice commands, spectator). See §F.2's own CORRECTION for why the mount moved. |
| **R.1** | The retreat handoff | ~~With `pending.Retreat.side` naming the viewer's battle side, the viewport is not showing and **the observer does not reopen it on the next frame** (asserted across two consecutive reseeds — the **H18** guard). With it naming the *other* side, the viewport stays open and shows the stall banner. `close()` itself is unmodified.~~ **See the CORRECTION below — this line describes option (a), which was rejected as built.** |
| | | > ### ⚠⚠⚠ CORRECTION (as built) — **the acceptance line is INVERTED, and the milestone owns a new component instead of a change to the observer.**<br>> §F.4's own CORRECTION carries the full argument; the short version is that answering a retreat *concludes the battle in the same call* (`decideRetreat` → `concludeBattle`, `BattleDecider.java:2431`) and the terminal latch fires only if `combatStore.open` was `true` at that instant — so a viewport that stepped aside would guarantee the player saw **nothing** about how his battle ended, on three of the five outcomes, with the battle marker gone too. **What is asserted instead:** with a `Retreat` in this seat's `legal`, the viewport **stays open and shows a retreat prompt**, and it is still open — and still showing it — **across two consecutive reseeds** (the H18 guard, inverted; a one-frame check cannot tell a suppression from a race). Answering it end to end through real DOM — the prompt's button → a destination → the **shipped `RetreatPicker`**'s own Confirm — reaches `submitDirect` with the object that was in `legal` (`toBe`), and the latch then fires because the viewport never moved. A spectator gets no prompt at all; `isSpectator`, **not** `canAct`, because `actingBattleSide` has no arm for `RESOLVE_RETREATS` and returns `null` there — the C.1 trap one step later. `close()` is unmodified and `liveReact.ts` is not touched at all.<br>> **Files as built** — §F.2's stage-1 row for R.1 (`CombatViewport.tsx` alone) is incomplete: `src/hud/combat/CombatRetreatPrompt.tsx` **(new)** + `.css` + test, `src/live/commandBridge.ts` (append-only: `matchRetreatDestinations`, plus the `Retreat` table move), `src/live/liveGestures.ts` (append-only: `combatRetreatDestinations`/`submitCombatRetreat`), `src/hud/combat/CombatViewport.tsx` (the mount), and the two inverted tests. |
| **R.2** *(new, this task)* | The destination is picked on the MAP | > ### ⚠⚠⚠ SECOND CORRECTION — **the R.1 acceptance line above is superseded in its MIDDLE, and only there.**<br>> The maintainer, on R.1 as shipped: *"'Choose where to retreat' should open the map instead of selectable buttons."* §F.4's own SECOND CORRECTION carries the full argument, including why option (a) does **not** come back and why (a) and (b) were both wrong about the same thing (each assumed reaching the map means the viewport must CLOSE). **What is asserted instead:** the prompt's button no longer opens a chooser — it **arms a destination pick**, which **HIDES** the viewport (`hud-combat-modal--picking`: `visibility: hidden` on `.hud-combat` + `pointer-events: none` on the panel) **while `combatStore.open` stays `true`, asserted directly** — the latch depends on that and on nothing else. Every area `legal` offers, and only those, is highlighted and clickable on the board (`scene/map/RetreatDestinationMarkers.tsx`, candidates via the **Iteration 6 map-drag matcher** `matchRetreatDrop`, reused); a click selects the server's own command (`toBe` from `legal`) and continues into the **shipped `RetreatPicker`**, still untouched. **Cancel and Escape both return to the viewport with nothing submitted.** **The latch still fires** when the retreat concludes the battle, and the concluded viewport reappears. The destination click stops propagation on **both** `onPointerDown` and `onClick` and never reaches the area ring's own handler (**H-N1**). A spectator gets no prompt and therefore no board affordance either — arming is the only thing that lights an area. Everything ELSE in R.1's line is unchanged and still asserted: the viewport is never suppressed across two consecutive reseeds, `close()` is unmodified, `liveReact.ts` is not touched, and the gate is `legal` + `isSpectator`.<br>> **Files as built:** `src/scene/map/RetreatDestinationMarkers.tsx` **(new)** + test, one mount line in `src/scene/map/Planet.tsx` (the `<BattleAreaMarker/>` precedent), `src/live/liveGestures.ts` (append-only: the pick flag + `retreatDestinationsAt`/`combatAcceptsRetreatDestination`/`submitRetreatDestination`) + test, `src/hud/combat/CombatRetreatPrompt.tsx` (the button's target, plus the new `CombatRetreatPickBar`) + `.css` + test, `src/hud/combat/CombatViewport.tsx` (the hide) + `.css` + test. `src/live/commandBridge.ts` needed **no change at all** — `matchRetreatDrop` already answered this question. |
| **R.3** *(new, this task)* | The destination click SUBMITS, when it can | > ### ⚠⚠⚠ THIRD CORRECTION — **the picker hop after R.2's click is no longer unconditional.**<br>> The maintainer, on R.2 as shipped: *"clicking the area where to retreat all units to — however … clicking that area should be enough — the units should automatically be moved to that area then."* Re-measured against `LegalCommandGenerator.legalRetreats:1538-1587` and `PendingBattleDecision.Retreat`'s own doc comment (`engine/state/PendingBattleDecision.java:116-127`): `requiredCount` takes two shapes. **`BTL-BG-290`'s full mandatory retreat** (`BOTH_SURVIVE`, and its `ATTACKER_WINS_BY_DEFENDER_ASSIST` twin) has `requiredCount === ownUnits.size()`, so `combinations(n, n)` has exactly ONE member and exactly one raw `Retreat` survives per destination — every retreating unit, retreating there, with no second question to ask. **`BTL-BG-260`'s excess-only retreat** (`ATTACKER_WINS`, `requiredCount = retreatingSurvivorCount - limit`) is routinely LESS than `ownUnits.size()`, so `combinations(n, k)` with `k < n` has `C(n,k) > 1` same-size members and no "largest" one to prefer — a genuine WHICH-UNITS choice that **a full-set candidate cannot answer**, reported rather than papered over. **What is asserted instead:** the map click (`scene/map/RetreatDestinationMarkers.tsx`, unchanged) now calls `liveGestures.submitRetreatClick`, which reads the RAW, uncollapsed survivors for the exact destination via `commandBridge.retreatDestinationCandidates` (new — unlike `matchRetreatDrop`'s own collapse, this does not discard how many survived). Exactly one ⇒ submitted DIRECTLY, `toBe`-selected from `legal`, bypassing `submitAndReport`'s `Retreat` interception and therefore both `CommandChooser` and `RetreatPicker` entirely. Anything else (zero, or more than one — a genuine route ambiguity or a genuine unit ambiguity) falls straight through to R.2's own `submitRetreatDestination`, called verbatim and left completely unmodified — the chooser and `RetreatPicker` still answer those cases exactly as before this task. **`RetreatPicker` is still untouched** — the map DRAG path (Iteration 6, `matchRetreatDrop` in the unit-drop matcher list) does not go through `submitRetreatClick` at all and reaches the picker exactly as it always has.<br>> **Files as built:** `src/live/commandBridge.ts` (append-only: `retreatDestinationCandidates`) + test, `src/live/liveGestures.ts` (append-only: `submitRetreatClick`) + test, `src/scene/map/RetreatDestinationMarkers.tsx` (one call-site swap: `submitRetreatDestination` → `submitRetreatClick`) + test, `src/hud/combat/CombatRetreatPrompt.tsx` (hint text no longer promises a WHICH-UNITS step that may not happen) + test. `CombatViewport.test.tsx`'s two R.1/R.2 assertions that clicked `R1_RETREAT` (a single-unit, therefore now-unambiguous fixture) updated to assert the direct submit instead of the picker hand-off — the hide/open/latch invariants those tests exist for are unchanged and still pass. |
| **X.1** | Fixtures | A new `EXAMPLE_BATTLE_PENDING` sits at `RESOLVE_SKIRMISHES` with all four facets populated, and `EXAMPLE_BATTLE_SPLASH` at `RESOLVE_SPLASH_DAMAGE` with `pending === null` and a two-entry queue. `exampleBattle.test.ts`'s existing invariants (every unit exactly once; every `CardId` resolves) hold for both. |
| **X.2** | Store | `EMPTY_COMBAT_STATE` carries the new fields; `grep -rn 'pendingDecision' src/` returns **nothing**. `npm run build`/`lint`/`test` green with **no test deleted to make it so** — a deleted test is a deleted acceptance line. |

#### Stage 2

| # | Milestone | Acceptance |
|---|---|---|
| **L.0** | `state/combatLogTypes.ts` | Zero behaviour change; a test asserts both a `live/**` and a `hud/**` file can name the log types. |
| **L.1** | `battleEvents` parsers | Every parser is **total**: fed `{}`, `{'@kind':'SkirmishCardsRevealed'}`, and a payload with `finalAttack: '5'` (a string), each returns `null` and **never throws**. Fed a **captured real payload** (V.1) it returns the typed value. The negative cases are the point — `RedactedEvent` is `{[field:string]: unknown}` (`events.ts:5-8`) and nothing else in three repos checks this (**H19**). |
| **L.2** | `projectBattleLog` | The window is scoped by `OrderTokenPlacedInBattle` → `BattleConcluded` on `(planet, areaIndex)`, and a tail whose head has been trimmed past the opening event yields a log flagged **truncated**, never one that pretends to be complete (**H15**). Events are consumed **sorted by `seq`**, proven by a test whose input array is deliberately out of arrival order (`orderRevealSignal.ts:148-159`'s measured reason). The function is pure: same input, same output, no store read. |
| **L.3** | `useCombatLog` | Re-running with an unchanged `eventTail` returns a **referentially identical** value (the H3 discipline; `liveReact.ts:374-384`'s cache is the pattern). Returns an empty log in mock mode. |
| **T.1** | The terminal latch | Given a reseed in which `projectBattle` goes from non-`null` to `null` **and** the log's window closed, the store enters a terminal state carrying the `BattleOutcome`; given `projectBattle → null` with **no** closing event in the window (a disconnect, a trimmed tail), it does **not** — it closes silently, because inventing an outcome is worse than showing none. |
| **L.4** | The resolution log surface | For a captured `SkirmishCardsRevealed`, both card faces render through the existing `<Card>`/`CardMarker` path (**not** a reimplementation) and both `finalAttack`/`finalHealth` are read from the event, asserted by a test that changes the event's numbers and sees the render change. **No number in this component is computed** — a grep test over the file for arithmetic on card values is the crude but effective guard (doc 01 §E.1). |
| **T.2** | Terminal mount + dismissal | After a battle concludes, the viewport **stays up** showing the outcome; the dismissal closes it and **no subsequent frame reopens it**. The map is byte-identical to before the battle opened (snapshot). |
| **T.3** | Mount | `CombatChrome` renders `CombatResolutionLog` and is otherwise byte-identical (snapshot); band heights are unchanged (**H7** — the log floats, it is not a sixth band). |
| **V.1** | Captured event bursts | A real server's event burst for one full skirmish resolution, one splash resolution and one battle conclusion are committed as JSON and `projectBattleLog` runs over each in a test. **Captured from both seats for the resolution burst** — that pair is what proves the reveal is genuinely unredacted and the placements genuinely are not. |

> ### ⚠⚠⚠ CORRECTION — T.1/T.2's two files already carry an interim fix; read doc 01 §D.3's CORRECTION first
>
> `src/live/liveReact.ts` (`useCombatLifecycle`) and `src/hud/combat/CombatViewport.tsx` — the two
> files this table gives to **T.1**/**T.2** — were **not untouched** when stage 2 begins. An urgent,
> narrower fix for D.2 point 1's crash (the viewport closing on the frame's own disappearance, which
> is a live-blocking defect, not a polish item) shipped ahead of stage 2 for exactly the reason F.1
> gives for staging this work at all — *"a battle that stalls with no explanation is not [a playable
> game]"*, and neither is one whose window vanishes on the player's own final click. Doc 01 §D.3's
> CORRECTION has the full account; the short version for THIS table:
>
> - `useCombatLifecycle` now returns `concluded: boolean`, a hook-local `useState` (not
>   `combatTerminalStore` — that file does not exist until **T.1** creates it), and no longer calls
>   `close()` when a frame disappears.
> - `CombatViewport` reads that return value and renders one small inline-styled banner — no outcome
>   content, honouring D.1's honesty rule with the narrowest possible means.
>
> **T.1/T.2 are not additive on top of this.** They REPLACE it: when `combatTerminalStore` lands,
> delete `useCombatLifecycle`'s `concluded` state and `CombatViewport`'s banner block in the same
> change that wires the store in, so there is exactly one "is the battle over" signal, not two that
> can disagree (in particular, the interim `concluded` flag has no disconnect/trimmed-tail check —
> it latches on ANY open→no-frame transition, which is narrower-but-safe for now and precisely what
> **T.1**'s log-window acceptance line above must correct).

### F.4 The retreat handoff — the one architectural decision stage 1 must make

**The problem, measured.** A retreat is reached through the **map**:
`live/hud/RetreatPicker.tsx:1-5` is *"opened by `liveGestures.submitAndReport` whenever a gesture
resolves to a `Retreat`"*, and that gesture is a unit drag *"keyed on the DESTINATION, not on which
unit was dragged"* (`liveGestures.ts:323`). `Retreat` is excluded from the live commands area with
the reason *"`BattleFrame` — has its own map gesture instead"* (`commandsArea.ts:231`). So the
destination — an area of the same planet, or across a route the player has a transport on
(`BattleDecider.java:2386-2403`) — is chosen **spatially, on the map the viewport is covering.**

Three options, one chosen:

| Option | Verdict |
|---|---|
| **(a) The viewport steps aside for the retreat.** On `pending.Retreat.side === viewerBattleSide`, the observer stops opening the viewport until the obligation clears. | **CHOSEN.** It is the only one that reuses the shipped flow whole. And it costs almost nothing at the end of a battle: `decideRetreat` calls `concludeBattle` **in the same call** (`BattleDecider.java:2430`), so the viewport would have nothing to come back to — stage 2's terminal state is what the player returns to instead. |
| **(b) Mount `RetreatPicker` over the viewport.** | Rejected. The picker is *"a checkbox list plus a tally"* (`RetreatPicker.tsx:6`) — the **second** half of the flow. Its first half is the map drag that picks the destination, and no amount of z-index makes an occluded map draggable. Showing the picker without the drag would offer a decision the player cannot complete. |
| **(c) Build a retreat surface inside the viewport.** | Rejected — the hookup guide's own named mistake, and `RetreatPicker.tsx:6-10`'s header already argues it at length (*"a second SURFACE rather than a second implementation of the rules"*). A third surface is not a third of those. |

**Consequences, stated so no milestone softens one:**

- The observer's open branch stops being unconditional. That is the **only** condition on it, it is
  derived from the frame (not from a diff, not from a `viewSeq` subscription), and it is **H18**.
  Iteration 9 §E.3 already anticipated the shape: *"the smallest honest form is a
  `dismissedUntilFrame` scalar in the observer — not a change to `close()`."*
- The **other** seat's viewport stays open and shows the stall banner naming who owes the retreat.
  It has nothing to do and should say so.
- The map's battle marker is still up while the retreat is being made (the frame is still open),
  which is correct and is what makes the handoff legible: *the battle is still there, you are being
  asked to move units on the map.*

> ### ⚠⚠⚠ CORRECTION (as built, R.1) — **option (a) was REJECTED and option (b) built instead. The
> ### table's verdict column is inverted, and the reason is the terminal latch, which did not exist
> ### when this section was written.**
>
> **The argument that chose (a) is the argument that now rules it out.** §F.4 dismissed (a)'s cost
> with: *"it costs almost nothing at the end of a battle: `decideRetreat` calls `concludeBattle` in
> the same call (`BattleDecider.java:2430`), so the viewport would have nothing to come back to —
> stage 2's terminal state is what the player returns to instead."* Both halves re-measured against
> `rulesEngine` HEAD before a line was written, and both hold — but they now compose the other way:
>
> | Fact | Verified | Consequence for (a) |
> |---|---|---|
> | `decideRetreat` ends in `Decided(concludeBattle(state, frame, events))` | `BattleDecider.java:2431` (the method spans `:2353-2431`) | A retreat is **the last act of a battle, always** — never mid-battle. Answering one *is* what makes the frame vanish. |
> | The latch fires only when a frame leaves the wire **while `combatStore.open` was already `true`** | `useCombatLifecycle`, `live/liveReact.ts` (the ⚠⚠⚠ CORRECTION in doc 01 §D.3) | A stepped-aside viewport is **closed at exactly that instant**, so `concluded` never flips. |
>
> Put together: (a) does not merely forgo the terminal state — **it defeats the latch that exists to
> provide one**, and it does so on every single battle that ends in a retreat, i.e. three of five
> outcomes. The player would answer his retreat on the map and be shown *nothing whatever* about how
> the battle ended; and because `useBattleAreaMarker` derives presence from `wireView` rather than
> from `open`, the battle marker vanishes with the frame too, so **the marker's reopen click has
> nothing left to reopen**. §F.4's own third bullet — *"the map's battle marker is still up while the
> retreat is being made"* — is true only up to the moment the retreat is submitted, which is the only
> moment that matters for getting back.
>
> **What shipped instead is option (b), narrowed until its objection disappears.** §F.4 rejected (b)
> as *"the picker is the SECOND half of the flow; its first half is the map drag that picks the
> destination, and no amount of z-index makes an occluded map draggable."* That is correct about the
> **map**, and irrelevant to the **question**: the destination does not have to be aimed at, it can
> be *asked for*, and `legal` already carries every answer. `LegalCommandGenerator.legalRetreats`
> (`:1538-1587`) enumerates the full cross product of every unit combination × every destination —
> each non-contested area of the battle's own planet, plus every area across a route the player has a
> transport on — so collapsing `legal` by `(route, destAreaIndex)` yields the destination list
> directly, with no derivation. As built:
>
> ```
>  [Choose where to retreat]      hud/combat/CombatRetreatPrompt.tsx      ← the only new UI
>    → commandBridge.matchRetreatDestinations(legal)   one representative per destination
>    → liveGestures.submitCombatRetreat → submitCombatCandidates
>        1 ⇒ submitAndReport · >1 ⇒ the shipped CommandChooser → submitChosen → submitAndReport
>    → submitAndReport's `Retreat` interception        (Iteration 6, unchanged)
>    → live/hud/RetreatPicker.tsx                      ⭐ THE SHIPPED PICKER, REUSED VERBATIM
>    → core's withRetreatUnits → submitRetreatFromPicker → submitDirect
> ```
>
> So the second half of the flow is answered by the component that already exists, on both the map
> path and this one — **H4 satisfied at the function, not at the shell**. The one genuinely new thing
> is the destination question, which had no surface anywhere in the viewport; `commandBridge.ts`'s own
> cloak-pair note said so in as many words (*"no viewport surface picks an area of the battle's
> planet today, and the map that could is occluded by the modal"*).
>
> **The layering needed no change, and that is worth writing down because it is what made (b) cheap.**
> Measured, not assumed: `RetreatPicker` and `CommandChooser` both render inside `.live-hud-root`,
> `z-index: 60` (`live/hud/LiveHud.css:11`); `.hud-combat-modal` is `--z-pop-raised` = 45
> (`CombatViewport.css:58`, `index.css:35`). **The live HUD has always floated above the combat
> modal.** The picker was reachable over an open viewport the whole time — the only thing missing was
> a way to ask the destination question.
>
> **Consequences that replace the three bullets above:**
>
> - **The observer's open branch stays unconditional, and `liveReact.ts` is not touched at all.**
>   **H18 does not arise** — there is no suppression to race with a reseed. (It is still asserted, in
>   its inverted form, across two consecutive reseeds: `CombatViewport.test.tsx`'s *"the viewport is
>   NEVER suppressed while a retreat is owed"*.) This also resolves doc 01 §D.2 point 3 — *"a way to
>   not fight §F.4"* — by removing the fight rather than mediating it.
> - **`Retreat` MOVED from `CONSOLE_ONLY_BATTLE_COMMANDS` to `VIEWPORT_DRIVEN_BATTLE_COMMANDS`**, and
>   `BattleCommandSurface`'s `'map'` now has no users. It had to: the stall banner and the new prompt
>   are the **same surface** rendering under the **same condition**, so leaving the row would have
>   printed *"retreat units out of the contested area — use the map"* beside a working button. Two
>   tests that pinned the old classification are inverted, each carrying its own CORRECTION —
>   `commandBridge.test.ts`'s *"Retreat is the ONE battle command delegated to the map"* and
>   `CombatCommands.test.tsx`'s *"a retreat points at the MAP"*. ⚠ **`CombatCommands.test.tsx` is
>   S.3's file, not R.1's** — a one-test surgical edit, forced by a deliberate behaviour change, and
>   recorded here because §F.2 says every file has exactly one owning milestone.
> - **The map gesture is untouched and still works.** It remains the path for a player who dismissed
>   the viewport by hand, and for that player the marker's click is a sufficient way back in, because
>   the frame is still live for as long as the retreat is owed.
> - **The other seat is unchanged**: it has no `Retreat` in `legal`, so it gets no prompt, and the
>   bar's waiting line already covers it.

> ### ⚠⚠⚠ SECOND CORRECTION (as built, R.2 — the destination pick) — **(a) AND (b) are BOTH
> ### superseded. The table now has no correct row: the answer is "hide, don't close."**
>
> **The maintainer, on R.1 as shipped:** *"'Choose where to retreat' should open the map instead of
> selectable buttons."* That is a rejection of option (b) as narrowed above — the destination-as-a-
> list — and it is right on the merits: a retreat destination is a **place** (an area of the
> battle's own planet, or an area across a route the player has a transport on,
> `BattleDecider.java:2386-2403`), and a chooser row spelled `"Retreat · route 3 · area 2"` is a
> label standing in for a place the player is already looking at.
>
> **But (a) does not come back, and the CORRECTION above is exactly why.** Everything in it holds
> unchanged: `decideRetreat` ends in `concludeBattle` in the same call, and `useCombatLifecycle`
> latches only if `combatStore.open` was `true` at that instant. So the two options as stated are a
> genuine dilemma — **and both of them were wrong about the same thing.** They each assumed that
> reaching the map means the viewport must be CLOSED (or never opened). It does not:
>
> | | (a) as written | (b) as built (R.1) | **(this task)** |
> |---|---|---|---|
> | Destination chosen | on the map | in a chooser list | **on the map** |
> | `combatStore.open` during the choice | **`false`** | `true` | **`true`** |
> | Terminal latch fires | **no** | yes | **yes** |
> | Maintainer's ask satisfied | yes | **no** | **yes** |
>
> **The synthesis: the viewport stops PAINTING and stops INTERCEPTING, and stays open.**
> `visibility: hidden` on `.hud-combat` plus `pointer-events: none` on the modal panel — which is
> not a new mechanism but the shipped `.hud-modal--placement-drag` recipe (`hud/common/Modal.css`,
> Iteration 4: fade a panel back so the 3D board behind it is usable) applied for a second reason.
> `visibility: hidden` is the load-bearing half: a hidden subtree is un-hit-testable **regardless of
> any descendant's own `pointer-events: auto`**, and `.hud-combat__retreat`,
> `.hud-combat__commands`, `.hud-combat-hands` and `.hud-combat-modules` all set exactly that.
> Nothing unmounts — no `<Canvas>` teardown, no GL context loss, no reloaded OBJs, no lost camera.
>
> As built:
>
> ```
>  [Choose where to retreat]        hud/combat/CombatRetreatPrompt.tsx     (button, unchanged)
>    → liveGestures.beginRetreatDestinationPick()      ARMS the pick; nothing writes `open`
>    → CombatViewport adds `hud-combat-modal--picking` and mounts <CombatRetreatPickBar/>
>        …outside the hidden subtree, because it carries Cancel
>    → scene/map/RetreatDestinationMarkers.tsx         every offered area lights up, clickable
>        candidates via commandBridge.matchRetreatDrop — the ITERATION 6 MAP-DRAG MATCHER, reused
>        with no dragged unit (its own documented degrade) and battlePresence() as the source planet
>    → liveGestures.submitRetreatDestination(planet, area)   ends the pick; the viewport returns
>    → submitCombatCandidates: 1 ⇒ submitAndReport · >1 ⇒ the shipped CommandChooser
>    → submitAndReport's `Retreat` interception        (Iteration 6, still unchanged)
>    → live/hud/RetreatPicker.tsx                      ⭐ THE SHIPPED PICKER, STILL UNTOUCHED
> ```
>
> **What is genuinely new is one boolean.** `retreatPickArmed`, a module-scope flag in
> `liveGestures.ts` with a `useSyncExternalStore` pair (`combatReseedEpoch`'s own shape, for the same
> reason: it must be readable from BOTH `hud/combat/**` and `scene/map/**`). Its snapshot is
> deliberately `armed AND legal still offers a retreat`, so a pick can never outlive the offer it was
> aiming at — the reseed that answers a retreat is also the one that empties `legal`, and a viewport
> hidden forever over a concluded battle would be this task's own version of the bug it fixes.
> `combatStore` is not touched; the §E reseed is still its only writer.
>
> **Acceptance, as asserted** (`CombatViewport.test.tsx`'s *"destination pick: HIDDEN, never
> CLOSED"*, `CombatRetreatPrompt.test.tsx`, `scene/map/RetreatDestinationMarkers.test.tsx`):
> entering the pick sets the hide class **while `combatStore.open` stays `true`** (asserted
> directly, because the latch depends on it and on nothing else); the offered areas — and only those
> — are lit and clickable, and a click selects the server's own command (`toBe` from `legal`) and
> continues into the **shipped** `RetreatPicker`; Cancel and Escape both return to the viewport with
> nothing submitted; **the latch still fires** when the retreat concludes the battle and the
> concluded viewport reappears; the destination click stops propagation on both `onPointerDown` and
> `onClick` and never reaches the area ring's own handler (**H-N1**); a spectator gets no prompt, and
> therefore no board affordance either, since arming is the only thing that lights an area.
>
> **`RetreatPicker` is still untouched** — not edited, not wrapped, not imported by anything this
> task owns. H4 holds at the same seam it always did.

> ### ⚠⚠⚠ THIRD CORRECTION (as built, R.3 — the click submits, when it can) — **the picker hop
> above was itself over-built for the ORDINARY case, and this is not a fourth surface.**
>
> The maintainer, on R.2 as shipped: *"clicking that area should be enough — the units should
> automatically be moved to that area then."* Every click above still lands in `RetreatPicker` for a
> second, WHICH-UNITS step — even on the destinations where there is only ever one possible answer.
> Re-measured against `LegalCommandGenerator.legalRetreats:1538-1587`: a `BTL-BG-290` full mandatory
> retreat has `requiredCount === ownUnits.size()`, so `combinations(n, n)` has exactly one member —
> one raw candidate per destination, naming every retreating unit already. A `BTL-BG-260`
> excess-only retreat can have `requiredCount < ownUnits.size()`, so `C(n, k) > 1` same-size
> combinations survive with no "largest" one to prefer — a real choice, genuinely unanswerable by a
> single click, and `RetreatPicker` still answers it, unchanged. **A full-set candidate does not
> always exist, and this task does not invent one for the case where it doesn't** — R.3's own row in
> §F.3 carries the file list. The split lives entirely in `liveGestures.submitRetreatClick`, one
> layer below the map component, which is why `RetreatDestinationMarkers.tsx` needed only a
> one-line call-site swap rather than new UI.

> ### ⚠ On (c), for the record
>
> (c) — *"build a retreat surface inside the viewport"* — remains rejected and what shipped is not
> it. (c) means a third implementation of the retreat *rules*; what shipped drives core's own
> `retreatUnitChoices`/`withRetreatUnits` through the existing `RetreatPicker` component, adding no
> rules and no second editor. The distinction is exactly the one `RetreatPicker.tsx:6-10` draws for
> itself: **a second surface for the destination question, not a second implementation of anything.**

### F.5 Waves and the dependency graph

```
── STAGE 1 ──────────────────────────────────────────────────────────────────────
W0   S.0  state/combatTypes.ts — the declarations  ──────────►  (1 agent, blocks all)
       │
W1     ├─► S.1  projectBattle carries pending/splash   ┐
       ├─► S.2  battleAffordances (new)                │  3 agents, fully parallel
       └─► S.4  commandBridge — six matchers           ┘
               │
W2             ├─► C.2  combatChoice (pure)     ┐  2 agents
               └─► S.3  CombatCommands bar      ┘  ⚑ S.3 alone makes every stall legible
                       │
W3     ┌───────────────┴──────────────────────────────────┐
       │ C.3 liveGestures + liveReact   C.1 ChoiceOverlay │  4 agents,
       │ C.5 staging pickable           K.1 cancel gate   │  one file (or pair) each
       └───────────────┬──────────────────────────────────┘
                       │
W4             ├─► C.6  CombatScene mounts the overlay   ┐  2 agents
               └─► R.1  the retreat handoff              ┘
                       │
             ⚑ LIVE RUN #1 (§G) — HERE. The first point a battle can be finished.
                       │
W5             ├─► X.1  fixtures        ┐  2 agents
               └─► X.2  store           ┘
                       │
                 ── MERGE STAGE 1 ──  (ownership resets, §F.1)
                       │
── STAGE 2 ──────────────────────────────────────────────────────────────────────
W0   L.0  state/combatLogTypes.ts  ─────────────────────────►  (1 agent, blocks all)
       │
W1     └─► L.1  battleEvents parsers  ─────►  L.2  projectBattleLog   (serial: L.2 needs L.1)
                       │
W2             ├─► L.3  useCombatLog     ┐  2 agents
               └─► T.1  terminal latch   ┘
                       │
W3             ├─► L.4  CombatResolutionLog  ┐  2 agents
               └─► T.2  terminal mount        ┘
                       │
W4             ├─► T.3  CombatChrome mounts the log  ┐  2 agents
               └─► V.1  captured event bursts        ┘
                       │
             ⚑ LIVE RUN #2 (§G) ─► closing phase (§F.7)
```

**Practical sizing.** Stage 1's **S.3 is the highest value per hour in the whole plan** and it is in
W2: a battle that stalls with an explanation is finishable through the console, which is the
difference between "unplayable" and "ugly". Ship it early and do not let it slip behind the chooser.
W3 is where stage 1's wall-clock goes. Stage 2's **L.1 is deceptively large** — a total validating
parser for nine event kinds against an untyped bag, with the negative cases carrying most of the
weight (**H19**).

**No wave in this plan has a deliberate breakage.** Iteration 9's W3→W4 signature change
(`../iteration9/02-milestones.md` §4.2) has no analogue here: every stage-1 addition is additive to a
type or an append-only section. If a milestone finds itself needing to break a signature, that is a
plan error — write a `CORRECTION`.

### F.6 Hazards

Carried forward with their original numbers; **H14–H21** are new.

| # | Hazard | The rule |
|---|---|---|
| **H1** | **The sibling `../ui-console` checkout.** `package.json` resolves `sc-console` as `file:../ui-console` with a `prebuild` rebuild. An agent leaving it on a branch breaks **every other agent's build** with confusing `TS2741`s. | **This iteration touches it nowhere.** Doc 01 §C's row-13 box argues the one case for it (typed battle-event shapes) and **rejects it** for stage 2. Any diff under `../ui-console` is out of scope, full stop. `git -C ../ui-console status` is on the DoD checklist. |
| **H3** | **A zustand selector that allocates.** Iteration 7 shipped one and got a **blank page on every load** — crash-class, invisible to the whole unit suite. | Live, and **stage 2 makes it worse**: `useCombatLog` scans a 200-entry array. It **must** sit behind the single-entry identity cache `liveReact.ts:374-384` already establishes for `useLiveOrderReveal`, and `eventTail` is replaced by identity on every append (`consoleStore.ts:249`), so a naive `useMemo([eventTail])` re-projects on **every event in the game**, not every battle event. L.3's acceptance line is the guard. |
| **H4** | **"Reuse X" read as "reuse the outermost shell".** Iteration 7 reimplemented a staging area with text labels where real 3D renderers existed; the owner found it in live play. | Every reuse here names the function: `submitAndReport`, `submitDirect`, `reportUnitDropMiss`, `toastLinesForOutcome`, `StagingTile`, `Card`/`CardMarker`, `combatSlots`, `BattleProjectionIndex.unitIdByCombatUnitId`, `orderRevealSignal`'s cache shape. **State in the commit message which of them the milestone routes through.** |
| **H7** | **The camera fit vs. band 4.** `combatSceneLayout.ts`'s five camera constants were numerically re-solved twice against a live-measured band-3 window and are **frozen**. | Frozen for a third iteration. The chooser overlay and the resolution log both **float** — absolutely positioned, taking no flow space, exactly as `CombatCommands` does (`CombatCommands.tsx:58-62`). A sixth band would shrink band 3 and invalidate the fit. ⚠ Real battles reach row counts the prototype never rendered; `COMBAT_CAMERA_DISTANCE_MAX = 21` *"still binds at 6 rows"*. **Record the symptom, do not retune.** |
| **H12** | **Dangling unit ids crash the render.** A resolved skirmish names destroyed units; `supportersBySide`/`sideOfUnit` throw, from inside `CombatViewport`'s `useMemo`. Blank page, invisible to a suite whose fixtures are internally consistent. | Iteration 9 built both guards (`projectBattle.ts:64-85` and X.2's degrades). **This is the first iteration in which they are actually exercised**, because it is the first in which resolution runs. Every stage-1 fixture at `RESOLVE_SKIRMISHES` must name at least one destroyed unit, or the guards go on being untested in the situation they exist for. |
| **H-N1** | **Click propagation through stacked pickable meshes.** The battle marker sits on the same raycast column as the area's order ring; without `stopPropagation` on **both** `onPointerDown` and `onClick`, one click does two things. | Live and **newly relevant**: `CombatChoiceOverlay`'s click meshes sit on the same ground plane as `CombatSkirmishClickTargets`' row meshes. A click meant to pick a casualty must not also submit a `ResolveSkirmish`. C.1's acceptance needs the spy-based regression test **MK.5** established, not a comment. |
| **H14** *(new)* | ⚠⚠ **The battle log becoming a second update path.** Hookup guide §2.4 forbids a second writer of game state; `liveWiring.ts:2-5` inherits *"no client-side event folding"* wholesale. A log that starts by narrating and ends by deciding has crossed a line nobody will notice at review time. | **The line, enforceable:** nothing from the log may ever be an input to a gesture, a gate, a projection, or a `combatStore` write. Concretely forbidden: reading `finalAttack` to enable a button; writing a revealed `CardId` into `CombatState.skirmishes[i]` to "make the board show it"; inferring a unit's position from `UnitMoved`. **A milestone whose diff has the log on the left-hand side of an assignment into any store other than the log's own has failed.** |
| **H15** *(new)* | **The event tail is lossy by construction and looks complete.** `EVENT_TAIL_CAP = 200` (`consoleStore.ts:53`), trimmed from the head (`:250-252`), cleared by `connect()` (`:185-196`), best-effort rehydrated from `localStorage` (`:205, 214, 220`). | **A missing event means "not in my window", never "did not happen."** `projectBattleLog` returns a `truncated` flag whenever its window's opening event is absent, and the surface says so in words. L.2's acceptance line pins it. Nobody raises the cap to "fix" this — the cap protects the feed, and a long battle genuinely can exceed it. |
| **H16** *(new)* | **Four pending facets read as four components.** They are three shapes (doc 01 §A.5) and two of the three are the same one. | One `CombatChoiceOverlay` with three bindings. A second chooser component in the diff is a failed milestone. ⚠ The corollary also holds: **do not over-unify** — the cloak decision is a *destination + decline*, not a unit pick, and forcing it into the unit chooser would offer the wrong gesture. |
| **H17** *(new)* | ⚠⚠ **Keying the stall on `pendingDecision`.** It is `frame.pending !== null` and **three of the five stalls have `pending === null`** (doc 01 §A.2). A milestone that reuses iteration 9's boolean ships a blank bar at step 8 — the exact defect this iteration exists to fix, reintroduced by an agent following the older plan. | S.0 **deletes** `pendingDecision` from the type rather than leaving it beside the real shape. S.3's acceptance includes a test that fails if the banner keys on it. |
| **H18** *(new)* | **The retreat handoff fighting the lifecycle observer.** The observer's open branch is unconditional by design (`../iteration9/02-milestones.md` §E.2: *"no `prevRef`"*). Suppressing it for a retreat is the first conditional it has ever had. | The condition is derived from the **current** frame (`pending.Retreat.side`), never from a diff of the previous one. R.1's acceptance asserts across **two consecutive reseeds**, because a one-frame test cannot tell a suppression from a race. |
| **H19** *(new)* | ⚠⚠ **`RedactedEvent` is `{[field: string]: unknown}` and nothing in three repos checks a field name.** `events.ts:1-8`; `wireManifest.test.ts` diffs event **names** only. This is the same coverage hole that let `CardPlacement.faceUp` be wrong for a whole iteration (iteration 9 **H13**). | Every parser in L.1 is **total and validating**, returns `null` on any unrecognised shape, and has a test against a **captured real payload** (V.1). ⚠ **A confident wrong number is worse than a blank** — `RetreatPicker.tsx:19-27` already reasoned exactly this way about the overflow count and chose silence. Follow it. |
| **H20** *(new)* | **Two live iterations, one file.** Iteration 9's `X.1`–`X.4`, `B.4`–`B.8`, `V.1`, `MK.6` are unstarted and `X.1` owns `state/combatTypes.ts`. | §F.1. **Iteration 10 W0 waits for iteration 9's merge**; stage 2 waits for stage 1's. Before reporting a conflict: `git log --oneline` and check whether the owning milestone has landed. |
| **H21** *(new)* | **Arrival order ≠ `seq` order.** `consoleStore.eventTail` *"merges a POST /api/commands response with the SSE stream and only guarantees seq-dedup, not arrival order"* — `orderRevealSignal.ts:148-150`, a measured in-repo note. | `projectBattleLog` **sorts by `seq` before its forward pass**, exactly as `liveOrderRevealSignals` does (`:160`). L.2's acceptance feeds a deliberately out-of-order array. An unsorted forward pass would attribute a reveal to the wrong skirmish and look plausible. |

### F.7 Definition of done, per milestone

- [ ] `npm run build` exits 0, `npm run lint` prints nothing, `npm test` all passing
- [ ] `git -C ../ui-console status` clean and on `main`, and `git -C ../rulesEngine status` clean —
      **this iteration owns neither** (**H1**)
- [ ] Only files this milestone **owns** (§F.2) are modified
- [ ] Every new pure module has a colocated test; every new matcher has a `commandBridge.test.ts` case
- [ ] **Reuse check (H4):** state in the commit message which of `submitAndReport` / `submitDirect` /
      `reportUnitDropMiss` / `toastLinesForOutcome` / `StagingTile` / `Card` / `CardMarker` /
      `combatSlots` / `BattleProjectionIndex` this milestone routes through
- [ ] **No-rulebook check (R6):** the diff computes no combat value, no winner, no candidate set that
      did not come out of `legal`, and no outcome
- [ ] **No-second-update-path check (H14):** nothing from the log is assigned into any store but the
      log's own; no new `viewSeq` subscription; no diff of a previous `CombatState`
- [ ] `src/live/importBoundary.test.ts` and `src/console/importBoundary.test.ts` pass **unmodified**
- [ ] Any disagreement found between this plan and the code is written back as a `CORRECTION` block
      **in the same commit** (**H6**, iteration 7's convention)

### F.8 The closing phase

Against the integration branch, three passes, each its own agent and commit — unchanged in shape
from iterations 8 and 9:

1. **Test audit** — is every §F.3 acceptance line actually asserted, or merely claimed? Iteration 6's
   audit found milestones whose tests tested a neighbouring thing; iteration 8's found
   `COMBAT_UNIT_FACING` asserted **against itself**.
2. **`live-verification.md`** — §G run for real, written up **including what did not work**.
3. **Docs sync** — `docs/design/ui-design/15-combat-viewport.md` gains §15.10 (the pending system)
   and §15.11 (the resolution log and its event dependency); a new `08-deviations.md` in this
   directory; a paragraph into `docs/design/summarization.md` with the **re-measured** test count;
   and — because this is the repo's first event-reading UI outside `console/**` —
   **`docs/ui-element-hookup-guide.md` §2.4 gains an explicit sub-section** stating what a narration
   read is and why it is not the forbidden second update path (README **R3**). That is the single
   most valuable doc change in this iteration: without it, the next feature that wants an event
   either reinvents this argument or, worse, folds events into state.

---

## §G — Verification, and what will remain unverified

### G.1 The problem, restated and worse than last time

> *"**No Java server was started and no two-seat game was driven.** … Acceptance box 41 (\"A live
> two-seat run completed…\") remains open."* — `../iteration6/live-verification.md:6, 23`

**A two-seat live run has never happened in this repository.** Combat is 1v1 by rule (`CBT-BG-010`).
Iteration 9 confronted this and could still fall back on *"one seat can drive most of it"*.
**Resolution removes that fallback**: `decideResolveSkirmish` refuses anyone but
`frame.attacker()` (`BattleDecider.java:1184-1187`), and the interesting pending facets are answered
by the *defender* (`ChooseSkirmishTarget` is the side whose unit is about to die). **You cannot see a
skirmish resolve without two seats acting.**

### G.2 Three tiers, in ascending cost. Tier 1 is mandatory.

**Tier 1 — captured event bursts (milestone V.1). Mandatory; blocks the closing phase.**
Start the Java server. Drive one game to a battle by whatever route is cheapest — **the console
panel's `DoMenu` can issue every one of the 25 battle commands today** (it applies no filter of its
own; verified: `grep 'EXCLUDED|exclude|filter' src/console/menuNav.ts src/console/DoMenu.tsx`
returns only an unrelated auto-refresh comment), and the `battle` screen auto-selects whenever the
top frame is a `BattleFrame` (`screenSelection.ts:32-33`). Capture, from `/api/view`'s stream:
- one full skirmish resolution burst (`SkirmishCardsRevealed` → `UnitDestroyed`* → `SkirmishResolved`),
- one paused resolution (a `ChooseSkirmishTarget` or a cloak withdrawal),
- one splash resolution,
- one battle conclusion (`BattleStepAdvanced` → `BattleOutcomeDetermined` → `BattleConcluded`).

Commit them under `src/live/projection/__fixtures__/` (`galaxySetup.json` is the precedent for a
committed captured artifact) and run `projectBattleLog` over each. **Capture the resolution burst
from both seats** — that pair is the only thing that proves the reveal is genuinely unredacted while
the placements genuinely are not, and it is the only artifact that can catch the *next* `faceUp`.

**Tier 2 — one browser, two seats, seat-switching. The realistic primary run.**
`consoleStore.activeSeat` supports switching and `resetView` (`consoleStore.ts:302`) clears the view
on a seat change, so the projection re-runs.

| # | Step | Expected |
|---|---|---|
| 1 | Mobilize into an enemy-held area | The viewport **opens by itself** at `START_OF_BATTLE_ABILITIES`. |
| 2 | Read the commands bar | A **Pass** button — not a blank bar. (doc 01 §A.7; the pre-S.3 behaviour is a dead modal.) |
| 3 | Pass on both seats | Cards are drawn, the step reaches `ESTABLISH_SKIRMISHES` on its own. |
| 4 | Play turns 1–5 | Iteration 9's script, steps 3–10, unchanged. |
| 5 | Resolve a row that needs no choice | Cards vanish, the row dims, a unit disappears from the board. **Nothing explains what happened** — that is stage 1's accepted state and stage 2's whole point. |
| 6 | Resolve a row that needs a target choice | The defender's candidate units **highlight in the scene**; clicking one submits `ChooseSkirmishTarget`. ⚠ Also check the opponent's card is **visible** for exactly this window (doc 01 §E.2 fact 2) and goes away after. |
| 7 | Reach a splash | The bar explains the wait even though `pending` is `null` (**H17**). The chooser reaches a unit in **no** skirmish. |
| 8 | Reach a retreat | The viewport **steps aside**; the map's retreat drag + `RetreatPicker` work; the viewport does not reopen. (**H18**) |
| 9 | Let the battle conclude | **Stage 1:** the viewport closes; the map is exactly where it was. **Stage 2:** the outcome is on screen and stays until dismissed. |
| 10 | ⚑ Count the perceptible pauses | Iteration 9's **H10** measurement, now across a longer flow. Write the number down. |
| 11 | Look at the event feed beside the viewport | Every fact the log claims is in the console's own narration. If they disagree, the **log** is wrong. |

> ### ⚠⚠ **A limit of tier 2 that must be written down, because it is not obvious and it invalidates
> ### one specific claim.**
>
> `consoleStore.eventTail` is **not per-seat**. `resetView` — the thing a seat switch calls — clears
> `view`/`viewSeq` and *"deliberately does **NOT** touch `eventTail`: the event feed is a single,
> monotonic, seq-deduped accumulation across every seat's stream for the whole connection"*
> (`consoleStore.ts:177-184`, impl `:302`). And `appendEvent` drops any event whose `seq` is `<=` the
> newest already held (`:247-248`).
>
> **So in a seat-switching run the tail holds whichever seat's redaction of a given `seq` arrived
> first, and the other seat's version is silently discarded.** For the unredacted battle events
> (`SkirmishCardsRevealed`, `BattleOutcomeDetermined`, `UnitDestroyed`) that is harmless — both seats
> see identical payloads. For `StandardCardPlaced` it is not. **Therefore tier 2 cannot verify
> per-seat redaction of the log at all**, and a tier-2 run that "looks right" proves nothing about
> it. That verification lives entirely in V.1's two-seat capture, which is why V.1 is mandatory and
> why it captures the same burst twice.

**Tier 3 — two browsers, two real seats, concurrently.** The only thing tier 2 cannot show: seat A
acting while seat B's tab is open, and B's viewport updating with nobody touching B. For this
feature it is also the only way to see the reveal from the losing side in real time.
**Attempt it. If it does not happen, say so in `live-verification.md` in those words.** Iteration 6's
honesty is the standard and a fourth consecutive silently-skipped two-seat run would be worse than a
fifth honest failure.

### G.3 What will remain unverified, stated in advance

So the closing report can be checked against this list rather than written to flatter it:

1. **Concurrent two-seat behaviour**, unless tier 3 actually happens.
2. **Per-seat redaction of the battle log**, except through V.1's captured pair (§G.2's box).
3. **Rare pending facets.** `awaitingEndOfDestroyChoice` needs Spawn Broodling in play;
   `awaitingCancelReplacement` needs Hallucination; `awaitingCloakWithdrawal` needs a cloaked
   undetected unit with a legal destination. Reaching all three in one driven game is unlikely.
   **The honest substitute is a fixture per facet plus a captured payload where one can be obtained**
   — and saying which were only ever seen as fixtures.
4. **`ATTACKER_WINS_BY_DEFENDER_ASSIST`** (`BTL-BG-290`'s Assist exception) — it needs every one of
   the defender's survivors to print Assist. Almost certainly fixture-only.
5. **The 200-event cap being hit by a real battle.** Nobody has measured how many events a long
   battle emits. **Measure it in tier 2 and write the number down** — if a six-row battle approaches
   200, **H15**'s truncation path stops being theoretical.
6. **The camera at 6+ rows** (**H7**). Expect a complaint; file it, do not fix it.

### G.4 If you are the first agent on this

1. Read [`README`](./README.md), then [`01`](./01-resolution-and-pending.md), then §F.1 above.
2. **Run the verify list.** Ten minutes, and it is how you find out whether the plan still describes
   three repos:

| Claim | Check | Expected at plan time |
|---|---|---|
| Iteration 9 has merged | `git log --oneline \| head -30` | `X.1`–`X.4`, `V.1`, `B.4`–`B.8` all present (**H20**) |
| `pendingDecision` is still a bare boolean | `grep -n pendingDecision src/live/projection/projectBattle.ts` | `:148`, `:307` |
| Step 2 has no auto-skip | `grep -rn drawCombatCardsForBattle ../rulesEngine/src/main/java` | **exactly one** call site (doc 01 §A.7) |
| `applySkirmishCardsRevealed` is still a no-op | read `../rulesEngine/src/main/java/engine/reduce/applier/BattleApplier.java:203-207` | `return state;` |
| `RedactedEvent` is still untyped | `sed -n '1,10p' ../ui-console/src/core/model/events.ts` | `[field: string]: unknown` (**H19**) |
| The event tail is still reachable from `live/**` | `grep -n useConsoleStore src/live/liveWiring.ts` | a real import (**R3**) |
| `orderRevealSignal` still sorts by seq | `grep -n 'sort' src/live/projection/orderRevealSignal.ts` | `:159` (**H21**) |
| There are still no dice | `grep -rniE 'dice\|\bd6\b' ../rulesEngine/src/main/java` | no combat hit (**R1**) |
| Baseline test count | `npm test` | re-measure; **211 files / 4366 tests** at plan time, with iteration 9 mid-wave |

3. If any row disagrees, **write a `CORRECTION` block into the plan doc in the same commit** that
   acts on the new truth. Three iterations in a row have found the plan wrong about something
   load-bearing; the convention is what keeps that cheap.
