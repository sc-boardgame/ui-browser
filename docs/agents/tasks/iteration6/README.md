# Iteration 6 — doing it on the map, not in the console

Iteration 6 has **three parts**, all aimed at the same thing: taking actions the player currently
has to reach through the console panel and giving them a real affordance on the map/HUD.

- **Part one — unit movement** (Streams A–C, docs 01–05). Drag units instead of typing commands:
  Mobilize, Retreat, and every other command that relocates something.
- **Part two — the HUD gaps around it** (Streams D–G, docs 06–09). The build/resource modals
  opening themselves and not colliding with the bottom bar; a bottom-centre **Commands** area for
  the plain accept/deny commands that need no map integration; entity-click destroy; and a
  reusable confirmation modal.
- **Part three — one purchase overlay for everything you buy** (Streams H–J, docs 10–12). The
  build overlay stops being Build-only: **technology purchase** runs through the same
  tiles → **Staging** → worker-payment → drag-out-to-submit flow, and the **Industrial Strategy**
  card's payment uses it too. One cart, one payment system. Then **Stream J
  ([doc 12](./12-inventory-overlay.md))** re-tiles the three panels and turns the right-hand modal
  into a browsable 3-page **Inventory** — which supersedes the layout and page structure the
  earlier docs describe, and reverses two Iteration-5 decisions on purpose.

Parts one and two are independent and can be worked in parallel. **Part three depends on part
two's doc 06** (it inherits the modal auto-open and the corrected heights) and is otherwise
self-contained; its own two streams share the page-cursor generalization in doc 10 §2, which must
land before doc 11.

---

## Part one — moving units on the map

**The ask.** "When a Mobilize command is executed, I want to drag and drop units from A to B
instead of having to use the console. Same for retreating and other unit-moving actions."

**The load-bearing discovery: that gesture already exists.** `src/live/commandBridge.ts`'s
`matchUnitDrop` → `src/live/liveGestures.ts`'s `submitUnitDrop` → `src/scene/map/AreaMarkers.tsx`'s
per-area `DropTarget.onDrop` has shipped since hookup Phase 3 and submits real `MoveUnit` /
`TransportUnit` commands. Iteration 6 is therefore **not** "build unit drag-and-drop". It is
**"find out why the shipped gesture is unusable enough that the player reaches for the console
instead, fix that, and extend the same one gesture to every other command that relocates a unit."**

Four measured reasons the shipped gesture doesn't carry a real game, each traced to a specific file:

| # | Defect | Where |
|---|---|---|
| 1 | **A drag is group-granular; the commands are unit-granular.** Dropping a stack of 3 marines produces 3 legal `MoveUnit`s → `submitUnitDrop` sees `candidates.length > 1` → the chooser pops with 3 rows whose `labelCommand` text is near-identical. The player picks blind, three times, to move three marines. | `src/scene/map/tokens/UnitGroupTokens.tsx:132`, `src/live/commandBridge.ts:105`, `src/live/liveGestures.ts:167` |
| 2 | **An illegal drop fails silently.** `useDragToken`'s pointer-up only calls `onDrop` when `nearestValidTarget` returned a target; otherwise the token just snaps back. No toast, no reason, no distinction between "not your turn", "no Mobilize order open" and "you dropped 2px outside the ring". | `src/scene/controls/useDragToken.ts:87` |
| 3 | **Nothing shows you where a unit *may* go before you drop it.** `AreaMarkers`' ring highlights only for a `buildUnit` DOM drag (`useBuildDropHighlight`); a unit drag gets one highlight on the single target currently under the cursor, from `DragLayer`. There is no "these four areas are legal" affordance. | `src/scene/map/AreaMarkers.tsx:52,119`, `src/live/liveReact.ts:94` |
| 4 | **Retreat — the ask's own second half — has no map gesture at all.** It is console-only, reached through `DoMenu` → `ConfirmSend` → `RetreatEditor`. | `src/console/RetreatEditor.tsx` |

Plus one **documentation defect** found while measuring: `ui-design/12-live-map.md` §12.4.1 states
that one drag submits "the first group member the server offers a legal move for". The code does no
such thing — it opens the chooser (defect 1). The doc has been wrong since Phase 3 landed.

---

## 1. On "always allow the drag and let the engine reject it"

The brief proposes this as a possible simplification. **Adopt the half of it that is sound, and be
explicit about why the other half cannot be built.**

