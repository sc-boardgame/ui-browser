# 01 — Architecture: surfaces, stores, projection, matchers

> Every citation in this document was **re-read from source** while writing it. The research digest
> this plan was seeded from had **five wrong file paths** (§0 below). Where a path or line number
> here disagrees with the digest, this document is the corrected one.

---

## 0. Citation corrections carried into this plan

The digest handed to this plan was second-hand. Verifying it found five path errors and four line
drifts. They are listed here once, at the top, because two of them would have produced a *design*
mistake, not merely a bad footnote.

| Digest said | Actually | Consequence if believed |
|---|---|---|
| `src/hud/bottom/CommandsArea.tsx` | **`src/live/hud/CommandsArea.tsx`** (237 lines) | **Material.** The digest's own argument "`CommandsArea.tsx` imports `sc-console/core`, forbidden to `hud/**`" only makes sense because the file is *not* in `hud/**`. A component at the claimed path importing `core` at `:48-49` would fail `src/live/importBoundary.test.ts:122-127` |
| `src/live/projectView.ts` | **`src/live/projection/projectView.ts`** (902 lines) | Cosmetic; content at `:796-813` confirmed verbatim |
| `src/hud/common/ConfirmSend.tsx` | **`src/console/ConfirmSend.tsx`** | Cosmetic, but note the file is *console* territory — which is precisely why routing a `PlayEventCard` through it is a console redirect (§4.4) |
| `src/hud/build/BuildPlacementLayer.tsx` | **`src/scene/map/BuildPlacementLayer.tsx`** | **Material.** It is a `scene/**` file, not a `hud/**` one — the `drag.kind !== 'unit'` ghost gate at `:52` is inside the `<Canvas>`, so widening it is a *scene* edit with scene-side test consequences |
| `hud/bottom/cardSizes.ts:18` | **`src/hud/common/cardSizes.ts:18`** (`CARD_W_INPLAY = 72` — value correct) | Cosmetic |
| `useStagingItemPress` at `placementDrag.ts:635-693` | **`:589-723`** (kind-dispatch chain ≈`:640-700`) | Minor; the chain is longer than the digest implies |
| `commandsArea.ts:305-311` | **`:307-311`**, and the frame is `RegroupingFrame` (`:307`), not a Research frame | Cosmetic |
| the drift alarm "at `commandsArea.ts:16-20,134-137`" | Those lines are the *doc comments describing* it. The **test** is `src/live/commandsArea.test.ts:24-32` (plus a reverse no-stale-entries test at `:34-41`) | Minor, but the plan's test bar must name the real file |
| `eventCardArt` returns `undefined` "at `:13,42-45`" | **`:155-159`**, undefined at `:157`. `:42-45` is the Brood-War exclusion list | Cosmetic |
| `ConfirmSend.tsx:36-38` | **`:35-38`**, field at `:39` | Cosmetic |

One correction is *not* ours to make: `15-combat-viewport.md`'s stale `BattleDecider.java:729`
citation is already assigned to a sibling agent on this branch. **Do not touch doc 15.**

---

## 1. The one-paragraph shape of the feature

At Regrouping Step 8 the local player's own `Revealed` event cards are drawn as a **row of clickable
`<Card>`s in the centre of the screen** (R1–R3). Clicking one **selects** it. The selection is then
turned into a small set of buttons in the **button area** (R4a/R4b), or into a **handoff** to a
surface that already exists — the Build overlay's Technology/Upgrades page, or a staging area with a
granted unit in it (R4c/R4d). `DeclineEventCards` is *already* a button in the Commands area and
stays exactly where it is (R7). A **toggle** above the row hides/shows it while the decision is still
pending (R5/R6).

Everything on screen is derived from two sources with two different jobs, and conflating them is the
single most likely way to ship this wrong:

| Source | Answers | Never answers |
|---|---|---|
| **The projection** (`LocalPlayerState`, §3) | *Which card art is on the row* | whether anything is clickable |
| **`legal`** (`liveStore.legal`, §4) | *What is clickable, and which buttons appear* | what the card looks like |

---

## 2. Surfaces — where each new module lives, by kind

> **CORRECTION (M2, landed).** The table below still says `EventCardTray.tsx` lives at
> `src/live/hud/`. It does not: it lives at **`src/hud/event/EventCardTray.tsx`**, mounted
> unconditionally by `HudOverlay.tsx` (not by `LiveHud.tsx`). §2.1's own reasoning — "the tray needs
> none of [Modal/pop-layer/Canvas]... it is a row of DOM cards and a row of buttons" — missed that
> reusing `hud/common/Card.tsx`'s `forceEnlarged` portal-enlarge mechanism EXACTLY (a hard
> requirement, not a nice-to-have — no second enlarge path) is itself a `hud/**`-only capability,
> for the same reason `EventCardStaging.tsx` (§2.4) needs `StagingTile`'s `<Canvas>`: `Card.tsx`
> portals into the shared `z-hud-pop` layer via `hud/hand/CardEnlargedOverlay.tsx`, and `live/**`
> may never import `hud/**` at all (`importBoundary.test.ts` rule 2 — reverified: zero
> pre-M2 `src/live/**` file imported anything under `src/hud/**`). `eventCardPlayStore.ts` and
> `eventCardTrayVisibility.ts` needed no such capability, so BOTH stay exactly where this table
> says, at `src/live/hud/` — only the rendering component moved, reached from `hud/event/` via the
> permitted `hud/** → live/**` edge (a `liveReact.ts` hook, `useEventCardHand()`, returning a
> plain `sc-console/core`-free shape — the same pattern §2.4 already prescribes for
> `EventCardStaging.tsx`). Full account: `EventCardTray.tsx`'s own header comment and
> `eventCardPlayStore.ts`'s.

Hookup guide §4.2's table, applied. Nothing here invents a new *kind* of place.

