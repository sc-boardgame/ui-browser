# 09 — The combat flow, the local driver, and the phase machine

**Iteration 8, wave 2.** This is the substantive design document for the second wave of work on the
combat viewport. [`10-milestones-wave-2.md`](./10-milestones-wave-2.md) turns it into milestones.

Part one built a *board*. This wave turns it into a *sequence*: nothing is placed at the start, and
the five phases of a real battle gate what the player may do at each moment.

> **Read order.** [`08-execution-guide.md`](./08-execution-guide.md) (how the team runs; H1–H6 still
> bind) → [`README.md`](./README.md)'s D1–D6 (two of which this document amends) → this file →
> [`10`](./10-milestones-wave-2.md) for your milestone.

---

## 0. The maintainer's ask, and what this document does with it

> 1. No units or combat cards should be placed by default, all units should be in the staging
>    areas. The flow of a normal combat flow is like the following (dictated by the rulesEngine):
>    the attacker places ALL units from BOTH players the way he wants. The amount of skirmishes is
>    already dictated by the rulesEngine. Then he confirms. Then the defending player may rearrange
>    his own supporting units only. Then he confirms. Then the attacking player drags combat cards
>    from his hand onto the slots behind the units. Then he confirms. Then the defending player
>    drags combat cards from his hand onto the slots behind his units. Then he confirms. Then the
>    attacking player clicks skirmish rows one by one to resolve the respective skirmish.

Items 2–10 are visual/interaction changes and live in [`10`](./10-milestones-wave-2.md) §2 (item 10,
added after the first pass: *"when hovering over units we want to see the unit's name — the same
mechanic may be reusable from the main map"*; it is, verbatim — `UnitModel`'s existing `name` prop,
doc 10 §2.11). Item 1 is
a flow change, and item 1's own parenthesis — *"dictated by the rulesEngine"* — is an instruction to
go and check. §1 is that check. **It found one real disagreement.**

---

## 1. §A — The flow, verified against the engine

Everything in this section was read out of
`/home/user/SyncedProgramming/sc-boardgame/rulesEngine` at wave-2 planning time, HEAD `7794f23`,
working tree clean. Line numbers are to that checkout. **Read-only; nothing there was modified.**

### 1.1 `BattleStep`, verbatim

`engine/state/BattleStep.java:8-27` — nine values, matching doc 01 §1 and `combatTypes.ts`'s
`CombatBattleStep` exactly. No drift. The four the viewport cares about, with the engine's own
Javadoc:

| # | `BattleStep` | Engine's own one-line summary |
|---|---|---|
| 4 | `ESTABLISH_SKIRMISHES` | *"the **attacker** pairs every unit in the contested area into skirmishes"* |
| 5 | `ASSIGN_SUPPORT` | *"supporting units are assigned to skirmishes, **attacker first**"* |
| 6 | `PLACE_COMBAT_CARDS` | *"face-down Combat cards are placed, **attacker's skirmishes fully then the defender's**"* |
| 7 | `RESOLVE_SKIRMISHES` | *"skirmishes resolve **one at a time, attacker's choice of order**"* |

### 1.2 Who acts at each step — and the trap in `awaiting`

There is **no** `awaitingSide(frame)` / `nextAwaiting()` anywhere in the engine (grepped; zero
hits). `BattleFrame.awaiting` is a **stored** `Optional<BattleSide>` (`engine/state/Frame.java:353`)
written by exactly one event — `Event.BattleSideAwaited`, applied at
`engine/reduce/applier/BattleApplier.java:115-120`.

> ### ⚠ MEASURED: `awaiting` is **sticky and stale during steps 4 and 7**.
>
> `applyBattleStepAdvanced` (`BattleApplier.java:53-59`) advances `step` and **does not clear
> `awaiting`**. And no `BattleSideAwaited` is ever emitted on entry to `ESTABLISH_SKIRMISHES` or to
> `RESOLVE_SKIRMISHES` — the complete list of emission sites is `BattleDecider.java:110, 398, 711,
> 796, 805, 1154`, none of which is on those two paths.
>
> **So `awaiting` says `DEFENDER` throughout step 4 (left over from step 2) and says whichever side
> placed cards second throughout step 7.** In both steps it names the wrong player. The engine gets
> away with this because the step-4 and step-7 commands never read it: they compare against
> `frame.attacker()` directly.
>
> **A client that renders "whose turn is it" from `awaiting` alone will be wrong in two of the four
> steps we are building.** This is the single most load-bearing measurement in this document.

The step-by-step table, every row cited:

