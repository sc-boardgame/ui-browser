# Iteration 11 — playing an Event card on the board, not in the console

**The ask** (maintainer, condensed to its eight requirements — the verbatim list is reproduced in
full below):

> When it is time to play event cards, show my playable event cards **prominently in the centre of
> the screen, next to each other** (R1), **not too large, so several fit** (R2). **Clicking one
> selects it** (R3). Selecting shows that card's **options in the button area** (R4): a single
> **confirmation** button for a one-shot card (R4a), **all the options as buttons** for a card with
> several (R4b), the **corresponding existing UI** for a complex one — buying a technology, a
> building (R4c) — and, for a card that places a specific unit, **the staging area opens with the
> unit inside and I drag it onto the map** (R4d). A **toggle at the top** shows/hides the row (R5),
> and it **vanishes once a card (or no card) has been selected** (R6). **"Decline event cards" must
> be in the button area** (R7). Cards that park in the play area already have a mechanic — those are
> **out of scope** (R8).

This directory is the implementation plan.

> **STATUS: plan only.** No production code has been written for it. This plan was authored on
> `fix/combat-live-play-defects` while three sibling agents were editing `src/hud/combat/**`,
> `src/live/liveReact.ts`, `src/live/liveGestures.ts`, `src/state/combatModel.ts` and
> `docs/design/ui-design/15-combat-viewport.md`. **Two of those files — `liveReact.ts` and
> `liveGestures.ts` — are files this iteration also needs. Rebase after that branch merges rather
> than editing in parallel** ([`04-milestones.md`](./04-milestones.md) §3).

---

## ▶ Before writing a line: [`01-architecture.md`](./01-architecture.md) §0

The research this plan was seeded from was second-hand and contained **five wrong file paths and four
line drifts**. Every citation in this plan has been re-read from source; §0 lists the corrections.
**Two of them would have produced a design mistake, not merely a bad footnote** — most importantly
`CommandsArea.tsx` lives at `src/live/hud/`, not `src/hud/bottom/`, which is the only reason it may
import `sc-console/core` at all.

---

## Documents

| Doc | Covers |
|---|---|
| [`01-architecture.md`](./01-architecture.md) | **The citation corrections (§0), then the design.** Surfaces and where each module lives by kind; why the tray is a `src/live/hud/` sibling and not a `state/` bridge; why the options row is a sibling surface and not a `commandsAreaEntries` row; the projection addition and its redaction rules; the matchers; **the pick/form spine (§5)**; `GainUnitsChoice`'s one-drag model (§6); generalizing §13.19 (§7); the import-boundary table (§8) |
| [`02-card-taxonomy.md`](./02-card-taxonomy.md) | **All 38 designs / 70 copies, classified**, with the counting correction the digest got wrong; the six card locations and their redaction; the legality window; the three buckets; **the non-exhaustive-candidates subtlety (§6.1)**; the two recursions (§7); the honest out-of-scope status table (§8) |
| [`03-resolution-kinds/`](./03-resolution-kinds/README.md) | **One document per `EventCardResolution` kind** — the individual plans the maintainer asked for. 13 wire variants, 12 documents |
| [`04-milestones.md`](./04-milestones.md) | Eight milestones, six PR boundaries, the dependency graph, the collision map, the doc-update list, the risk table, the green bar |
| [`05-testing.md`](./05-testing.md) | The test bar per milestone, **the seven load-bearing assertions**, the grep list, the acceptance checklist, the live-verification script |
| [`06-open-questions.md`](./06-open-questions.md) | Eight questions. **Q1, Q2 and Q7 block work**; the rest have stated defaults |

