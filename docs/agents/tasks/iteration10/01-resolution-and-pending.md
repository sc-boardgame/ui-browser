# 01 — The pending-decision system, resolution, and what the viewport cannot show

Every claim below is measured against `rulesEngine` at `7794f23` (the SHA `../server/.engine-ref`
pins), `../ui-console` on `main`, and this repo's working tree at plan time. Where something is
inferred rather than read, it says **[hypothesis]**.

---

## §A — The pending-decision system

### A.1 The shape: two variants, and four **concurrent** facets on one of them

```java
// rulesEngine/src/main/java/engine/state/PendingBattleDecision.java:49-54, verbatim
record SkirmishResolution(
        int skirmishIndex,
        PSet<BattleSide> awaitingCancelReplacement,
        PSet<BattleSide> awaitingTargetChoice,
        PMap<BattleSide, UnitId> awaitingCloakWithdrawal,
        Optional<BattleSide> awaitingEndOfDestroyChoice
) implements PendingBattleDecision
```
```java
// :126
record Retreat(BattleSide side, int requiredCount) implements PendingBattleDecision
```

The wire mirror is faithful, field for field
(`../ui-console/src/core/model/view.ts:170-189`), and `BattleFrame.pending` is
`PendingBattleDecision | null` (`view.ts:234`; engine `Frame.java:361`).

**The single most important structural fact, and the file says it in its own Javadoc
(`PendingBattleDecision.java:14-22`): the four fields are *concurrent facets, not alternatives*.**
One `decide` call can open a cloak-withdrawal pause for one side and a target choice for the other,
on the same `skirmishIndex`, simultaneously. There is at most **one** `PendingBattleDecision` open
per battle, and `Frame.BattleFrame` exposes two narrowing accessors —
`resolvingSkirmish()` (`Frame.java:461-464`) and `pendingRetreat()` (`:470-473`).

Any UI that models this as a five-way enum, a modal stack, or one-question-at-a-time is modelling
the wrong thing. It is **one record with four independently-populated slots**, and the viewport may
have to offer two different gestures to two different seats off the same object.

### A.2 The five ways a battle stalls — and only two of them set `pending`

This is the table iteration 9 did not have. `pendingDecision: boolean`
(`projectBattle.ts:307`) covers rows 1 and 2 and nothing else.

| # | Stall | `frame.pending` | Where the state actually lives | Who owes | Evidence |
|---|---|---|---|---|---|
| 1 | Step 7 skirmish resolution — up to four facets at once | `SkirmishResolution` | `frame.pending` | per facet, see §A.3 | `PendingBattleDecision.java:49-54` |
| 2 | Step 9 retreat | `Retreat` | `frame.pending` | `pending.side` | `:126`; raised `BattleDecider.java:2218` |
| 3 | **Step 8 splash casualty** | **`null`** | derived per call from `frame.triggeredSplash` | the side named by the next `TriggeredSplash` entry | `BattleQuery.nextSplashEntry:294-303`; `autoTransitionSplash` returns `List.of()` when candidates exist — *"a real decision is owed"* — `BattleDecider.java:534-536` |
| 4 | **Adaptive Strategy draw** | **`null`** | `frame.pendingAdaptiveDraw` | `draw.side` | `Frame.java:366`; `decideChooseAdaptiveStrategyCard` has **no step guard at all**, `BattleDecider.java:1058-1075` |
| 5 | **Steps 2 and 3** | **`null`** | `frame.awaiting` | `frame.awaiting` | §A.7 |

> ### ⚠⚠ Row 3 is the one that will bite. `RESOLVE_SPLASH_DAMAGE` is an **auto-transitioning** step
> ### that silently stops.
>
> `autoTransition` (`BattleDecider.java:506-517`) runs to a fixed point inside
> `Decider`'s own loop (`Decider.java:120-126`, capped at `MAX_AUTO_TRANSITION_ITERATIONS = 500`,
> `:95`). Step 8's arm, `autoTransitionSplash` (`:528-539`), does one of three things: conclude the
> battle, auto-resolve an entry with no eligible casualty, **or return `List.of()` — no events at
> all — because a `ChooseSplashCasualty` is owed.** From the client's side that is indistinguishable
> from "nothing is happening": `pending` is `null`, `awaiting` is stale from step 6, `step` is
> `RESOLVE_SPLASH_DAMAGE`, and the only thing that moved is `frame.triggeredSplash`, which
> `projectBattle` **drops** (`projectBattle.ts:40`).
>
> Today's viewport in that state: `actingBattleSide` returns `null` (`combatModel.ts:266`),
> `CombatCommands` returns `null` (`CombatCommands.tsx:206`), the click targets self-gate off, and
> **the player sees a full-screen board with no controls and no explanation, forever.** Iteration 9
> §C.5 anticipated the symptom by step and prescribed a message; it did not know row 3 exists as a
> distinct class, and `pendingDecision` will read `false` throughout.

### A.3 Facet by facet — the question, the command, the event, the surface

| Facet | Rule | What it asks the player | Answered by | Raised by | Applier |
|---|---|---|---|---|---|
| `awaitingCancelReplacement` (`PSet<BattleSide>`) | `KEY-BG-050` | *"Your standard card was canceled (Hallucination). Place a replacement standard card."* | **`PlaceStandardCard`** or `PlaceCombatCardFromDeck` — routed through `currentCardPlacementContext` (`BattleDecider.java:2661-2697`), which admits `RESOLVE_SKIRMISHES` when `pending.awaitingCancelReplacement.contains(side)` | `Event.CancelReplacementAwaited` (`Event.java:1806`), emitted `BattleDecider.java:1205` | `BattleApplier.java:321`; narrowed by `applyCancelReplacementFulfilled` `:330` |
| `awaitingTargetChoice` (`PSet<BattleSide>`) | `GVF-BG-040` | *"Your front-line unit cannot be hit but one or more of your supporting units can. Pick which of **your own** units dies."* | **`ChooseSkirmishTarget(order, skirmishIndex, target: UnitId)`** — `Command.java:752`, decided `BattleDecider.java:1251` | `Event.SkirmishTargetChoiceAwaited` (`Event.java:1741`), emitted `:1236`, re-emitted `:1303` | `BattleApplier.java:212` |
| `awaitingCloakWithdrawal` (`PMap<BattleSide, UnitId>`) | `KEY-BG-020` | *"Your cloaked, undetected `<unit>` would die. Withdraw it to another area, or decline and leave it."* — the **unit is named by the server**; the player picks a destination or declines | **`WithdrawCloakedUnit(order, skirmishIndex, destAreaIndex)`** (`Command.java:802`, decided `:2477`) or **`DeclineCloakWithdrawal(order, skirmishIndex)`** (`:813`, decided `:2522`) | `Event.CloakWithdrawalAwaited` (`Event.java:1841`), emitted `BattleDecider.java:1502` | `:349`; narrowed by `applyCloakWithdrawalResolved` `:361` |
| `awaitingEndOfDestroyChoice` (`Optional<BattleSide>`) | `BTL-BG-210` | *"The opponent's Spawn Broodling triggered. Choose one of **your own** eligible ground units as a casualty."* — the field holds the **ability owner's** side, so the actor is its *opponent* | **`ChooseEndOfDestroyUnitsCasualty(order, skirmishIndex, target: UnitId)`** — `Command.java:788`, decided `:2115` | `Event.EndOfDestroyUnitsCasualtyAwaited` (`Event.java:1829`), emitted `:2046` | `:341` |
| `Retreat(side, requiredCount)` | `BTL-BG-260`/`290` | *"You must move exactly `requiredCount` of your units out of the contested area."* | **`Retreat(order, units[], route?, destAreaIndex)`** — `Command.java:775`, decided `:2353` | `Event.RetreatPending` (`Event.java:1439`), emitted `:2218` | `:85-88` |
| *(no facet)* step 8 | `BTL-BG-240` | *"Choose a splash casualty."* | **`ChooseSplashCasualty(order, target: UnitId)`** — **battle-scoped, carries no `skirmishIndex`** (`catalogOfCommands.ts:685`), decided `BattleDecider.java:566` | none — it is a *silence*, see §A.2 row 3 | queue drained by `applySplashCasualtyResolved` `:480-495` |