| Step | Who may act | Where the engine says so |
|---|---|---|
| 4 `ESTABLISH_SKIRMISHES` | **ATTACKER only.** `awaiting` is not consulted. | `decidePairSkirmish` `BattleDecider.java:611`, `decideUnpairSkirmish` `:674`, `decideConfirmArrangement` `:702` — all three `if (!cmd.player().equals(frame.attacker())) return Refused(NotYourTurn(...))`. `LegalCommandGenerator.java:1059`, `:1084`, `:1101` return `List.of()` for anyone else. |
| 5 `ASSIGN_SUPPORT` | **ATTACKER, then DEFENDER**, strictly in turn, via `awaiting`. | Entered awaiting ATTACKER (`:710-711`). `decideAssignSupport` `:722` goes through `currentAwaitedStep(..., ASSIGN_SUPPORT, ...)`. `decideConfirmSupport` `:796` flips to DEFENDER; `:802-805` closes the step. |
| 6 `PLACE_COMBAT_CARDS` | **First side, then the other**, via `awaiting`. First side = `frame.mustPlayCardsFirstFaceUp().orElse(ATTACKER)`. | Opened at `:805`. `decidePlaceStandardCard` → `currentCardPlacementContext` `:2668-2681`; `decidePlaceReinforcementCard` `:866`; `decideConfirmCardPlacement` `:1133-1160` is where `awaiting` flips (`:1154`) and where the closing confirm emits **no** `BattleSideAwaited` at all. |
| 7 `RESOLVE_SKIRMISHES` | **ATTACKER only.** `awaiting` is not consulted. Free choice of index among unresolved; one at a time. | `decideResolveSkirmish` `:1186` (`!resolve.player().equals(frame.attacker())`), `:1190` (`frame.resolvingSkirmish().isPresent()` → refused), `:1202` (already-resolved → refused). `LegalCommandGenerator.java:1470-1477`. Step 7→8 auto-advances at `BattleDecider.java:506-509` once nothing is unresolved. |

The shared actor gate for the two steps that *do* use `awaiting` is
`currentAwaitedStep(...)`, `BattleDecider.java:2623-2641` — it refuses `WrongBattleStep`,
`NotABattleParticipant`, then `NotYourTurn` when `frame.awaiting() != sideOf(frame, player)`.

> ### CORRECTION (hot-seat defect pass) — this table covers four of NINE steps, and that gap shipped
>
> The maintainer reported: *"revisit hotseating in the combat ui — it switches sometimes when it's
> not supposed to and sometimes it doesn't switch when it's supposed to."* The cause is here: the
> table above enumerates steps 4–7 (*"the four steps we are building"*) and `actingBattleSide` was
> written to match it exactly, with a `default: return null` swallowing the other five.
> `BattleStep.java:10-26` declares **nine**. Three of the five missing rows are not "no UI yet" —
> they are load-bearing, and two of them are wrong in the direction the maintainer felt:
>
> | Step | Who the engine lets act | Old `actingBattleSide` | Symptom |
> |---|---|---|---|
> | 2 `START_OF_BATTLE_ABILITIES` | **attacker, then defender**, via `awaiting` — which is **FRESH** here (both emissions, `:110` and `:398`, are on this step's own path; `closeStartOfBattleTurn` `:402` only leaves the step on the defender's act). All five step-2 deciders gate through `currentAwaitedStep` (`:127`, `:179`, `:238`, `:262`, `:307`). | `null` | *"doesn't switch when it's supposed to"* — a two-sided handover modelled as "nobody acts". Every battle starts here. |
> | 7 `RESOLVE_SKIRMISHES` | ATTACKER **only while no row is open**: `:1190` refuses `ResolveSkirmish` outright when `frame.resolvingSkirmish().isPresent()` (`LegalCommandGenerator.java:1476` withholds it identically). While a row IS open the actor is per-command and may be **both** sides — `awaitingTargetChoice` `:1271`, `awaitingCancelReplacement` `:2687`, `awaitingCloakWithdrawal` `:2461`, `awaitingEndOfDestroyChoice` `:2132-2135`. | `'ATTACKER'`, always | *"switches when it's not supposed to"* — the attacker is offered a click the server refuses, while the decision is owed by the defender. |
> | 9 `RESOLVE_RETREATS` | the side named by `pendingRetreat()` — `decideRetreat` `:2366-2367`. A scalar, on the frame. `awaiting` is stale here too (`:2193` advances with no emission). | `null` | *"doesn't switch"* — `CombatRetreatPrompt.tsx` had to bypass `canAct` entirely. |
>
> The two remaining rows are correctly `null`: steps 1 and 3 are transient (`BattleApplier.java:45-47`
> → `BattleDecider.java:109`; `:454-472`) and no decider guards on either. Step 8
> (`RESOLVE_SPLASH_DAMAGE`) stays `null` **deliberately** — its actor is
> `BattleQuery.affectedPlayer(frame, nextSplashEntry)` (`:580-581`), a per-command question with no
> turn behind it; see §3.1's CORRECTION.
>
> The full nine-row table with every citation now lives in `state/combatModel.ts`'s
> `actingBattleSide` header, and `combatModel.test.ts` asserts it row by row.

### 1.3 ⛔ Where the engine and the maintainer's description **disagree**

Surfaced here rather than silently reconciled, per the brief.