| New module | Path | Kind (guide §4.2) | Why here |
|---|---|---|---|
| `eventCardPlayStore.ts` | `src/live/hud/` | live-only HUD state | Exactly `retreatPickerStore.ts`'s shape (see §2.1) |
| `EventCardTray.tsx` | ~~`src/live/hud/`~~ **`src/hud/event/`** (CORRECTION above) | live-only-gated HUD overlay | The centre card row + the R5 toggle |
| `EventCardOptionsRow.tsx` | `src/live/hud/` | live-only HUD overlay | The R4a/R4b buttons, rendered *by* `CommandsArea.tsx` (§2.2) |
| `eventCardPlay.ts` | `src/live/` | pure decision logic | The "pick vs form" classifier — the spine (§5) |
| `eventCardPlay.test.ts` | `src/live/` | colocated test | Mandatory (guide §4.4) |
| `matchPlayEventCard`, `matchDeclineEventCards`, `matchResolveDrawnEventCard`, `matchGainUnitsChoice`, `matchCardFundedBuildingOrModulePurchase` | `src/live/commandBridge.ts` | gesture matchers | Additive; the file's own extension convention (iteration6 doc 05 §1.1) |
| `useEventCardHand`, `useEventCardPlayOptions`, `useGrantedUnitOffers` | `src/live/liveReact.ts` | reactive hooks | Additive hooks only; no shared function (iteration6 doc 05 §1.1) |
| `submitEventCardOption`, `submitGrantedUnitPlacement` | `src/live/liveGestures.ts` | getState-based plain functions | Additive `submit*`, the file's own convention |
| `eventCardsInHand` / `pendingEventCardResolution` projection | `src/live/projection/projectView.ts` | wire→ui projection | §3 |
| `EventCardStaging.tsx` | `src/hud/event/` | mock-and-live DOM chrome hosting `<Canvas>` tiles | §2.3 — the one component that **must** be in `hud/**` |
| `'grantedUnit'` `PlacementDrag` variant | `src/state/placementStore.ts` | shared drag state | §6 |
| `releaseGrantedUnitPlacement` | `src/hud/build/placementDrag.ts` | the drag's commit half | §6 |

### 2.1 Why the tray and its store both live in `src/live/hud/` — and why that is *not* the `state/` bridge

The digest (and the hookup guide §1.6) describe the **store-in-`state/`, component-in-`hud/`** split
as "the sanctioned way for `live/**` to open a HUD surface." That is true, and it is **the wrong
pattern here**, because it solves a problem this feature does not have.

That split exists because `live/**` may not import `hud/**` (`src/live/importBoundary.test.ts`
rule 2). A component that must live in `hud/**` — because it needs `Modal`, or the pop layer, or an
R3F `<Canvas>` — can only be reached from `live/**` through a store in `state/`.

The event-card tray needs none of that. It is a row of DOM cards and a row of buttons. So it follows
the **other** established pattern, the one already used by four surfaces in this repo:

> `src/live/hud/` — a live-only HUD component with its store *beside it in the same folder*.
> `chooserStore.ts`+`CommandChooser.tsx`, `retreatPickerStore.ts`+`RetreatPicker.tsx`,
> `liveToasts.ts`+`LiveToasts.tsx`, `commandsArea.ts`(in `src/live/`)+`CommandsArea.tsx`.

`retreatPickerStore.ts`'s own header argues this at length and is worth reading before writing a
line: it explains why it is a store rather than `state/confirmStore` (`retreatPickerStore.ts:23-29`)
and why it is *a second surface, not a second implementation* (`:13-21`). This plan's tray is the
same argument one command over.

Five of the sixteen files in `src/live/hud/` import `sc-console/core` (`RetreatPicker.tsx:35`,
`chooserStore.ts:14`, `liveToasts.ts:15-16`, `retreatPickerStore.ts:35-36`, `CommandsArea.tsx:48-49`,
`CommandChooser.tsx:23`). That is legal **only** because the folder is under `live/**`; the
phase-wide rule at `src/live/importBoundary.test.ts:122-127` forbids exactly this for `hud/**`. The
tray needs `Command`, `labelCommand` and `sc-console/core`'s resolution helpers, so `src/live/hud/`
is not merely convenient — it is the only folder in which the component can be written at all.

**Mount point:** `src/live/hud/LiveHud.tsx` (`:35-42`), beside `<CommandChooser/>`,
`<RetreatPicker/>`, `<LiveToasts/>`, `<CommandsArea/>`. `LiveHud` already returns `null` outside live
mode (`:33`), so mock mode mounts nothing new and stays byte-identical — the honesty gate is
inherited, not re-implemented.

> **CORRECTION (M2, landed).** This mount point is for the store/pure-fn only, unchanged — `LiveHud`
> is untouched by M2. `EventCardTray.tsx` itself is mounted by `HudOverlay.tsx` unconditionally
> (the same "must observe a step transition" discipline as `SetupStaging`/`FactionPicker`/
> `CombatViewport` there), self-gating to `null` whenever `useEventCardHand().phaseOpen` is false —
> which is unconditionally the case outside live mode, so the mock-mode-byte-identical property
> above still holds, just enforced one level down. See §2 above's CORRECTION for why.

### 2.2 The options row: a **new sibling surface**, not an entry in `CommandsArea`'s flat list

