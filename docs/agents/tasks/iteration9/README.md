# Iteration 9 — the combat viewport, **part two**: hooking it up to the live game

**The ask** (iteration 8's README, verbatim, deferred):

> **Explicitly out of scope for part one:** Any real command. No `PairSkirmish`, `AssignSupport`,
> `ConfirmArrangement`, `PlaceStandardCard`, `ResolveSkirmish`, `Retreat` — none of the 25 battle
> commands in [`01`](../iteration8/01-combat-model-inventory.md) §3 is submitted. Any projection of
> a real `BattleFrame`. `live/projection/projectBattle.ts` is *named* in this plan as the future
> seam and is **not written**.

This directory is the implementation plan for writing it.

> **STATUS.** Nothing has been built. Measured baseline on `iteration8` at plan time:
> **205 test files / 4184 tests**, `npm run build` exit 0, `npm run lint` silent.
> `git -C ../ui-console status` → on `main`, clean (H1 verified).
> `rulesEngine` HEAD `7794f23`, on `main`, clean — the same checkout iteration 8's wave-2 planning
> read, so every `BattleDecider.java:NNN` citation inherited from doc 09 still resolves.

---

## Documents

> ### ▶ Starting work? Read [`02-milestones.md`](./02-milestones.md) §4 **first.**
> It has the file-ownership map, the waves, and the ten hazards. [`01`](./01-projection-and-commands.md)
> says *what* the projection and the commands are; [`02`](./02-milestones.md) says how the team runs
> and what has to be deleted. Then come back here.

| Doc | What it covers |
|---|---|
| **`README.md`** (this file) | The ask, the eight cross-cutting decisions **E1–E8**, in/out of scope. |
| [`01-projection-and-commands.md`](./01-projection-and-commands.md) | **§A** `live/projection/projectBattle.ts`, field by field, with every mismatch. **§B** the 25 battle commands, mapped to the six acting turns, in-scope vs. deferred. **§C** the legality rule: what the client derives today, what survives, what is deleted, and how a rejection surfaces. |
| [`02-milestones.md`](./02-milestones.md) | **§D** removing the hot seat (the corrected delete list). **§E** opening and closing for real. **§F** milestones, waves, one-owner-per-file, acceptance criteria, hazards (**H1**, **H3–H5**, **H7** carried; **H9–H13** new), and the live-verification script. |

**Required reading before touching a file**, in order: [`docs/ui-element-hookup-guide.md`](../../../ui-element-hookup-guide.md)
§2–§4 (especially **§3.1**, the legality rule, and **§5.1**, the `BuildUnit` worked checklist);
[`../iteration8/README.md`](../iteration8/README.md)'s **D1–D6**;
[`../iteration8/09-flow-and-interaction.md`](../iteration8/09-flow-and-interaction.md) §1 and §4.3;
[`../iteration8/08-deviations.md`](../iteration8/08-deviations.md) §1;
[`../../../design/ui-design/15-combat-viewport.md`](../../../design/ui-design/15-combat-viewport.md)
(the as-built reference).

---

## The shape of the work

Iteration 8 part one built *"a whole new surface with no server behind it at all"* and justified
that with one decision it repeated in seven places:

> **D1 — the prototype's client-local store is shaped like the wire, not like the screen.** *"So the
> later live hookup is a **projection swap** — write `live/projection/projectBattle.ts`, seed the
> same store from a real `BattleFrame` — not a rewrite of the render tree."*
> — [`../iteration8/README.md`](../iteration8/README.md)

**D1 held — in the sense that actually mattered.** Measured, and stated precisely rather than
generously: of the 33 non-test files under `src/hud/combat/**`, this plan touches **13 and adds one**.
That is not a small number. What makes D1 true anyway is *what those edits are*: **not one of them
changes a component's props, a rendered shape, or a store field's meaning.** Every one is either a
gate (`canDragUnit` → a `legal`-backed predicate), a commit (`assignSupport(…)` → `submitAndReport`),
or a deletion. No renderer is re-plumbed, and the geometry, the camera, the slot table, the drag
controller, the card preview and the six composition points are untouched. `CombatState` really does
mirror `BattleFrame` field-for-field, the render tree really does read only that shape, and
`combatStore.ts`'s own header sketch —

```ts
useCombatStore.getState().openCombat(projectBattle(frame, view, viewer))
```

— really is the call the hookup makes. That is the good news and it is genuinely unusual for this
repo; contrast Iteration 7, *"half of which was projection plumbing."*

**But the swap is not one line, and three of the reasons were never written down.** They are E1, E2
and E7 below. The rest of this iteration is the delete list (§D), the command bridge (§B), and the
open/close observer (§E) — all near-copies of shipped patterns, and the plan says so at every point:

| What the hookup needs | The shipped thing it copies |
|---|---|
| A wire→ui projector for a frame's contents | `live/projection/projectView.ts`'s `projectLocalPlayer` (a sub-projector with its own colocated test) |
| A wire↔ui reverse lookup for a gesture's ids | `ProjectionIndex.unitsByGroup` (hookup guide §2.2: *"add a field to this index rather than re-deriving the mapping ad hoc"*) |
| A pure gesture→command matcher | `commandBridge.ts`'s `matchBuildUnitDrop` (hookup guide §5.1) |
| Several matchers behind one gesture | `liveGestures.ts`'s `UNIT_DROP_MATCHERS` resolver (hookup guide §5.2) |
| A surface that opens/closes on a frame transition | `liveReact.ts`'s `useStartingForcesLifecycle()` + `useFactionPickerActive()` (Iteration 7) |
| A rejection reaching the player | `liveGestures.ts`'s `submitAndReport` → `liveToasts.ts`'s `toastLinesForOutcome` |
| A command with an `editable` aspect | `confirmHandoff.ts`'s `openConfirmFor` — **never a second editor** (hookup guide §3.3) |
| A per-gesture live/mock gate | `AreaMarkers.tsx`'s `onDrop` (hookup guide §3.4) |

**Budget it as:** ~30% the projection and its index, ~25% the command bridge and the release
rewiring, ~20% the delete list and the gate rewrite, ~15% open/close + rejections, ~10% the
upstream `ui-console` fix (E7) and the catalog line (E3).

---

## Cross-cutting decisions

Argued once here; each doc refers back rather than re-arguing.

### E1 — `live/**` cannot name `CombatState` today. Move the wire-shaped types to `state/`.

**Measured, and this blocks the very first line of the projection.**
`src/live/importBoundary.test.ts:94` asserts, per file, that no `src/live/**` source imports
`src/hud/**`:

```ts
expect(area, `${rel} imports hud/**: ${spec}`).not.toBe('hud')
```

`CombatState`, `CombatSkirmish`, `CombatCardPlacement`, `CombatUnit`, `CombatSide`,
`CombatBattleSide`, `CombatBattleStep` and `ModuleRef` are all declared in
`src/hud/combat/combatTypes.ts`. So `live/projection/projectBattle.ts` — which must *return* a
`CombatState` — cannot name its own return type. `combatStore.ts`'s header sketch above has never
been type-checked.

The plan docs came close to noticing and stopped one step short. `combatStore.ts:36-41` and
`combatModel.ts:44-48` both argue that the *store* lives in `state/` precisely so *"part two's frame
observer must be able to reach this without an import edge into the render tree."* Correct — and
insufficient: reaching the store is not the same as naming its type.

**Decision: move the eight wire-shaped declarations to a new `src/state/combatTypes.ts`, and have
`src/hud/combat/combatTypes.ts` re-export them.** Rationale:

- `state/**` is not scanned by either boundary test and already imports `sc-console/core` where it
  needs to (`state/startingForcesStore.ts:67-68`). `classify()` (`importBoundary.test.ts:63`) returns
  `'state'` for a `../../state/*` specifier and `'state'` is not on any forbidden list, so
  `live/** → state/**` is an allowed edge — and an already-used one.
- `hud/** → state/**` is likewise already ubiquitous. A re-export from the old path means **zero
  edits in the ~30 consumer files** under `src/hud/combat/**`; `verbatimModuleSyntax` makes it a
  type-only re-export with no runtime edge at all.
- The purely presentational types stay where they are: `CombatSlot`, `CombatSlotKind`,
  `CombatSlotTable`, `CombatLayoutInput`, the two `CombatDragPayload` arms, `CombatCardPreviewState`.
  Nothing in `live/**` needs them, and moving them would blur the file's stated purpose.

**Rejected alternative:** a bare `export type { CombatState } from '../hud/combat/combatTypes'`
added to `state/combatStore.ts`. It passes the scanning test (it is `state/**`, which is not
scanned) and it is one line — but it launders a forbidden edge through an unscanned directory
rather than fixing the layering, and it leaves the canonical declaration of the *wire contract* in
the render tree. Recorded so nobody proposes it as "cheaper."

### E2 — In live mode the combat store is **read-only**. No optimism, anywhere.

This is the single largest behavioural change in the iteration and the answer to the async hazard.

The prototype's six phase actions (`pairSkirmish`, `unpairSkirmish`, `placeCombatCard`,
`unplaceCombatCard`, `confirmPhase`, `resolveSkirmish`) plus the two part-one actions
(`assignSupport`, `unassignSupport`) all mutate `CombatState` **locally and synchronously**. That is
correct for a prototype with no server. Against a real one it is the shape of a defect class the
prototype cannot have: a local write that an authoritative frame later contradicts.

The repo already decided this question, twice, and the answer is not "reconcile":

> *"As-built: unit drags skip optimism entirely in live mode — submit and let the ~1-RTT re-seed
> move the token; the drag layer's own snap-back is the interim feedback. On rejection, the next
> re-seed restores truth and the rejection toast explains why."*
> — [`12-live-map.md`](../../../design/ui-design/12-live-map.md) §12.4.2

> *"`src/live/liveWiring.ts`'s `wireLive` is the **only** re-seed mechanism… a full overwrite, not a
> patch. **Do not build a second update path for your new element.**"*
> — hookup guide §2.4

**Decision: `CombatDragContext.tsx`'s release commit and `CombatCommands.tsx`'s Confirm branch on
`liveModeActive()` at the gesture entry point (hookup guide §3.4). In live mode they submit a
command and mutate nothing; the next reseed re-runs `projectBattle` and calls `openCombat` again.
In mock mode every existing action runs byte-identically.** Consequences, stated so no milestone
quietly softens one:

- **No action is deleted from `combatStore.ts`.** They remain the mock path, which the whole
  4184-test suite exercises. The live branch is *additive*, exactly as hookup guide §3.4 requires,
  which is what keeps the existing suite passing unmodified.
- **There is no rollback code, because there is nothing to roll back.** The `placementDrag.ts`
  "restore the cart item on rejection" pattern does **not** apply: that rolls back a *client-local
  cart*, not game state. Combat has no cart.
- **The interim feedback is the ghost's snap-back**, identical to the map's. A dragged unit returns
  to the staging panel on release and appears in the skirmish row ~1 RTT later.
- ⚠ **This is a visible regression in feel, and it is the thing to look at in the live run.**
  Combat's gestures are far denser than the map's (six turns, up to a dozen drops), so ~1 RTT × 12
  is the first time this repo's no-optimism decision has been stress-tested. H10 (doc 02 §4.3) owns
  it, with a named fallback that does **not** reintroduce optimism.

### E3 — `UnitDef.assist` is projected. Two lines, two files, optional field.

Doc 01 §4's box says *"one additive line in `projectCatalog.ts`."* Re-measured: it is two, because
this repo's own `UnitDef` has to grow the field first.

```ts
// src/engine/types.ts:45-48 — measured, verbatim
export interface UnitDef {
  id: UnitDefId
  name: string // e.g. 'Marine'
}
```
```ts
// src/live/projection/projectCatalog.ts:490 — measured, verbatim
units[id] = { id, name: u.printedName }
```

The wire has it: `UnitDefJson.assist: boolean`, `../ui-console/src/core/model/catalog.ts:114`,
schemaVersion 35, described upstream as *"the actual discriminator for the five units"* that print
Assist (Queen, Defiler, Science Vessel, High Templar, Arbiter) — because `supportValue: 0` no longer
implies it (Scourge prints 0 too).

**Decision: `assist?: boolean` — optional, not required.** The repo has an established precedent
and a stated reason for it: `Catalog.technologyCardIds?` and `factionTechnologyCardIds?` are both
optional *"for the same pre-existing-test-compiles-unedited reason"* (`engine/types.ts:345`, `:367`).
Making `assist` required would break every `UnitDef` literal in the suite for no gain.
`projectBattle` reads `catalog.units[defId]?.assist ?? false`.

### E4 — `CardPlacement.faceUp` is fixed **upstream in `ui-console`**, not derived here.

Doc 01 §2's CORRECTION and deviations §1.1 both conclude *"part two must either derive it from
`mustPlayCardsFirstFaceUp` + the resolution step, or get a real field added upstream."* **Re-measured
against the engine, and the answer is neither of those two — it is simpler.** Full evidence in
[`01`](./01-projection-and-commands.md) §A.4. In short:

- The **engine's** `CardPlacement` record has **four** components including `boolean faceUp`
  (`rulesEngine/src/main/java/engine/state/Skirmish.java:99`), and the engine's own Javadoc says it
  is *"carried through EventRedactor/PlayerView untouched — face-up-ness is itself never a hidden
  fact, only the card identity is."*
- **`ui-console`'s TypeScript mirror drops it** (`../ui-console/src/core/model/view.ts:135-139`,
  three fields). Nothing in `ui-console` reads it, so nothing caught the omission; and
  `wireManifest.test.ts:59-92` — the drift alarm — only diffs commands, events and rejections, with
  **no `PlayerView` shape coverage at all**.

So `faceUp` is not a missing wire field. It is a **missing line in the sibling's type**, and
iteration 8's "not a wire field" conclusion was reasoning from the mirror rather than the engine —
the exact failure mode doc 08 §7's verify-list exists to catch, applied one level too shallow.

**Decision: add `faceUp: boolean` to `../ui-console/src/core/model/view.ts`'s `CardPlacement` (plus
its `fixtures.ts` literals), on `main`, as its own PR, before the projection milestone starts.**
It is additive and cannot break `ui-console` (nothing reads it). This is the **only** upstream
change this iteration needs, and it makes `CombatCardPlacement.faceUp` — invented by the prototype —
a genuine wire field, deleting the deviation instead of working around it.

⚠ **This is the one place this iteration touches the shared `../ui-console` checkout, and it is
H1's trigger condition.** Doc 02 §4.3's H1 row makes it a hard-sequenced, single-owner milestone
that lands and merges to `ui-console`'s `main` **before** any other agent branches. An agent that
finds `../ui-console` on a feature branch is looking at that milestone in flight, not at a bug.

### E5 — The client never adjudicates legality. `legal` replaces four ports and one gate table.

Hookup guide §3.1 is unchanged and non-negotiable: *"'Can I do this here?' is answered solely by
'does a matching command exist in `liveStore.legal`.'"*

Iteration 8's D4-as-amended split the question honestly and left a five-item delete list
(doc 09 §4.3). [`01`](./01-projection-and-commands.md) §C works through what the client derives
today, item by item, and [`02`](./02-milestones.md) §D corrects the delete list against the code.
The headline: **D4's original claim that *"the hookup iteration has nothing to delete"* is false,
and the wave-2 amendment that replaced it is incomplete** — the five-item list misses at least four
things and gets one of them factually wrong (`COMBAT_HOTSEAT` does not have one reader).

### E6 — Scope: the six acting turns and their nine commands. Steps 2, 8, 9 and `pending` stay out.

Of the 25 battle commands (`src/live/commandsArea.ts:218-242` is the authoritative list, by name),
**nine are in scope**, one is already shipped elsewhere, and fifteen are deferred. The full table
with per-command justification is [`01`](./01-projection-and-commands.md) §B. The boundary, stated
once:

**In:** `PairSkirmish`, `UnpairSkirmish`, `ConfirmArrangement`, `AssignSupport`, `UnassignSupport`,
`ConfirmSupport`, `PlaceStandardCard`, `PlaceReinforcementCard`, `UnplaceCombatCard`,
`ConfirmCardPlacement` — the ten that back the six acting turns the prototype already drives.

**In, as the one net-new gesture:** `ResolveSkirmish`. Iteration 8 built the *click* and explicitly
nothing behind it (doc 09 §3.5). Part two makes the click submit. **It does not build resolution
UI** — no dice, no reveal animation, no outcome banner. The frame comes back with the row resolved
and the cards face-up (E4 makes that renderable for free), and that is the whole of it.

**Out, and why:** everything reachable through `BattleFrame.pending` (`ChooseSkirmishTarget`,
`ChooseEndOfDestroyUnitsCasualty`, `WithdrawCloakedUnit`/`DeclineCloakWithdrawal`,
`ChooseSplashCasualty`, the `RESOLVE_RETREATS` pair, the two adaptive-strategy commands) and
everything in step 2 (`UseStartOfBattleAbility`, `UseConsume`, `PassStartOfBattleAbilities`,
`UseEventCardStartOfBattleAbility`). All of them need `CombatState` to mirror `pending` /
`triggeredSplash` / `pendingAdaptiveDraw` — three frame fields the store does not carry and three
new UI surfaces (choosers, a splash step, a retreat step) none of which exists. **They remain
driveable through the console panel**, which is unchanged (doc 01 §6), so the game is never blocked
— it is only less pretty at those moments. That is the honest degrade, and it is why this iteration
can ship without them.

`Retreat` is out for a different reason: it already has a map gesture
(`live/hud/RetreatPicker.tsx`, Iteration 6), and `commandsArea.ts:231` says so in place. Building a
second retreat surface inside the viewport would be the hookup guide's own named mistake
(*"a second implementation of an existing flow"*).

### E7 — `hands.opponent` dies; the honesty rule comes **back on**, and that is a behaviour change.

Deviations §1.7 names `hands.opponent` for deletion and doc 09 §4.3's list omits it. It goes.

The consequence nobody wrote down: `CombatCardSlots.tsx:414` derives
`const redactable = !COMBAT_HOTSEAT`. Flipping `COMBAT_HOTSEAT` to `false` therefore does not just
disable the opponent's drags — **it flips every opponent card slot from an empty outline back to a
card back** (`combatCardFace.ts:110`). That is correct and intended (the honesty rule, doc 05 §3:
a `null` on a redacted side is ambiguous between *not placed* and *placed but hidden*), it is
already unit-tested in both regimes, and it is exactly why the flag was written as a derivation
rather than a hard-coded `true`. But it means `COMBAT_HOTSEAT` is a **two-purpose seam**, not the
one-purpose one `combatTypes.ts:487` claims (*"`canAct` is its only reader"*), and deleting it
naively would silently delete the honesty rule with it. [`02`](./02-milestones.md) §D.2 specifies
the replacement.

### E8 — The fixtures and the debug menu are **kept**, and gated.

`EXAMPLE_BATTLE`/`EXAMPLE_BATTLE_WIDE` and `TopBar.tsx`'s debug menu are the only way to render the
viewport without a running Java server, and they back a meaningful share of the 4184 tests. Deleting
them would delete the feature's testability along with its hot seat.

**Decision: keep both; the debug entries render only in mock mode.** Precedent: the whole of
`src/live/hud/**` gates on `useIsLiveMode()` and `hud/build/**`'s mock path *"stays untouched"*
(hookup guide §3.4). A debug fixture opened while a real session is connected would fight the frame
observer (§E) for the same store on the next reseed — so the menu items self-gate to `null` under
live mode, which is also the honest answer ("there is a real battle to show; this button would lie
to you"). The fixtures themselves are unconditional: they are data, and the unit suite is their
main consumer.

---

## Explicitly out of scope

Listed so no milestone quietly grows one:

- **Resolution UI.** `ResolveSkirmish` is submitted (E6); nothing renders its *outcome* beyond what
  the returned frame already implies (resolved rows, face-up cards, units that vanished because the
  frame no longer lists them). No dice, no comparison, no winner banner, no destruction animation.
- **The fifteen deferred commands** (E6) and the three frame fields they need (`pending`,
  `triggeredSplash`, `pendingAdaptiveDraw`). `battleWideDetector` and `battleWideBonus` likewise.
- **Steps 8 (`RESOLVE_SPLASH_DAMAGE`) and 9 (`RESOLVE_RETREATS`)** as UI states. The viewport
  self-gates to a plain "resolving…" state when `step` reaches either; the console drives them.
- **`PlaceCombatCardFromDeck`.** It needs a *deck* affordance in band 5 that has never been designed
  (doc 05 has no deck), and `BTL-BG-080`'s from-deck placement is an edge case. Deferred with the
  other card work; `CombatCardPlacement.standardFromDeck` is already mirrored, so a later milestone
  renders it without a shape change.
- **Per-event animation.** Hookup guide §2.4 forbids it repo-wide: the reseed overwrites the "before"
  state before anything could animate from it.
- **The per-planet backdrop image.** README D5's placeholder stands, unchanged.
- **Any change to `combatSceneLayout.ts`'s camera or geometry constants.** H7's freeze
  ([`02`](./02-milestones.md) §4.3) is carried forward: this iteration changes what the board shows,
  never where it sits. A live run may well produce a framing complaint — file it, do not fix it here.
- **The console panel's `battle` screen.** Unchanged, not deleted, not redirected (doc 01 §6). It is
  the debugging ground truth and the fallback for every deferred command above.
