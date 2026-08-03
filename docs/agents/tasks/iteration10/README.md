# Iteration 10 — combat, **part three**: playing a battle to its conclusion

**The ask**, from the maintainer:

> *"Think in detail about what is still required for the live hookup and actual combat resolvement
> in a real game."*

Iteration 8 built the viewport with no server. Iteration 9 is wiring eleven of the twenty-five
battle commands to a real one and explicitly deferring thirteen — *"everything reachable through
`BattleFrame.pending`"* and all of steps 7–9 — with the honest degrade stated in its own README:

> *"They remain driveable through the console panel, so the game is never blocked — it is only
> less pretty at those moments."*
> — [`../iteration9/README.md`](../iteration9/README.md) §E6

**That sentence is measurably false, twice over, and this iteration exists because of it.**

1. **A battle cannot start** without a command the viewport does not offer. Every battle opens at
   `START_OF_BATTLE_ABILITIES` with `Event.BattleSideAwaited(order, ATTACKER)`
   (`BattleDecider.java:109-110`) and there is **no auto-skip** — `autoTransition` handles only
   steps 7, 8 and 9 (`BattleDecider.java:506-517`). Both sides must send a step-2 command
   (`PassStartOfBattleAbilities` at minimum) before Combat cards are even drawn. Iteration 9's
   viewport opens on that frame, `actingBattleSide` returns `null` for it
   (`combatModel.ts:256-268`), and `CombatCommands` returns `null` (`CombatCommands.tsx:206`). The
   player is dropped into a full-screen modal with a board, a header, and **nothing else at all**.
2. **A battle cannot finish** without a retreat, and the retreat surface is on the map — which the
   viewport covers.

And the deeper problem, which no plan in this repo has stated yet:

> ### ⚠⚠ **The result of a battle is not in the game state. It is only in the event stream.**
>
> `BattleApplier.applySkirmishCardsRevealed` is `return state;` (`BattleApplier.java:205-207`).
> `BattleApplier.applyBattleOutcomeDetermined` is `return state;` (`:78-80`). The engine says so in
> its own words: the outcome *"rides on the event purely for a client's benefit"*
> (`Event.java:1422-1423`), and the revealed values are *"a view-layer concern"*
> (`BattleApplier.java:203-204`). Meanwhile `applySkirmishResolved` empties both `CardPlacement`s in
> the same fold (`:231-233`).
>
> **So on the common resolution path there is no `PlayerView` — not one, ever — in which the
> opponent's combat card is visible, in which a final attack/health value exists, or in which the
> battle's outcome is stated.** A client that renders only from the reseeded view can show *that*
> a row went away and *that* units vanished. It can never show what happened or who won.

This directory is the plan for both halves: **making the battle driveable to its conclusion**
(stage 1) and **making its resolution visible** (stage 2).

