# 01 — The event-card action matrix: what every card actually asks the player to point at

**Why this document exists.** Maintainer report, on the merged iteration-11 build:

> *"buttonarea is used too often for options. […] there is an event card that destroys all
> transports on a route — I don't want to select the route in the buttonarea, I want to click the
> route on the map!! When clicking that event card I want the event cards to be hidden and then have
> a free view on the map where I can click the transport route. This has to be contextual per event
> card!!"*

The card named is **Stellar Maelstrom** (`DestroysTransportsOnChosenRoute` → `ChooseRouteChoice`).
It is not a special case. This document works through all 38 printed designs and finds that the
complaint generalises further than the report itself claims: **every single card in bucket B — the
six designs whose UI today is "one button per offered candidate" — names a thing that is, or could
be, on the screen.** The button list is the wrong surface for all six, not just for the one the
maintainer happened to play.

Sources read directly for this document, not quoted from a prior summary:
`rulesEngine/src/main/java/engine/catalog/EventCardFixtures.java` (`:85-223`, all 38 specs);
`ui-console/src/core/model/commands.ts:72-93` (the 13 `EventCardResolution` wire variants);
`ui-console/src/core/model/ids.ts:41-44` (`AreaResourceCardId`);
`ui-console/src/core/commands/resolutionEditor.ts` (`needsResolution`, `needsResolutionEditor`,
`resolutionModelsFor`); and this repo's `src/live/eventCardPlay.ts`, `src/scene/map/**`,
`src/live/projection/projectView.ts:795-825`. The bucket A/B/C classification and the copy counts
are [`../iteration11/02-card-taxonomy.md`](../iteration11/02-card-taxonomy.md)'s, re-verified against
the fixture file rather than trusted.

---

## 1. The rule this matrix is derived from

State the principle first, because it decides every row and it is short:

> **The button area is for actions with no board referent. Anything that names a thing on the board
> is chosen by pointing at that thing.**

Three corollaries, and the third is the one that keeps the button area from disappearing entirely:

1. **A confirmation is not an option list.** Bucket A's *"Play &lt;card&gt;"* is a single button
   because there is genuinely nothing to point at — the card's whole effect is either immediate and
   targetless, or it parks in the play area and fires later. That button is correct and stays.
2. **An enumeration of board things is an option list, and it is always wrong.** *"deplete char
   area 2 / deplete char area 3 / deplete mar sara area 1 / …"* asks the player to read a
   translation of the board back into text, pick a line, and trust that the line means what they
   think. The board is right there.
3. **An abstention has no board referent, so it belongs in the button area.** Rich Vein's *"don't
   un-deplete anything"* and The End Draws Near's *"take 1 conquest point instead"* are not targets
   that happen to be missing from the map — they are the *decision not to point*. Likewise
   `DeclineEventCards`, and likewise a **Confirm** row that closes a multi-step board composition.
   These are the button area's real job during Step 8.

---

## 2. The mechanism, stated before the matrix

The matrix below is only useful if the targeting is **derived**, not hand-maintained. A 38-row
lookup table of card → gesture would rot the first time the engine adds a card, and it would be a
client-side rulebook — the thing `../../ui-element-hookup-guide.md` forbids outright.

It does not need to be a table. **The target set falls out of `legal`**, exactly the way every
existing drop highlight in this repo already works. Each offered `EventCardResolution` projects to
zero or one board targets, by its `@kind` alone:

| `EventCardResolution` `@kind` | Fields | Board target |
|---|---|---|
| `GainUnitsChoice` | `optionIndex, planet, areaIndex` | a planet **area** (drag destination) |
| `DepleteAreasChoice` | `areas: AreaResourceCardId[]` | one **area** per entry (`{planet, areaIndex}`) |
| `UndepleteAreaChoice` | `area: AreaResourceCardId \| null` | an **area** — or `null` ⇒ **no target** (abstention) |
| `ChooseRouteChoice` | `route: RouteId` | a **route** |
| `GainTransportsChoice` | `routes: RouteId[]` | one **route** per entry |
| `RelocateTransportsChoice` | `moves: Map<TransportId, RouteId>` | a **transport token → route** drag per entry |
| `SwapZAxisRouteEndpointsChoice` | `routeA, routeAMajorEnd, routeB, routeBMajorEnd` | two **z-axis route endpoints** |
| `RelocateUnitsChoice` | `units: UnitId[], planet, areaIndex` | **unit tokens → an area** drag |
| `ChooseOpponentsEventCardChoice` | `card: EventCardId` | an **event card in an opponent's play area** |
| `ExecuteAnotherEventCardChoice` | `card: EventCardId` | an **event card in a play area** |
| `GainConquestPointChoice` | — | **no target** (abstention) |
| `PurchaseTechnologyChoice` | `techName, payment, addOneToHand` | the **Build overlay** (already shipped) |
| `PurchaseBuildingOrModuleChoice` | `upgrade, payment` | the **Build overlay** (already shipped) |