> ### The disagreement: **the attacker does NOT arrange the defender's supporting units.**
>
> The ask says: *"the attacker places ALL units from BOTH players the way he wants … Then the
> defending player may **rearrange** his own supporting units only."*
>
> The engine says: the attacker arranges **both sides' FRONT-LINE units** (step 4) and **only his
> own supporting units** (step 5, first half). The defender then assigns **his own supporting units
> from scratch** (step 5, second half) — there is nothing for him to *rearrange*, because the
> attacker never placed them and *could not have*:
>
> ```java
> // BattleDecider.java:729-733 — decideAssignSupport
> Unit entity = state.units().get(assign.supportingUnit());
> if (entity == null || !entity.id().owner().equals(assign.player()) || ...) {
>     return new Decider.DecideOutcome.Refused(new Rejection.UnitNotInContestedArea(...));
> }
> ```
>
> `!entity.id().owner().equals(assign.player())` is the whole story: **you may only assign units you
> own.** There is no two-phase "attacker proposes, defender adjusts" mechanic anywhere in the battle
> code, and no `Rejection` type that would suggest one ever existed.

The second, smaller disagreement follows from the first: **the attacker confirms twice, not once.**
`ConfirmArrangement` closes step 4; `ConfirmSupport` closes the attacker's half of step 5. The ask
describes one confirm ("the attacker places ALL units… Then he confirms").

A third detail worth stating because it is easy to get backwards: the defender **must** confirm in
step 5 **even with nothing to assign**. `Command.java:653-663`'s own Javadoc says so explicitly —
`CBT-BG-100`'s *"normally only one side has supporting units"* is an observation, never a
constraint, and Assist can genuinely leave both sides with leftovers.

**Recommendation: build the engine's flow, not the ask's.** Reasons, in order:

1. The ask itself defers to the engine — *"dictated by the rulesEngine"*. This is what it dictates.
2. Building the ask's version means writing a client-side rule (*"the attacker may move the
   defender's supporters"*) that the server will reject the moment part two submits it. That is
   precisely the failure mode the hookup guide's legality rule exists to prevent, and it would be
   discovered as a wall of `NotYourTurn` rejections in live play rather than here.
3. The difference is small in UI terms and **the ask's phrasing survives the correction almost
   intact** — see below.