> **STATUS.** Measured on `iteration8` at plan time, 2026-08-03, **with iteration-9 agents editing
> the tree concurrently**: **211 test files / 4366 tests**, of which 26 fail across 4 files —
> `combatDrop.test.ts`, `CombatSlotHighlights.test.tsx`, `CombatDragGhost.test.tsx`,
> `CombatDragContext.test.tsx`. That is **not** a defect: it is iteration 9's own documented W3→W4
> breakage (`../iteration9/02-milestones.md` §4.2, *"B.1 changes `candidateSlotsFor`/
> `resolveCombatRelease`'s signature and `npx tsc` will show 3-arg-call errors … until B.2/B.3
> land"*), caught mid-wave with `combatDrop.ts`, `CombatDragContext.tsx` and `CombatDragGhost.tsx`
> dirty in the working tree. Re-measure at W0.
>
> Shipped from iteration 9 at plan time: `P.2`, `P.3`, `A.1`, `A.2`, `A.3`, `MK.1`–`MK.5`.
> In flight: `A.4`/`E.1`, `B.1`–`B.3`. **Not started: `B.4`–`B.8`, `X.1`–`X.4`, `V.1`, `MK.6`.**
> `rulesEngine` HEAD `7794f23`, on `main`, clean — the same checkout iterations 8 and 9 read, and
> the SHA `../server/.engine-ref` pins, so every `BattleDecider.java:NNN` citation below resolves.
> `../ui-console` on `main`, clean (H1 verified).

---

## Documents

> ### ▶ Starting work? Read [`02-milestones.md`](./02-milestones.md) §F.1 **first.**
> It has the staging decision, the file-ownership map and the hazards.
> [`01`](./01-resolution-and-pending.md) says *what* is missing and why;
> [`02`](./02-milestones.md) says how the team runs and in what order. Then come back here.

| Doc | What it covers |
|---|---|
| **`README.md`** (this file) | The ask, the nine cross-cutting decisions **R1–R9**, in/out of scope. |
| [`01-resolution-and-pending.md`](./01-resolution-and-pending.md) | **§A** the pending-decision system, variant by variant, facet by facet. **§B** resolution itself (steps 7–9): what the engine decides, what the player chooses, what arrives back. **§C** what the viewport must render and cannot, with the gap class for each. **§D** ending a battle. **§E** honesty — legality, redaction, and what must not be invented. |
| [`02-milestones.md`](./02-milestones.md) | **§F** the two stages, milestones, waves, one-owner-per-file, acceptance, hazards (**H1**, **H3**, **H4**, **H7**, **H12**, **H-N1** carried; **H14–H20** new). **§G** verification and the two-seat problem, again. |

**Required reading before touching a file**, in order:
[`docs/ui-element-hookup-guide.md`](../../../ui-element-hookup-guide.md) §2.4 (the reseed rule —
**this iteration argues a narrow exception to it and you must know the original**) and §3.1 (the
legality rule); [`../iteration9/README.md`](../iteration9/README.md)'s **E1–E8**;
[`../iteration9/01-projection-and-commands.md`](../iteration9/01-projection-and-commands.md) §A.5,
§A.10, §A.11, §B.4, §B.5, §C.5;
[`../iteration9/02-milestones.md`](../iteration9/02-milestones.md) §D.1, §E;
[`../../../design/ui-design/15-combat-viewport.md`](../../../design/ui-design/15-combat-viewport.md).

---

## Cross-cutting decisions

Argued once here; the other two docs refer back rather than re-arguing.

### R1 — There are no dice. There never were. The brief's premise is wrong, and that is good news.

The ask names *"dice"* three times. **Measured: this game has none.** A case-insensitive grep for
`dice|die|roll|d6` across the whole of `rulesEngine/src/main/java` returns no combat hit; the only
literal `D6`s are in `rulesEngine/docs/brood-war-plan.md:180, :426`, where they label *Decision 6*.
The same grep over `../ui-console/src` and `src/` returns zero. Combat resolution is a deterministic
comparison of two integers:

```java
// BattleDecider.java:1453 — resolveDestruction, the attacker's direction (the defender's is :1465)
if (revealed.attacker().finalAttack() >= revealed.defender().finalHealth()) {
```

Randomness in a battle exists only for card draws and shuffles, through the seeded `Rng`
(`engine/state/Rng.java:6-10`: *"All randomness … Never use `Math.random()`"*), at
`BattleDecider.java:454`, `:2736`, `:2784`, `:2572`.

**Decision: no milestone builds, animates, or reserves space for a die.** The moment of drama this
game actually has is `BTL-BG-150`'s *"both players simultaneously flip their cards face-up"* —
`Event.SkirmishCardsRevealed`, which carries both sides' cards **and** their frozen final values
(`Event.java:1709`, `:1725-1727`). That is what stage 2 renders. It is a better moment than dice and
it is already fully specified by the engine.

### R2 — The battle's result is an event-only fact. Reading the event tail is the only way to show it.

Three appliers, all measured:

| Applier | Body | Line |
|---|---|---|
| `applySkirmishCardsRevealed` | `return state;` — *"only visibility changes, which is a view-layer concern"* | `BattleApplier.java:203-207` |
| `applyBattleOutcomeDetermined` | `return state;` — *"the outcome is computed by `decide` and carried on the event for client use"* | `:75-80` |
| `applySkirmishResolved` | replaces both `CardPlacement`s with `CardPlacement.empty()` | `:231-233` |

Consequence, and it is not softenable: for a skirmish that resolves in one `decide` call — the
common case, no Cancel, no target choice, no cloak — **the card identities are revealed and erased
inside the same fold.** The `PlayerView` the client fetches afterwards has an empty row. The final
attack/health integers exist in exactly one place in the entire system: the
`Event.SkirmishCardsRevealed.SideResult` record, which is **never redacted**
(`EventRedactor.java:239-241`, `:268-272` copy it wholesale, in deliberate contrast to
`StandardCardPlaced`'s blanking at `:215-222`).

**Decision: stage 2 introduces exactly one new read path —
`live/projection/projectBattleLog.ts`, a pure function over `consoleStore.eventTail`.** It is the
only way to answer the maintainer's question, and there is no upstream change that would avoid it:
adding the values to `BattleFrame` would mean the engine storing a fact its own architecture
deliberately does not store (`docs/architecture.md` §3.1's event-expressiveness bar, cited at
`Event.java:1422`).

### R3 — Reading events for narration is **not** the forbidden second update path. Here is the line.

Hookup guide §2.4 is repo law and this iteration does not amend it:

> *"`wireLive` is the **only** re-seed mechanism … a full overwrite, not a patch. **Do not build a
> second update path for your new element.**"*

The thing §2.4 forbids is a second writer of **game state**. `ui-console`'s FR-3.3 decision is
inherited wholesale and `liveWiring.ts:2-5` states it: *"no client-side event folding. The map
updates by re-fetching the … view and re-projecting it — never by folding events itself."*

**A battle log is not game state.** It never answers *"where is this unit"* or *"is this legal"*; it
answers *"what did the server narrate while this battle was open"*. The distinction is enforceable
and this plan enforces it three ways:

- **`projectBattleLog` returns a value, never writes a store that anything else reads.** It feeds
  one presentational surface. `CombatState` remains written by exactly one thing,
  `useCombatLifecycle`'s `openCombat(projectBattle(...))`.
- **Nothing in the log is ever used as an input to a gesture, a gate, or a projection.** A milestone
  that reads `finalAttack` to decide whether to enable a button has crossed the line. (**H14**.)
- **The event tail is already in this app, already accumulated, and already read by a UI.**
  `sessionWiring.ts:88-89` pushes every event into `consoleStore.appendEvent`;
  `consoleStore.eventTail: LoggedEvent[]` is capped at `EVENT_TAIL_CAP = 200`
  (`consoleStore.ts:53, 102, 245-253`), seq-deduped, monotonic and write-through persisted;
  `EventFeed.tsx` renders it. **The import edge `live/** → console/**` is already legal and already
  used** — `liveWiring.ts:47-48` imports `useConsoleStore` — so this is not a new layering, it is
  the existing one pointed at a new consumer.

**Rejected alternative:** a second SSE subscription inside the combat tree, or a `viewSeq`-diff of
consecutive `CombatState`s to infer what changed. The first duplicates `sessionWiring`; the second
is precisely the *"diff of the previous `CombatState`"* iteration 9's **H9** already forbids
(`../iteration9/02-milestones.md` §4.4). Recorded so nobody proposes either as cheaper.

### R4 — Steps 2 and 3 are mandatory, are not auto-skipped, and the plan docs say otherwise.

**This is the disagreement this planning pass found by reading the Java rather than the prose.**

`BattleDecider.drawCombatCardsForBattle`'s Javadoc claims two call sites:

```java
// BattleDecider.java:444-446, verbatim
 * #battleInitEvents}'s auto-skip call site and {@link #closeStartOfBattleTurn}'s interactive
 * one.
```

**There is no such auto-skip call site.** `grep -rn 'drawCombatCardsForBattle' src/main/java`
returns exactly one call, `BattleDecider.java:403`, inside `closeStartOfBattleTurn`. And
`battleInitEvents` (`:99-112`) ends with `new Event.BattleSideAwaited(order, BattleSide.ATTACKER)` —
it hands step 2 to the attacker and stops. `closeStartOfBattleTurn` (`:393-405`) hands to the
defender when the attacker acts, and only when the **defender** acts does it emit
`BattleStepAdvanced(DRAW_COMBAT_CARDS)` and the draws, whose own tail emits
`BattleStepAdvanced(ESTABLISH_SKIRMISHES)` (`:472`).

So **every battle in a real game requires two step-2 commands before anything the viewport renders
becomes reachable**, even when neither player owns a single start-of-battle ability. The engine's
own comment is stale; the iteration-8/9 plans inherited the omission by never asking.

**Decision: a step-2 affordance is stage 1's first milestone, and it is small.** Both commands are
zero-argument (`PassStartOfBattleAbilities` — `Command.java:822`, `catalogOfCommands.ts:606`), so
the whole surface is *"offer every zero-argument battle command `legal` currently holds for my
seat"*. See [`02`](./02-milestones.md) §F.3's **S.2**.

### R5 — `pendingDecision: boolean` is not the stall signal. Three stalls have `pending === null`.

Iteration 9 projects `pendingDecision: frame.pending !== null`
(`projectBattle.ts:307`) and makes `CombatCommands` render *"A combat decision is pending. Open the
console panel to resolve it."* on it (`../iteration9/01-projection-and-commands.md` §C.5). That is
correct as far as it goes and it is **not sufficient**. Measured, the battle can be stalled on a
decision this viewport cannot drive in four different ways, and only two of them set `pending`:

| Stall | `frame.pending` | Where it lives | Evidence |
|---|---|---|---|
| Step 7 skirmish resolution (4 facets) | `SkirmishResolution` | `frame.pending` | `PendingBattleDecision.java:49-54` |
| Step 9 retreat | `Retreat` | `frame.pending` | `PendingBattleDecision.java:126` |
| **Step 8 splash casualty** | **`null`** | derived per call from `frame.triggeredSplash` | `BattleQuery.nextSplashEntry` `:294-303`, `splashCasualtyCandidates` `:329`; `autoTransitionSplash` returns `List.of()` — *"a real decision is owed"* — `BattleDecider.java:534-536` |
| **Adaptive Strategy draw** | **`null`** | `frame.pendingAdaptiveDraw` | `Frame.java:366`; `decideChooseAdaptiveStrategyCard` has **no step guard at all** (`BattleDecider.java:1058-1075`) |
| **Steps 2 / 3** | **`null`** | `frame.awaiting` | R4 |

**Decision: the honest stall predicate is client-derivable and needs no rulebook.** The viewport is
stalled iff `legal` contains at least one battle command naming this seat and the viewport offers no
affordance for any of them. That is a set difference over a list the server sent, computed against a
**static, hand-maintained allowlist of the command types this viewport can drive** — exactly the
shape `commandsArea.ts`'s `EXCLUDED_COMMAND_TYPES` already has, with its own drift alarm
(`commandsArea.ts:218-242`). It reports *"the console can do something here that I cannot"* without
ever deciding *whether* anything is legal. The banner then names the command types, so the player
knows what to look for. See [`01`](./01-resolution-and-pending.md) §A.4.

### R6 — Resolution is full of derived quantities. Here is the line, item by item.

Hookup guide §3.1 is unchanged: *"'Can I do this here?' is answered solely by 'does a matching
command exist in `liveStore.legal`.'"* Resolution adds a second category the guide has never had to
rule on — **quantities**, not permissions — so this decision states the rule for both:

| Quantity | May the client compute it? | Why |
|---|---|---|
| `finalAttack` / `finalHealth` | **NEVER.** Read from `SkirmishCardsRevealed.SideResult`. | It is `ValuePipeline.compute` plus four rule terms plus `SPO-BG-080`'s special-order bonus (`BattleDecider.java:1340-1374`). Recomputing it is writing a rulebook. |
| Who won a skirmish | **NEVER.** Read the `UnitDestroyed` events. | Same comparison, same reason. `>=` vs `>` is a rule (`:1453`). |
| `BattleOutcome` | **NEVER.** Read `BattleOutcomeDetermined`. | Five-way classification over survivors (`:2243-2260`). |
| Whether a unit is destroyed | **NEVER derive; observe.** A destroyed unit is *absent* from `state.units` (`Applier.java:224-226`). | There is no flag. Absence is the representation. |
| Which units may be a casualty / target / splash victim | **NEVER.** Read the candidate set out of `legal`. | `LegalCommandGenerator` already enumerates every one: `legalChooseSkirmishTargets:1496`, `legalChooseEndOfDestroyUnitsCasualties:1337`, `legalWithdrawCloakedUnits:1381`, `legalChooseSplashCasualties:1599`, `legalRetreats:1538`. |
| Whether the battle is over | **Observe**, two ways — the frame is gone, and `BattleConcluded` was narrated. | §D. |
| Which row is resolved | **Yes — already done.** `projectResolvedRows` (`projectBattle.ts:480-496`). | A port of `BattleQuery.isSkirmishResolved` over data the client has, step-gated. Presentation. |
| Which side a supporter belongs to | **Yes.** `supportersBySide`. | Structural. |
| Whether *I* am the side a pending facet names | **Yes.** Compare `pending.awaitingTargetChoice` against `viewerBattleSide`. | Reading a field the server sent, not deciding anything. |
| Row order, dimming, layout, labels | **Yes.** | Presentation, always. |

**One sentence: the client may compute where to draw things and who a server-sent field is talking
about. It may never compute a number the rules produce or a permission.**

### R7 — Two card-visibility windows, and they are different mechanisms. Do not merge them.

The prototype invented `faceUp`; iteration 9 discovered it is real
(`../iteration9/README.md` §E4) and A.3 fixed the render branch. **Both were right and neither is
the whole picture.** Measured, there are three distinct facts:

1. **`CardPlacement.faceUp` — a placement-time constraint.** *"Whether this side **must place** its
   Combat cards face-up in this skirmish"* (`Skirmish.java:88-96`), computed by
   `BattleDecider.mustPlayFaceUp` (`:408-440`, Advanced Reconnaissance's whole-battle grant or
   Parasite's per-skirmish one) and stamped onto the placement events (`:847`, `:901`, `:962`,
   `:1081`). Nothing in step 7 ever sets it — verified against every `faceUp` occurrence in
   `BattleDecider.java` (lines 411, 421, 847, 851, 901, 962, 966, 1081, 1934, 1936, 1941, 1944; all
   are placement-path or slot-clearing copies).
2. **The `PlayerView` unredaction window — one skirmish, and only while a *target choice* is
   outstanding.** `PlayerView.withoutHiddenBattleCards` (`:196-237`) exempts exactly one index:

   ```java
   // PlayerView.java:201-203, verbatim
   Optional<Integer> revealedIndex = battleFrame.resolvingSkirmish()
           .filter(pending -> !pending.awaitingTargetChoice().isEmpty())
           .map(PendingBattleDecision.SkirmishResolution::skirmishIndex);
   ```

   Its own Javadoc (`:191-194`) says the gate is on `awaitingTargetChoice` specifically *"not just
   `resolvingSkirmish`, to avoid leaking Cancel-phase unrevealed cards"*. So iteration 9's A.3
   branch — an opponent card id present in live mode renders face-up — is **correct and fires in
   exactly one situation**: a paused step-7 skirmish awaiting `ChooseSkirmishTarget`. Everywhere
   else the id is blanked (`:243-248`), and even your own deck-drawn standard is hidden from you
   until `faceUp` (`:254-259`).
3. **The event reveal — public, unredacted, and the only one that always happens.**
   `SkirmishCardsRevealed` is *"not redacted — `BTL-BG-150`'s 'both players simultaneously flip…
   face-up' makes the skirmish's cards public to every viewer from this event forward"*
   (`Event.java:1704-1707`), implemented at `EventRedactor.java:239-241`. `CombatCardCanceled` is
   likewise public (`Event.java:1790-1793`, `EventRedactor.java:246-247`).

**Decision: `combatCardFace.ts` is not touched.** Its three-state table is right for the *board*.
The reveal is a different surface with a different source (R2), rendering from the log, and it must
never write a card id back into `CombatState` to "make the board show it" — that would be inventing
a placement the frame does not contain.

### R8 — Scope: stage 1 makes the battle finishable; stage 2 makes it legible. Both are in.

**Stage 1 — the battle can be played to conclusion without leaving the viewport.**
Step-2 pass; the four step-7 pending facets; the step-8 splash choice; the step-9 retreat handoff;
the Cancel-replacement card drop; an honest stall banner for everything still left over. Seven of
iteration 9's thirteen deferred commands become driveable.

**Stage 2 — the player can see what happened.**
`projectBattleLog`; the reveal (both cards, both final values, major/minor); casualties; the
outcome; and a terminal state that survives the frame's disappearance (§D).

**Explicitly deferred to a stage 3 nobody is planning yet:** `UseStartOfBattleAbility` (it carries a
`payment` ⇒ `openConfirmFor` ⇒ the console's editor, `../iteration9/01` §B.4), `UseConsume`,
`UseEventCardStartOfBattleAbility`, `UseRetreatEventCard`, the Adaptive Strategy pair, and
`PlaceCombatCardFromDeck`. All six are **optional plays** — a battle reaches its conclusion without
any of them, which is exactly the test this iteration applies (see
[`01`](./01-resolution-and-pending.md) §A.6's required/optional split).

### R9 — Honest size: this is two iterations of work, and pretending otherwise would be the failure.

Stage 1 is **iteration-9-sized**: ~13 milestones, four waves, one genuinely new UI primitive (the
chooser), and a hard architectural decision (retreat vs. occlusion, §F.4). Stage 2 is **smaller in
milestone count but larger in risk**: it opens a read path this repo has deliberately never had, and
its acceptance depends on a live two-seat run that has never once happened here (§G).

**Sequenced against iteration 9, which is not finished:** `B.4`–`B.8`, `X.1`–`X.4`, `V.1` and `MK.6`
are unstarted, and `X.1` owns `src/state/combatTypes.ts` — the file stage 1's very first milestone
must amend. **Iteration 10 W0 does not begin until iteration 9's X-series has landed and merged.**
That is not a scheduling preference; it is **H20**, and ignoring it produces the two-owners-one-file
collision every plan in this repo has an explicit rule against.

Budget stage 1 as: ~30% the chooser and its four bindings, ~20% the projection widening, ~15% the
stall banner and step-2 bar, ~15% the retreat handoff, ~10% the Cancel-replacement gate, ~10%
fixtures and the delete pass. Budget stage 2 as: ~40% `projectBattleLog` and its tests, ~35% the
reveal/outcome surface, ~25% the terminal-state latch and the close sequencing.

---

## Explicitly out of scope

Listed so no milestone quietly grows one:

- **Animating the board from a "before" state.** Hookup guide §2.4 forbids it repo-wide and R3 does
  not relax it. The log is append-only narration keyed by `seq`; it never plays the board backwards.
- **Any change to `combatSceneLayout.ts`'s camera or geometry constants.** **H7**'s freeze is
  carried forward for a third iteration. Resolution changes what the board *shows*, never where it
  sits. A live run will very likely produce a framing complaint at 6+ rows — file it, do not fix it
  here.
- **A second retreat surface inside the viewport.** `live/hud/RetreatPicker.tsx` exists (Iteration 6)
  and `commandsArea.ts:231` records it. §F.4 decides how the viewport gets out of its way; it does
  not build a rival. This is the hookup guide's own named mistake.
- **The six optional commands of R8's stage 3**, and `battleWideBonus` as a rendered strip (the wire
  types its value `unknown` — `view.ts:238` — and `idLabels.ts:106-115` decodes it structurally,
  best-effort; rendering combat values is stage 3's problem if it is anyone's).
- **`DiscardCombatCards`.** A hand-limit command with a `cardSet` editor, excluded for its own
  reason at `commandsArea.ts:192`, and not part of a battle.
- **Replacing the console panel's `battle` screen.** Unchanged, not deleted, not redirected. It is
  the debugging ground truth and, until stage 1 lands, the only way to finish a battle at all.
- **Persisting a battle log across a reconnect.** `consoleStore.eventTail` is capped at 200 and
  cleared by `connect()` (`consoleStore.ts:185-196`). The log is lossy by construction and must say
  so rather than pretend (**H15**).