- **Sound, and adopted:** never gate which token the player may *pick up*. A drag start is not a
  command; refusing it teaches the player nothing. This is already the repo's own decided precedent
  — the Iteration-4 follow-up deliberately **reversed** the staging drag gate to *"always
  allow, but show it's illegal"* (`ui-design/10-known-limitations.md`, the staging row;
  `hud/build/stagingDraggability.ts`). Item **A2** applies the same reversal to unit drags, whose
  release path is the one that still fails silently.

- **Not buildable, and this is not a style preference:** the client cannot *send* an arbitrary
  `(unit, destination)` pair for the engine to reject, because it cannot construct the command in
  the first place. Every mover carries an `order: OrderId` field naming the specific order being
  executed (`MoveUnit`, `TransportUnit`, `Retreat`, `LiftBase`, `UseRecall` — see
  [`01-movement-catalogue.md`](./01-movement-catalogue.md)), and an `OrderId` is redacted: the view
  projector withholds a face-down order's id from every viewer including its owner
  (`PLAN-BG-060`; `commandBridge.ts:157`'s doc comment). There is no legal string the client could
  put there. The bridge's founding rule — *select a server-offered command, never construct one*
  (hookup guide §3.1) — is not merely a discipline here; it is the only thing that is physically
  possible.

**So the resolution rule stays "match against `legal`", and what changes is the failure
behaviour**: a drop that matches nothing must say so out loud instead of snapping back mutely, and
the legal destinations must be visible *before* the drop. That gets the player the feedback the
brief is actually asking for, without inventing commands.

## 2. The documents

| # | Doc | Covers |
|---|---|---|
| 01 | [`01-movement-catalogue.md`](./01-movement-catalogue.md) | **The research answer**: every engine command that relocates a unit/base, its exact wire fields, its phase, its `editable` aspect, and a per-command verdict on whether a map gesture is feasible |
| 02 | [`02-mobilize-drag.md`](./02-mobilize-drag.md) | **Stream A** — make the shipped Mobilize drag usable: per-unit drag identity, legal-destination highlighting, an honest illegal-drop toast |
| 03 | [`03-retreat-drag.md`](./03-retreat-drag.md) | **Stream B** — Retreat as a map gesture, reusing the console's existing `RetreatEditor` through the confirm mailbox. No new editor |
| 04 | [`04-other-movers.md`](./04-other-movers.md) | **Stream C** — `UseRecall` and `LiftBase` (a draggable base marker), plus the four movers deliberately left console-only, each with its reason |
| 05 | [`05-milestones-testing-acceptance.md`](./05-milestones-testing-acceptance.md) | Milestone order, the test bar, live-verification script, acceptance checklist — **for the whole iteration, both parts** |
| 06 | [`06-build-resource-modal-fixes.md`](./06-build-resource-modal-fixes.md) | **Stream D** — the build + resource modals open automatically when a Build order is executed, and stop overlapping the bottom bar |
| 07 | [`07-commands-area.md`](./07-commands-area.md) | **Stream E** — the bottom-centre **Commands** button area: prompted commands auto-expand, the whole thing vanishes when nothing is legal. Only for commands with **no board target** |
| 08 | [`08-destroy-targeting.md`](./08-destroy-targeting.md) | **Stream F** — clicking a unit / base / transport opens the ordinary chooser dropdown with a Destroy row → confirm modal → `DestroyUnit`/`DestroyBase`/`DestroyTransport` |
| 09 | [`09-confirm-modal.md`](./09-confirm-modal.md) | **Stream G** — a reusable centred red/dotted confirmation modal with Confirm/Deny, first used by Stream F |
| 10 | [`10-technology-purchase.md`](./10-technology-purchase.md) | **Stream H** — `PurchaseTechnology` through the build overlay: technology cards as tiles → Staging → worker payment → drag out to submit. Includes the overlay's page-cursor generalization, the technology art manifest, and rendering play-area technologies |
| 11 | [`11-strategy-payment.md`](./11-strategy-payment.md) | **Stream I** — event-card payments through the same overlay: Industrial Strategy (small — a flat cost for a conquest point, **no item and no discount**), and the card-funded *discounted* purchases the brief actually described. **Opens with a premise correction** |
| 12 | [`12-inventory-overlay.md`](./12-inventory-overlay.md) | **Stream J** — the overlay redesign: Resources narrower, Staging modal (renamed from Parking Space) **Staging**, and the right-hand modal becomes a browsable 3-page **Inventory** (Units / Buildings & Modules / Technology) with per-tile `<inPlay>/<total>` and cost readouts. **Supersedes the layout and page structure in docs 06 §2, 10 §2–§3 and 11 §3**, and carries three documented reversals of Iteration 5 decisions |
| 13 | [`13-upstream-and-mirror-work.md`](./13-upstream-and-mirror-work.md) | **The work that isn't in this repo**: a `rulesEngine` PR to un-redact `technologyDeck`, the stale `ui-console` wire mirror, and our own projection gaps. **§1 is a latent breaking change already merged upstream — read it first** |

Read first, in this order: [`../../../ui-element-hookup-guide.md`](../../../ui-element-hookup-guide.md)
§3 end to end (this iteration lives almost entirely inside it);
[`../../../design/summarization.md`](../../../design/summarization.md) for the folder map and frozen
contracts; [`../../../design/ui-design/12-live-map.md`](../../../design/ui-design/12-live-map.md)
§12.4 for the as-built gesture bridge; then `rulesEngine/docs/api-reference.md` §3 for the command
shapes doc 01 tabulates.

## 3. Streams and dependency order

```
A1 per-unit drag identity ──┬──► A3 legal-destination highlight ──┐
                            │                                     ├──► B  Retreat drag
A2 illegal-drop toast ──────┘                                     │
                                                                  └──► C1 UseRecall
A4 doc fix (§12.4.1) ── independent, land with A1                    C2 LiftBase (independent)
```

- **A1 lands first.** It changes `DragState`/`DragPayload` and `matchUnitDrop`'s gesture shape;
  A3 and B both read the result. Doing it second would mean touching the same four files twice.
- **A2 is file-disjoint from A1** (`useDragToken.ts` + a new `liveGestures` reporter vs.
  `UnitGroupTokens.tsx`/`commandBridge.ts`) and can land in parallel, but its *test* is much more
  convincing once A1 exists (a per-unit drag makes "which drop was illegal" unambiguous).
- **B depends on A1 only for the shared resolver.** Retreat's own match keys on the *destination*,
  not on which unit was dragged (§3 of doc 03 explains that asymmetry) — but it is dispatched from
  the same `onDrop`, so it must not be written against the pre-A1 gesture shape.
- **C1 (`UseRecall`) is small but is *not* a copy of `matchUnitDrop`.** Its fields match `MoveUnit`
  exactly, which is a trap: its source planet is unconstrained, so it needs the frame-gated shape
  `matchBuildUnitDrop` uses, not the same-planet shape `matchUnitDrop` uses. Doc 04 §2 spells out
  why. **C2 (`LiftBase`) is independent of everything** — it needs a new draggable token (the base
  marker) and a new `DragKind`, and touches no file A/B touch except `AreaMarkers.tsx`'s
  `accepts`/`onDrop` branch.
- **A4 is a one-paragraph doc correction** and should ride with A1's commit, not be batched.

### Part two

```
D1 modal auto-open ──── independent (one line in an existing effect)
D2 modal height ─────── independent (two constants + one CSS var)

E  Commands area ────── independent (no longer feeds F)

G  confirm modal ──────────────┐
                               ├──► F  entity-click destroy
A1 per-unit drag identity ─────┘     (A1: to say WHICH unit was clicked;
                                      A1 also owns the click-vs-drag split F needs)
```

- **D1 and D2 are independent of everything**, including each other, and are the cheapest items in
  the iteration. Good first commits.
- **E no longer feeds F.** With destroy moved to entity clicks (§5, decision 1), the Commands area
  and the destroy gesture share nothing but the confirm modal. E is now a self-contained,
  prompts-only strip and can land at any time.
- **G (confirm modal) before F.** F `await`s it; building F first means stubbing the thing G exists
  to provide.
### Part three

```
D1/D2 (part two) ──► H1 page-cursor generalization ──┬──► H2 Technology page + cart + submit
                     (doc 10 §2)                     ├──► H3 play-area technologies (doc 10 §9)
                                                     └──► I  Strategy payment (doc 11)

H4 technology art manifest (doc 10 §8) ── independent; the flow ships without it

J1 Staging rename (mechanical) ──► J2 re-tile ──┬──► J3 Inventory page 1 (Units)
   (doc 12 §2.2)                   (doc 12 §2)  ├──► J4 the shared count + cost readout
        D2 (doc 06 §2) ───────────────►         ├──► J5 Inventory page 2
                                                └──► J6 Inventory page 3 (doc 12 §7) — built, M23
```

- **J1 is a pure rename and must be its own commit** — `ParkingSpaceModal` → `StagingModal`, `ParkingCanvas` → `StagingCanvas`,
  `parkingDropTarget` → `stagingDropTarget`, `parkingDraggability` → `stagingDraggability`, `getParkingDropRect` → `getStagingDropRect`, `PARKING_PLACEMENT` → `STAGING_PLACEMENT`, the
  `'toParking'` → `'toStaging'` drag discriminator and every `parking-modal__*` → `staging-modal__*` class. Completed: a rename tangled into a
  redesign would be unreviewable.
- **D2 before J2.** Get the bottom edge right in the two-constant fix, then re-tile on top of it.
- **J6 was blocked on an engine PR, not merely last — updated, no longer a build blocker.**
  `Player.technologyDeck` was redacted from every viewer including its owner; the decision was to
  **un-redact it upstream** ([doc 13](./13-upstream-and-mirror-work.md) §2) rather than work around
  it, and that PR is now **merged** (`sc-boardgame/rulesEngine#13`). `server/.engine-ref` has not
  re-pinned past it yet, so the live wire still redacts the field today — M23 built the page fully
  against the un-redacted shape and degrades honestly for as long as that remains true (doc 12 §7.1,
  `hud/build/technologyInventory.ts`). Catalog pricing by `CardId` is exact once the deck is
  visible, per doc 13 §2's own argument.

### Before any of part three: doc 13 §1

**`UnitId` gained a permanent `owner` in the engine an hour after the revision our server pins.**
Nothing is broken today; everything breaks on the next re-pin, including unit ownership on the map.
It is independent of whether Iteration 6 ships, it is a correctness regression waiting on an
unrelated event, and it is a hard blocker for the Inventory's `<inPlay>` counts.
**Raise it as its own PR now.**

- **H1 first, and alone.** Widening `BuildPage` → `OverlayPage` touches `buildStepFlow.ts`,
  `liveReact.useBuildPage` and `BuildOverlay.tsx`; H2, H3 and I all build on it. It is also the
  change most likely to regress the shipped Build pages, so it wants its own reviewable commit with
  the existing `buildStepFlow.test.ts` cases untouched.
- **H4 is independent and deferrable.** With no verified art a technology renders `<Card>`'s
  placeholder face, which is the repo's standing honest-absence policy — so the whole purchase flow
  can be built, tested and demoed before a single filename is verified. Given the state of the
  source art (doc 10 §8: three naming conventions, one leader with no directory at all, and
  numeric-suffix variants), **assume H4 takes longer than H2**.
- **I depends on H1 only, and splits in two.** Industrial Strategy (doc 11 §2–§4) is **much smaller
  than the brief assumed** — it buys nothing and has no discount, so its page is a cost readout plus
  the payment staging. The card-funded *discounted* technology purchase (doc 11 §5) is the flow the
  brief actually described; it reuses H2's Technology page but submits a `PlayEventCard` resolution,
  so it is the larger piece and is scoped separately.
- **F depends on part one's A1 — twice over.** It needs per-unit identity to know which marine in a
  stack was clicked, *and* it shares `useDragToken`'s pointer-up branch with A2: after both land,
  that branch is a three-way split (commit / click-opens-chooser / drag-missed-so-toast, doc 08
  §4.1). Whichever of A2 and F lands second owns getting that split right. If part one slips, F
  slips with it — say so rather than half-building a group-granular destroy.

## 4. Scope boundaries — say these out loud rather than widening silently

- **No client-side rulebook, still.** Every affordance is a presence-check over
  `liveStore.legal`. No `if (unit.movement >= distance)`, no area-capacity check, no "is it my
  turn". If a boolean expression in a diff restates a rule from `rulesEngine/`, it is wrong by
  construction (hookup guide §3.1).
- **Mock mode stays byte-identical.** Every new behaviour is gated at the gesture entry point
  (`liveModeActive()` / `useIsLiveMode()`), never inside `gameStore`. The additive
  `memberIndex` field is deliberately left **unset** in mock mode precisely so mock's
  whole-group hide/move path is unchanged — see doc 02 §2.3. The existing scene/DnD tests passing
  unmodified is the regression proof.
- **No new editor, anywhere.** Retreat's unit selection routes through the existing
  `consoleStore.pendingConfirm` mailbox to the existing `RetreatEditor` (hookup guide §3.3). If a
  stream finds itself building a second selection UI, it has gone wrong.
- **The combat/battle screen stays console-only.** Retreat gets a map gesture because its
  destination is an *area* — a thing the map can name. Skirmish pairing, support assignment and
  target choice do not move units between areas and are out of scope, unchanged from the Phase-3
  scope guard.
- **No per-event animation.** A unit still teleports on the next re-seed. The no-client-side-
  event-folding decision (hookup guide §2.4) is untouched; nothing here may add a second update
  path to make a move animate.
- **No batching in the base scope.** One drag = one unit stays the model. Multi-unit batching is
  reconsidered *only* as doc 02 §6's explicitly-marked stretch, and only after A1 makes a single
  drag correct.

## 5. The governing principle for part two, and the decisions behind it

Two maintainer decisions taken during review turned out to be one principle, and it is worth stating
once at the top because it explains most of part two's shape:

> **If a command acts on a thing that is drawn on the board, clicking that thing is the
> interaction. The Commands area is only for commands with no board target at all. And nothing
> ever hands off to the console — *"the console should not be required anymore in a finished
> game."***

### Decided during review

| # | Decision | Effect |
|---|---|---|
| 1 | **Destroy is not a Commands-area button.** Clicking a unit / base / transport opens the same chooser dropdown that planets and order stacks already open, with a Destroy row | Doc 08 rewritten: no targeting mode, no mode store, no red hover state. The confirm modal stays. **Tier 2 is now nearly empty** — see doc 07 §4 |
| 2 | **`ExecuteOrder`/`TakeEventCardOption`/`RevealOrder` stay out entirely** — order stacks and planets already have proper click integration | Doc 07 §4(a); the earlier "render a prompt banner" idea is dropped too |
| 3 | **Setup: zero-field commands only.** `DeclineBasePlacement` is admitted to Tier 1; every other Setup command stays out | Doc 07 §4 |
| 4 | **Bend the no-editable rule for the Strategy family only** (not `DiscardCombatCards`), and put the refinement UI **in the bar** as a small inline menu — never a console redirect | Doc 07 §4(b) |
| 5 | **No console redirects anywhere.** This retroactively affects **Retreat** (doc 03), whose cheapest path was `openConfirmFor` → the console's `RetreatEditor` | Doc 03 §1.1: build a small `live/hud/RetreatPicker` over core's *pure* `retreatUnitChoices`/`withRetreatUnits` instead |

Decision 5 is the one with real cost: it converts Stream B from "~80 lines, no new UI" into
"~80 lines plus a ~100-line picker". Doc 03 §1.1 states the fallback and requires it to be
*recorded* rather than silently taken.

### Assumptions still open

1. **The Commands area sits *above* the bottom bar**, horizontally centred, anchored to the same
   `--hud-safe-bottom` var doc 06 §2.2 introduces. The brief says "centre of the screen at the
   bottom of the map viewport"; since the bottom bar already occupies the lowest ~16.5vh, this
   reads it as "the lowest part of the map that is actually visible". Doc 07 §2.
2. **Only destroy routes through the confirmation modal.** Pass/draw/decline buttons submit
   directly — they are prompted, expected, and part of normal play. Doc 09.
3. **Changing `--modal-h` (doc 06 §2.2) changes the standalone resource modal too**, not just the
   build-context ones. Intended — it has no bottom margin today and overlaps on a short window —
   but it is a behaviour change beyond the literal ask.
4. **A hand-maintained classification decides which commands are "prompted" vs. "common"**
   (doc 07 §3). The survey confirmed there is **no wire-level "awaiting your answer" flag** — it
   must be derived from `topFrame(view)` plus a seat comparison that *nothing in the repo currently
   does*. Presentation, not legality: every command shown still comes from `legal` and is submitted
   verbatim. A drift-alarm test keeps the table honest as the engine grows.

## 6. Green bar

```bash
npm run build     # tsc -b && vite build — exit 0
npm run lint      # oxlint — prints nothing
npm test          # vitest run — all pass
```

**Measured baseline at plan time**, on `main` at `493716d`, run for this plan rather than recalled:
**118 files / 2151 tests, all passing.** Record the real end-of-iteration numbers in doc 05 —
several prior iterations shipped with a stale count in `summarization.md`.

Plus, per doc 05 §4: a **live two-seat run against a real server** in which a Mobilize order is
executed and units are moved *entirely by dragging*, and a battle is retreated from by dragging —
with the console panel closed. Iterations 3, 3.1 and 4 each shipped "finished" work that had never
been exercised in the running app; a gesture change is exactly that class of work, and unit tests
cannot tell you that a drag feels usable.
