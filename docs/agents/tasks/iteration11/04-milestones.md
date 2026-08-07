# 04 — Milestones, PR boundaries, dependency order

Every milestone states: what it delivers, which files it creates or changes, its acceptance criteria,
its test assertions (detail in [`05-testing.md`](./05-testing.md)), and whether it is independently
shippable.

---

## 0. If you are starting today

Three things can begin immediately, by different people, and none depends on any decision still open:

| Do now | Why first |
|---|---|
| **M1** — the projection field + R7's verification test | Contract change; everything downstream reads it, and doing it later means touching `types.ts` + fixtures twice |
| **Q2** (can `resolutionModelsFor`'s `gainUnits` model label a printed option?) | It is a **read**, it takes an hour, and M7's whole tile design forks on the answer ([`06-open-questions.md`](./06-open-questions.md)) |
| **Q5** — raise the `ui-console` upstream ask | Someone else's review cycle. Raising it on day one costs nothing and it is the only path to closing the nested-resolution gap |

**Read [`01-architecture.md`](./01-architecture.md) §0 before anything else** — it lists five wrong
file paths in the research that seeded this plan, two of which would produce a design mistake.

---

## 1. Dependency graph

```
M1 projection + R7 verification ──┬──► M2 tray shell (display + selection + toggle)
                                  │        │
                                  │        ▼
                                  │    M3 the classifier + options row
                                  │    ══ R4a confirm + R4b pick ══
                                  │    ══ 24 of 38 designs, 44 of 70 cards ══
                                  │        │
                                  └────────┼──► M4 ResolveDrawnEventCard round trip
                                           │
                                           ├──► M5 R4c technology handoff (small)
                                           │
                                           ├──► M6 R4c PurchaseBuildingOrModuleChoice
                                           │       (M6a withResolutionPayment generalization,
                                           │        own commit, first)
                                           │
                                           └──► M7 R4d GainUnitsChoice  ← the big one

M8 optional trailing: addOneToHand · multi-area DepleteAreas composer   ← designated cuts
```

**M2 and M3 could in principle be one milestone.** They are split because M2 is *display + selection*
and is verifiable on screen with nothing wired, while M3 is where every legality question lives. A
tray that renders the right cards and highlights the right one, with no buttons yet, is a complete
and reviewable increment — and it is the one most likely to need visual iteration with the
maintainer, which should not be blocked behind matcher review.

---

## 2. The milestones

### M1 — The projection field, and R7's verification

**Delivers.** `LocalPlayerState.eventCardsInHand` and `.pendingEventCardResolution`, projected and
redaction-tested. Plus the R7 test proving `DeclineEventCards` already works — **no production code
for R7 at all.**

**Files.**

| File | Change |
|---|---|
| `src/engine/types.ts` | two optional fields on `LocalPlayerState` (`:663-787`), beside `eventCardsInPlay` (`:668`), each with the DISPLAY-ONLY doc comment from [`01`](./01-architecture.md) §3.3 |
| `src/live/projection/projectView.ts` | two location filters in `projectLocalPlayer`, immediately beside the existing `eventCardsInPlay` block (`:796-813`) |
| `src/live/projection/projectView.test.ts` | the six-location redaction fixture |
| `src/engine/fixtures/playerView.ts` | mock values so mock and live stay in lock-step (hookup guide §1.3) |
| `src/live/commandsArea.test.ts` | **new case**: `DeclineEventCards` is `'prompted'` at `RegroupingFrame`/`PLAY_EVENT_CARDS` and appears in `commandsAreaEntries`' output |

**Acceptance.**
- A wire view holding, for two seats, one card at each of the six `EventCardLocation` variants
  projects `eventCardsInHand` containing **exactly** the viewer's own `Revealed` ids.
- The viewer's own `DrawnUnread` card is **absent** — the assertion a `location.player === wire.player`
  filter without the kind check would fail.
- No opponent id appears in either field, ever.
- `pendingEventCardResolution` is set iff the viewer owns a `DrawnForImmediateExecution` card.
- Optionality: every pre-existing hand-built `LocalPlayerState` literal in the suite still compiles
  **unedited** (the bar iteration 6 set, `types.ts:704-707`).

**Independently shippable?** **Yes.** Nothing renders the fields; the redaction test is the value.

---

### M2 — The tray shell: R1, R2, R3, R5, R6

**Delivers.** A centred row of the local player's playable event cards, click-to-select, and the
show/hide toggle. **No submit path of any kind.**

**Files.**

> **CORRECTION (M2, landed) — read before trusting the table below.** `EventCardTray.tsx`/`.css`/
> `.test.tsx` moved to **`src/hud/event/`**, and their mount point moved to **`HudOverlay.tsx`**
> (not `LiveHud.tsx`). Reason: `<Card forceEnlarged>` (a hard reuse requirement — no second enlarge
> path) is a `hud/**`-only capability (it portals into the shared `z-hud-pop` layer), and
> `live/** ↛ hud/**` (`importBoundary.test.ts` rule 2) is absolute — verified by running that test
> against every pre-existing `src/live/**` file: none imports `src/hud/**` today, so the tray would
> have been the first violation, not a precedented exception. `eventCardPlayStore.ts` and
> `eventCardTrayVisibility.ts` need no `hud/**` capability of their own and stay exactly where the
> table says. Full account: `01-architecture.md` §2/§2.1's own CORRECTIONs, and
> `EventCardTray.tsx`'s / `eventCardPlayStore.ts`'s header comments.

| File | Change |
|---|---|
| `src/live/hud/eventCardPlayStore.ts` | **new** — `{ selectedCardId, trayHidden, select, clearSelection, setHidden }` on `retreatPickerStore.ts`'s shape |
| `src/live/hud/eventCardTrayVisibility.ts` | **new, pure** — `(phaseOpen, selectedCardId, trayHidden) → 'absent' \| 'row' \| 'rowWithToggle'`, plus a colocated `eventCardTrayToggleVisible(phaseOpen, selectedCardId)` (see the file's own header for why a second, tiny function rather than a fourth enum member) |
| `src/live/hud/eventCardTrayVisibility.test.ts` | **new** |
| `src/hud/event/EventCardTray.tsx` | **new** (moved from `src/live/hud/` — CORRECTION above) — the row + toggle |
| `src/hud/event/EventCardTray.css` | **new** (moved — CORRECTION above) |
| `src/hud/event/EventCardTray.test.tsx` | **new** — mount-safety (the shipped `SetupStaging`-class render-loop regression), R1/R2/R3/R5/R6, and the `uiStore.selectedCardId` independence test |
| `src/hud/HudOverlay.tsx` | one import + one mounted line: `<EventCardTray />`, unconditional, beside `<SetupStaging/>`/`<FactionPicker/>`/`<CombatViewport/>` (CORRECTION above — **not** `src/live/hud/LiveHud.tsx`) |
| `src/live/liveReact.ts` | `useEventCardHand()` — additive hook, returning a plain `sc-console/core`-free `{cards, pending, phaseOpen}` |
| `src/hud/common/cardSizes.ts` | `CARD_W_EVENT_TRAY` beside `CARD_W_INPLAY` (`:18`), plus a colocated `cardSizes.test.ts` pinning R2's "≥4 fit" arithmetic |

**The R5/R6 lifetime, specified.**
- **Where the toggle lives:** in the tray's own header, above the row. Not in the Commands bar — the
  bar's Tier-2 "Commands ▲" toggle already means something else (`12-live-map.md:701-709`) and two
  toggles with different meanings in one bar is a defect waiting to be reported.
- **What backs it:** `eventCardPlayStore.trayHidden: boolean`. Component-local `useState` was
  considered and rejected — `CommandsArea.tsx` keeps its Tier-2 flag local, but that flag has exactly
  one reader; `trayHidden` is read by the visibility function which the options row also consults.
- **Lifetime (the R6 reading, flagged as an assumption):** the toggle renders iff the phase is open
  **and** `selectedCardId === null`. Once the player selects a card — or the phase closes because
  they declined or played — the toggle disappears along with the row, because there is no longer
  anything to show or hide.
- **Self-healing:** `trayHidden` resets to `false` on every closed→open phase transition, so a hide
  never leaks into the next round. Same discipline as `CommandsArea.tsx` collapsing its Tier-2 flag
  the moment Tier 2 empties (`12-live-map.md:704-707`).
- **The alternative reading is one line.** The whole rule lives in `eventCardTrayVisibility.ts`, a
  pure function with its own test — mirroring `commandsAreaVisibility`'s pure-policy/untested-component
  split (`12-live-map.md:701-703`, hookup guide §4.4). If R6 means *"the toggle persists after
  selection"*, that is a one-line change plus one test row. **This is the design's answer to "make
  the other reading cheap."**

**Acceptance.**
- The row appears only at `PLAY_EVENT_CARDS` on the viewer's own turn, and is **absent** the rest of
  the round. Verify the absent case, do not assume it — the failure mode a bar that never disappears
  represents (iteration6 doc 05 §4 step 12).
- Cards render at a width at which **at least four fit side by side** at 16:9 (R2).
- Clicking selects and enlarges; clicking the same card deselects; clicking away deselects.
- The tray's selection is **independent of `uiStore.selectedCardId`** — selecting a combat-hand card
  does not disturb the tray and vice versa. Its own named test.
- Mock mode renders nothing new: `LiveHud` returns `null` (`:33`) and the `HudOverlay` snapshot is
  unchanged.

**Independently shippable?** **Yes** — a display-only element rendering real data is a complete
increment (hookup guide, lifecycle §1–2).

---

### M3 — The classifier and the options row. **The milestone that delivers most of the value.**

**Delivers.** R4a (confirm) and R4b (pick) for **24 of 38 designs / 44 of 70 physical cards**, plus
honest degradation for the remaining 14 designs.

**Files.**

> **CORRECTION (M3, landed) — three files the table below does not name, all additive.**
> `src/live/hud/EventCardOptionsRow.css` (the row's two own rules; every BUTTON reuses
> `.live-commands__row` verbatim); `src/live/hud/EventCardOptionsRow.test.tsx` (the wiring +
> the two negatives, driven THROUGH `<CommandsArea>` — mounting the leaf alone would test none of
> the seams that can break); and **`src/live/projection/projectCatalog.ts`**, which gained
> `wireEventCardId` — the exact inverse of the pre-existing `uiEventCardId`. That inverse is
> genuinely required and was simply missed by the plan: the tray's selection is a **ui `CardId`**
> (offset by `EVENT_CARD_ID_OFFSET`) while `legal` names **engine `EventCardId`s`**, so something
> has to convert, and doing it at the call site would restate the offset outside the one module
> that owns it. It is `undefined` for a non-event-card id, so the two namespaces cannot be
> confused, and `projectCatalog.test.ts` pins the round trip over the served catalog.

| File | Change |
|---|---|
| `src/live/eventCardPlay.ts` | **new, pure** — `EventCardPlayPlan`, the `needsResolutionEditor`-driven classifier ([`01`](./01-architecture.md) §5) |
| `src/live/eventCardPlay.test.ts` | **new** — the whole taxonomy table as cases |
| `src/live/hud/EventCardOptionsRow.tsx` | **new** — the buttons |
| `src/live/hud/CommandsArea.tsx` | one block, beside `StartingForcesConfirmRow` (`:213-217`) |
| `src/live/commandBridge.ts` | `matchPlayEventCard`, `matchDeclineEventCards` |
| `src/live/liveGestures.ts` | `submitEventCardOption` — narrow, throws on other types |
| `src/live/liveReact.ts` | `useEventCardPlayOptions()` |
| `src/live/commandsArea.ts` | **the two `EXCLUDED_COMMAND_TYPES` reason strings** (`:191`, `:202-203`) now name the tray |

**Acceptance.**
- A bucket-A card shows exactly **one** button, and clicking it submits **the `legal` element** — the
  test asserts `toBe`.
- Refinery Bombardement shows **N** buttons for **N** legal candidates and opens **no** editor. This
  is the shipped-defect regression (`resolutionEditor.ts:517-524`) and is its own named test.
- A bucket-C card shows a plain unsupported line **and stays visible and selectable**, with the
  "open in console ▸" row reachable.
- **No option is ever shown that is not backed by a `legal` element right now.**
- The two `EXCLUDED_COMMAND_TYPES` reason strings tell the truth about where the one surface is —
  the drift alarm (`commandsArea.test.ts:24-32`) stays green with no table edit.
- `submitEventCardOption` **throws** if handed any command type outside the three in scope.

**Independently shippable?** **Yes, and this is the one to ship if only one ships.**

---

### M4 — `ResolveDrawnEventCard`: the Accelerated Progress round trip

**Delivers.** Playing Accelerated Progress, then resolving the drawn card in the same tray.

**Files.** `commandBridge.ts` (`matchResolveDrawnEventCard`), `eventCardPlay.ts` (accept both
`@type`s via `resolvedCardsOf`), `EventCardTray.tsx` (render `pendingEventCardResolution`).

**Acceptance.**
- With a pending resolution, the tray shows **the drawn card and only the drawn card**, and the row's
  other cards are visibly unavailable — the engine refuses an ordinary `PlayEventCard` in that state
  (`Rejection.java:313`) and the UI must not look like it would work.
- **The UI never pre-empts any of the three rejections** (`:313`, `:321`, `:330`); they surface as
  ordinary toasts.
- `candidateResolutionsFor` is called with an **explicit** `type` argument at every call site —
  post-`cf028d6` the same card can be offered under both `@type`s and those must not merge
  (`resolutionEditor.ts:410-419`).
- `resolvedCardsOf` (`:394-398`) is the only place either command's card list is read. `ResolveDrawnEventCard`
  is `groupBy: ['card']` — **singular** (`catalogOfCommands.ts:464`) — and a hand-rolled
  `cmd.cards ?? [cmd.card]` is how the two drift apart.

**Independently shippable?** **Yes.** Small, and it closes a genuinely unreachable flow.

---

### M5 — R4c: the technology handoff (small, high value per line)

**Delivers.** Selecting Technological Advance / Technological Breakthrough opens the Build overlay at
its **already-shipped** Technology page — closing `10-known-limitations.md:613-620`'s auto-open gap
**without** widening `overlayPageForFrame`.

**Files.** `eventCardPlay.ts` (a `handoff` branch), `EventCardOptionsRow.tsx` (one button),
`liveGestures.ts` (open the overlay at the page).

**Acceptance.**
- Selecting either design and pressing the button opens the overlay at TECHNOLOGY.
- **Every §13.19 test passes unmodified.** M5 adds an opening, not a flow.
- The overlay does **not** open on its own for a player who did not select a card.
- `overlayPageForFrame` is untouched — grep the diff.

**Independently shippable?** **Yes**, and it is the best value-per-line in the iteration.

---

### M6 — R4c: `PurchaseBuildingOrModuleChoice`. **Two commits.**

**M6a — `withResolutionPayment` generalization. Its own commit, zero behaviour change.**
`commandBridge.ts:970` takes a resolution *locator* instead of a bare `technologyId`.
**Acceptance: every pre-existing `withResolutionPayment` test passes UNMODIFIED** — the repo's own
proof-of-faithful-extraction idiom (`14-setup-phase.md:193-196`).

**M6b — the feature.** `matchCardFundedBuildingOrModulePurchase`, the drag-start `funding` fork for
the UPGRADES page, the page selected from `legal`.

**Acceptance.**
- Disjointness in **both** directions from `matchPurchaseBuildingOrModule` (`:674`), both commands in
  one legal set (the `13-build-modal.md:1493-1497` shape).
- Brilliant Engineering's `free` variant needs **no branch** — its offered payment is empty, so the
  price is `{0,0}` and `stagedToPaymentWire` composes the empty payment. A `free`-flag read anywhere
  in the diff is a bug.
- **No subtraction anywhere in the diff.** Grep for it.
- The card-funded page renders only where `overlayPageForFrame` produced `null` — pinned by a test
  seeding a real Build order and a card-funded offer at once.

**Independently shippable?** M6a yes and trivially. M6b yes.

> **AS LANDED (M6b).** `matchCardFundedBuildingOrModulePurchase`/`cardFundedBuildingOrModuleChoiceIn`
> take `{upgrade: Upgrade}` rather than a bare id (there is no bare-id shape for a `Module`'s
> composite `{race, type}`), matched structurally via a new `commandBridge.upgradeEquals` — the
> predicate form `withResolutionPayment`'s locator was generalized to accept in M6a, so no second
> change to that function was needed. One extension beyond this milestone's own written scope:
> `hud/build/buildCost.ts`'s `itemCost`/`totalCost` gained a card-funded price override for parked
> `'building'`/`'module'` items (mirroring the technology page's pre-existing one), so a parked
> Brilliant Engineering tile prices at its real `{0,0}` rather than its catalog cost while sitting
> in the Staging cart — `13-build-modal.md` §13.29 has the full account, and doc 09's own
> `03-resolution-kinds/` page records the same two items.



---

### M7 — R4d: `GainUnitsChoice`. **The largest single item.**

**Delivers.** The staging area opening with the granted unit inside, dragged onto a map area.
4 designs fully (8 copies) + Invasion Preparation's unit branch (2 more).

**Files.** `src/state/placementStore.ts` (the `'grantedUnit'` variant),
`src/hud/build/placementDrag.ts` (`releaseGrantedUnitPlacement` + **one** other branch site — see the
CORRECTION below), **`src/scene/map/BuildPlacementLayer.tsx:52`** (the ghost gate — a `scene/**`
edit), `src/state/uiStore.ts` + `src/scene/dnd/types.ts` (`DragKind`, hand-synced),
`src/scene/map/AreaMarkers.tsx` (`accepts`/`onDrop` branch),
`src/hud/event/EventCardStaging.tsx` (**new**), `commandBridge.ts` (`matchGainUnitsChoice` +
`grantedUnitOptionIndexesFromLegal`), `liveReact.ts` (`useGrantedUnitOffers` +
`useGrantedUnitDropHighlight`), `liveGestures.ts` (`grantedUnitDropId`/`parseGrantedUnitDropId`,
`liveAcceptsGrantedUnitDrop`, `submitGrantedUnitDrop`, `submitGrantedUnitPlacement`).
Full detail: [`03-resolution-kinds/01-gainUnits.md`](./03-resolution-kinds/01-gainUnits.md).

> **CORRECTIONS (M7, landed).** Three files this table did not name turned out to be needed, and one
> it did name turned out not to be editable:
> - **`src/live/grantedUnits.ts` (NEW)** — the DISPLAY half (printed label + the branch's real wire
>   unit ids). It is its own module because `legal` decides which tiles EXIST and the card definition
>   decides what they SAY, and keeping the second unable to answer the first is the whole discipline.
> - **`src/scene/map/tokens/unitModelFor.ts`** — `grantedUnitModelIds`, the "drop an unknown id
>   rather than fall back to the race representative" filter. It lives in `scene/**` because the
>   model registry does and `live/**` may not import it.
> - **`src/hud/build/StagingCanvas.tsx`** — one forced narrowing: `drag?.placedItemId` no longer
>   typechecks against a union with a member that has no cart entry.
> - **`useStagingItemPress` is NOT a branch site** and cannot be — it dispatches on a `buildStore`
>   cart item's `PlacedItemKind`, and a granted unit has no cart entry by construction. See
>   [`01-architecture.md`](./01-architecture.md) §6.1's own correction.

**Acceptance.**
- Selecting Scouting Party makes a staging tile appear **per printed option the server is offering**,
  carrying its real printed label and a real 3D model — never a guessed unit type. **Q2 closed:**
  both the label and the real unit ids are reachable today with no upstream change; see
  [`03-resolution-kinds/01-gainUnits.md`](./03-resolution-kinds/01-gainUnits.md)'s own correction.
- Dragging a tile onto a friendly-or-empty area submits **one** `PlayEventCard`; every other area
  refuses the drop through the ordinary `accepts` path with **no limit encoded client-side**.
- **A rejected submit does not call `buildStore.restoreItem`** — the assertion that pins the
  no-cart-item divergence.
- The two `DragKind` unions agree (the named load-bearing test, iteration6 doc 04 §5).
- Disjointness from `matchBuildUnitDrop` (`:570`) in both directions.
- `startingForcesStore` is untouched; **no new compose-then-confirm store exists anywhere in the
  diff.** Grep for it.

**Independently shippable?** **Yes**, but it is the largest item and the second designated cut.

---

### M8 — Optional trailing work. **The designated cuts.**

| Item | Why it is optional |
|---|---|
| `addOneToHand` ([10](./03-resolution-kinds/10-purchaseTechnology.md)) | Two designs; costs an edit to a shared drag shape. If cut, `10-known-limitations.md:621-625` **stays and is re-dated** |
| Multi-area `DepleteAreas` board composer ([03](./03-resolution-kinds/03-depleteAreas.md)) | Three copies; needs a new multi-select map affordance. Honest degradation is already correct without it |

Cutting either is a **scope decision to record**, not a quality failure — the standing framing from
iteration6 doc 05 §1.

---

## 3. PR boundaries

Six PRs. Small and reviewable beats one large one, and these boundaries fall where the *review
question* changes.

| PR | Milestones | The review question it asks |
|---|---|---|
| **PR-1** | M1 | *Is the redaction right, and does the contract change break anything?* — a contract + projection review with no UI in it |
| **PR-2** | M2 | *Does the tray look and feel right?* — a visual review with no legality in it. The one most likely to need a second round with the maintainer |
| **PR-3** | M3 + M4 | *Is every option backed by `legal`, and is the classifier right?* — the legality review. M4 rides along because it is the same classifier with one more `@type` |
| **PR-4** | M5 | *Does selecting a card open the right existing page, and did §13.19 regress?* |
| **PR-5** | M6a, then M6b | **Two commits, one PR.** M6a's whole value is that its tests are unchanged, which is only visible as a separate commit |
| **PR-6** | M7 | *Is the drag right and is `startingForcesStore` genuinely untouched?* — the drag review |
| *(PR-7)* | M8, if it lands | one PR per item, or dropped |

**PR-1 and PR-2 can be worked in parallel by different people** (PR-2 can render against a mock
`eventCardsInHand` until PR-1 lands). **PR-3 must not start before PR-2 merges** — both edit
`EventCardTray.tsx`.

### Collision map — what must not be edited at the same time

| File | Touched by | How to avoid the collision |
|---|---|---|
| `src/live/commandBridge.ts` | M3, M4, M6b, M7 | **Additive only** — each appends its own matcher. No shared edit except M6a's `withResolutionPayment`, which lands first and alone |
| `src/live/liveReact.ts` | M2, M3, M7 | Additive hooks only; no shared function |
| `src/live/liveGestures.ts` | M3, M5, M7 | Each adds its own `submit*`. **M3 owns `submitEventCardOption`**; M5/M7 must not widen it, they add their own |
| `src/hud/event/EventCardTray.tsx` (moved from `src/live/hud/` — M2's own CORRECTION, §2 above) | M2, M4 | **M2 owns it.** M4 extends it after M2 merges — M4 must import from `src/hud/event/`, not the path this doc originally named |
| `src/live/hud/CommandsArea.tsx` | M3 only | One block. Nothing else in this iteration touches it |
| `src/state/placementStore.ts` | M7 only | — |

**Files this iteration must NOT touch** (owned by sibling agents on `fix/combat-live-play-defects`):
`src/hud/combat/**`, `src/live/liveReact.ts` *(currently modified — coordinate before M2)*,
`src/live/liveGestures.ts`, `src/state/combatModel.ts`,
`docs/design/ui-design/15-combat-viewport.md`. **`liveReact.ts` and `liveGestures.ts` are on both
lists** — this plan needs additive hooks in both, and the combat work is editing them right now.
**Rebase after that branch merges rather than editing in parallel.**

---

## 4. Documentation to update — not optional, and not at the end

| File | What changes |
|---|---|
| **`docs/design/ui-design/16-event-cards.md`** | **New.** This iteration's as-built home, following doc 14's structure. Add its row to `docs/design/ui-design.md`'s contents table |
| `docs/design/ui-design/05-card-display-model.md` | The tray as a fourth `<Card>` consumer, and the tray-vs-`uiStore.selectedCardId` separation |
| `docs/design/ui-design/06-data-contracts.md` | The two new `LocalPlayerState` fields |
| `docs/design/ui-design/12-live-map.md` | §12.4.7 gains the options row as a second gesture-owned row, and the sibling-surface reasoning |
| `docs/design/ui-design/13-build-modal.md` | §13.19's "Not built here" updated: auto-open **closed** (M5), `addOneToHand` still open unless M8 lands. §13.19 gains a sibling section for M6 |
| `docs/design/ui-design/10-known-limitations.md` | New rows for every deferral in [`03-resolution-kinds/`](./03-resolution-kinds/README.md), **in the deciding commit**; the `:34` `RelocateUnitsChoice` row **amended, not duplicated** ([08](./03-resolution-kinds/08-relocateUnits.md)) |
| `docs/ui-element-hookup-guide.md` | §3.7's DOM→scene count goes 6 → 7 (M7); §4.2's table gains the `src/live/hud/`-store-beside-component pattern as distinct from the `state/` bridge ([`01`](./01-architecture.md) §2.1) |
| `docs/design/summarization.md` | Folder-map entries, an iteration-11 paragraph, the **re-measured** test count |

---

## 5. Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| **`GainUnitsChoice`'s `optionIndex` cannot be turned into a unit label client-side**, so M7's tiles read *"Option 1 / Option 2"* | **Medium-high** | Resolve **Q2 on day one** — it is a read, not a build. Fall back to a labelled `[PLACEHOLDER]` tile; **never guess a unit type from an index.** If the answer is bad, M7's value drops enough to reconsider its position relative to M6 |
| **The options row and the tray disagree** — a card is selectable but its row is empty, or vice versa | **Medium** | Both read the **one** `eventCardPlay.ts` plan. This is the `unitDropCandidates` property (hookup guide §5.2: *"one function, so the highlight can never promise a destination the drop then refuses"*), and it needs the explicit cross-check test, not just shared code |
| **A second Decline surface appears** in the tray or the options row | **Medium** | It has happened twice already (`12-live-map.md:736-753`; `14-setup-phase.md:434-446`). An explicit negative acceptance box, and a grep of the diff for `Decline` |
| `withResolutionPayment`'s generalization changes behaviour for the shipped technology flow | Medium | M6a is its own commit whose acceptance **is** the unchanged test file |
| **The multi-area `DepleteAreas` sample is mistaken for the complete option set** and shipped as buttons | Medium | It is `{kind:'unsupported'}` in M3 by construction, and [03](./03-resolution-kinds/03-depleteAreas.md) carries the arithmetic (14 of 79) so a reviewer can see the size of the omission |
| `liveReact.ts` / `liveGestures.ts` conflict with the concurrent combat branch | **High** | Rebase, do not edit in parallel (§3) |
| The R6 interpretation is wrong | Medium | The whole rule is one pure function with its own test; the other reading is one line ([M2](#m2--the-tray-shell-r1-r2-r3-r5-r6)). Flagged as **Q1**/**Q7** |

---

## 6. Green bar

```bash
npm run build     # tsc -b && vite build — exit 0
npm run lint      # oxlint — prints nothing
npm test          # vitest run — all pass
```

**Baseline, as reported and NOT re-measured for this plan**: `main` @ `af5b95c`
(*"Merge branch 'iteration8'"*) — **219 test files / 5187 tests, all passing**; build exit 0; lint
silent.

> **Re-measure before starting.** This plan was written on `fix/combat-live-play-defects`, two
> commits ahead of `af5b95c`, with three sibling agents actively editing `src/`. The number above is
> second-hand and this repo has shipped a stale baseline at least twice
> (iteration8 doc 07 §1 documents it, and `summarization.md` carries the correction trail). **Do not
> trust it blind, and write the real end-of-iteration numbers into `summarization.md`.**

Plus, per §7 of [`05-testing.md`](./05-testing.md), a **live run against a real server with the
console panel closed**. Unit tests cannot tell you whether a card row feels usable, and this repo has
a documented history of shipping "finished" work never seen in the running app.

---

[README](./README.md) · [01 — architecture](./01-architecture.md) ·
[02 — card taxonomy](./02-card-taxonomy.md) ·
[03 — resolution kinds](./03-resolution-kinds/README.md) · [05 — testing](./05-testing.md) ·
[06 — open questions](./06-open-questions.md)