That is the whole classifier: **13 variants, one switch, no card names anywhere in it.** A design's
gesture is whatever its offered resolutions' `@kind`s say, so a new card with an existing resolution
kind is contextual for free, and a genuinely new resolution kind fails closed into the existing
`{kind:'unsupported'}` path rather than into a wrong gesture — the same fail-safe polarity
`eventCardPlay.ts` already inherits from `needsResolutionEditor(undefined) === true`.

Two properties this buys, both of which the repo already relies on elsewhere and neither of which is
new machinery:

- **Highlight and hit-test are the same set, by construction.** The areas/routes that light up are
  exactly the ones a click will submit for, because both read the same projected target list off the
  same `legal` array — the property `liveAcceptsGrantedUnitDrop` already guarantees for the granted-
  unit drop, and the hookup guide §5.2 states as a rule (*"one function, so the highlight can never
  promise a destination the drop then refuses"*).
- **Nothing is constructed.** A single-target click submits the offered `Command` **by reference**,
  unchanged — the same `toBe`-not-`toEqual` discipline `eventCardPlay.ts` is already tested against.
  Only the two genuinely multi-step compositions (§4.2, §4.4) substitute a field, and they do it via
  core's `withResolution(cmd, card, toResolution(model, selection))` — the identical
  select-then-substitute-one-field move `withRetreatUnits` makes in `RetreatPicker` and
  `withResolutionPayment` makes for card-funded purchases. **That precedent chain is three deep and
  this would be the fourth link, not a new pattern.**

**The contextual hide the maintainer asked for is one bit.** Selecting a card whose plan has board
targets sets the tray's existing `trayHidden`, so the cards get out of the way and the map is clear
— *"contextual per event card"* is exactly `plan.kind === 'target'`, and the existing toggle (now
pinned to the top of the screen, see §6) is the way back. Selecting a bucket-A card does not hide
anything, because there is nothing to look at behind the tray.

---

## 3. The matrix — all 38 designs

Columns: **Now** = what iteration 11 actually shipped. **Should be** = the gesture this document
argues for. **Target** = which of §2's board targets. **Build cost** = what has to exist that does
not exist today (see §5 for the per-target detail).

Legend for **Now**: `A` one confirm button · `B` N buttons in the Commands bar · `C-ok` already
contextual · `C-console` honest degradation, *"use the console for now"*.

> **UPDATE (iteration 12 close).** This is the plan's own acceptance checklist (`04-milestones.md`
> §6), so the **Now** column below is re-marked against the merged code, not the plan's intent —
> every bucket-B row and every board-target bucket-C row except two now reads what actually ships.
> Legend addition: `T` = **target**, a click/drag on the board submits (or composes toward)
> `PlayEventCard` directly, through `src/live/eventCardTargeting.ts`; `S` = **staging**, the
> granted-unit staging area (generalised by M9) opens with a tile to drag; `PICKER` = R-A's
> opponents'-play-area picker (M5). Two rows are marked **cut/not done** rather than re-scored: M11
> (Navigation Error) was cut per [`06-open-questions.md`](./06-open-questions.md) Q3's own default,
> and M10 (Emergency Rerouting's *move* branch) was still landing in a parallel tree as this
> checklist was written — see that row's own note. §4.5's purchase-handoff auto-open (M12) was
> **not** built either, per Q2's default; the two purchase rows below are unchanged from iteration
> 11 and their **Now** stays `C-ok`.

### 3.1 Bucket A — 18 designs / 31 copies. **The button area is correct. No change.**

| Stage | Design | × | Effect | Now | Should be |
|---|---|---|---|---|---|
| I | Advanced Reconnaissance | 2 | `Ability.ForcesOpponentCardsFirstFaceUp` | A | **unchanged** |
| I | Aggressive Strategy | 2 | `IncreasesCombatCardHandLimit` + `GrantsBonusCombatCardDraw…` | A | **unchanged** |
| I | Defensive Strategy | 2 | `GrantsBonusCombatCardDrawWhenBattledAgainst(2)` | A | **unchanged** |
| I | Flawless Defense Plan | 2 | `Ability.GrantsBattleWideBonus(0, 2)` | A | **unchanged** |
| I | Preemptive Action | 1 | `GrantsBonusOrderAtPlanningPhaseOpen()` | A | **unchanged** |
| I | Retreat *(stage I print)* | 2 | `Ability.CancelsBattleBeforeCombatCardsDrawn` | A | **unchanged** |
| I | Versatile Strategy | 2 | `IncreasesEventCardsExecutedPerRegroupingPhase(1)` | A | **unchanged** |
| II | Adaptive Strategy | 1 | `OffersDrawTwoChooseOneFromDeck()` | A | **unchanged** |
| II | Flawless Attack Plan | 2 | `Ability.GrantsBattleWideBonus(2, 0)` | A | **unchanged** |
| II | Industrial Strategy | 1 | `OffersConquestPointForResourceCostAtRegroupingOpen` | A | **unchanged** |
| II | Progressive Strategy | 2 | `OffersEventCardDrawAtRegroupingOpen()` | A | **unchanged** |
| II | Retreat *(stage II print)* | 2 | `Ability.CancelsBattleBeforeCombatCardsDrawn` | A | **unchanged** |
| II | Specialized Strategy | 1 | `OffersCombatCardRecoveryAtRegroupingOpen(2)` | A | **unchanged** |
| II | Unexpected Action | 1 | `GrantsBonusOrderAtPlanningPhaseClose()` | A | **unchanged** |
| III | Double Time | 2 | `AllowsWorkersRecalledBeforeOrderExecution()` | A | **unchanged** |
| III | Stalling Tactic | 3 | `GrantsConquestPointAndReshufflesIntoDeck(1)` | A | **unchanged** |
| III | Unconventional Strategy | 1 | `IgnoresResearchModuleCapForSpecialOrders()` | A | **unchanged** |
| III | **Accelerated Progress** | 2 | `DrawsAndExecutesTopEventCard()` | A → then re-classify | **unchanged** — see note |

**Sixteen of the eighteen park in the play area and their real decision fires later, in a different
phase, through a different command.** Playing them genuinely has no board target; a confirmation
button is the honest UI and this document proposes nothing for them.

**Accelerated Progress note.** Its own confirm is targetless, but it then parks a drawn card at
`DrawnForImmediateExecution` and the follow-up `ResolveDrawnEventCard` re-enters this matrix as
whatever the *drawn* card's design is. So it inherits contextual targeting automatically the moment
the rest of this document is built — nothing card-specific to add. (This is already true of the
classifier: `type` is an input, not a second function.)

### 3.2 Bucket B — 6 designs / 13 copies. **All six are wrong today. All six have a board target.**

This is the heart of the complaint. Every row here currently renders as a list of buttons in the
Commands bar, one per offered candidate.

| Stage | Design | × | Resolution kind | Now | **Should be** | Target | Build cost |
|---|---|---|---|---|---|---|---|
| I | **Refinery Bombardement** | 2 | `DepleteAreasChoice` (1, mandatory) | B → **T, SHIPPED (M2)** — click the resource area on the map | **click the resource area on the map** | area | **low** — §5.1 |
| II | **Rich Vein** | 2 | `UndepleteAreaChoice` (optional) | B → **T, SHIPPED (M2)** — click the depleted area; the *"don't un-deplete"* abstention stays a button | **click the depleted area**, plus keep the *"don't un-deplete"* button | area + abstention | **low** — §5.1 |
| II | **Stellar Maelstrom** | 2 | `ChooseRouteChoice` | B → **T, SHIPPED (M3)** — click the route on the map ← *the reported card, fixed* | **click the route on the map** ← *the reported card* | route | **low-med** — §5.2 |
| II | **Saboteur** | 2 | `ChooseOpponentsEventCardChoice` | B → **PICKER, SHIPPED (M5)** — click the opponent's face-up card in the opponents'-play-area picker | **click the opponent's face-up card** | in-play card | **medium** — §5.6, and see the blocker |
| III | **Informant** | 2 | `ChooseOpponentsEventCardChoice` | B → **PICKER, SHIPPED (M5)** — as Saboteur | as Saboteur | in-play card | **medium** — §5.6 |
| III | **The End Draws Near** | 3 | `GainConquestPointChoice` / `ExecuteAnotherEventCardChoice` | B → **PICKER, SHIPPED (M5)** — click the card to execute in the picker; *"take 1 conquest point"* stays a button | **click the card to execute**, and keep *"take 1 conquest point"* as a button | in-play card + abstention | **medium** — §5.6 |

**Bucket B, as shipped.** All six rows are wired exactly as this document argued, and the §3.2
blocker (an opponent's `InPlayArea` cards were not projected anywhere) was removed in the same
milestone that needed it (M5), not deferred — `PlayerSummary.eventCardsInPlay` is now projected per
player, redaction-tested against the same six-`EventCardLocation`/two-seat fixture shape iteration
11's M1 used for the analogous risk. The upstream nested-resolution gap this row's note flags
(Informant/The End Draws Near recursing into a card that itself needs its own resolution) is
untouched by any of this — see the known-limitations update and Q5 below.

**A real blocker for the last three, found while writing this and worth surfacing on its own.**
`projectView.ts:805-813` builds `eventCardsInPlay` from an allowlist of `InPlayArea(me)` **and**
`InCommonPlayArea` — *an opponent's* `InPlayArea` cards are **not projected at all**, and
`hud/bottom/EventCardsInPlay.tsx` renders only that list. So Saboteur's and Informant's targets are
**not on the screen anywhere**. Making those two contextual is therefore not "add a click handler";
it needs an opponents'-play-area surface to exist first. That surface is arguably missing on its own
merits — a public game zone the engine never redacts (`withoutHiddenEventCards` never hides
`InPlayArea`) and that the player currently cannot see — so this is a display gap that event-card
targeting would merely be the first consumer of. **Do not schedule Saboteur/Informant without
scheduling that projection change with them.** The End Draws Near is one notch better: its targets
can include cards in `InCommonPlayArea`, which *is* projected — but not exclusively, so it hits the
same wall in the general case.

### 3.3 Bucket C — 14 designs / 26 copies. **Nine are already right. Five have a board target and use the console.**

| Stage | Design | × | Resolution kind | Now | **Should be** | Target | Build cost |
|---|---|---|---|---|---|---|---|
| I | Scouting Party | 2 | `GainUnitsChoice` | **C-ok** — staging tile → drag onto area | **unchanged** ✅ | area | — |
| II | Air Support | 2 | `GainUnitsChoice` | **C-ok** | **unchanged** ✅ | area | — |
| II | Reinforcements | 2 | `GainUnitsChoice` | **C-ok** | **unchanged** ✅ | area | — |
| III | Flagship | 2 | `GainUnitsChoice` | **C-ok** | **unchanged** ✅ | area | — |
| I | Technological Advance | 2 | `PurchaseTechnologyChoice` | **C-ok** — Build overlay | **unchanged** ✅ (see §4.5) | overlay | — |
| III | Technological Breakthrough | 2 | `PurchaseTechnologyChoice` | **C-ok** | **unchanged** ✅ | overlay | — |
| I | Base Construction | 2 | `PurchaseBuildingOrModuleChoice` | **C-ok** | **unchanged** ✅ | overlay | — |
| II | Brilliant Engineering | 1 | `PurchaseBuildingOrModuleChoice` | **C-ok** | **unchanged** ✅ | overlay | — |
| II | **Invasion Preparation** | 2 | `GainUnitsChoice` **+** `GainTransportsChoice` (2 routes) | half C-ok → **FULL, SHIPPED (M9)** — the generalised staging area offers a unit tile AND a transport tile ("pick either"); the two-route transport case composes then Confirms | units unchanged; **drag/click two routes** for the transports half | area **+** route ×2 | **medium** — §5.2, §4.3 |
| I | **Emergency Rerouting** | 2 | `RelocateTransportsChoice` **+** `GainTransportsChoice` | C-console → **SPLIT.** Branch row **SHIPPED (M8)**. *Gain* branch **SHIPPED (M9)** — staging tile drags to a route. *Move* branch: <!-- M10: PENDING — orchestrator to confirm --> landing in a parallel tree as this checklist was written; not yet in `WIRED_TARGET_KINDS` at the time of writing | **drag up to 2 of my transports between routes on the map**, or **drop a new transport on one route** | transport→route ×2 | **medium** — §5.3 |
| I | **Navigation Error** | 2 | `SwapZAxisRouteEndpointsChoice` | C-console — **CUT (M11, Q3's own default).** `'routeEnd'` was never added to `WIRED_TARGET_KINDS`; unchanged from iteration 11 | **click one z-axis route end, then another** | route endpoint ×2 | **medium-high** — §5.4 |
| III | **Surprise Assault** | 2 | `RelocateUnitsChoice` (≤2 units) | C-console → **T, SHIPPED (M7)** — drag ≤2 unit tokens to a destination area, Confirm. **Does not accumulate across multiple drops**: one drag names the whole dragged group; the "third refused" case the plan sketched is not implemented (see known-limitations) | **drag up to 2 unit tokens to a destination area** — the existing Mobilize gesture | units→area | **medium** — §5.5 |
| II | **Refinery Sabotage** | 2 | `DepleteAreasChoice` (≤2, optional) | C-console → **T, SHIPPED (M4)** — click up to 2 areas, Confirm | **click up to 2 areas, then Confirm** | area ×2 | **medium** — §4.2 |
| III | **Materials Shortage** | 1 | `DepleteAreasChoice` (≤3, optional) | C-console → **T, SHIPPED (M4)** — click up to 3 areas, Confirm | **click up to 3 areas, then Confirm** | area ×3 | **medium** — §4.2 |

**Bucket C, as shipped.** Nine rows were already right and stay untouched. Five of the remaining
five build-cost rows shipped as designed; one (Emergency Rerouting) is half-shipped, its *move*
branch (M10) landing in a different tree at the moment this checklist was last updated — do not
read that row as done until M10's own merge is confirmed. Navigation Error is the plan's own
designated cut, not an oversight. The two purchase-handoff rows above keep `C-ok` unmarked because
M12 (§4.5's auto-open) was not built — [`06-open-questions.md`](./06-open-questions.md) Q2's own
default.

---

## 4. The five cases the matrix compresses, spelled out

### 4.1 Stellar Maelstrom — the reported card, end to end

Select the card in the tray → the plan is `{kind:'target', targetKind:'route', targets:[…]}` →
`trayHidden` flips true, the cards get out of the way, the map is clear → every route named by an
offered `ChooseRouteChoice` highlights → click one → the offered `PlayEventCard` carrying **that**
`ChooseRouteChoice` is submitted verbatim. The Commands bar during this shows one row: *"Cancel —
choose a different event card"*, which clears the selection and un-hides the tray.

No candidate is translated into prose anywhere in that flow. This is the whole proposal in one card.

### 4.2 The multi-area deplete — and why the "non-exhaustive candidates" objection *dissolves*

Refinery Sabotage and Materials Shortage are the two designs iteration 11 degraded with a
specifically-worded reason: *"this card lets you choose a combination the server doesn't pre-list."*
That is true and it was the right call for a **button list** —
`LegalCommandGenerator.depleteAreasChoices` offers the empty set, every single area, and exactly
**one** arbitrary `maxAreas`-sized combination, so 14 of the 79 possible ≤2-subsets on a 12-area
board. Presenting 14 buttons as *"your options"* would be a lie by omission.

**A board composer does not have that problem, and the reason is worth stating precisely: the
composer never enumerates.** The player clicks areas to build a set; the submit takes **one** offered
command from `legal` and substitutes **only** its `areas` field via
`withResolution(cmd, card, toResolution(model, selection))`. The server adjudicates the result. The
UI at no point claims to know the answer space — it claims only that the player picked these areas,
which is exactly what happened. The non-exhaustiveness is a property of *listing*, and this doesn't
list.

So these two move from *"deferred because the candidate list is dishonest"* to **"the composer is
the honest presentation"** — and the same composer serves Refinery Bombardement's single-area case
as its degenerate `maxAreas === 1` form, so one mechanism covers all three designs. The Commands bar
carries the Confirm row (and, for the two optional ones, the genuine *"deplete nothing"* branch).

### 4.3 The two split-effect cards

**Invasion Preparation** (`GainUnitsOrTransports`) and **Emergency Rerouting**
(`RelocatesOrGrantsTransports`) each produce **two resolution models**, and the player picks a
branch before picking a target. Neither branch is targetless, so neither is a button — but the
*branch choice itself* is. This is the one place a small button row is correct **and** a board
gesture follows it: *"gain a transport"* vs *"move my transports"* is a genuine either/or with no
board referent, and once chosen, the map does the rest.

Alternative worth considering rather than assuming away: **let the board disambiguate.** Both
branches' targets are routes; pressing an *empty* route means "gain one here" and dragging an
*existing transport* means "move it there". That removes the button row entirely and is probably
better — but it is a real design call, not an obvious one, and it is flagged here rather than
decided.

### 4.4 Surprise Assault reuses a gesture that already exists and is already good

`RelocateUnitsChoice{units, planet, areaIndex}` is *"move up to 2 of my units from one area to any
empty/friendly area"*. That is the **Mobilize drag**, which iteration 6 already fixed, gave per-unit
drag identity, legal-driven destination highlighting, and an honest illegal-drop toast. The
extension point is `liveGestures.ts`'s `UNIT_DROP_MATCHERS` — an ordered, disjoint-by-`@type` list a
new mover appends to, consulted by both the drop resolver **and** the hover highlight. The genuinely
new part is only *accumulating up to 2 units before submitting*, which is the same
compose-locally/submit-once shape Setup's starting forces already uses.

### 4.5 The two purchase families are already right — but the button could go

Technological Advance/Breakthrough and Base Construction/Brilliant Engineering hand off to the Build
overlay, which is the correct contextual surface. The one wrinkle: the handoff renders as a button
(*"Buy a technology…"*) that does nothing but open the overlay. Since selecting the card is already
an unambiguous statement of intent, that overlay could simply open — the same way the granted-unit
staging area opens itself off a `legal` presence check, with **no** button, and for the exact reason
recorded in `EventCardOptionsRow.tsx`'s header (*"a button that 'opens' a surface that already
opened itself would be the same two-surfaces defect from the other direction"*). Making the purchase
handoff match the staging handoff would remove two more buttons and one inconsistency. **Low cost,
recommended, but it is a behaviour change to a shipped path and so is called out rather than
assumed.**

---

## 5. What has to be built, per target kind

Ordered by cost. This is the sequencing argument.

| § | Target kind | Serves | Exists today | Missing |
|---|---|---|---|---|
| 5.1 | **area click** | Refinery Bombardement, Rich Vein, Refinery Sabotage, Materials Shortage | `AreaMarkers.tsx:200` already attaches a live-mode `onClick` (→ `handleSetupAreaClick`) and already takes a `highlight` prop driven by the drop-highlight hooks | one more handler in the same chain-of-responsibility, one more highlight hook. **Genuinely small.** |
| 5.2 | **route click** | Stellar Maelstrom, Invasion Preparation (transports) | `RouteMarkers.tsx` renders snap rings (`RouteSnapRing`) and drop targets (`RouteDropTarget`) per snappoint; transport tokens already have a live-mode `onClick` | a route has no clickable mesh **as a route**. Its snappoint can stand in for it, so this is a small new pick mesh + highlight, not new geometry |
| 5.3 | **transport → route drag** | Emergency Rerouting | the whole drag exists — `RouteMarkers`' `onPointerDown` starts it and `RouteDropTarget` receives it — but is **switched off in live mode** by `routeMarkerDraggable()` (there is no move-transport command in normal play) | re-enable it under this one mode, plus a `legal`-driven accept predicate and an up-to-2 accumulator |
| 5.4 | **z-axis route endpoint pick ×2** | Navigation Error | `routes.ts`'s `zAxisSnappoints` exists and the z-axis markers are rendered | a two-step "picked end A, now pick end B" selection mode, and a UI for `major`/minor end. **The most new interaction in the list**, and the one card worth deferring if scope is cut |
| 5.5 | **units → area drag (≤N)** | Surprise Assault | the Mobilize drag, per-unit drag identity, legal-driven highlight, illegal-drop toast | a `UNIT_DROP_MATCHERS` entry + an accumulate-up-to-2-then-submit step |
| 5.6 | **in-play card click** | Saboteur, Informant, The End Draws Near | `EventCardsInPlay.tsx` renders **own + common** cards, read-only | **an opponents'-play-area projection and surface** (§3.2's blocker) before any click handler is worth writing |

A suggested cut line, if this is scoped as one iteration: **§5.1 + §5.2 covers Refinery
Bombardement, Rich Vein, Stellar Maelstrom, Refinery Sabotage, Materials Shortage and half of
Invasion Preparation — six designs, including the reported one — on top of infrastructure that
mostly exists.** §5.3/§5.5 are a natural second wave. §5.4 and §5.6 each carry a real prerequisite
and should be scheduled with it, not folded in.

---

## 6. What is already fixed (this pass, not proposed)

Two of the three reported items were defects rather than design questions and are fixed in the same
change that adds this document:

- **"Event cards cannot be executed — clicking Execute does nothing."** Root cause: the tray's
  click-away effect, a verbatim copy of `hud/bottom/CardHand.tsx`'s, cleared the selection on **any**
  `pointerdown` outside the tray. The options row is outside the tray, and clearing the selection
  unmounts it — so the button was removed from the DOM between `pointerdown` and `pointerup` and
  never received a `click` at all. Every unit test stayed green because they all drive the button
  with `HTMLElement.click()`, which never fires `pointerdown`. Fixed by
  `src/live/hud/eventCardSurfaces.ts`, an opt-in `data-event-card-surface` marker that a
  selection-driven surface puts on its own root; regression-tested with real pointer events in
  `src/hud/event/EventCardTray.execute.test.tsx`. **This is also why the whole feature looked
  broken rather than merely awkward — the handoff buttons and the console escape hatch were dead by
  the same mechanism.**
- **"The hide-event-cards toggle floats around."** It and the card row were siblings in one centred
  flex **column**, so the toggle's position was the column's layout: it slid whenever the row
  wrapped, and re-centred vertically the moment the row was hidden. The tray is now a click-through
  full-viewport frame holding two independently `position: fixed` pieces — the toggle pinned to
  `--hud-safe-top` (the shared just-below-the-TopBar token), the card stack centred.

The third item is this document.

---

## 7. Open questions — and the four that have since been answered

**Three of the five questions this document originally raised were answered by the maintainer after
reading it** (rulings R-A…R-D, quoted in full in [`README.md`](./README.md)), and a fourth item was
added. They are recorded here so the matrix stays readable on its own; the implementation of each is
in [`03-new-surfaces.md`](./03-new-surfaces.md) and [`04-milestones.md`](./04-milestones.md).

| # | Question | Status |
|---|---|---|
| 1 | **§4.3** — does the split-effect branch choice get a button row, or does the board disambiguate it? | ✅ **Answered (R-D): button row first, then the board.** This *overrides* §4.3's own recommendation, which argued for board disambiguation. Generalised into the plan's central rule — *branch in the button area, target on the board* — and built as the `branch` plan shape (M8) |
| 2 | **§4.5** — should the purchase handoff drop its button and auto-open the overlay? | ⛔ **Still open.** [`06-open-questions.md`](./06-open-questions.md) Q2; default is to leave it alone |
| 3 | **§5.6** — is the opponents'-play-area surface in scope? | ✅ **Answered (R-A): yes.** All opponents' in-play cards, laid out like the selection tray, **the player's name above each group**, click to select (M5). The projection blocker in §3.2 is that milestone's first job |
| — | *(new, R-B)* the common play area | ✅ **Answered: display only**, top-left of the map, only when non-empty (M6) |
| — | *(new, R-C)* the depletion marker on the board | ✅ **Answered: place it beside the base, in the base's own area grid.** Not an event-card item at all — a board-rendering gap the deplete cards merely make visible, and the thing that makes §5.1's area targeting *legible* (M0, ships first and alone) |
| 4 | **Cancel semantics** — what does clicking bare space do while targeting? | ⛔ **Still open and now blocking.** [`06-open-questions.md`](./06-open-questions.md) Q1 |
| 5 | **The nested-resolution gap** — The End Draws Near / Informant recursing into a card that needs its own resolution is a `sc-console/core` model gap (`ResolutionSelection.endDrawsNear` carries only `executeCard`), not a UI one | 🔺 **Still upstream, still unraised**, for the second iteration running. Nothing here closes it; §3.2's rows inherit it. [`06-open-questions.md`](./06-open-questions.md) Q5 |

Three further questions the implementation plan raised on its own — the partial-composition
highlight, whether to render opponents' in-play cards outside the picker, and whether the depletion
marker should indicate ownership — are in
[`06-open-questions.md`](./06-open-questions.md) Q4, Q6, Q7, each with a stated default.