> ⚠ **`awaitingEndOfDestroyChoice` names the wrong side for a naive reader.** The field holds the
> side whose ability triggered; the player who must choose is that side's **opponent**
> (`PendingBattleDecision.java:45-47`; `decideChooseEndOfDestroyUnitsCasualty`'s own `NotYourTurn`
> guard, `BattleDecider.java:2132`). A viewport that highlights `awaitingEndOfDestroyChoice`'s side
> as "you must act" tells the wrong player to act. **Do not derive the actor — filter `legal`.**

### A.4 The stall predicate the viewport may honestly compute

R5 committed to this; here is the exact form, and why it is not a rulebook.

```ts
// live/battleAffordances.ts — sketch, milestone S.1
/** The battle command @types this viewport can drive. Hand-maintained; drift-alarmed. */
const VIEWPORT_DRIVEN: ReadonlySet<string> = new Set([...])
/** Battle commands `legal` holds for my seat that no gesture here can produce. */
export function undrivenBattleCommands(legal: readonly Command[]): string[]
```

> ### ⚠ CORRECTION (as built, S.2/S.3/S.4) — three things about this sketch are different in the code
>
> **1 — it lives in `live/commandBridge.ts`, not in a new `live/battleAffordances.ts`.** The
> milestone that shipped it owned `commandBridge.ts` (append-only) and not a new file, and
> `commandBridge.ts` is already *the* pure, `legal`-reading module in this repo, with the matcher
> discipline and the `toBe`-referential-identity test convention this allowlist wants to inherit. The
> two exports are `VIEWPORT_DRIVEN_BATTLE_COMMANDS` / `CONSOLE_ONLY_BATTLE_COMMANDS` and
> `undrivenBattleCommands`, in that file's own headed S.2/S.4 section. §F.2's stage-1 ownership row
> for `battleAffordances.ts` therefore names a file that does not exist — see doc 02's own
> CORRECTION.
>
> **2 — the return type is not `string[]`.** It is `UndrivenBattleCommand[]` —
> `{ type, label, where }` — because **`Retreat` must not point at the console.** `commandsArea.ts:231`
> excludes it with the reason *"BattleFrame — has its own map gesture instead"*, and that gesture is a
> unit drag on the map (`liveGestures.ts:323`); a banner that told the player to open the console for
> a retreat would send him to a surface that cannot pick the destination at all (§F.4 argues exactly
> this about `RetreatPicker`). `where` has two values, `'console'` and `'map'`, and a test asserts
> `Retreat` is the only `'map'` row.
>
> **3 — the drift alarm has a RUNTIME half as well as a compile-time one.** Compile-time:
> `commandBridge.test.ts` asserts `VIEWPORT_DRIVEN ∪ CONSOLE_ONLY` **equals** the set of
> `commandsArea.ts` exclusions whose reason starts with `BattleFrame` (25 types, derived from that
> file rather than re-listed, so the two tables cannot silently disagree — and `commandsArea.ts` has
> its own alarm against `ALL_COMMAND_TYPES`, making it a two-link chain). Runtime: a command type in
> `legal` that **neither** `commandsArea.ts` table has ever seen is reported in the banner **by its
> bare type name**, rather than being skipped. Without that fourth arm the function would have to
> choose between reporting every ordinary non-battle command (`PassMobilizeStep`, `DeclineEventCards`,
> …) and silently swallowing an unknown one; it does neither.

- It reads `legal`, which the server computed. It never asks *"is X legal"*; it asks *"of the things
  the server already said are legal, which do I have no button for."* That is a set difference over
  server output — the same operation `commandsArea.ts:218-242`'s `EXCLUDED_COMMAND_TYPES` already
  performs, with its own drift alarm, for the same reason.
- It is **complete by construction across all five stall rows**, because every one of them is
  ultimately expressed as *"a command is legal and nobody pressed it"*. It needs no knowledge of
  `pending`, `triggeredSplash`, `pendingAdaptiveDraw` or `awaiting`.
- **It degrades in the safe direction.** A command type added upstream that nobody has taught the
  viewport about shows up in the banner as an unrecognised name rather than as silence. That is the
  opposite of today's failure, where the unknown produces a blank screen.
- `pendingDecision` stays projected — it is still the right thing to *name* in the message for rows
  1 and 2 ("a resolution decision is pending on skirmish 3") — but it stops being the gate.

**The banner it drives (milestone S.1):** the acting seat, the step, what is owed in plain words,
and *"Open the console panel to resolve it"* with the console's own auto-selection already pointing
at the `battle` screen (`screenSelection.ts:32-33`). This is the honest fallback for everything
stage 1 does not build and everything stage 3 never will, and it must ship **first**, before any
chooser — a battle that stalls with an explanation is playable; a battle that stalls silently is not.

### A.5 The four choosers are **three** shapes, not four, and two of them already have a home

The reuse analysis, because getting this wrong is **H4** and **H16**:

| Decision | Shape | The affordance |
|---|---|---|
| `ChooseSkirmishTarget` | pick **one of my units** from a server-enumerated set | **In-scene highlight + click.** The candidate units are already rendered by `CombatUnitSlots.tsx` at `combatSlots()` positions. |
| `ChooseEndOfDestroyUnitsCasualty` | pick **one of my units** | same |
| `ChooseSplashCasualty` | pick **one of my units**, battle-scoped — candidates may include units in **no** skirmish, i.e. the staging panels | same, **plus `CombatStagingArea`'s `StagingTile` press path** |
| `WithdrawCloakedUnit` / `DeclineCloakWithdrawal` | the unit is **named by the server**; pick a **destination area**, or decline | a small two-choice prompt with an area list — **not** a unit picker |
| `Retreat` | pick a **set** of units + a route + a destination area | **already built**: `live/hud/RetreatPicker.tsx` (Iteration 6). §F.4. |

**The candidate set is a filter over `legal`, never a derivation.** For a target choice:

```ts
legal.filter(c => c['@type'] === 'ChooseSkirmishTarget' && c.skirmishIndex === i).map(c => c.target)
```

`LegalCommandGenerator` has already enumerated every one — `legalChooseSkirmishTargets:1496`,
`legalChooseEndOfDestroyUnitsCasualties:1337`, `legalWithdrawCloakedUnits:1381`,
`legalDeclineCloakWithdrawals:1412`, `legalChooseSplashCasualties:1599`, `legalRetreats:1538` — so
the client's whole job is `filter` + `map` + a `unitIdByCombatUnitId` reverse lookup that
`BattleProjectionIndex` already provides (`projectBattle.ts:127-130`).