R4 leaves this open ("the existing bottom-centre Commands area, or a documented sibling of it — the
plan must justify which"). **Decision: a documented sibling.** Four reasons, in decreasing order of
how much trouble ignoring them would cause.

**(a) The governing rule forbids the flat list.**
`12-live-map.md:668-671`: *"if a command acts on a thing drawn on the board, clicking that thing is
the interaction; this bar is only for commands with no board target at all."* The whole point of
R1–R3 is to draw event cards as clickable things. The moment they are drawn, `PlayEventCard` has a
target and is disqualified from `commandsAreaEntries`.

**(b) The hard invariant forbids doing both.**
`12-live-map.md:751-753`: *"every command has exactly one surface. The Commands area and the
overlay's Strategy page never both offer the same command type."* This was learned from a real
shipped defect: `UseIndustrialStrategy`/`DeclineStrategyChoice` shipped in `COMMANDS_AREA_TIERS`
*and* on the overlay's Strategy page, producing **two Decline buttons on screen at once and two
independent submit paths** (`12-live-map.md:736-753`). Both were moved out of the bar into
`EXCLUDED_COMMAND_TYPES` with a reason naming the overlay. If iteration 11 adds `PlayEventCard` to
`COMMANDS_AREA_TIERS` *and* builds the tray, it reproduces that defect exactly.

**(c) `commandsAreaEntries` structurally cannot express "options scoped to a selection."**
`src/live/commandsArea.ts:351-354` —
`commandsAreaEntries(legal, promptedTypes): CommandsAreaEntries` — narrows `legal` by type into a
flat, single-level list; `CommandsArea.tsx:204-235` renders it as rows whose `onClick` is
`void submitAndReport(cmd)` (`CommandsArea.tsx:73`; `submitAndReport` itself is at
`src/live/liveGestures.ts:186`). There is no selection cursor anywhere in that path. Teaching it one
would change a shared function every other tier reads.

**(d) There is already a precedent for a gesture-owned row rendered *beside* the flat list.**
`StartingForcesConfirmRow` (`src/live/hud/CommandsArea.tsx:147-174`) is rendered by `CommandsArea` in
its own block (`:213-217`), reads its own store, and is **not** produced by `commandsAreaEntries`.
Its command stays in `EXCLUDED_COMMAND_TYPES` with a reason string that names the row by name
(`src/live/commandsArea.ts:187-189`: *"editable aspect ('areaList') — has its own gesture-owned row,
StartingForcesConfirmRow, in this bar (doc 05 §5), not a plain candidate button"*).

**So: `EventCardOptionsRow` is a new component in `src/live/hud/`, rendered by `CommandsArea.tsx` as
a gesture-owned row.** It is a *sibling surface* in the architectural sense (it does not go through
`commandsAreaEntries`, it owns its own store, it is separately tested) while being *the same bar* on
screen.

> **This is a judgment call and it is worth naming the alternative.** The alternative is a fully
> separate `position: fixed` strip of its own. It was rejected because both strips would anchor to
> `bottom: var(--hud-safe-bottom)` (`src/index.css:47`; `12-live-map.md:711-715`) and overlap — and
> because R4's own words are *"options in the button area"*, singular. If the maintainer prefers a
> visually distinct second strip, the change is confined to one component's mount point and one CSS
> rule: `EventCardOptionsRow` is written to be position-agnostic precisely so this stays cheap. See
> [`06-open-questions.md`](./06-open-questions.md) Q1.

**The drift alarm is satisfied without touching either table.** `PlayEventCard`
(`src/live/commandsArea.ts:191`) and `ResolveDrawnEventCard` (`:202-203`) are already in
`EXCLUDED_COMMAND_TYPES`; the test at `src/live/commandsArea.test.ts:24-32` asserts every
`ALL_COMMAND_TYPES` entry is in exactly one of the two tables and stays green with no edit.
**But their reason strings must change** — today they say only *"editable aspect
('eventCardResolution')"*, which after this iteration is no longer the whole truth. Each must name
the tray, exactly as `PlaceStartingForces`'s reason names its row. **A reason string that has stopped
being true is the drift the alarm cannot catch**, and updating them is part of the milestone that
lands the tray, not a follow-up.

### 2.3 `DeclineEventCards` stays exactly where it is (R7 is a verification task)

`src/live/commandsArea.ts:107` — `DeclineEventCards: 'prompted'` — and it is prompted whenever the
top frame is a `RegroupingFrame` at `PLAY_EVENT_CARDS` (`:307-311`), whose own comment explains why
the step alone is the signal:

> *"`DeclineEventCards` has no roster to check against (doc 07 §4: "fields beyond player: (none)")
> — the step alone is the signal; `legal` has already decided whether THIS seat still owes the
> decision."*

It has **no board target**, so rule (a) above places it in the bar and nowhere else. **Do not build a
Decline button into the tray or the options row.** Doing so would be the `UseIndustrialStrategy`
defect for the third time in this repo's history (`12-live-map.md:736-753`) and the
`DeclineBasePlacement` decision for the second (`14-setup-phase.md:434-446`: *"combining it with a
Decline option in the same gesture would be a second Decline surface in all but name, the exact
defect the iteration-6 integration fix undid once already"*).

R7's work is therefore: **verify it renders, verify it submits, and write the test that pins it.**
Milestone M1 (see [`04-milestones.md`](./04-milestones.md)) carries no production code for R7 at all.

### 2.4 `EventCardStaging.tsx` is the one component that must live in `hud/**`

R4d's "the staging area should open with the unit inside" needs `hud/common/staging/StagingTile.tsx`,
which mounts a real R3F `<Canvas>` per tile. `live/**` may not import `hud/**`, so this one component
is in `hud/**` and reaches the legal set through the permitted `hud/** → live/**` edge — a
`liveReact.ts` hook returning a plain, `core`-free shape, exactly as `useTechnologiesOnOffer()` does
for the Technology page.

There is **no `openStaging()` anywhere in this repo** — verified: `grep -rn "openStaging" src/`
returns zero matches. "Open" is emergent. `SetupStaging.tsx` is mounted unconditionally by
`HudOverlay.tsx:97` and self-gates to `null` at `SetupStaging.tsx:507`
(`if (!frame || !setupStepHasStagingRow(frame.step)) return null`), with its contents a pure function
of the step (`setupStagingModel.ts:163`'s `setupStagingItems`, returning `[]` when there is nothing
to show; `setupStepHasStagingRow` at `:119`). `EventCardStaging` copies that discipline exactly: it
mounts unconditionally, and its self-gate is *"is there a `GainUnitsChoice`-bearing command in
`legal` right now"* — a presence check, never a frame field.

`StagingTile.tsx`'s props (`:58-88`) are already generic — `label`, opaque `payload: P`,
`onPress?: (payload, e) => void`, `disabled?`, `model?`, `camera?`, plus six styling props. **A
granted-unit tile is a drop-in with zero changes to `StagingTile`.**

---

## 3. The projection addition — and the honest argument for why it is needed at all

### 3.1 The gap is real

`src/engine/types.ts:663-787`'s `LocalPlayerState` has **no field for "event cards I hold."**
`hand: CardId[]` at `:667` is annotated *"face-up to the local player (combat-card art)"* — the
combat hand. `eventCardsInPlay: CardId[]` at `:668` is fed by
`src/live/projection/projectView.ts:796-813`, which is an **allowlist** and says so in its own
comment:

> *"An ALLOWLIST, deliberately, so a new `EventCardLocation` is excluded until someone decides
> otherwise rather than leaking in. `DrawnForImmediateExecution` (rulesEngine cf028d6 — Accelerated
> Progress's drawn-but-not-yet-resolved card) is the first such addition and stays out on purpose:
> it is not IN PLAY, it is mid-resolution, and the only thing that can be done with it is the
> console's `ResolveDrawnEventCard` flow — the same reason `Revealed` is out."*

The filter passes `InPlayArea(me)` and `InCommonPlayArea` only (`:809-810`). So today there is
genuinely no projected list of the local player's playable cards.

### 3.2 The alternative that was considered and rejected — mostly

**Derive the row from `legal` alone**, exactly as §13.19's Technology page does
(`13-build-modal.md:1518-1526`: *"the honest source is the one the rest of the modal already uses for
every tile list: **ask `legal`**"*). Every playable card appears as a `PlayEventCard.cards` entry.
This would need **no contract change at all**.

It is rejected as the *sole* source for three reasons, and the third is the decisive one:

1. **It cannot render a held-but-unplayable card.** A card the player holds but cannot play right now
   (limit reached, not their turn, a pending recursive resolution blocking everything —
   `RecursiveEventCardResolutionMustBeResolvedFirst`) simply vanishes from a `legal`-derived row.
   This repo has already decided against that shape once: iteration 6's README §1 records the
   Iteration-4 follow-up **reversing** a staging drag gate to *"always allow, but show it's
   illegal"*. A row that silently empties teaches the player nothing.
2. **Id-space.** `PlayEventCard.cards` carries engine `EventCardId`s; `<Card>` needs a ui `CardId`.
   `projectView.ts` already owns that conversion (`uiEventCardId`, used at `:813`). Doing it inside a
   HUD component duplicates a projection concern in the wrong layer.
3. **`ResolveDrawnEventCard`'s card is at a different location entirely**
   (`DrawnForImmediateExecution(me)`), which no `PlayEventCard` in `legal` ever names. It needs its
   own derivation regardless, so "just ask `legal`" was never going to cover the whole feature.

**But the rejection is partial, and the split must be stated out loud**: the projection decides
*what art is on the row*; **`legal` still decides everything else** — which card is clickable, which
options appear, what gets submitted. Nothing in this plan lets a projection field answer a legality
question. That is the legality rule (hookup guide §3.1) surviving contact with a display field.

### 3.3 The shape

Two fields on `LocalPlayerState`, each a pure `EventCardLocation` filter, each optional for the same
reason `technologyDeck`/`moduleCounts` are (`types.ts:704-707`: pre-existing hand-built literals in
tests must keep compiling unedited):

```ts
/** [Iteration 11] The local player's own `Revealed` event cards — "in my hand, playable at
 *  Regrouping Step 8." DISPLAY ONLY: this field says what art is on the tray, never whether a
 *  card may be played. That answer comes from `liveStore.legal` and nowhere else. */
eventCardsInHand?: CardId[]

/** [Iteration 11] The single card at `DrawnForImmediateExecution(me)` — Accelerated Progress's
 *  drawn-but-unresolved card (rulesEngine cf028d6). At most one; absent when none. DISPLAY ONLY,
 *  as above: its presence is not the legality signal, a legal `ResolveDrawnEventCard` is. */
pendingEventCardResolution?: CardId
```

Derived in `projectView.ts`'s `projectLocalPlayer`, immediately beside the existing
`eventCardsInPlay` block so the three location filters are read as one unit and a future
`EventCardLocation` variant is obviously unhandled.

### 3.4 Redaction — only two rules, and both are satisfied by construction

Both filters key on `location.player === wire.player`, so:

1. **A `DrawnUnread` card is never named for anyone**, including its owner. `DrawnUnread` is simply
   not in either filter. (Verified against the engine's own `EventCardLocation` variants — see
   [`02-card-taxonomy.md`](./02-card-taxonomy.md) §1.)
2. **Another player's `Revealed` cards never appear at all.** Only their opaque count exists on the
   wire (`PlayerView.drawnEventCardCounts`, redacted by `withoutHiddenEventCards`), and **this
   iteration projects no opponent count at all** — nothing in scope renders one. That is honest
   absence, not a gap: adding an unread count nobody displays would be inventing a surface.

An `InPlayArea` card **is** genuinely public, so naming an opponent's in-play card by printed name in
a target picker (Saboteur, Informant) is not a leak.

**The test that pins this** (`projectView.test.ts`, mandatory): seed a wire view containing, for two
seats, one card at every one of the six `EventCardLocation` variants, and assert the projected
`eventCardsInHand` contains **exactly** the viewer's own `Revealed` ids — with a named negative
assertion per excluded variant, including *"the viewer's own `DrawnUnread` card is absent"*, which is
the one a careless filter (`location.player === wire.player` without the kind check) would get wrong.

---

## 4. `legal` — matchers, and the four things that must not be constructed

### 4.1 The rule, restated because this feature is the one most tempted to break it

> **Every option shown must correspond to a command present in `legal` right now. Commands are
> SELECTED from `legal`, never constructed. Tests assert this with `toBe` referential identity,
> never `toEqual`.**

`toEqual` would pass for a hand-built lookalike; `toBe` passes only for the actual array element the
server sent. Every matcher test in `commandBridge.test.ts` already works this way and the new ones
must too.

### 4.2 New matchers in `src/live/commandBridge.ts`

All follow the file's private `match(candidates)` reducer at `:100`, which computes `needsConfirm`
from `COMMAND_SPECS` automatically.

| Matcher | Template it copies | Selects |
|---|---|---|
| `matchPlayEventCard(legal, {cardId})` | `matchPurchaseTechnology` `:782` | `@type === 'PlayEventCard'` whose `cards` group contains this card |
| `matchDeclineEventCards(legal)` | `matchDeclineStrategyChoice` `:854` | `@type === 'DeclineEventCards'` (used only by the R7 test — the bar submits it) |
| `matchResolveDrawnEventCard(legal, {cardId})` | as above | `@type === 'ResolveDrawnEventCard'` naming this card |
| `matchGainUnitsChoice(legal, {cardId, optionIndex, planet, areaIndex})` | **`matchCardFundedTechnologyPurchase` `:950`** + `cardFundedTechnologyChoiceIn` `:895` | the one command whose resolution for this card is `GainUnitsChoice` with those exact three fields |
| `matchCardFundedBuildingOrModulePurchase(legal, {upgrade})` | `matchCardFundedTechnologyPurchase` `:950` verbatim | `PurchaseBuildingOrModuleChoice`'s card-funded sibling (§7) |

**Disjointness is the invariant to test, in both directions.** `matchCardFundedTechnologyPurchase`
and `matchPurchaseTechnology` are already proven disjoint by putting both commands in one legal set
and asserting each matcher sees only its own (`13-build-modal.md:1493-1497`). The new
building/module pair (`matchPurchaseBuildingOrModule` at `:674` vs the new one) needs the identical
test, and `matchGainUnitsChoice` needs one against `matchBuildUnitDrop` (`:570`) — both can produce a
unit in an area, and only the command `@type` distinguishes them.

### 4.3 Reading resolutions: use `sc-console/core`'s helpers, do not reimplement

`ui-console/src/core/commands/resolutionEditor.ts` already owns every hard part. This plan calls
into it and adds nothing to it:

- `resolvedCardsOf(command)` — unifies `PlayEventCard.cards` and `ResolveDrawnEventCard.card`, so no
  call site in this repo special-cases the second command. **Use it everywhere**; a hand-rolled
  `cmd.cards ?? [cmd.card]` is how the two commands drift apart.
- `candidateResolutionsFor(commands, cards, card, type)` — **the `type` argument is load-bearing.**
  Post-`cf028d6` the same card can be on offer under *both* `@type`s at once, and those are two
  different offers that must not merge. Every call site in this plan passes it explicitly, never
  relying on the default.
- `needsResolution(def)` / **`needsResolutionEditor(def)`** — §5.
- `resolutionModelsFor(card, def, candidates, ctx)` — 13 wire variants → 12 UI models.
- `toResolution` / `selectionFrom` / `seedSelection` — total, tested selection↔wire conversion.

`src/console/resolutionSteps.ts`'s `buildResolutionSteps` / `applyResolutionStep` are UI-agnostic
pure functions and are reusable **by a `live/**` renderer** — but note the import direction:
`live/**` may import `console/**` **only** for `consoleStore`/`connectionConfig`
(`src/live/importBoundary.test.ts:66-69`). So `resolutionSteps.ts` is **not** reachable from
`src/live/hud/`. If its step machine is wanted, it must move to `sc-console/core` or be re-derived
from `resolutionModelsFor` directly. **This plan re-derives from `resolutionModelsFor` and does not
move anything upstream** — see [`06-open-questions.md`](./06-open-questions.md) Q6.

### 4.4 `openConfirmFor` cannot be reused unmodified — the load-bearing negative

`openConfirmFor(cmd)` is at `src/live/confirmHandoff.ts:23`; it sets
`consoleStore.setPendingConfirm(cmd)` and opens the console panel. Two independent reasons it is
wrong here:

**(a) It degrades every sub-form to blind manual entry.** `src/console/ConfirmSend.tsx:35-39`:

> *"The full legal-commands list `DoMenu` already fetched to build the menu tree — threaded down for
> `ResolutionEditor`'s exclusive use… **`undefined` on the mailbox-sourced confirm path**, which
> never carries a `PlayEventCard` this iteration (doc 05 §5: no map affordance plays an Event
> card)."*
> ```ts
> candidates?: Command[]
> ```

`ResolutionEditor` needs `candidates` to know what the server offered. Handed `undefined`, it has
nothing to enumerate. Reusing this pipeline would require **also threading `legal` through as
`candidates`** — a change to the console's own confirm contract, on a path whose own comment says it
never carries this command.

**(b) It is a console redirect, which is forbidden.** iteration6 README §5 decision 5:
*"No console redirects anywhere."* `13-build-modal.md:1532-1535` states it most pointedly for this
exact command:

> *"`openConfirmFor` is skipped here for the third time in the codebase, and most pointedly.
> `PlayEventCard` carries `editable: ['eventCardResolution']`, so the ordinary `submitAndReport` path
> would hand the whole gesture to the console's `ResolutionEditor` — the very surface this milestone
> exists so the player no longer has to reach for."*

**Consequence for `submitAndReport`.** `src/live/liveGestures.ts:186`'s `submitAndReport` routes any
`editable`-aspect command to `openConfirmFor`. `PlayEventCard`/`ResolveDrawnEventCard` both declare
`editable: ['eventCardResolution']`. So the tray **must not** call `submitAndReport`. It calls a new,
deliberately narrow `submitEventCardOption(cmd)` that does `submitDirect` + the shared
`reportOutcome` — the same two steps `submitAndReport`'s non-editable branch takes — **and throws if
handed any command type outside the three in scope**, exactly as `submitStrategyChoice` was narrowed
after the Industrial Strategy correction (`12-live-map.md:727-734, 747-749`) *"so the bypass cannot
be casually reused for an unrelated editable command later."*

`Retreat`'s existing interception in `submitAndReport` (iteration6 doc 05 §5, acceptance correction)
is the precedent for a type-specific pre-branch, if a pre-branch is preferred to a separate function.
Either is fine; the *narrowness* is the requirement.

---

## 5. The spine: `needsResolutionEditor`'s "pick" vs "form" split

`needsResolutionEditor(def)` in `ui-console/src/core/commands/resolutionEditor.ts` already divides
every resolution-bearing card into two classes, and **that division is exactly R4a/R4b vs R4c/R4d**.
This is the single most important structural fact in the plan; it is why most of the deck is nearly
free once the shell exists.

| `needsResolutionEditor` | Meaning | Maintainer's requirement | UI |
|---|---|---|---|
| **`false` ("pick")** | Every enumerated candidate is *already a complete, labelable answer*. The card collapses to a plain menu leaf | **R4a** (one candidate) / **R4b** (several) | Buttons in the button area. Nothing else |
| **`true` ("form")** | Several independently-chosen components — a genuine cross product | **R4c** (buy a technology / building) / **R4d** (place a specific unit) | Hand off to a real UI that already exists |

Getting this wrong was a **real shipped defect**: Refinery Bombardement's eight candidates each *are*
a complete answer, but the collapse logic gated only on the command-type flag and opened a redundant
second editor. `resolutionEditor.ts`'s own file header records it, and `eventCardCollapse.test.ts`
pins the fix. **Do not re-derive this predicate. Call it.**

The pure module that owns this repo's side of the decision is `src/live/eventCardPlay.ts`:

```ts
export type EventCardPlayPlan =
  // R4a — nothing to choose. One button: "Play <card>".
  | { kind: 'confirm'; command: Command; label: string }
  // R4b — N complete answers. N buttons, one per candidate.
  | { kind: 'pick'; options: readonly { label: string; command: Command }[] }
  // R4c/R4d — hand off to a surface that already exists.
  | { kind: 'handoff'; target: HandoffTarget; hint: string }
  // Honest degradation. Says so plainly; leaves the console reachable.
  | { kind: 'unsupported'; reason: string }
```

Every `command` in every branch is **an element of `legal`**, carried by reference. `eventCardPlay.ts`
is pure — no React, no store, no `await` — and has a colocated `eventCardPlay.test.ts`. It is the
"single pure module with a cross-check test preventing consumers from drifting apart" the maintainer's
cross-cutting constraints require: `EventCardTray` (which cards are enabled) and
`EventCardOptionsRow` (which buttons render) **both** read it, so the row can never enable a card the
options row then has nothing to show for. That cross-check is the same property
`unitDropCandidates` guarantees for the hover highlight vs. the drop (hookup guide §5.2:
*"one function, so the highlight can never promise a destination the drop then refuses"*).

`{kind:'unsupported'}` is the **honest-degradation** contract restated as a type. A card whose
resolution this iteration cannot compose renders a plain, non-lying line — *"this card's options
aren't playable from the board yet"* — plus the persistent **"open in console ▸"** row
`CommandChooser` already ships (hookup guide §3.5). It never offers a wrong or partial answer, and it
never hides the card.

---

## 6. `GainUnitsChoice` — one drag, one drop, one submit

**The framing to avoid.** An earlier reading of this feature assumed granted-unit placement is
"compose locally, submit once," like `PlaceStartingForces`. **That is wrong.** The wire type is
`{'@kind':'GainUnitsChoice', optionIndex, planet, areaIndex}` — **one** planet, **one** area — and
the engine crosses every printed option with every friendly-or-empty area, so **each candidate is
already a complete, self-contained answer**. `ui-console` classes it a "form" only because it has two
independently-chosen components (option × destination), not because it needs N destinations.

⇒ **One drag, one drop, one submit.** There is nothing to compose, no "N of M placed" state, no
Confirm row to gate.

**Do NOT build a `grantedForcesStore`.** `src/state/startingForcesStore.ts` is hardwired to
`PlaceStartingForces.unitAreaIndexes`'s fixed-length-array shape — `draft`, `placed: ReadonlySet<number>`,
`transportUiRoute` (`14-setup-phase.md:507-544`). Every one of those fields is dead weight here.

### 6.1 The `PlacementDrag` widening

`src/state/placementStore.ts` — `PlacementDragKind` at `:51-59` is today
`'unit' | 'worker' | 'transport' | 'building' | 'module' | 'base' | 'technology'`; the `PlacementDrag`
union runs `:73-165`. The `'technology'` variant (`:134-165`) is the closest existing member — it too
resolves to a `PlayEventCard` chosen from `legal` at drag-start — and its full shape is:

```ts
{ kind: 'technology'; placedItemId: string; technologyId: string; label: string
  origin: { x: number; y: number }; cost: ResourceCost
  funding?: 'order' | 'eventCard' }   // :164 — absent ⇒ 'order'
```

The new variant drops what a grant does not have:

```ts
{ kind: 'grantedUnit'
  cardId: string          // the ui CardId whose resolution this is
  optionIndex: number     // the UnitGiftOption branch
  label: string
  origin: { x: number; y: number } }
// no `cost`      — a grant is not paid for
// no `placedItemId` — there is no cart entry; the tile is sourced from `legal`, not from a purchase
```

**Three branch sites must be updated** (all verified):

| Site | Path | What changes |
|---|---|---|
| `releasePlacementDrag`'s if-chain | `src/hud/build/placementDrag.ts:259-284` (fn at `:252`) | one more `if (drag.kind === 'grantedUnit')` before the `releaseBasePlacement` fallthrough at `:283` |
| ~~`useStagingItemPress`'s kind dispatch~~ | ~~`src/hud/build/placementDrag.ts:589-723`~~ | **CORRECTION (M7, landed): there is no such branch, and there cannot be one.** See below |
| the ghost gate | **`src/scene/map/BuildPlacementLayer.tsx:52`** — `if (!drag \|\| !localPlayerId \|\| drag.kind !== 'unit') return null` | widen so the carried unit renders. **This is a `scene/**` edit**, not a `hud/**` one. **CORRECTION (M7, landed):** widened by resolving the ghost's wire id first (`'unit'` → `drag.unitDefId`, `'grantedUnit'` → `drag.unitDefIds[0]`) and returning `null` when there is none, rather than by extending the `kind` test — an empty `unitDefIds` must render NO ghost, never `unitModelUrl`'s race-representative fallback (§Q2) |

> **CORRECTION (M7, landed) — the second row above is wrong, and was found by re-reading the code it
> cites.** `useStagingItemPress` is parameterised on a `PlacedItem` (`hud/build/buildComposition.ts`),
> i.e. on a `buildStore` CART entry, and dispatches on `item.kind: PlacedItemKind`. A granted unit has
> no cart entry **by construction** — that absence is the whole point of §6.2 — so it can have no
> `PlacedItemKind` and no branch there. Adding one would mean minting the very cart item this design
> exists without. Its drag-START therefore lives with its own tiles, in
> `src/hud/event/EventCardStaging.tsx`, exactly as the Setup staging area's five drags live in
> `hud/setup/SetupStaging.tsx` rather than in `placementDrag.ts`. **Two branch sites in
> `placementDrag.ts`, not three: `releasePlacementDrag`'s if-chain and the new
> `releaseGrantedUnitPlacement` itself.** `PlacementDragKind`'s own doc comment records the matching
> consequence: that union is now a SUPERSET of `PlacedItemKind`, not a mirror of it.

### 6.2 The commit half — and the one place it differs from a build cart

`releaseGrantedUnitPlacement` is written on the template of the private
`releaseUnitPlacement(drag, clientX, clientY)` at `src/hud/build/placementDrag.ts:311-342`:
~~resolve target → provisional pending token → match against `legal` → await submit → clear token.~~

> **CORRECTION (M7, landed) — two steps of that sequence dropped out, and both absences are
> deliberate.**
>
> - **No provisional `PendingUnit` token.** `placementStore.addPending` is keyed on a SINGLE
>   `unitDefId`, and a gift branch grants several units of several types atomically
>   (Reinforcements' Marine + Siege Tank); N provisional tokens stacked at one ground point is worse
>   feedback than none. This follows `releaseTransportPlacement`/`releaseBasePlacement`'s own stated
>   reasoning verbatim — the ~1-RTT re-seed lands the real units just as promptly. The sketch above
>   assumed the one-unit shape.
> - **No submit call in the release either.** It resolves the target with the shared
>   `resolveSceneDropTarget` and then invokes **that target's own `onDrop`**, which is where
>   `AreaMarkers.tsx` decides what a drop on a planet area means — exactly as
>   `hud/setup/SetupStaging.tsx`'s `'setupUnit'` release already does. Submitting here instead would
>   have given this payload kind a second commit path and left §6.3's `accepts`/`onDrop` branch dead.
>   Hookup guide §3.7's settled rule is unchanged: the shared part is the search, never the commit.

**The rollback is where it diverges, and the difference must be in the code's own comment.** A build
release restores a cart item on rejection (`buildStore.restoreItem`). **There is no cart item here**,
because the staged thing is a `legal`-derived READ, not client state. A rejected submit leaves the
staging tile rendering — it is still on offer, because `legal` still offers it. Nothing to restore,
and adding a restore path would create a second source of truth for a tile that already has one.

### 6.3 The drop path needs no new machinery

`src/live/sceneDrop.ts`'s `resolveSceneDropTarget(payload, clientX, clientY)` (`:90-116`) raycasts
the ground plane and returns the nearest registered `DropTarget` whose `accepts(payload)` is true
within `SCENE_DROP_RADIUS` (`:57`, `= 2.5`), as
`{ target, uiPlanetId, areaIndex, ground }` (`SceneDropResolution`, `:69-82`). **Per-area targeting is
already its default shape.** The payload type is `{ kind: DragKind; id: string }` (`:61-64`), and
`DropTarget.accepts` lives at `src/state/uiStore.ts:110` (interface `:92-115`).

So: add `'grantedUnit'` to `DragKind` in `src/state/uiStore.ts` **and** its hand-synced mirror in
`src/scene/dnd/types.ts` (iteration6 doc 04 §5 makes "both unions agreeing" a named load-bearing
test), and extend `AreaMarkers.tsx`'s `accepts`/`onDrop` branch the same way `'buildUnit'` was added.
This is the seventh DOM→scene drop; hookup guide §3.7's extraction question was settled at six
(`14-setup-phase.md:179-209`) — *"the shared part of a DOM→scene drop is the search, never the
commit"* — and nothing here reopens it.

---

## 7. `PurchaseBuildingOrModuleChoice` — generalize §13.19, do not rebuild it

**One `EventCardResolution` kind has already been lifted off the console onto the board.**
`13-build-modal.md` §13.19 (`:1436-1541`) built the card-funded *discounted technology* purchase by
reusing §13.17's Technology page **whole** — same `<Card>` tiles, same Staging area, same
worker-staging payment, same drag-out-to-submit release. What differs is entirely underneath: it is a
different command, with the payment nested at `resolutions[].value.payment` instead of top-level.

The machinery it left behind, all verified present:

| Piece | Where | Reuse verbatim? |
|---|---|---|
| `withResolutionPayment(cmd, card, technologyId, payment)` | `src/live/commandBridge.ts:970` | **Generalize** — see below |
| `matchCardFundedTechnologyPurchase(legal, {technologyId})` | `:950` | Copy as the template |
| `cardFundedTechnologyChoiceIn(cmd, technologyId)` | `:895` (interface `:890`) | Copy as the template |
| `cardFundedTechnologiesFromLegal(legal)` | `:920` | Copy as the template |
| `cardFundedTechnologyOnOffer(techName)` | `src/live/cardFundedPurchase.ts:134` | Copy as the template |
| `PlacementDrag.funding: 'order' \| 'eventCard'` | `src/state/placementStore.ts:164` | **Reuse as-is** — the fork already exists |

`PurchaseBuildingOrModuleChoice{upgrade, payment}` is the exact sibling: same nesting, same
drag-start fork, same `funding` discriminator, a different page of the same overlay
(`UPGRADES` instead of `TECHNOLOGY`).

**`withResolutionPayment` needs one generalization, and it must be provably faithful.** Its current
signature names `technologyId` and therefore cannot address a `PurchaseBuildingOrModuleChoice`. The
change: take a resolution *locator* rather than a technology id, keeping the substitution semantics
identical (*"exactly one resolution entry's payment substituted and every other field… carried
through verbatim"*, `13-build-modal.md:1487-1491`). **The proof of faithfulness is the repo's own
idiom: every pre-existing `withResolutionPayment` test must pass UNMODIFIED through the
generalization commit**, exactly as `buildDrop.test.ts` did through the `resolveSceneDropTarget`
extraction (`14-setup-phase.md:193-196`).

### 7.1 The two things §13.19 left unbuilt — what iteration 11 does with each

`10-known-limitations.md:608-637` records three gaps. Two are in scope for this decision:

**(1) Auto-open — iteration 11 CLOSES it, and gets a better mechanism than the one that was deferred.**
The gap exists because the page is selected from `legal`, not from the wire view, and widening
`overlayPageForFrame` to read `legal` is *"a change to a shared, contended derivation (docs 10 §2 /
11 §4 / 12 §1.2 all key off it) that this milestone chose not to make on its own"*
(`10-known-limitations.md:613-620`). **Iteration 11 does not make that change either.** Instead, R4c
gives a *user-initiated* trigger that never existed before: selecting a card whose plan is
`{kind:'handoff', target:'overlayTechnology'}` opens the overlay at that page. That is not
auto-open-from-a-frame; it is open-because-the-player-just-clicked-the-card — strictly better, since
it cannot fire for a player who was not asking.

**(2) `addOneToHand` — DEFERRED, loudly, and not for free.**
`PurchaseTechnologyChoice{techName, payment, addOneToHand}`: the engine enumerates each design
*twice*, once per flag value, and *"a drag out of the Staging area expresses no 'and also move a copy
into my Combat hand' intent, so the gesture names the `false` branch"*
(`13-build-modal.md:1499-1502`). The tray gives the flag a natural home — a second option button, or
a toggle — but the flag must be decided **at drag-start** and carried on `PlacementDrag`, the same
place `funding` is. That is a real edit to a shared drag shape for one card family. It is scheduled
as an **optional trailing milestone (M8)** and is the designated cut if the iteration runs long; if
cut, `10-known-limitations.md`'s existing row stays and is *re-dated*, not deleted.
[`06-open-questions.md`](./06-open-questions.md) Q4 asks the maintainer which UI they want.

**(3) The one-resource discount** (`10-known-limitations.md:626-637`) is **out of scope and stays
recorded.** Claiming it means computing a reduced price client-side. The honest fix is upstream.

---

## 8. Import boundaries — the table this plan must not violate

Enforced by `src/live/importBoundary.test.ts` (129 lines; the classifier is at `:53-71`).

| Rule | Test | Affects which new module |
|---|---|---|
| `live/**` never imports `hud/**` or `scene/**` | `:80-105` (rule 2) | `EventCardOptionsRow`, `eventCardPlay.ts` — none may import `StagingTile`. **`EventCardTray` is NOT in this list any more** — M2's own CORRECTION (§2) moved it to `src/hud/event/` precisely BECAUSE it needs a `hud/**` capability (`Card.tsx`'s portal-enlarge), the same reason `EventCardStaging.tsx` does. This is why §2.4 exists — and, as of M2, why it now covers two components, not one |
| `live/**` may import `console/**` only for `consoleStore`/`connectionConfig` | `:66-69` (`'console-ok'`) | **`src/console/resolutionSteps.ts` is unreachable from `live/**`** — §4.3 |
| `hud/**`/`scene/**` never import `sc-console/core` | `:122-127` | `EventCardStaging.tsx` AND (as of M2) `EventCardTray.tsx` reach `legal`/the projection only through `liveReact.ts` hooks returning `core`-free shapes |
| `hud/**`/`scene/**` → `live/**` permitted | (no rule forbids it) | the above hook |
| `live/**` never imports `ui-console/src/**`, `node:*`, or the TUI | `:80-105`, `NODE_BUILTINS` `:26-31` | all of the above |

**Run `src/live/importBoundary.test.ts` after every new cross-directory import.** It is a scanning
test and names the offending file/specifier.

---

## 9. Art — zero asset work

`src/live/projection/eventCardArtManifest.ts` hand-verifies all **38** `(printedName, stage)` designs
(`EVENT_CARD_ART_ENTRIES` `:80-129`: 13 stage-I, 15 stage-II, 10 stage-III; header at `:76` notes
these are *37 distinct printed names*). `eventCardArtSlug` (`:137-144`) always appends the stage
segment, which is what avoids the one real collision — **"Retreat" is printed twice, once per stage,
as two different files in two different directories** (`:34-37`). `eventCardArtPath` is at `:148-150`;
`eventCardArt` (`:155-159`) returns **`undefined`, never a guessed path**, for anything unlisted
(`:157`). `projectCatalog.ts` already sets `art:` per event card, so live event cards render through
the ordinary `<Card>` pipeline today.

`cardFace.ts` degrades honestly (`{kind:'art'}` when `CardDef.art` is set, else
`{kind:'placeholder'}`) — so an unverified card is a placeholder face, never a broken `<img>` (hookup
guide §1.4).

**Nothing in iteration 11 touches `scripts/prep-assets.mjs`.**

---

## 10. No client-side event folding

`src/live/liveWiring.ts`'s `wireLive` is the only re-seed mechanism (hookup guide §2.4). The tray
reads `gameStore`/`liveStore` like everything else and is refreshed by the same coalesced re-seed.
**Do not subscribe to raw events to animate a card leaving the row.** Iteration 10's battle-log
reframe (reading `consoleStore.eventTail` for *battle logs*) is explicitly not a precedent here:
that was permitted because *"battle logs are not game state"*. A player's hand **is** game state.

---

[README](./README.md) · [02 — card taxonomy](./02-card-taxonomy.md) ·
[03 — resolution kinds](./03-resolution-kinds/README.md) · [04 — milestones](./04-milestones.md) ·
[05 — testing](./05-testing.md) · [06 — open questions](./06-open-questions.md)