**How the corrected flow reads to the player**, and why it is close to what the maintainer pictured:
the attacker acts **twice in a row**, uninterrupted. From the player's chair that is one continuous
"the attacker arranges the board" block with two Confirm presses whose labels differ (*"Confirm
pairings"* → *"Confirm support"*). The only substantive change from the ask is that the attacker's
second press arranges **only his own** leftover units, and the defender's turn is *assign*, not
*rearrange*. Nothing about the screen layout, the drag gesture, or the number of Confirm buttons
changes; only who may pick up which unit at which moment.

The full corrected sequence — **six acting turns, not five**:

| # | Step | Actor | Gesture | Closes with |
|---|---|---|---|---|
| 1 | `ESTABLISH_SKIRMISHES` | attacker | drag **either player's** unit into an empty front-line slot on that unit's own side | `ConfirmArrangement` |
| 2 | `ASSIGN_SUPPORT` | attacker | drag **his own** leftover units into support slots on his own side | `ConfirmSupport` |
| 3 | `ASSIGN_SUPPORT` | defender | drag **his own** leftover units into support slots on his own side | `ConfirmSupport` |
| 4 | `PLACE_COMBAT_CARDS` | attacker | drag hand cards onto his own card slots | `ConfirmCardPlacement` |
| 5 | `PLACE_COMBAT_CARDS` | defender | same, his own slots | `ConfirmCardPlacement` |
| 6 | `RESOLVE_SKIRMISHES` | attacker | click an unresolved row | — (auto-advances when none remain) |

### 1.4 Two further engine facts the milestones depend on

**Front-line pairing is atomic.** `Command.PairSkirmish(order, attackerUnit, defenderUnit)`
(`Command.java:600`) names **both** units at once and creates a whole `Skirmish`. There is no
"place one half" command. The viewport's gesture is necessarily one-unit-at-a-time, so a row is
briefly **half-paired** — a state the wire's `Skirmish` cannot represent. §3.2 says what the store
does about that.

**`mustPlayCardsFirstFaceUp` can reverse step 6's order.** `BattleDecider.java:802-805` and
`:1148`: the default first placer is the ATTACKER, overridden to the *reconnaissance-user's
opponent* when M11.1 Advanced Reconnaissance is active. `CombatState` does not mirror
`mustPlayCardsFirstFaceUp` (doc 01 §2's "not mirrored" list). **That is correct for the prototype**
— it hard-codes attacker-first, matching the ask — but the phase machine must read step 6's first
placer from **one named constant**, so part two mirrors the field and changes one line. See §3.3.

### 1.5 The skirmish count still matches

`BattleQuery.java:112-140`, re-read verbatim:

```java
private static int frontLineEligibleCount(GameState state, Catalog catalog, Frame.BattleFrame frame, PlayerId controller) {
    List<UnitId> all = unitsInContestedArea(state, frame, controller);
    long nonAssistCount = all.stream().filter(id -> !hasAssist(catalog, id)).count();
    if (nonAssistCount > 0) { return (int) nonAssistCount; }
    return all.isEmpty() ? 0 : 1;
}

public static boolean arrangementComplete(GameState state, Catalog catalog, Frame.BattleFrame frame) {
    int attackerCount = frontLineEligibleCount(state, catalog, frame, frame.attacker());
    int defenderCount = frontLineEligibleCount(state, catalog, frame, frame.defender());
    return frame.skirmishes().size() == Math.min(attackerCount, defenderCount);
}
```

**`state/combatModel.ts`'s `frontLineEligibleCount`/`skirmishCount` still match, line for line.** No
correction needed. Two notes for the implementing agent:

- `frontLineEligibleCount` is **`private`** in Java, called only by `arrangementComplete`. Our port
  exports it; that is fine (it is a port, not an API mirror) but do not describe it as public
  upstream API.
- `arrangementComplete` compares against `frame.skirmishes().size()`. In the prototype the row count
  is fixed at open time from `skirmishCount(...)`, so *"as many rows as the engine allows"* is true
  by construction and the completeness predicate reduces to *"every row is fully paired"* — see
  §3.4.

The two other completeness gates, also ported this wave:

- `BattleQuery.supportAssignmentComplete(state, frame, controller)` — `:206-208`, verbatim:
  `return unassignedSupportCandidates(state, frame, controller).isEmpty();` i.e. **that side's
  staging area is empty**.
- `BattleQuery.cardPlacementComplete(frame, side)` — `:237-244`: **every** skirmish has a
  `standard` card for that side. (The reinforcement slot is never required.)

### 1.6 One apparent engine gap, recorded, not acted on

`decideUnassignSupport` (`BattleDecider.java:756-772`) checks that the unit is currently assigned
but — unlike `decideAssignSupport` — **never checks that the player owns it**. While awaited, the
defender could hand-craft an `UnassignSupport` for one of the attacker's supporters and `decide`
would accept it. `LegalCommandGenerator.legalUnassignSupport` (`:1146-1168`) filters to own units,
so no UI ever offers it. Also stale: `LegalCommandGenerator.java:1649-1654`'s Javadoc claims
*"`AssignSupport`/`UnassignSupport` accept either side at any point in Step 5"*, which
`currentAwaitedStep` contradicts.

**Neither is ours to fix, and neither changes this plan.** Recorded so a later reader does not
mistake the Javadoc for the behaviour. If anyone raises it upstream, cite these two line ranges.

---

## 2. §B — The local-driver decision

### 2.1 The problem

There is no server (README D6). `EXAMPLE_BATTLE` deliberately makes the **viewer the DEFENDER**,
because D3's handedness invariant ("right is always the viewer") is only genuinely tested when the
viewer is *not* the attacker — and the whole point of D3 is that the screen never flips. But §1.3's
flow has the attacker acting in four of the six turns. One local user has to drive both sides.

### 2.2 Options weighed

| Option | Verdict |
|---|---|
| **(a) Hot seat.** Control follows the phase; the local user plays whichever side the current step is waiting on. Handedness is untouched — the *viewer* stays right forever; only *control* moves. | **RECOMMENDED.** |
| **(b) Flip `CombatState.viewer` per phase.** | **Wrong, and say so.** It flips the screen's handedness mid-combat: the left staging panel's contents, every unit's screen side, every card column and every memoized slot table swap places between two Confirm presses. It violates D3 outright, it makes the "the current player is always on the right" invariant meaningless, and it would make the hot-seat user lose track of the board completely. It also costs a full re-derivation of every `useMemo` keyed on `combat`. Rejected. |
| **(c) Seed the fixture with the viewer as ATTACKER, auto-confirm the defender's turns.** | Rejected on two counts. It throws away the one thing `EXAMPLE_BATTLE` was deliberately built to test (doc 06 §3 / D3), leaving the handedness bridge exercised only by unit tests again — which is exactly the class of gap Iteration 7's live smoke run caught. And auto-confirming turns 3 and 5 means the defender's card placement and support assignment are never *driven* by anyone, so two of the six turns ship untested by hand. |
| **(d) A "play as other side" toggle in the header.** | Rejected as redundant *given (a)*. Under (a) the acting side is already unambiguous and already changes on its own; a manual toggle would be a second, conflicting source of truth for the same question. Worth revisiting only if the hot seat proves confusing in the smoke run. |

### 2.3 The recommendation, precisely

> **D3-HOTSEAT.** `CombatState.viewer` is **immutable for the life of a battle**. The screen's
> handedness never changes. What changes is **which screen side is interactive**, and it is derived —
> never stored — from `step` + `awaiting` by one pure function, `actingSide(state): CombatSide`
> (§3.1). In the prototype the local user drives whichever side that is.

Concretely, with `EXAMPLE_BATTLE` (viewer = DEFENDER, so the attacker is on the **left**):

| Turn | Acting battle side | Interactive **screen** side |
|---|---|---|
| 1 pair front lines | ATTACKER | **left** (`opponent`) — and both staging panels are drag sources, because the attacker arranges both sides' front-line units |
| 2 attacker support | ATTACKER | **left** only |
| 3 defender support | DEFENDER | **right** (`viewer`) only |
| 4 attacker cards | ATTACKER | **left** only |
| 5 defender cards | DEFENDER | **right** only |
| 6 resolve | ATTACKER | row click targets; no side-specific drag |

This is a strictly *better* test of D3 than part one had: the previously-untested branch — the
opponent (left) panel being genuinely controllable — is now on the critical path of the very first
turn, in the default fixture.

**The honesty requirement.** A hot seat that does not say whose turn it is, is a bug. The combat
button area (item 9, §2 of doc 10) always shows the current actor by name and what he is being asked
to do: *"Attacker (Tassadar): pair front-line units"*. That is not decoration; it is the whole reason
the hot seat is usable.

### 2.4 What changes when the server arrives (part two)

Almost nothing, by construction:

- `actingSide(state)` reads only `step`, `awaiting`, `attacker`, `defender`, `viewer` — **all wire
  fields**. A real `BattleFrame` supplies every one, so the function is unchanged.
- The single seam is one boolean. Every "may I interact with this?" call goes through
  `canAct(state, side)`, whose body is:

  ```ts
  // hud/combat/combatTypes.ts owns the flag; state/combatModel.ts owns the function.
  export function canAct(s: CombatState, side: CombatSide): boolean {
    if (actingSide(s) !== side) return false
    return COMBAT_HOTSEAT || side === 'viewer'   // part two: flip COMBAT_HOTSEAT to false
  }
  ```

  Part two flips `COMBAT_HOTSEAT` to `false` and the viewport immediately stops offering gestures
  for the side the local seat does not control. **One constant, one place.** Name it now so it is
  greppable from part two's first hour.
- The three ported completeness predicates (§1.5) and the actor mapping (§3.1) are then **deleted**,
  replaced by the server's `legal` command list. That delete list is written down in §4.3 so the
  hookup iteration does not have to find it.

---

## 3. §C — The phase state machine

### 3.1 It lives in the fields that already exist

README **D1** says the store is wire-shaped so part two is a projection swap. Introducing a parallel
`phase: 'PAIRING' | 'SUPPORT' | …` next to `step` would break that for no gain. **So there is no new
phase concept.** `CombatState.step` and `CombatState.awaiting` *are* the phase, and one pure function
resolves them into "who acts":

```ts
// state/combatModel.ts — a PORT of the engine's own actor checks, with citations.
// ESTABLISH_SKIRMISHES / RESOLVE_SKIRMISHES: the engine never sets `awaiting` for these steps and
// its own commands compare against frame.attacker() directly (BattleDecider.java:611/:674/:702 and
// :1186). Reading `awaiting` here would return a STALE side — see doc 09 §1.2.
export function actingBattleSide(s: CombatState): CombatBattleSide | null {
  switch (s.step) {
    case 'ESTABLISH_SKIRMISHES': return 'ATTACKER'
    case 'ASSIGN_SUPPORT':
    case 'PLACE_COMBAT_CARDS':   return s.awaiting
    case 'RESOLVE_SKIRMISHES':   return 'ATTACKER'
    default:                     return null
  }
}

/** The same answer on the SCREEN axis (README D3). `null` when no side acts. */
export function actingSide(s: CombatState): CombatSide | null
```

`actingSide` folds through the existing `viewerBattleSide(s) ?? 'ATTACKER'` spectator rule, exactly
as `sideOfUnit`/`playerIdForSide` already do, so all three agree by construction.

> ### CORRECTION (hot-seat defect pass) — one function, two questions; it may only answer one
>
> The sketch above is superseded: `actingBattleSide` now switches on all nine `BattleStep`s (see
> §1.2's CORRECTION for the table, and `state/combatModel.ts`'s own header for the cited version).
> But the more important finding is *why* it was wrong, because the shape recurs.
>
> **Three separate milestones had each independently routed around this function**, each having
> discovered a piece of the same thing:
>
> 1. `CombatChoiceOverlay.tsx` gates on `isSpectator`, **not** `canAct` — because `actingBattleSide`
>    said `'ATTACKER'` at `RESOLVE_SKIRMISHES` and `null` at `RESOLVE_SPLASH_DAMAGE`, so `canAct`
>    would have hidden the chooser from the very seat that owed the decision.
> 2. `CombatCommands.tsx` read `CombatState.awaiting` directly for step 2's Pass button.
> 3. `combatDrop.ts`'s `combatCardPlacementSide` reads `pending.awaitingCancelReplacement`,
>    explicitly *"never on `actingSide`"*, because a replacement can be owed by either side.
>
> Three consumers bypassing one helper means the helper models the wrong thing. It did — but only
> half wrong, and the split is the point:
>
> | | **"Whose turn is it to advance the flow?"** | **"May I issue *this* command right now?"** |
> |---|---|---|
> | Shape | one side, or nobody — a **scalar** | a **set**, per command; both sides at once is routine |
> | Answered by | `step` + `awaiting` + `pending` — `actingBattleSide` | the server's `legal` list |
> | Binds at | steps 2, 4, 5, 6, the open of 7, and 9 | the pending facets of 7, all of 8 |
> | Needed by | the **mock hot seat** (no server exists), the status line, the turn-scoped drag/drop gates | every chooser, every replacement, every splash casualty, the retreat prompt |
>
> `PendingBattleDecision.java:14-22` is the engine's own statement that the right-hand column is a
> set: *"`resolveDestruction` can, within one skirmish, open a cloak-withdrawal pause for one side
> and a `GVF-BG-040` target choice for the other in the very same `decide` call."* A
> `CombatBattleSide | null` cannot say that, so it must not try — **bypasses 1 and 3 above are
> correct and stay**. Bypass 2 was a genuine defect in this function and is now redundant.
>
> The live/mock seam already implements the same split one layer down and is the model to follow:
> `useCombatUnitDraggable` (`live/liveReact.ts:964-970`) is `canDragUnit` in mock and
> `combatAcceptsUnitDrag` (a presence check over `legal`) in live. **In live mode, the server's
> `legal` list is the answer to the second question and nothing client-side may re-derive it.**

### 3.2 The one store-shape change: an unpaired front line

§1.4: `PairSkirmish` is atomic, the gesture is not, and *"no units placed by default"* means every
row starts empty. Two candidate representations were weighed:

- **A parallel `pairDraft` array** alongside `skirmishes`. Rejected: it puts a row's front line in a
  different place from its supporters and its cards, so every consumer (`CombatUnitSlots`,
  `supportersBySide`, `combatLayoutInput`, the slot table) has to read two structures and keep them
  in step. That is a second source of truth for "what is in row *i*".
- **Widen the two fields.** Chosen:

  ```ts
  export interface CombatSkirmish {
    /** ⚠ WIDENED vs the wire (which has `attackerUnit: UnitId`, always present, because a wire
     *  `Skirmish` only exists once PairSkirmish has run). `null` = "this planned row is not yet
     *  paired on this side" — the prototype's representation of the moment between the two halves
     *  of an atomic PairSkirmish (doc 09 §1.4). Part two's projectBattle() never produces null from
     *  a real frame; only the client's own in-progress arrangement does. */
    attackerUnit: string | null
    defenderUnit: string | null
    …
  }
  ```

  Widening a type is a strictly smaller deviation from D1 than adding a parallel concept: the
  projection swap still assigns `skirmishes` field-for-field, and a real frame simply never carries
  a `null`. Every consumer needs one null guard, which `CombatUnitSlots` already has the shape for
  (it skips dangling ids today).

**`skirmishes` is seeded with exactly `skirmishCount(attackerUnits, defenderUnits)` fully-empty rows
when the battle opens.** That is the ask's *"the amount of skirmishes is already dictated by the
rulesEngine"*, made literal, and it is what gives the attacker something to drop onto.

### 3.3 What each phase permits

The complete gate table. Everything not listed is **not offered**.

| Step / actor | Unit drag sources | Unit drop targets | Card drag | Row click | Confirm enabled when |
|---|---|---|---|---|---|
| **4** `ESTABLISH_SKIRMISHES` (attacker) | **both** staging panels — the attacker arranges both sides' front lines (`CBT-BG-040`); plus a placed front-line unit, back to its own staging panel (`UnpairSkirmish`) | **empty `frontline` slots on the dragged unit's OWN owner's side** | no | no | every row fully paired |
| **5** `ASSIGN_SUPPORT` (acting side) | the acting side's staging panel; and its own already-placed **support** units (re-row or return) | prospective `support` slot, one per row, **acting side only** | no | no | the acting side's staging area is empty |
| **6** `PLACE_COMBAT_CARDS` (acting side) | none | none | the acting side's **hand** → its own `standardCard`/`reinforcementCard` slots; a placed card back to hand | no | every row has the acting side's `standard` card |
| **7** `RESOLVE_SKIRMISHES` (attacker) | none | none | no | **unresolved rows only** | — (no Confirm) |
| anything else | none | none | no | no | — |

Notes that are decisions, not omissions:

- **The opponent's *half of the board* is still never a drop target for a unit**, in any phase. The
  side a unit lands on is its owner's side, always. That is the layout constraint doc 04 §6 already
  states, unchanged.
- **`CBT-BG-130`'s "a reinforcement card may not be played alone" is deliberately NOT enforced.**
  Both card slots are offered whenever step 6 is open for that side. This is a genuine rule and the
  server owns it (`decidePlaceReinforcementCard`, `BattleDecider.java:884-887`, refuses with
  `SkirmishStandardCardMissing`). Enforcing it here would be exactly the client-side rulebook D4
  forbids. Same for "a third supporter in one row" — still permitted, still not our business.
- **Step 6's first placer is a named constant**, not an inline `'ATTACKER'`:
  `COMBAT_STEP6_FIRST_PLACER: CombatBattleSide = 'ATTACKER'`, with a comment naming
  `BattleFrame.mustPlayCardsFirstFaceUp` as what replaces it in part two (§1.4).

> **CORRECTION (this task) — this table's row 6 is correct, but combined with `EXAMPLE_BATTLE` it
> hard-deadlocked mock-mode step 6.** Row 6's "acting side's hand" is right, and the maintainer's own
> ruling that the opponent (screen-left) hand is *never* a drag source, in any mode or phase (Part 1
> of this task's other correction — see `CombatHands.tsx`'s header), is also right. But step 6 always
> opens `awaiting: COMBAT_STEP6_FIRST_PLACER` = `'ATTACKER'` (§3.4's table above), and
> `hud/combat/fixtures/exampleBattle.ts`'s `EXAMPLE_BATTLE` deliberately makes the viewer the
> DEFENDER (§1.2/D3's own negative-control fixture). Fold those together: `actingSide(state)` at
> step 6's open is `'opponent'` for `EXAMPLE_BATTLE`, and the opponent cluster never drags — so
> nothing was ever draggable, `cardPlacementComplete(s, 'ATTACKER')` could never become true, and card
> placement was untestable in mock mode. Nothing in this section's rules was wrong; the gap was that
> no fixture let a reviewer drive the ATTACKER's half of step 6 from a single client. Fixed by adding
> a third debug-menu item that opens the same battle with the viewer moved to the attacker's seat
> (`EXAMPLE_BATTLE_ATTACKER_VIEW`) — see doc 06 §4's own CORRECTION for the fixture-derivation
> argument. This is a debug-fixture fix, not a change to this table or to `combatCardPlacementSide`/
> `CombatHands.tsx`'s gating rules, both of which remain exactly as this section and doc 05 describe.

> **CORRECTION (later maintainer requirement, part two: "return a placed combat card to hand, or to
> another slot, when not yet confirmed").** Row 6's "a placed card back to hand" cell above only
> named the off-board half of the gesture. The `{kind:'slot',row,slot}` origin arm of
> `CombatCardDragPayload.from` had been in the type since this wave's own skeleton but nothing ever
> constructed it — `hud/combat/CombatCardSlots.tsx` had no `onPointerDown` on a placed card at all.
> Confirmed and closed by that later task:
>
> - Off-board (or any candidate slot other than the card's own) → returns to hand, unchanged from
>   this row's own wording, via `combatStore.unplaceCombatCard` (mock) / the already-wired
>   `submitCombatUnplaceCard` → `UnplaceCombatCard` (live, "when not yet confirmed" answered by
>   `legal`'s own presence of that command, never a client-side step check).
> - "Or to another slot" (a real, re-verified `rulesEngine` fact, not a design choice this plan can
>   change): a placed card is removed from the player's hand the instant it is placed
>   (`BattleApplier.applyStandardCardPlaced`/`applyReinforcementCardPlaced`), and
>   `decidePlaceStandardCard`/`decidePlaceReinforcementCard` both refuse a card that is not in hand —
>   so a placed card can **never** be the subject of a legal `PlaceStandardCard`/
>   `PlaceReinforcementCard` at any destination while it stays placed. Moving it is structurally two
>   commands (unplace, then place), and — because the client selects from `legal` and never
>   constructs — honestly **two gestures**, not one gesture submitting two commands. Mock mode's own
>   `combatStore.placeCombatCard` already special-cased a slot-origin re-drag (pre-dating this
>   correction, evidently anticipating it), so it genuinely moves a card in one gesture there; live
>   mode's existing `submitCombatPlaceCard` degrades to a silent no-op on the same gesture (zero
>   matching `legal` candidates), the same shape every other gesture in `liveGestures.ts` already has
>   for "nothing legal right now" — no new compound gesture was invented. See `hud/combat/
>   combatDrop.ts`'s own header CORRECTION for the full citation trail (`BattleDecider.java`/
>   `BattleApplier.java` line numbers) and `CombatCardSlots.tsx`'s header for the drag-source wiring.

### 3.4 Confirmation, and why it is one-way

`confirmPhase()` on the store mirrors the four engine commands and nothing else. The transitions are
a direct port; each carries its `BattleDecider` line in a comment:

| From | Action | To | Engine |
|---|---|---|---|
| step 4, ATTACKER | `ConfirmArrangement` | `step = ASSIGN_SUPPORT`, `awaiting = ATTACKER` | `:710-711` |
| step 5, ATTACKER | `ConfirmSupport` | `awaiting = DEFENDER` (step unchanged) | `:796` |
| step 5, DEFENDER | `ConfirmSupport` | `step = PLACE_COMBAT_CARDS`, `awaiting = COMBAT_STEP6_FIRST_PLACER` | `:802-805` |
| step 6, first placer | `ConfirmCardPlacement` | `awaiting = the other side` | `:1154` |
| step 6, second placer | `ConfirmCardPlacement` | `step = RESOLVE_SKIRMISHES`, **`awaiting` left unchanged** | `:1157-1158` — the engine emits no `BattleSideAwaited` here, and §1.2 explains why leaving it stale is the *faithful* mirror, not a bug. Do not "tidy" it to `null`. |

**Confirm cannot go backwards.** There is no un-confirm command in the engine's 25 (doc 01 §3), so
there is nothing to mirror and nothing for part two to delete. The reset affordance is the debug
menu: reopening the fixture reseeds the battle (`openCombat` is a full reseed by contract —
`combatStore.ts`'s own header). Say this in the UI: the button area's Confirm carries no "back".

**Confirm is disabled, with a visible reason, when the phase's completeness predicate is false.**
The three predicates are §1.5's ports, with citations. This is discussed as a D4 question in §4.2 —
short version: a disabled button that says *"3 of 4 rows still unpaired"* is the UI declining to
offer a gesture the current step is not finished with; it is not the client adjudicating legality,
and it is deleted wholesale in part two when `legal` arrives.

### 3.5 What "resolve a skirmish" does — stated plainly

The original plan put steps 7–9 out of scope (README, *"Explicitly out of scope"*), and this wave
does **not** bring resolution into scope. Item 1's last clause asks for the *gesture*, so the
gesture is built and nothing behind it is.

**What it does:**

- Rows become clickable in step 7 — and only unresolved rows, and only for the attacker
  (`BattleDecider.java:1186`, `:1202`).
- Clicking one marks it resolved: a client-local `resolvedRows: number[]` on `CombatState`
  (DEVIATION, prototype-only, flagged like `assist` and `faceUp`), and the row renders in a
  visibly-spent state — the row's cards flip **face up** (`faceUp = true` on both placements, which
  is exactly what the existing three-state `combatCardFace()` already renders) and the row dims.
- When no unresolved row remains, the viewport shows a terminal *"All skirmishes resolved"* state in
  the button area. It does **not** advance to `RESOLVE_SPLASH_DAMAGE`.

**What it does NOT do**, and must not grow into:

no dice, no reveal animation, no comparison of card values, no winner, no unit destruction, no
splash, no retreat, no outcome banner, no `ResolveSkirmish` command. **A milestone that adds any of
these has left the scope of this wave.** The engine's real resolution
(`BattleDecider.decideResolveSkirmish` → the whole `BTL-BG-130…200` chain) is a part-two subject with
its own `pending` decisions (`ChooseSkirmishTarget`, `WithdrawCloakedUnit`, …) that this prototype
does not model at all.

---

## 4. Amendments to the cross-cutting decisions

Both are written into [`README.md`](./README.md) in place, in the `CORRECTION` convention this plan
directory uses throughout. Reproduced here with the full argument, because the README block is
deliberately short.

### 4.1 D3 — amended (the invariant survives; its corollary does not)

**Unchanged, and still the point:** the engine's axis is ATTACKER/DEFENDER, the viewport's is
viewer/opponent, all layout maths speaks only `CombatSide`, and `viewerBattleSide()` is the one
bridge. Right is always the viewer. **`CombatState.viewer` is now explicitly immutable for the life
of a battle** (§2.3) — which strengthens D3 rather than weakening it.

**Amended:** D3's practical corollary — *"only the right staging area is actually controllable"*,
inherited verbatim from the ask and written into `CombatStagingArea.tsx`'s own header table —
becomes:

> **only the *acting* side is controllable**, where the acting side is `actingSide(state)`, derived
> per phase. In a hot seat the local user drives both sides in turn; with a real server,
> `canAct()`'s `COMBAT_HOTSEAT` flag restricts him to his own.

This had to change: §1.3's flow has the attacker arranging both sides' front-line units and the
attacker acting in four of six turns, and the default fixture makes the attacker the *left* player.
Under the old corollary the prototype's first turn would have no legal gesture at all.

### 4.2 D4 — amended (the legality rule holds; "enforces nothing" was too strong)

D4 today: *"the prototype permits every drag and enforces nothing."* Item 1 makes that false, and
pretending otherwise would be worse than amending it. The honest split:

**Still true, and non-negotiable — the client never adjudicates legality.** No client-side rulebook
decides whether a *particular* drop is allowed. A third supporter in one row still works. Any of the
attacker's units may pair against any of the defender's. A reinforcement card may be placed with no
standard card under it. Assist, unit counts, area contents — none is checked. There is no rulebook
to delete in part two.

**Newly true — the phase decides which gesture the UI offers.** During `PLACE_COMBAT_CARDS` there
are no unit drags, because the step is not about units. This is the same category as "the opponent's
column has no slot, so you can't drop there": a property of *what the surface offers*, not a verdict
on *whether an action is legal*. The difference is testable — offering a gesture the server would
reject is a client rulebook; not offering a gesture no one is being asked for is a UI.

**And: three ports, not three rules.** `actingBattleSide` (§3.1) and the three completeness
predicates (§1.5) are **ports of the engine's own source, with file+line citations beside them**,
exactly the status `skirmishCount` already has under D4's *"the one derived quantity"* clause. D4's
count of one becomes four. Each must carry its citation; a port without one is a rulebook.

### 4.3 The part-two delete list (write it down now)

When `live/projection/projectBattle.ts` and the server's `legal` list arrive, **delete**:

1. `COMBAT_HOTSEAT` and the `|| side === 'viewer'` branch of `canAct` → gate on the local seat.
2. `arrangementComplete` / `supportAssignmentComplete` / `cardPlacementComplete` → the Confirm
   button's enablement comes from whether the corresponding command is in `legal`.
3. `COMBAT_STEP6_FIRST_PLACER` → mirror `BattleFrame.mustPlayCardsFirstFaceUp`.
4. `CombatState.resolvedRows` → the frame carries resolution state
   (`BattleQuery.isSkirmishResolved`, `frame.resolvingSkirmish()`).
5. `CombatSkirmish.attackerUnit`/`defenderUnit`'s `| null` → a projected frame never produces it;
   only the client's un-submitted arrangement draft does, and with a server the pairing is submitted
   the instant the second half lands.

**Keep:** `actingBattleSide`. Even with `legal`, a client still wants to *say* whose turn it is, and
§1.2's stale-`awaiting` trap means it cannot read `awaiting` naively to do so.