**Decision: one `CombatChoiceOverlay` primitive with three bindings, not four components.** It takes
a candidate `Set<CombatUnit['id']>` and an `onPick`, renders the highlight through the same
`CombatSlotHighlights` conventions the drag layer established, and mounts click meshes the way
`CombatSkirmishClickTargets.tsx` already does (an `opacity: 0`, **no `alphaTest`** plane — that
file's header, `:34-49`, records why that stays pickable). **A popover list of unit names where the
units are already drawn in 3D is a failed milestone** — it is precisely Iteration 7's named defect
(*"reimplemented a staging area with text labels where real 3D renderers existed"*).

> ### ✔ AS BUILT (C.1/C.2/C.3) — the decision held; three refinements worth writing down
>
> **1 — the "three bindings" are not three call sites; they are ONE union.** The overlay does not
> bind separately per command type. `commandBridge.ts`'s `combatChoiceCommandsByUnit(legal, index)`
> accumulates all three `@type`s into one `Map<CombatUnit['id'], Command[]>` in a single pass, and
> the overlay reads its keys. That is what makes §A.1's *"the facets are concurrent, not
> alternatives"* fall out for free rather than needing a rule: a target choice and an end-of-destroy
> choice live at once simply produce two entries. **A unit named by BOTH facets produces a two-entry
> bucket, and the click opens the shared `CommandChooser` rather than picking one** — the ambiguity
> is real and the gesture does not carry an answer. That case is the one this section's original
> sketch (a bare `Set` + `onPick`) could not have expressed.
>
> **2 — the candidate set is not passed in; the overlay reads it, and the submit reads the same
> function.** `combatChoiceCandidateIds(...)` is literally `combatChoiceCommandsByUnit(...).keys()`
> and `matchCombatChoice(...)` is literally `...get(unit)`. So "highlighted" and "submittable" are
> the SAME predicate rather than two equivalent ones — guide §5.2's invariant in its strongest
> available form, asserted over every unit in the index in both directions rather than by phrasing.
>
> **3 — the cloak facet was DEFERRED, explicitly, and the splash chooser keeps its stall-banner
> row.** See doc 02 §F.3's C.1 CORRECTION for both arguments in full. In short: the cloak decision
> is a destination-area pick and nothing in the viewport picks an area (H16's own corollary), so it
> stays a console decision with a banner; and `ChooseSplashCasualty`'s battle-scoped candidate set
> can name a **staged** unit, which has no `combatSlots()` position until **C.5** makes the staging
> tiles pickable — so that command stays in `CONSOLE_ONLY_BATTLE_COMMANDS` and the overlay is an
> additional path for the candidates it *can* reach, never the only one.

### A.6 Which of the thirteen deferred commands a battle **actually needs**

The test applied: *can a battle reach `BattleConcluded` without this command ever being legal?*

**Required — a battle can stall on these, and does so in ordinary play:**

| Command | When | How often |
|---|---|---|
| `PassStartOfBattleAbilities` | step 2, **both sides, every battle** | **always** (§A.7) |
| `ChooseSkirmishTarget` | step 7, whenever the front-line unit cannot be targeted but a supporter can (`GVF-BG-040`) | common — any skirmish with supporters |
| `ChooseSplashCasualty` | step 8, whenever splash triggered and an eligible unit survives | common — every Splash card |
| `WithdrawCloakedUnit` + `DeclineCloakWithdrawal` | step 7, a cloaked undetected unit about to die with a legal destination (`KEY-BG-020`) | faction-dependent, unavoidable against Zerg/Protoss cloakers |
| `ChooseEndOfDestroyUnitsCasualty` | step 7, Spawn Broodling (`BTL-BG-210`) | card-dependent |
| `Retreat` | step 9, on `BOTH_SURVIVE`, `ATTACKER_WINS` (excess-only) and `ATTACKER_WINS_BY_DEFENDER_ASSIST` | **three of five outcomes** (`BattleDecider.java:2270-2276`) |
| `PlaceStandardCard` **in step 7** | Cancel replacement (`KEY-BG-050`) | card-dependent; the *command* is already in scope, only the step gate blocks it |

**Optional — a battle concludes without them:**

`UseStartOfBattleAbility` (Observers/Scanner Sweep — carries a `payment`, so it is `openConfirmFor`,
so it is the console's editor by the repo's own rule), `UseConsume`,
`UseEventCardStartOfBattleAbility`, `UseRetreatEventCard`, `PlaceCombatCardFromDeck`,
`UseAdaptiveStrategy`.

**One asterisk:** `ChooseAdaptiveStrategyCard` is *optional to enter and required to exit.* Nobody
has to play `UseAdaptiveStrategy` — but once someone does, `pendingAdaptiveDraw` is set and the
battle will not move until the choice is made, with `frame.pending === null` throughout (§A.2 row 4).
It is therefore **deferred but must be covered by the S.1 stall banner**, which it is, because the
banner keys on `legal` and not on `pending`.

**Count: 6 of the 13 are required (7 commands, counting the cloak pair as two), 6 are optional, and
`ChooseAdaptiveStrategyCard` is conditional.** Plus `Retreat`, which iteration 9 counted separately
as "already shipped elsewhere" and which §F.4 shows is *not* reachable while the viewport is open.

### A.7 Steps 2 and 3 — the stall nobody planned for, and the stale Javadoc that hid it

Traced end to end:

```java
// BattleDecider.battleInitEvents, :99-112 — the whole body's tail, verbatim
events.add(new Event.OrderTokenPlacedInBattle(order, planet, areaIndex, attacker, defender));
events.add(new Event.BattleStepAdvanced(BattleStep.START_OF_BATTLE_ABILITIES));
events.add(new Event.BattleSideAwaited(order, BattleSide.ATTACKER));
return events;
```

That is where a battle begins — pushed from `MobilizeDecider.java:343`. It hands step 2 to the
attacker and stops. `closeStartOfBattleTurn` (`:393-405`) hands to the **defender** when the
attacker acts; only when the defender acts does it emit `BattleStepAdvanced(DRAW_COMBAT_CARDS)` and
the draws, whose own tail emits `BattleStepAdvanced(ESTABLISH_SKIRMISHES)` (`:472`). `autoTransition`
(`:506-517`) has arms for steps **7, 8 and 9 only**.

> ### ⚠⚠ MEASURED: `drawCombatCardsForBattle`'s Javadoc claims an auto-skip call site that does not
> ### exist.
>
> ```java
> // BattleDecider.java:444-446, verbatim
>  * #battleInitEvents}'s auto-skip call site and {@link #closeStartOfBattleTurn}'s interactive
>  * one.
> ```
>
> `grep -rn 'drawCombatCardsForBattle' src/main/java` returns **exactly one** call:
> `BattleDecider.java:403`, inside `closeStartOfBattleTurn`. There is no auto-skip. **Step 2
> requires two explicit commands in every single battle, even when neither player owns a
> start-of-battle ability**, and `legalPassStartOfBattleAbilities`
> (`LegalCommandGenerator.java:1011`, wired at `:133`) is what makes them available.
>
> This is the third consecutive planning pass in which reading the Java contradicted the prose —
> iteration 8 found the `faceUp` mirror wrong, iteration 9 found `resolvedRows` needed a step gate,
> and this is iteration 10's. The prose here is the *engine's own*, which is why nobody caught it.

> ### ✔ RE-MEASURED (S.3/S.4, against `rulesEngine` HEAD before writing a line of it) — §A.7 holds,
> ### with two refinements
>
> Every claim above was re-checked at file:line, and all of them stand:
> `battleInitEvents`'s tail (`BattleDecider.java:99-112`), `closeStartOfBattleTurn`'s attacker→
> defender→draw fork (`:394-405`, the `BattleSideAwaited(DEFENDER)` on `:398` and the
> `BattleStepAdvanced(DRAW_COMBAT_CARDS)` + draws on `:401-404`), `autoTransition`'s three arms
> (`:506-517`), and `legalPassStartOfBattleAbilities` (`LegalCommandGenerator.java:1011`, wired
> `:133`, gated on `openAwaitedBattleFrame`). Two refinements:
>
> **(a) The grep returns three lines, not one — but exactly one CALL.** `grep -rn
> drawCombatCardsForBattle src/main/java` matches `BattleDecider.java:403` (the one call, inside
> `closeStartOfBattleTurn`), `BattleDecider.java:454` (the declaration), and two unrelated Javadoc
> references in `EventCardEffect.java:27,35`. The conclusion is unchanged and now unambiguous:
> `battleInitEvents` does not call it, and there is no auto-skip.
>
> **(b) The order is fixed, and the client needs no rule to respect it.**
> `decidePassStartOfBattleAbilities` (`:236-246`) is nothing but a `currentAwaitedStep(…,
> START_OF_BATTLE_ABILITIES, BTL_BG_030)` guard, and that guard refuses any player who is not
> `frame.awaiting()`'s side (`:2637-2639`, `Rejection.NotYourTurn`). So **attacker first, then
> defender, never both at once** — and since `legalPassStartOfBattleAbilities` offers the command
> only to the awaited seat, the viewport's whole implementation of that sequencing is *"is there a
> `PassStartOfBattleAbilities` in my `legal`"*. Nothing client-side asks whose turn it is. The bar
> names the awaited side from `BattleFrame.awaiting`, which is **fresh at this step** — both
> emissions that set it (`:110`, `:398`) are on step 2's own path, unlike the two steps
> `state/combatModel.ts`'s header warns is stale.

**Consequence for the viewport, today:** it opens (iteration 9 E.1: open when the top frame is a
`BattleFrame`) at `START_OF_BATTLE_ABILITIES`. `actingBattleSide` returns `null` for that step
(`combatModel.ts:266`, `default: return null`). `CombatCommands` returns `null` (`:206`). Nothing
else in the viewport renders a control. **The very first thing a player ever sees of live combat is
a modal with no way out of it.**

---

## §B — Resolution itself (steps 7–9)

### B.1 The one thing to internalise: **an entire battle can happen between two views**

`Decider.runAutoTransitions` loops `fireAutoTransition` to a fixed point inside a single
command's reduce (`Decider.java:118-130`), dispatching `BattleDecider.autoTransition` for a
`BattleFrame` (`:174`). So after the attacker's **last** `ResolveSkirmish`:

1. step 7 → 8 (`autoTransition:506-508`, all skirmishes resolved),
2. step 8 drains — with no splash owed, `autoTransitionSplash` calls `concludeBattleOutcome`
   (`:531`),
3. `concludeBattleOutcome` (`:2191-2220`) emits `BattleStepAdvanced(RESOLVE_RETREATS)`,
   `BattleOutcomeDetermined`, and — with no retreat owed — nothing else,
4. step 9 → `concludeBattle` (`:513-515`), which emits `CombatCardsDrawn` (Zerg Healing),
   `BattleConcluded` and `OrderReturned` (`:2558-2566`),
5. `applyBattleConcluded` pops the frame: `stack.minus(0)` (`BattleApplier.java:94-98`).

**All of it in one fold, one `seq` run, one view refresh.** The client's next `/api/view` has no
`BattleFrame` at all. `projectBattle` returns `null`; `useCombatLifecycle` closes the viewport.

**The player clicked a row and the screen vanished.** No reveal, no casualties, no outcome, no
"you won". That is the as-designed behaviour of iteration 9's lifecycle hook and it is §D's problem.

### B.2 One skirmish, step 7, concretely — what the engine decides and what the player chooses

`decideResolveSkirmish` (`BattleDecider.java:1175-1213`). Guards in order:
`NoBattleInProgress` → `WrongBattleStep` → `NotYourTurn` (**only `frame.attacker()` may resolve**,
`:1184-1187`) → **`SkirmishResolutionPending`** (`:1188-1191`, the stall iteration 9 §C.5 named) →
`SkirmishIndexOutOfRange` → `SkirmishAlreadyResolved`.

Then the sub-sequence, with **P** = a point where the player chooses and **E** = a point where the
engine decides and only narrates:

| Sub-step | Rule | What happens | Kind |
|---|---|---|---|
| a₀ Cancel | `KEY-BG-050` | `resolveCancels` (`:1832`, called `:1202`) emits `CombatCardCanceled`. If a **standard** slot was emptied: `CancelReplacementAwaited` and **stop** (`:1204-1208`) | **P** — the canceled side places a replacement |
| a/b Reveal + freeze | `BTL-BG-150`…`190` | `revealEvent` (`:1312-1328`) emits `SkirmishCardsRevealed(order, skirmishIndex, SideResult attacker, SideResult defender)`; values from `ValuePipeline.compute` (`:1362`) plus `SPO-BG-080`'s +1 (`:1369`) | **E** — *"this is the only point icon-matching is checked"* (`Event.java:1702-1704`) |
| c Destroy Units | `GVF-BG-030/040/050` | `resolveDestruction` (`:1447-1478`) compares `finalAttack >= finalHealth` in both directions (`:1453`, `:1465`). `DestroyFrontLine` → `destroyOrCloak`; `ChooseAmongSupportingUnits` → add the side to `awaitingTargetChoice` | **E**, then **P** if a target choice is owed |
| c′ Cloak | `KEY-BG-020` | `destroyOrCloak` (`:1495-1508`): cloaked + undetected + a legal destination ⇒ `CloakWithdrawalAwaited`; else `UnitDestroyed`. Either way `SplashTriggerCredited` | **P** if the withdrawal is offered |
| d End-of-Destroy abilities | `BTL-BG-210` | `resolveEndOfDestroyUnitsThenFinalize` (`:2013-2057`): Scourge (`:2027`), Nuke ⇒ `ExtraCasualtiesScheduled(…, 2)` (`:2040`), Spawn Broodling ⇒ `EndOfDestroyUnitsCasualtyAwaited` + early return (`:2046`), worker-to-pool (`:2051`). **Attacker's abilities before the defender's** (`:2016-2017`) | **E**, then **P** for Spawn Broodling |
| e Close | `BTL-BG-230` | `finalizeSkirmish` (`:1659-1669`) emits `SkirmishResolved(order, skirmishIndex, returnedToTechnologyDeck, triggeredSplash)`. `applySkirmishResolved` (`BattleApplier.java:221-238`) discards both sides' cards, installs `CardPlacement.empty()`, **clears every pending facet at once** (`:236`), and appends the splash entries | **E** |

**What changes between the frames the client actually sees:**

| Before | After a fully-automatic resolution |
|---|---|
| row *i* has `attackerCards.standard` and `defenderCards.standard` set | both `null`; `resolvedRows` now includes *i* (`projectBattle.ts:480-496`) |
| the destroyed unit is in `state.units` | **absent** — `Applier.applyUnitDestroyed` is `state.units().minus(event.unit())` (`Applier.java:224-226`) |
| the wire `Skirmish` names it | **still names it** — `applySkirmishResolved` rebuilds the row with `attackerUnit`/`defenderUnit`/`supportingUnits` untouched |
| `frame.pending` | `null` |
| `frame.triggeredSplash` | possibly longer |

The third row is **H12**, and iteration 9 already built both guards for it (`projectBattle`'s
dangling-id filter, `projectBattle.ts:64-85`; X.2's degrades). Nothing new here — but note that this
iteration is the first in which those guards are *exercised*, because it is the first in which
resolution actually runs.

### B.3 Step 8 — splash

`frame.triggeredSplash: TriggeredSplash[]`, two variants:
`CardTriggered(side, card)` and `ExtraCasualty(side)` (Nuke's cardless obligation) —
`TriggeredSplash.java:27, :35`, mirrored `view.ts:196-198`.

`BattleQuery.nextSplashEntry` (`:294-303`) picks the next due entry — attacker-triggered before
defender-triggered, restricted (ground-only/flying-only) before unrestricted.
`splashCasualtyCandidates` (`:329`) enumerates who may die. Then, per `autoTransitionSplash`
(`:528-539`): no entries ⇒ conclude; entries but **no eligible candidate** ⇒ auto-resolve with no
destruction; entries **with** candidates ⇒ **return nothing and wait** for `ChooseSplashCasualty`.

**The player chooses one of his own units. The engine decides everything else** — order, priority,
eligibility, whether the triggering card goes to the discard pile or the Technology deck
(`applySplashCasualtyResolved`, `BattleApplier.java:480-495`).

`ChooseSplashCasualty(order, target)` carries **no `skirmishIndex`** (`catalogOfCommands.ts:685`) —
the queue is battle-scoped, so the candidate set can include units in no skirmish at all. That is
why §A.5 requires the chooser to reach the staging panels.

### B.4 Step 9 — outcome and retreat

`concludeBattleOutcome` (`:2191-2220`), in order:

1. `BattleStepAdvanced(RESOLVE_RETREATS)` (`:2193`)
2. survivors of both sides via `BattleQuery.unitsInContestedArea` (`:2195-2196`)
3. `classify` (`:2243-2260`) → one of **five** `BattleOutcome`s. Verified against both sides of the
   wire: engine `BattleOutcome.java` has `ATTACKER_WINS`, `DEFENDER_WINS_BY_SURVIVAL`,
   `MUTUAL_DESTRUCTION`, `BOTH_SURVIVE`, `ATTACKER_WINS_BY_DEFENDER_ASSIST`; `../ui-console`'s
   `enums.ts:84-89` has the same five. **No drift** — checked because a fifth value is easy to miss
   (`BTL-BG-290`'s Assist exception, `KEY-BG-100`).
4. `Event.BattleOutcomeDetermined(order, outcome)` (`:2199`) — **applier is a no-op**
   (`BattleApplier.java:78-80`)
5. `retreatingSide(outcome)` (`:2270-2276`): `BOTH_SURVIVE`/`ATTACKER_WINS` ⇒ **ATTACKER**;
   `ATTACKER_WINS_BY_DEFENDER_ASSIST` ⇒ **DEFENDER**; the other two ⇒ nobody
6. `requiredRetreatCount` (`:2289-2300`): `BOTH_SURVIVE` / `ATTACKER_WINS_BY_DEFENDER_ASSIST` ⇒
   **all** retreating survivors; `ATTACKER_WINS` ⇒ `max(0, survivors − unitLimitPerArea[area])`,
   i.e. excess only
7. **no legal destination anywhere** (`hasAnyRetreatDestination`, `:2311-2326`) ⇒ the units are
   **destroyed outright** and no decision is offered (`:2212-2217`, `BTL-BG-310`)
8. otherwise `Event.RetreatPending(order, side, count)` (`:2218`)

`decideRetreat` (`:2353-2431`) then moves the first `capacity` units and **destroys every unit
beyond capacity** (`:2422-2429`), and calls `concludeBattle` in the same call (`:2430`).

**Note the retreat destination is an area of the same planet or across a route the player has a
transport on** (`:2386-2403`) — i.e. **it is a map decision, not a battlefield one**, which is
exactly why `RetreatPicker` lives on the map and why §F.4 is a real problem rather than a styling
question.

> ### ⭐ CORRECTION (implemented — milestone R.1, the retreat handoff)
>
> **Two things in §B.4 are worth sharpening, and one framing above is misleading.**
>
> **1 — "`decideRetreat` … calls `concludeBattle` in the same call" understates it. A retreat is
> ALWAYS the last act of a battle.** `decideRetreat`'s only success return is
> `Decided(concludeBattle(state, frame, events))` (`BattleDecider.java:2431`) — there is no branch in
> which a retreat is answered and the battle continues. Anything written on the assumption that a
> retreat happens *mid*-battle (including "the player needs a way back into the viewport
> afterwards") is describing a state the engine cannot produce: after the retreat there is no frame,
> no marker, and nothing to go back to. What the player needs afterwards is the **terminal state**,
> which is why the handoff must not close the viewport — see §F.4's own CORRECTION.
>
> **2 — "it is a map decision, not a battlefield one" is true of the DESTINATION and false of the
> DECISION.** The destination is spatial, but the *choice* is a pick from a server-enumerated list:
> `LegalCommandGenerator.legalRetreats` (`:1538-1587`) enumerates every unit combination × every
> destination and puts all of them in `legal`. So the question "where may I retreat to" is answerable
> from `legal` alone, with a `filter` and a collapse — the same operation §A.5 already prescribes for
> every other candidate set — and it does **not** require the map. The map is one good way to *aim*
> at the answer; it is not the only way to *ask*. R.1 asks it from inside the viewport
> (`commandBridge.matchRetreatDestinations`) and hands the unit half to the shipped `RetreatPicker`
> unchanged.
>
> **3 — §A.5's `Retreat` row (*"already built: `live/hud/RetreatPicker.tsx`"*) was half right, and
> the half it got wrong is the half that mattered.** The picker really is built and really is reused
> verbatim — but it is only the **units + confirm** stage. Its trigger was a map drag, which the
> viewport occludes, so *"already built"* concealed a hard stall. The row should read: **the unit set
> is already built (`RetreatPicker`); the destination pick had no surface in the viewport at all.**
> R.1 built exactly that one missing piece and nothing else.
>
> **4 — a note for the deferred cloak facet (§A.5's `WithdrawCloakedUnit` row, C.1's CORRECTION).**
> That decision was deferred with the reason *"no viewport surface picks an area of the battle's
> planet, and the map that could is occluded by the modal."* **Half of that reason is now gone**:
> `CombatRetreatPrompt` + the shared `CommandChooser` is a working precedent for picking a
> destination area from `legal` inside the viewport, and `WithdrawCloakedUnit`'s `destAreaIndex` is
> the same shape. It stays deferred (it is not R.1's file and it needs its own decline affordance),
> but the argument for deferring it should be re-made rather than inherited.

### B.5 Decides vs. chooses — the whole of steps 7–9 on one axis

**The player chooses, ever:** which skirmish to resolve next (attacker only); a replacement standard
card after a Cancel; which of his own units dies to a target choice; whether to withdraw a cloaked
unit and where to; which of his own units dies to Spawn Broodling; which of his own units dies to
splash; which units retreat, by what route, to which area.

**Everything else the engine decides and merely narrates:** the reveal, both sides' final attack and
health, major vs. minor, reinforcement eligibility, who destroys whom, cloak eligibility, the
splash-entry order and priority, which cards go to a discard pile and which to a Technology deck,
the battle outcome, who must retreat and how many, and — when no destination exists — that they die
instead.

**Seven player choices, and the client has an affordance for one of them** (`ResolveSkirmish`,
iteration 9 B.8).

---

## §C — What the viewport must render that it currently cannot

Gap classes: **projection** = the data is on the wire and reaches the client, but `projectBattle`
drops it; **wire** = the data exists in the engine but the TypeScript mirror cannot express it;
**channel** = the data reaches the client only on the event stream, which no HUD code reads;
**engine** = it does not exist anywhere.

| # | What must be rendered | Reaches the client today? | Gap class | Evidence |
|---|---|---|---|---|
| 1 | **The pending decision, in full** (four facets, the named cloak unit, the skirmish index) | **Yes** — `frame.pending` is fully mirrored | **projection** — `projectBattle.ts:307` collapses it to one boolean | `view.ts:170-189`; `projectBattle.ts:307` |
| 2 | **The splash queue** and that step 8 is waiting | **Yes** — `frame.triggeredSplash` | **projection** — explicitly dropped | `projectBattle.ts:40`; `view.ts:196-198` |
| 3 | **The adaptive-strategy draw** | **Yes** — `frame.pendingAdaptiveDraw`, and ⚠ its two candidate ids are **not owner-redacted** upstream (`../ui-console/src/core/format/battle.ts:58-63`) | **projection** — dropped. *Ours neither to exploit nor to fix.* | `view.ts:205-210` |
| 4 | **Candidate units for any choice** | **Yes** — enumerated in `legal` | **none** — it is a `filter`, and `BattleProjectionIndex` already has the reverse lookup | `LegalCommandGenerator.java:1337, 1381, 1412, 1496, 1538, 1599`; `projectBattle.ts:127-130` |
| 5 | **Destroyed units** | **Yes, as absence.** They leave `state.units`; the wire `Skirmish` still names them | ~~**none for the board**~~ → **projection** — see the CORRECTION below | `Applier.java:224-226`; `projectBattle.ts:64-85` |
| 6 | **Revealed cards** — both sides' actual card ids at the moment of resolution | **Only on the event stream.** The `PlayerView` unredaction window is one skirmish and only while `awaitingTargetChoice` is non-empty | **channel** | `PlayerView.java:196-237`, esp. `:201-203`; `EventRedactor.java:239-241` |
| 7 | **Final attack / health, major-vs-minor, reinforcement eligibility** | **Only on the event stream.** `applySkirmishCardsRevealed` is `return state;` | **channel** | `Event.java:1725-1727`; `BattleApplier.java:203-207` |
| 8 | **The battle outcome** | **Only on the event stream.** `applyBattleOutcomeDetermined` is `return state;`; `BattleOutcome.java`'s own header: *"Not stored on `Frame.BattleFrame`"* | **channel** | `Event.java:1422-1427`; `BattleApplier.java:75-80` |
| 9 | **Splash resolution detail** (which card triggered, which unit died, where the card went) | **Only on the event stream** | **channel** | `Event.java:1900`; `BattleDecider.java:549-557` |
| 10 | **Retreat obligation** | **Yes** — `pending.Retreat` | **projection** (row 1) — and then §F.4's occlusion problem | `view.ts:183-187` |
| 11 | **Battle-wide effects** — `battleWideDetector` | **Yes** — `BattleSide[]` | **projection** — dropped | `view.ts:236` |
| 12 | **Battle-wide effects** — `battleWideBonus` | **Partly.** The wire types the value `unknown`; `idLabels.ts:106-115` decodes it structurally, best-effort | **wire** | `view.ts:238` |
| 13 | **Typed battle-event payloads** | **No.** `RedactedEvent` in TypeScript is `{ '@kind': string; [field: string]: unknown }` | **wire** — see the box below | `../ui-console/src/core/model/events.ts:5-8` |
| 14 | **Which battle an event belongs to** | **No.** Every redacted battle event **drops the `OrderId`** | **wire** — mitigable, see the box below | `RedactedEvent.java:535, 555, 561, 567, 696, 717, 757` |
| 15 | **Dice** | n/a | **engine** — they do not exist (README R1) | — |

> ### ⚠⚠ CORRECTION to row 5 (iteration 8 wave, maintainer requirement) — destroyed units ARE a
> ### projection gap, and "as absence" was never enough for the board.
>
> Row 5 marked the board half **"none"** because *"iteration 9's dangling-id rule already handles
> it."* That rule handled the **crash**, not the **render**: it made a destroyed unit vanish. The
> maintainer has since asked for the opposite — *"When a skirmish is resolved (and a unit should be
> destroyed), we want to flip the destroyed unit on the side (flip it downwards towards the camera by
> 90 degrees so it lays on its side)."* A wreck on the battlefield is board state, and nothing was
> projecting it.
>
> **What landed.** `projectBattle` now synthesizes a `destroyed: true` **tombstone** `CombatUnit`
> for every unit the frame still names that `wire.state.units` no longer carries, and keeps the id in
> the row. Nothing is fabricated — `UnitId` carries `(owner, type, index)`, so `unitDefId` is the
> unit's own `id.type` and `race` is the owner's faction race, the same expressions a live unit uses.
> `CombatUnitSlots` renders it through the same `UnitModel`/`unitModelFor`/`ownerColor` path at the
> same `combatSlots` position, tilted `COMBAT_UNIT_DESTROYED_TILT` (`+π/2` about **X**) and inert.
>
> **⚠ The trap this row's own wording sets.** *"They leave `state.units`"* is right about the
> **whole board**; it is NOT a licence to test against the projection's own contested-area filter. A
> Step-9 retreat or `KEY-BG-020` cloak withdrawal moves a still-named unit to another area — absent
> from the filter, alive on the board. Only absence from the unfiltered `wire.state.units` is
> destruction. See `projectBattle.ts`'s header and iteration 9 doc 01's own CORRECTION on guard 1.
>
> Row 5's **channel** half — *"who died"*, as narration — is untouched and still outstanding.
> `SkirmishCardsRevealed`'s `SideResult` is **not** that channel: its six components
> (`standard`, `reinforcement`, `reinforcementEligible`, `majorUsed`, `finalAttack`, `finalHealth`,
> `Event.java:1725-1727`) name no unit and state no destruction. `RedactedEvent.UnitDestroyed` does —
> and needs rows 13/14's windowing, plus a capped tail, which is why the board half is derived from
> `PlayerView` instead.

> ### ⚠⚠ Rows 13 and 14 are the same class of hazard that cost iteration 8 a whole iteration.
>
> **Row 13.** `../ui-console/src/core/model/events.ts:1-8` is explicit: *"Formatters read fields
> dynamically and must branch on field **presence**, never assume visibility."* There is no
> per-variant TypeScript shape for **any** event, anywhere. `wireManifest.test.ts` diffs
> `EVENT_KINDS` against the engine's generated manifest — **by name only, not by field** — which is
> the exact coverage hole iteration 9's **H13** identified for `PlayerView` and which let
> `CardPlacement.faceUp` be wrong for a whole iteration.
>
> So a `projectBattleLog` that reads `e.attacker.finalAttack` off an `unknown` bag has **nothing
> checking it**, in three repos, and would fail silently and produce a plausible-looking wrong
> number. **Decision: the log's parse layer is narrow, total, and validating** — one function per
> event kind, each returning `null` on any shape it does not recognise, each with a test against a
> **captured real payload** (§G tier 1). Whether `../ui-console` should gain typed shapes for the
> nine battle events the log reads is a real question with a real cost (H1's shared checkout); this
> plan says **no for stage 2** — a validating parser in this repo is smaller, is testable against
> captured JSON, and does not touch the sibling. Revisit if a third consumer appears.
>
> **Row 14.** Redaction drops the `OrderId` from every battle event —
> `RedactedEvent.SkirmishCardsRevealed(int skirmishIndex, SideResult, SideResult)` (`:696`) against
> the engine's `Event.SkirmishCardsRevealed(OrderId order, …)` (`Event.java:1709`). A client
> therefore **cannot key a battle event to a battle from the event alone.** It is mitigable and the
> mitigation is sound: `RedactedEvent.OrderTokenPlacedInBattle(planet, areaIndex, attacker,
> defender)` (`:535`) and `BattleConcluded(planet, areaIndex, attacker, defender)` (`:567`) both
> retain the battle's identity, at most one `BattleFrame` is ever open (it is stack position 0 —
> `BattleDecider.currentBattleFrame:2598`), and battles are opened one at a time by a Mobilize
> order. **So the log's scope is the `seq` window from the most recent matching
> `OrderTokenPlacedInBattle` up to the matching `BattleConcluded`** — a windowing rule, not an
> attribution guess. **[hypothesis, and it needs a test: that no two battles can be open
> simultaneously is read off the frame-stack discipline, not off a stated invariant.]**

> ### ⭐ CORRECTION (implemented — `src/live/skirmishRevealLog.ts`, the "resolved cards stay revealed" milestone)
>
> Every claim in rows 6/7/8 and 13/14 above was re-verified at file:line before implementation and
> **all of them hold**, exactly as written:
>
> | Plan's claim | Verified | Verdict |
> |---|---|---|
> | Resolution empties both `CardPlacement`s | `BattleApplier.java:221-238`, the `CardPlacement.empty()` pair at `:233` | ✅ |
> | `applySkirmishCardsRevealed` is `return state;` | `BattleApplier.java:203-207` | ✅ |
> | `applyBattleOutcomeDetermined` is `return state;` | `BattleApplier.java:78-80` (the plan's row 8 cites `:75-80`, which includes the javadoc; `:78-80` is the method) | ✅ |
> | The reveal is unredacted for every viewer | `EventRedactor.java:239-241`, and `toRedactedSideResult` at `:267-273` copies all six components without consulting `viewer` | ✅ |
> | The payload's shape | `Event.java:1709-1710`/`:1725-1727`; `RedactedEvent.java:696-707` | ✅ |
>
> **Row 13's decision was taken as written** — a narrow, total, validating parser in this repo,
> `../ui-console` untouched. `parseRevealedSide`/`parseSkirmishCardsRevealed` are all-or-nothing
> over all six `SideResult` components, not just the two card ids the renderer reads: a wrong-typed
> `finalAttack` rejects the whole side, because if one component is not what the record declares,
> `standard` cannot be trusted either. No `??` and no truthiness test anywhere — a genuine
> `finalAttack: 0` or `CardId(0)` is an ordinary value and must parse.
>
> **Row 14's windowing rule is CORRECTED in one respect: the window must NOT be closed at
> `BattleConcluded`.** The plan says *"the `seq` window from the most recent matching
> `OrderTokenPlacedInBattle` **up to the matching `BattleConcluded`**."* Two things are wrong with
> the closing bound:
>
> 1. **It is harmful.** The terminal-latch work keeps `<CombatViewport>` mounted *after* the battle
>    concludes (before it, resolving the last skirmish cascaded steps 7→8→9→conclude inside one
>    command response and the viewport vanished instantly). A window that ends at `BattleConcluded`
>    blanks every card in the one view the latch exists to give the player time to read.
> 2. **It is unnecessary.** A new battle always opens with its own `OrderTokenPlacedInBattle`,
>    strictly newer than the previous battle's. Scanning backwards for the *most recent* one already
>    excludes the previous battle's reveals the instant the next battle starts. The single opening
>    boundary is both sufficient and strictly better; `BattleConcluded` is not read at all.
>
> **Row 14's `[hypothesis, needs a test]` is discharged, and by a stronger route than "no two
> battles are open at once."** The property the window actually needs is that a bare `skirmishIndex`
> keeps meaning the same row for the whole window. It does: `SkirmishUnpaired` is the only event
> that renumbers rows (`applySkirmishUnpaired`, `BattleApplier.java:111-113`, `skirmishes().minus`),
> and `BattleDecider` refuses it outside `BattleStep.ESTABLISH_SKIRMISHES` (`:670-673`, Step 4) —
> strictly before Step 7 emits any reveal. `SkirmishPaired` only appends (`:103-106`), so it never
> shifts an existing index either. That is a stated engine invariant, not a stack-discipline
> inference.
>
> **Two failure modes the plan did not name, both resolved by failing closed:**
>
> - `eventTail` is capped at 200 (`consoleStore.ts:53`). A long battle can evict its own opening
>   boundary. **No boundary ⇒ no reveals**, never "whatever is lying around": under-showing is
>   invisible (it is today's behaviour), mis-showing is the leak the acceptance criteria forbid.
> - `appendEvent`'s monotonic guard (`consoleStore.ts:247-248`) can drop a reveal outright when two
>   seats' SSE streams interleave. That degrades to "this row shows no card" — never to a wrong
>   card. Pre-existing; the console narration has the same exposure.
>
> **On `eventTail` not being per-seat** (`resetView` deliberately leaves it alone,
> `consoleStore.ts:177-184`): for most event kinds the cross-seat accumulation would be a hazard,
> because a redacted event says different things to different viewers. `SkirmishCardsRevealed` is
> the one class for which it is *provably* harmless — `EventRedactor.java:239-241` never consults
> `viewer`, so every seat's stream carries byte-identical payloads and there is no "whose copy is
> this" question to get wrong. A seat switch mid-battle correctly keeps the reveals already
> accumulated.

> ### ⚠ CORRECTION (same milestone) — the reveal must NOT be gated on `resolvedRows`
>
> The obvious wiring — *"a row in `resolvedRows` renders its revealed cards"* — is wrong, and wrong
> in exactly the direction the maintainer's *"revealed for all players"* was about.
> `resolvedRows` is **derived client-side** (`live/projection/projectBattle.ts:570-586`) and its
> very first line returns `[]` for a **spectator**: *"spectator — both sides redacted, cannot tell."*
> Gating on it would have shown the revealed cards to the two participants and denied them to
> precisely the non-participants who have no other way to ever see those cards.
>
> The implemented trigger is the **presence of a `SkirmishCardsRevealed` event for the row in the
> current battle's window**, checked *before* the `resolvedRows` gate. This is also the honest
> ordering: the event is the server telling every viewer what the cards were, which is a strictly
> stronger fact than a client-side derivation of whether the row looks resolved.

**Not a gap, and worth saying so explicitly:** the event tail is already retained, ordered and
reachable. `sessionWiring.ts:88-89` appends every event to `consoleStore.eventTail`
(`consoleStore.ts:102`), capped at 200 (`:53`), seq-deduped and monotonic (`:245-253`),
write-through persisted, and cleared only by `connect()` (`:185-196`). A `live/**` file may read it —
`liveWiring.ts:47-48` already imports `useConsoleStore`. There is exactly one precedent for a pure
event projection outside `console/**` and it is the right one to copy:
`live/projection/orderRevealSignal.ts`, `(events) → Map`, memoised behind a single-entry identity
cache at `liveReact.ts:374-384`, **and it sorts by `seq` first** (`orderRevealSignal.ts:160`) because
*"`consoleStore.eventTail` merges a POST /api/commands response with the SSE stream and only
guarantees seq-dedup, not arrival order"* (`:148-150`). **That sort is mandatory, not stylistic.**

---

## §D — Ending a battle

### D.1 The three signals, and which of them the viewport gets

| Signal | Where | Does the client see it? |
|---|---|---|
| `Event.BattleConcluded(order, planet, areaIndex, attacker, defender)` | event stream, unredacted | **yes**, in `eventTail` |
| `Event.BattleOutcomeDetermined(order, outcome)` | event stream, unredacted, applier no-op | **yes**, in `eventTail` |
| The `BattleFrame` leaving `flow.stack[0]` | state | **yes** — `projectBattle` returns `null` |

`applyBattleConcluded` is `stack.minus(0)` (`BattleApplier.java:94-98`). The frame — and with it
`pending`, `skirmishes`, `triggeredSplash`, everything — ceases to exist.

### D.2 What the lifecycle hook (A.4/E.1, being written now) needs and does not have

Iteration 9's `useCombatLifecycle` (`../iteration9/02-milestones.md` §E.2):

```ts
if (projection) { …openCombat({ ...projection.state, open: true }) }
else if (useCombatStore.getState().open && live) { useCombatStore.getState().close() }
```

Three things it needs that it does not have, all consequences of §B.1:

1. **A terminal latch.** The frame vanishes in the same fold that produced the outcome, so the
   `else` branch fires on the very next reseed and the viewport closes before anything about the
   result has been on screen. **What is needed is a third state — "the battle is over and this is
   how it went" — that outlives the frame.** It cannot come from `projectBattle`, which is `null` by
   then; it must come from the log (`BattleOutcomeDetermined` + `BattleConcluded` inside the closing
   `seq` window). Milestone **T.1**.
2. **A dismissal that is a real user action, not a frame transition.** Iteration 9 §E.3 already
   decided the back button reads **"Minimize"** in live mode and that the next frame reopens the
   viewport, *"because a battle you can permanently dismiss is a battle you can get stuck outside
   of."* Correct for an open battle and **wrong for a concluded one**: after `BattleConcluded` there
   is no frame to reopen from, so the terminal state must be dismissed explicitly and must not
   reappear. The `dismissedUntilFrame` scalar §E.3 records as *"the smallest honest form"* is what
   T.1 builds — one scalar in the observer, never a change to `close()`.
3. **A way to not fight §F.4.** If the retreat handoff minimizes the viewport (§F.4), the observer's
   unconditional open branch will re-open it on the very next frame. Whatever §F.4 decides, the
   observer must learn about it; a milestone that "fixes" the reopen by making the open branch
   conditional on a diff has rebuilt hookup guide §2.4's forbidden second update path.

   > **⭐ CORRECTION (R.1): point 3 is DISCHARGED, by removal rather than by mediation.** The retreat
   > handoff as built does not minimize the viewport — see §F.4's own CORRECTION — so the observer's
   > open branch stays unconditional, `liveReact.ts` is not touched, and there is no fight to
   > mediate. **H18 does not arise.** This is also the reason the handoff had to be built this way:
   > point 1's latch and §F.4's option (a) are mutually exclusive, because the latch keys on
   > `combatStore.open` at the instant the frame leaves the wire and a retreat is what makes it
   > leave. Any future milestone that reintroduces a suppression re-opens this hole; the guard is
   > `CombatViewport.test.tsx`'s *"the viewport is NEVER suppressed while a retreat is owed"*,
   > asserted across two consecutive reseeds.

### D.3 The close handoff

**Decision: the viewport closes on an explicit dismissal of the terminal state, never on the frame's
disappearance.** Sequence: last `ResolveSkirmish` → one view refresh in which the frame is gone →
the observer sees `projectBattle === null` **and** a closing window in the log → it holds the
viewport open in a terminal state showing the outcome and the last skirmish's reveal → the player
dismisses → `close()`, and the map is exactly where it was (nothing about the map was ever touched;
the viewport is a `Modal` over it, `CombatViewport.tsx`).

⚠ **The map's battle marker must go away at the same time.** `useBattleAreaMarker`
(`liveReact.ts:781-790`) derives live presence fresh from `battlePresence(wireView)`, so it vanishes
the instant the frame does — i.e. **while the terminal state is still up**. That is the correct
behaviour for the marker (the battle really is over) and it is worth stating so nobody "fixes" the
apparent inconsistency by latching the marker too. **H-N3**'s reasoning applies unchanged: `open` is
a UI-visibility fact, presence is a data fact.

> ### ⚠⚠⚠ CORRECTION — an urgent interim fix for D.2 point 1 shipped ahead of T.1/T.2
>
> This plan (correctly) scoped the terminal latch as stage-2 work: a new `combatTerminalStore.ts`
> (T.1) reading `BattleOutcomeDetermined` + `BattleConcluded` out of the closing `seq` window, so a
> genuine conclusion can be told apart from a disconnect/trimmed tail before latching. That is still
> the right end state and is **not** what shipped here.
>
> What shipped is a narrower, urgent fix for exactly D.2 point 1's crash — *"the viewport closes
> before anything about the result has been on screen"* — because that is a live-blocking defect
> (a player's own final resolve click made the window vanish), not a "show the outcome nicely"
> nicety, and stage 2's 10-milestone build had not landed. The fix lives entirely in
> `useCombatLifecycle` (`liveReact.ts`) and `CombatViewport.tsx` — **no new store, no event-log
> read**:
>
> - `useCombatLifecycle` now returns `concluded: boolean` (a hook-local `useState`, not a store
>   field — `combatTerminalStore.ts` does not exist yet). It flips `true` the moment `projectBattle`
>   goes from non-`null` to `null` **while `combatStore.open` was already `true`**, and flips back to
>   `false` the instant a fresh `BattleFrame` lands. The `else` branch's `close()` call is **gone** —
>   the frame disappearing no longer closes anything.
> - `CombatViewport` reads `concluded` and renders one small, inline-styled "Battle concluded —
>   showing the final position" banner over the viewport's LAST held content. No outcome, no reveal,
>   no casualty count — exactly D.1's honesty rule, just with the closing behaviour fixed rather than
>   the showing behaviour built.
> - Dismissal is unchanged: the existing Escape/× path still just calls `combatStore.close()`. Since
>   nothing re-opens the store except a genuine new `projection`, a dismissed, concluded battle stays
>   dismissed — D.2 point 2's requirement, met without `dismissedUntilFrame` (there is no frame to
>   compare against; "no new battle has arrived" is the same fact this scalar would have recorded).
>
> **What this fix does NOT do, on purpose, and T.1 still must:** it does not read the event log, so
> it **cannot** tell a genuine `BattleConcluded` apart from a disconnect or a trimmed tail — ANY
> transition from "battle open" to "no `BattleFrame`" latches, where T.1's own spec (§D.2 point 1,
> the milestone table below) requires the *silent* close on the no-closing-event case. This is a
> known, accepted gap for the interim fix (inventing a false "concluded" banner on a rare disconnect
> is judged the lesser harm against a guaranteed vanish on every ordinary battle), not an oversight —
> but T.1 must not assume its own new predicate is greenfield: it is REPLACING this hook-local
> `useState`, not adding to an empty file. When T.1/T.2 land, `useCombatLifecycle`'s `concluded`
> return value and `CombatViewport`'s banner block should be deleted in the same change that wires in
> `combatTerminalStore` — leaving both would mean two "is the battle over" signals that can disagree.

---

## §E — Honesty and the standing rules

### E.1 The client never re-derives legality — and now, never re-derives a *quantity*

README **R6** is the table. The two rules in one line each:

- **Permissions** come from `legal`, always. Hookup guide §3.1, unchanged.
- **Quantities produced by the rules** — `finalAttack`, `finalHealth`, `majorUsed`,
  `reinforcementEligible`, `BattleOutcome`, who died — are **read from the event that carries them
  or not shown at all.** There is no third option, because there is no state to read them from
  (§C rows 6–8).

The tell that a milestone has crossed the line: it imports a catalog card definition in order to add
two numbers together. Combat values are `ValuePipeline.compute` plus four rule terms
(`BattleDecider.java:1340-1374`); a client that sums a card's printed value and a supporter count has
written a rulebook that will disagree with the server the first time an ability applies.

### E.2 `faceUp`, redaction, and the reveal — three facts, not one

README **R7** argues this. Restated as the rule a milestone follows:

1. `CardPlacement.faceUp` means *"this side was **required** to place face-up"* (Advanced
   Reconnaissance / Parasite), is stamped at placement time, and is **never** set by resolution
   (verified against every `faceUp` occurrence in `BattleDecider.java`).
2. The `PlayerView` unredaction window is **one skirmish, and only while `awaitingTargetChoice` is
   non-empty** (`PlayerView.java:201-203`) — deliberately narrow, *"to avoid leaking Cancel-phase
   unrevealed cards"* (`:191-194`). Iteration 9's A.3 branch is right and fires exactly there.
3. The reveal everyone actually experiences is `Event.SkirmishCardsRevealed`, public to every
   viewer (`EventRedactor.java:239-241`, `:268-272`), and it is the **only** one that always happens.

**Therefore: the log renders the reveal; the board never does.** A milestone that writes a card id
from the log back into `CombatState.skirmishes[i].attackerCards.standard` to "make the board show
it" has invented a placement the frame does not contain, and the next reseed will delete it — the
classic §2.4 defect, wearing the log as a disguise.

### E.3 What the client cannot know, and must not invent

- **Which card the opponent holds.** `handSizes` is a count (`projectBattle.ts:298`);
  `hands.opponent` — ~~dies with iteration 9's X.1~~ **CORRECTION (a later, cross-cutting task):
  already dead.** A maintainer requirement ("the current player is always on the right") removed its
  hot-seat justification outright, so it was deleted ahead of X.1 rather than waiting for it — see
  `state/combatTypes.ts`'s own header CORRECTION. X.1's remaining scope here is unaffected
  otherwise.
- **Which unit will die.** The comparison is the engine's (`BattleDecider.java:1453`). A viewport
  that pre-highlights "this unit is going to lose" is guessing at a rule.
- **Whether a skirmish will need a target choice.** That is `CombatValueRules.targetOutcome`
  (`:1457-1474`). It becomes knowable only when `awaitingTargetChoice` arrives.
- **Anything that happened before the event tail's window.** The tail is capped at 200 and cleared
  on `connect()`. **A missing event means "not in my window", never "did not happen"** — the log
  must say *"earlier events not available"* rather than render a battle that appears to have begun
  mid-way (**H15**).
- **Which battle an event came from, from the event alone.** §C row 14. The windowing rule is a
  mitigation with a stated hypothesis, not a fact the wire gives us.