**Read first, in this order:** [`../../../ui-element-hookup-guide.md`](../../../ui-element-hookup-guide.md)
end to end (this iteration lives almost entirely inside it), then
[`../../../design/ui-design/13-build-modal.md`](../../../design/ui-design/13-build-modal.md) §13.19
(the one resolution kind already shipped — iteration 11 generalizes it), then
[`../../../design/ui-design/14-setup-phase.md`](../../../design/ui-design/14-setup-phase.md) §14.4 and
§14.7 (the staging/placement analogue, **including why §14.7's shape is the wrong one to copy here**),
then [`../../../design/ui-design/12-live-map.md`](../../../design/ui-design/12-live-map.md) §12.4.7
(the Commands area, and the two-surfaces defect that shapes this plan's §2.2).

---

## The shape of the work

**This is a hookup iteration, and an unusually favourable one.** Almost nothing here is new
machinery; the great majority is *selecting the right existing thing*.

| What this iteration needs | The shipped thing it reuses |
|---|---|
| A card row with click-to-select-and-persist | `hud/common/Card.tsx`'s `forceEnlarged` (`:90`) — the exact mechanism `CardHand.tsx` already drives (`:95-99`, `:133`, `:150`) |
| Event-card art for all 38 designs | `live/projection/eventCardArtManifest.ts` — **fully solved, zero asset work** (`:80-129`) |
| A live-only HUD surface with its own store | `live/hud/retreatPickerStore.ts` + `RetreatPicker.tsx` — read its header first |
| A gesture-owned row in the button area | `CommandsArea.tsx`'s `StartingForcesConfirmRow` (`:147-174`) |
| A staging area that "opens" with a piece inside | `hud/setup/SetupStaging.tsx` + `hud/common/staging/StagingTile.tsx` — **`StagingTile` needs zero changes** |
| A DOM→scene drop onto a map area | `live/sceneDrop.ts`'s `resolveSceneDropTarget` (`:90-116`) — per-area targeting is already its default shape |
| A card-funded purchase with a nested payment | `commandBridge.ts`'s `withResolutionPayment` (`:970`) + `matchCardFundedTechnologyPurchase` (`:950`) — §13.19 |
| The pick-vs-form decision | **`sc-console/core`'s `needsResolutionEditor` (`resolutionEditor.ts:542-573`)** — do not re-derive it |

**Genuinely new:** two `LocalPlayerState` fields, one pure classifier module, one card row, one
options row, five matchers, one `PlacementDrag` variant. That is the whole diff.

**Budget it as** ~35% the classifier and its taxonomy tests, ~25% the `GainUnitsChoice` drag,
~20% the tray/options UI, ~20% the `PurchaseBuildingOrModuleChoice` generalization.

---

## The load-bearing discovery: **`needsResolutionEditor` already answers R4**

`ui-console` already divides every resolution-bearing event card into two classes, and **that
division is exactly the maintainer's R4a/R4b vs R4c/R4d line.**

| `needsResolutionEditor` | Meaning | Requirement | UI |
|---|---|---|---|
| **`false` — "pick"** | every enumerated candidate is *already a complete, labelable answer* | R4a / R4b | buttons in the button area, submitted verbatim |
| **`true` — "form"** | several independently-chosen components; a genuine cross product | R4c / R4d | hand off to a UI that already exists |

**So iteration 11 is not "build an event-card UI." It is "build the shell, and then most of the deck
is nearly free."** The numbers, recounted line-by-line from
`rulesEngine/.../EventCardFixtures.java` for this plan:

| Bucket | Designs | Physical cards | Delivered by |
|---|---|---|---|
| **A — no resolution at all** (R4a) | 18 | 31 | **M3** |
| **B — "pick"** (R4b) | 6 | 13 | **M3** |
| **C — "form"** (R4c/R4d) | 14 | 26 | M5, M6, M7 — and 2 designs are **already shipped** |
| | **38** | **70** ✓ | |

> **M3 — the shell plus every A and B card — makes 24 of 38 designs and 44 of 70 physical cards
> playable from the board, with no drag, no overlay, no staging area, and no new placement
> machinery.** That is 63% of the deck for the cheapest third of the work, and it is the entire
> sequencing argument.

Getting this split wrong is not hypothetical: **Refinery Bombardement's eight candidates each *are* a
complete answer, but the collapse logic gated on the wrong predicate and opened a redundant second
editor** — a real shipped defect, recorded at `resolutionEditor.ts:517-524`. It is pinned by a named
regression test in [`05-testing.md`](./05-testing.md) §2.1.

---

## Cross-cutting decisions

Argued once here; each document refers back rather than re-arguing.

### D1 — A new sibling surface in `src/live/hud/`, not an entry in `CommandsArea`'s flat list

Three rules make this forced rather than preferred:

- **The governing rule** (`12-live-map.md:668-671`): *"if a command acts on a thing drawn on the
  board, clicking that thing is the interaction; this bar is only for commands with no board target
  at all."* R1–R3 draw event cards as clickable things. From that moment `PlayEventCard` has a
  target.
- **The hard invariant** (`12-live-map.md:751-753`): *"every command has exactly one surface."*
  Learned from a real defect — `UseIndustrialStrategy`/`DeclineStrategyChoice` shipped in the bar
  **and** on the overlay's Strategy page, giving **two Decline buttons on screen at once and two
  independent submit paths** (`:736-753`). Both were removed from the bar.
- **`commandsAreaEntries` structurally cannot express selection-scoped options** (`commandsArea.ts:351-354`
  → `CommandsArea.tsx:204-235`): a flat, single-level narrowing of `legal` whose rows submit directly.

**The four combat-viewport rejection counts do not apply here**, and it is worth saying why so the
precedent is not mis-cited: (1) gated on live mode — an event-card UI is legitimately live-only, like
the Build overlay; (2) *"`CommandsArea.tsx` imports `sc-console/core`, forbidden to `hud/**`"* — the
file is at `src/live/hud/`, where that import is legal, and so is the new component; (3) excludes
every `BattleFrame` command by name — the opposite situation; (4) wrong CSS anchor for a full-screen
modal — this is not a full-screen modal. ([`01-architecture.md`](./01-architecture.md) §2.2.)

### D2 — `DeclineEventCards` stays exactly where it is. R7 is a **verification** task

Already wired: `commandsArea.ts:107` (`'prompted'`), prompted at `RegroupingFrame`/`PLAY_EVENT_CARDS`
(`:307-311`). It has no board target, so the bar is its one correct surface.

**Do not build a Decline button into the tray or the options row.** That would be the
`UseIndustrialStrategy` defect for the third time and the `DeclineBasePlacement` decision for the
second (`14-setup-phase.md:434-446`: *"combining it with a Decline option in the same gesture would be
a second Decline surface in all but name, the exact defect the iteration-6 integration fix undid once
already"*). **M1 carries no production code for R7 — only a test.**

### D3 — A new `LocalPlayerState` projection field, with a hard split of responsibilities

There is genuinely no projected list of the local player's playable cards: `hand` (`types.ts:667`) is
the **combat** hand, and `eventCardsInPlay` (`:668`) is fed by a deliberate **allowlist**
(`projectView.ts:796-813`) that excludes `Revealed` and `DrawnForImmediateExecution` by name.

Two new optional fields — `eventCardsInHand` (`Revealed(me)`) and `pendingEventCardResolution`
(`DrawnForImmediateExecution(me)`) — with **one rule stated in both doc comments**:

> **The projection decides what art is on the row. `legal` decides everything else** — what is
> clickable, which buttons appear, what is submitted. No projection field ever answers a legality
> question.

Deriving the row from `legal` alone was seriously considered (it is §13.19's own idiom) and is
rejected only as the *sole* source, for three stated reasons — chiefly that
`DrawnForImmediateExecution` is at a location no `PlayEventCard` in `legal` ever names
([`01-architecture.md`](./01-architecture.md) §3.2).

**Redaction is two rules and both hold by construction**: a `DrawnUnread` card is never named for
anyone (it is in neither filter — verified: `PlayerView.withoutHiddenEventCards:121-124` hides it
from **everyone including its owner**), and another player's `Revealed` cards never appear at all.
**This iteration projects no opponent count**, because nothing in scope renders one.

### D4 — `GainUnitsChoice` is one drag, one drop, one submit

The wire type carries **one** planet and **one** area (`EventCardResolution.java:28`); a branch's
units *"all land[] in the same chosen destination area atomically"* (`UnitGiftOption.java:7-12`); and
`LegalCommandGenerator.gainUnitsChoices` (`:2313-2330`) crosses every printed option with every
friendly-or-empty area, so **each candidate is already a complete answer**. `ui-console` classes it a
form only because it has two independently-chosen components, not because it needs N destinations.

⇒ Widen `placementStore.ts`'s `PlacementDrag` with a `'grantedUnit'` variant on the `'technology'`
variant's precedent; `releaseGrantedUnitPlacement` on `releaseUnitPlacement`'s template;
`matchGainUnitsChoice` on `matchCardFundedTechnologyPurchase`'s template.

**Do NOT build a `startingForcesStore`-style compose-then-confirm store.** Every one of its fields
would be dead weight. **And note the rollback difference**: there is **no cart item to restore**,
because the staged thing is a `legal`-derived *read*, not client state — a rejected submit clears the
pending token and the tile simply keeps rendering, because `legal` still offers it.

### D5 — Generalize §13.19; do not rebuild it

`PurchaseTechnologyChoice` is **already done**. `PurchaseBuildingOrModuleChoice` is its structural
twin — same nesting, same drag-start `funding` fork (`placementStore.ts:164`), a different page of
the same overlay. The one genuine change is generalizing `withResolutionPayment` (`:970`) off
`technologyId`, **in its own commit, whose acceptance is that its existing test file is not in the
diff.**

**The two things §13.19 left unbuilt:**

- **Auto-open — CLOSED by M5**, and with a *better* mechanism than the deferred one.
  `overlayPageForFrame` is **not** widened (that was the reason for the deferral,
  `10-known-limitations.md:613-620`); instead, R4c gives a user-initiated trigger that never existed
  before — the player selects the card and the overlay opens at that page. It cannot fire for a
  player who was not asking.
- **`addOneToHand` — DEFERRED to M8, the designated cut.** The flag must be decided at drag-start and
  carried on a shared drag shape, for two designs. If cut, `10-known-limitations.md:621-625` **stays
  and is re-dated**, never silently left implying coverage. UI shape is **Q4**.

### D6 — The toggle (R5/R6): one pure function, so the other reading is one line

Lives in the tray's own header — **not** in the Commands bar, whose "Commands ▲" toggle already means
something else (`12-live-map.md:701-709`). Backed by `eventCardPlayStore.trayHidden`. Renders iff the
phase is open **and** nothing is selected; resets to `false` on every closed→open transition so a hide
never leaks into the next round.

**The R6 interpretation is an assumption and is flagged as one** (**Q7**): *the toggle exists only
while the "play an event card?" decision is still pending.* The whole rule is
`eventCardTrayVisibility.ts`, a pure function with a truth-table test, mirroring
`commandsAreaVisibility`'s pure-policy/untested-component split (`12-live-map.md:701-703`).
**Switching to the alternative reading is one line plus one test row.**

---

## Scope boundaries — stated out loud rather than widened silently

**In scope: only `PlayEventCard`, `DeclineEventCards`, `ResolveDrawnEventCard` at Regrouping Step 8.**

**Out of scope per R8** — everything that parks in the play area and fires later at a different phase
via a wholly separate command. **The maintainer's ruling is right for six of those commands and
generous for the other six**, and saying so is the point: the boundary must read as a deliberate
deferral, not an implied claim of coverage.

| Deferred command | Board-reachable today? |
|---|---|
| `DeclinePreemptiveAction` · `DeclineUnexpectedAction` · `UseDoubleTime` · `UseProgressiveStrategy` · `UseSpecializedStrategy` | ✅ Commands area (`commandsArea.ts:121, 122, 129, 108, 119`) |
| `UseIndustrialStrategy` · `DeclineStrategyChoice` | ✅ the overlay's Strategy page |
| `UseEventCardStartOfBattleAbility` · `UseRetreatEventCard` · `UseAdaptiveStrategy` · `ChooseAdaptiveStrategyCard` | ❌ **console only** (`:251-254`) |
| `UsePreemptiveAction` · `UseUnexpectedAction` | ❌ **not referenced in any submission path** (`:146-147`) |

**Read the last row twice: a player can DECLINE a preemptive or unexpected action from the board but
cannot USE one.** That gap predates this iteration and is unchanged by it.
([`02-card-taxonomy.md`](./02-card-taxonomy.md) §8 has the full table.)

**Also out of scope and untouched:** `src/hud/bottom/EventCardsInPlay.tsx` (R8, explicitly);
`TakeEventCardOption` (already a map gesture); `src/engine/eventCardGrid.ts` (dead code);
the one-resource discount on card-funded purchases (`10-known-limitations.md:626-637` — the honest fix
is upstream).

---

## Non-negotiable invariants

- **The legality rule.** Every option shown corresponds to a command in `legal` **right now**.
  Commands are **selected**, never constructed. Tests assert with **`toBe`**, never `toEqual` — the
  one assertion that distinguishes "selected" from "constructed and coincidentally right."
- **Import boundaries** (`src/live/importBoundary.test.ts`): `live/**` ↛ `hud/**`/`scene/**`;
  `hud/**`/`scene/**` ↛ `sc-console/core`; `hud/**`/`scene/**` → `live/**` permitted.
  **A store in `state/` with its component in `hud/` is one sanctioned bridge; a store beside its
  component in `src/live/hud/` is the other, and it is the right one here** — `retreatPickerStore.ts`
  is the precedent ([`01-architecture.md`](./01-architecture.md) §2.1).
- **`openConfirmFor` cannot be reused unmodified.** `src/console/ConfirmSend.tsx:35-39` documents that
  the mailbox path's `candidates` is `undefined` for `PlayEventCard` — which would degrade every
  sub-form to blind manual entry — *and* it opens the console panel, the redirect this iteration
  exists to remove (`13-build-modal.md:1532-1535`).
- **The `commandsArea.ts` drift alarm** (`commandsArea.test.ts:24-32`): every `ALL_COMMAND_TYPES`
  entry classified or excluded. **No table edit is needed — but both reason strings must be updated
  to name the tray.** A reason string that has stopped being true is the drift the alarm cannot catch.
- **No client-side event folding.** State comes from the reseed (hookup guide §2.4). Iteration 10's
  event-tail reframe is explicitly *not* a precedent: it was permitted because battle logs are not
  game state. **A player's hand is.**
- **Honest degradation.** A card whose resolution the UI cannot compose **says so plainly, stays
  visible and selectable, and keeps the console path reachable.** It never offers a wrong or partial
  answer, and it never silently disappears from the row. This is a typed contract —
  `{kind:'unsupported', reason}` — not a convention.

---

## The maintainer's requirements, verbatim

Reproduced so this plan can be checked against the ask without a second file.

- **R1** — When it is time to play event cards, show the player's playable event cards **prominently
  in the centre of the screen**, laid out **next to each other** (side by side, a row).
- **R2** — Make them **not too large**, so that theoretically **multiple fit next to each other**.
  The size constraint is driven by "several must fit in the row", not by a fixed pixel value.
- **R3** — **Clicking** an event card **selects** it.
- **R4** — Selecting a card shows that card's **options in the button area**. What is shown depends on
  the card:
  - **R4a — one-shot card**: show just an **additional confirmation** button — *"play this event card
    / do the action described on it."*
  - **R4b — multiple options**: show **all the options** in the button area, as buttons.
  - **R4c — complex options** (buying a technology, building a building or a unit, …): **open the
    corresponding existing UI** for that (the Build overlay, the Technology page, etc.) rather than
    trying to express it as buttons.
  - **R4d — place a specific unit**: the **staging area should open with the unit inside**, and the
    player **drags and drops the unit onto an area on the map**.
- **R5** — There must be a **toggle switch at the top** to **show or not show** the event cards that
  can be selected.
- **R6** — The toggle **vanishes when an event card (or no event card) has been selected**.
- **R7** — The **"decline event cards" option must be available in the button area**.
- **R8** — *"There already is a mechanic for event cards that are placed in the playarea — so I guess
  this is fulfilled already."* Playing a card whose effect is "keep this in the play area" is still in
  scope up to and including the moment it lands there.

---

## Green bar

```bash
npm run build     # tsc -b && vite build — exit 0
npm run lint      # oxlint — prints nothing
npm test          # vitest run — all pass
```

**Baseline, as reported and NOT re-measured for this plan**: `main` @ `af5b95c` —
**219 test files / 5187 tests**. **Re-measure before starting.** This repo has shipped a stale
baseline at least twice (iteration8 doc 07 §1 documents it), and this plan was written two commits
ahead of `af5b95c` with three agents actively editing `src/`.

Plus a **live two-seat run with the console panel closed** —
[`05-testing.md`](./05-testing.md) §7's twelve-step script. If the panel has to be opened for a card
this plan claims to cover, the iteration failed its brief.
