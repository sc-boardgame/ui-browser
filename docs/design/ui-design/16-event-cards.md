*Part of [UI Design — As-Built](../ui-design.md).*


## 16. Playing an Event card on the board, not in the console

Iteration 11 moved `PlayEventCard`/`DeclineEventCards`/`ResolveDrawnEventCard` off the console and
onto the board at Regrouping Step 8, following the maintainer's eight requirements verbatim
(R1–R8, reproduced in full in
[`../../agents/tasks/iteration11/README.md`](../../agents/tasks/iteration11/README.md)). It landed
as eight milestones across six PRs — M1 (projection), M2 (the tray shell), M6a (a generalization,
its own commit), M3+M4 (the classifier, the options row, the Accelerated Progress round trip), M5
(the technology handoff), M6b (the building/module handoff), M7 (the granted-unit staging area) —
plus a defect fix that merged M3's and M7's work correctly and M8, two designated cuts. As with
every section in this document, what follows is read from `src/`, not copied from the plan; where
the plan and the shipped code disagree, the plan has been corrected in place (see the
`CORRECTION`-style notes throughout
[`../../agents/tasks/iteration11/`](../../agents/tasks/iteration11/README.md) itself) and this
section states only what shipped.

The console remains a complete, unchanged alternative route through every one of these commands —
nothing here retires `src/console/ResolutionEditor.tsx` or any other console surface. Roughly a
third of the 38 printed designs still degrade to it honestly (§16.6).

### 16.1 The shape of the feature, and the two sources that decide it

At Regrouping Step 8 the local player's own `Revealed` event cards are drawn as a row of clickable
`<Card>`s in the centre of the screen (R1–R3, §16.2). Clicking one selects it, and the selection is
turned into either a small set of buttons in the Commands bar (R4a/R4b, §16.4) or a hand-off to a
surface that already exists — the Build overlay's Technology/Upgrades page (R4c, §16.5), or a
staging area with the granted unit inside (R4d, §16.6). `DeclineEventCards` is already a button in
the Commands bar and stays exactly there (R7, §16.3.4). A toggle above the row hides/shows it while
the "play an event card?" decision is still pending (R5/R6, §16.2.3).

Everything on screen is derived from two sources with two different jobs, and conflating them is
the way this feature would ship wrong:

| Source | Answers | Never answers |
|---|---|---|
| **The projection** (`LocalPlayerState.eventCardsInHand`/`.pendingEventCardResolution`, §16.3) | *Which card art is on the row* | whether anything is clickable |
| **`legal`**, read through `eventCardPlay.ts`'s classifier (§16.4) | *What is clickable, and which buttons/hand-off appears* | what the card looks like |

### 16.2 The tray (`src/hud/event/EventCardTray.tsx`) — M2

A centred row of the local player's playable event cards plus its R5 show/hide toggle. Display and
selection only: no card is ever gated by `legal` here (every projected card is clickable; that only
changes once the options row exists), and there is no submit path in this file at all.

#### 16.2.1 A refinement to the store-beside-component pattern, not a contradiction of it

The plan (`01-architecture.md` §2/§2.1) argued at length that this component belongs in
`src/live/hud/`, on `retreatPickerStore.ts`+`RetreatPicker.tsx`'s precedent — a live-only HUD
surface with its store beside it, inside the `live/**` boundary. **That argument is wrong for this
one component, and the reason is worth stating precisely because the underlying pattern is right
everywhere else it applies.**

The tray has a hard requirement the plan's own brief states explicitly: it must reuse
`hud/common/Card.tsx`'s `forceEnlarged` portal-enlarge mechanism *exactly* — the same click-to-
select-and-persist `hud/bottom/CardHand.tsx` already drives — never a second implementation of it.
`Card.tsx` lives in `hud/common/`, and its enlarge overlay portals into the shared `z-hud-pop` layer
via `hud/hand/CardEnlargedOverlay.tsx`: both squarely `hud/**`. `live/**` may never import `hud/**`
at all (`src/live/importBoundary.test.ts` rule 2), and that rule is absolute — re-verified by
running the boundary test against every pre-existing `src/live/**` file: none of them imported
anything under `src/hud/**`. A `live/hud/`-resident tray reusing `<Card>` would have been the
*first* violation of an otherwise clean boundary, not a precedented exception to it.

So `EventCardTray.tsx`/`.css`/`.test.tsx` live at **`src/hud/event/`** instead, mounted
unconditionally by `hud/HudOverlay.tsx` — the same "must observe a step transition, so it cannot be
mounted behind that step" discipline `SetupStaging`/`FactionPicker`/`CombatViewport` already use
there — self-gating to `null` whenever the phase is not open. **Only the rendering component
moved.** `eventCardPlayStore.ts` (selection + the R5 flag) and `eventCardTrayVisibility.ts` (the
pure R5/R6 policy) needed no `hud/**` capability of their own, so both stay exactly where the plan
put them, at `src/live/hud/` — reached from the tray across the permitted `hud/** → live/**` edge,
the same edge `EventCardStaging.tsx` (§16.6) and every other `hud/**` component already use to
reach `liveReact`/`liveGestures`. `useEventCardHand()` — a `liveReact.ts` hook returning a plain,
`sc-console/core`-free `{cards, pending, phaseOpen}` shape — is what crosses that edge; the tray
never imports `sc-console/core` directly, so the phase-wide `hud/**`-never-imports-`sc-console/core`
rule holds trivially too.

**The lesson this refines, not overturns**: "a store in `state/` with its component in `hud/`" and
"a store beside its component in `live/hud/`" are the two sanctioned bridges from `live/**` to a HUD
surface (hookup guide §4.2), and the plan chose correctly *between* them for `eventCardPlayStore`/
`eventCardTrayVisibility` — the mistake was assuming the pattern also decided where the *rendering
component* had to live. It doesn't: a component's home is decided by which `hud/**`-only rendering
capability it needs (here, `<Card>`'s portal), independent of where the plain data/policy modules it
reads sit. `EventCardStaging.tsx` needed the identical correction for the identical reason (a real
R3F `<Canvas>` via `StagingTile`, §16.6), so this is now two components in `src/hud/event/`, both
reaching `src/live/hud/`'s untouched store/policy pair the same way.

#### 16.2.2 The mechanism reused verbatim

`<Card forceEnlarged={selectedCardId === id}>` — the exact prop `CardHand.tsx` drives for its own
click-to-select-and-persist. Clicking toggles the same id off (`eventCardPlayStore.select`'s own
toggle semantics — selecting the already-selected card deselects it); clicking a different id
switches the enlarge to it; clicking away (outside the tray's own container *and* outside the
portaled `.hud-card-enlarged` overlay) clears the selection — a verbatim copy of `CardHand.tsx`'s
own click-away effect.

**Why this selection is its own store, not `uiStore.selectedCardId`.** That field is the combat
hand's — reusing it would let selecting a combat-hand card silently deselect whatever the player had
picked in the tray, and vice versa. Two independent surfaces get two independent selection cursors;
`EventCardTray.test.tsx` pins the independence by name.

Cards render at `CARD_W_EVENT_TRAY = 150` (`src/hud/common/cardSizes.ts`) — larger than the combat
hand's own rest width (`84px`, but that hand is compact-and-overlapped at rest, never meant to be
read side-by-side) and much larger than the small reference strips `CARD_W_INPLAY`/
`CARD_W_DRAW_DISCARD` (`72`/`68`). R2 asks for "not too large, so several fit," a constraint on the
*row's own width budget*, not a fixed pixel target; `cardSizes.test.ts` pins that at least four fit
side by side, with margin to spare, at a conservative 16:9 desktop width.

#### 16.2.3 R5/R6 — the toggle's lifetime, and why it is two functions, not one four-valued enum

The toggle lives in the tray's own header, above the row — not in the Commands bar, whose "Commands
▲" toggle already means something else (§12.4.7). It is backed by `eventCardPlayStore.trayHidden`,
a store rather than component-local `useState`, because two independent readers need the *same*
answer: the tray itself, and (once M3 landed) the options row's own visibility.

The whole rule lives in `src/live/hud/eventCardTrayVisibility.ts`, a pure function with its own
truth-table test — mirroring `commandsAreaVisibility`'s pure-policy/untested-component split
(§12.4.7) — split into two functions rather than one combined enum:

- `eventCardTrayVisibility(phaseOpen, selectedCardId, trayHidden) → 'absent' | 'row' | 'rowWithToggle'`
  — is the **row** on screen, and with or without the toggle above it. `'row'` (no toggle) fires the
  moment a card is selected — R6's reading, that the toggle exists only while the "play an event
  card?" decision is still pending, so once selected there is nothing left to show or hide, and the
  selected/enlarged card must stay visible regardless of any prior hide.
- `eventCardTrayToggleVisible(phaseOpen, selectedCardId) → boolean` — is the **toggle** on screen,
  independent of `trayHidden` on purpose: the toggle is the one way back from `trayHidden === true`,
  so the hide action must never also hide the toggle that reverses it. This is what lets "toggle
  visible, row hidden" (the phase is open, nothing is selected, the player has hidden the row) render
  correctly even though the row-visibility function alone collapses that case to `'absent'`.

`trayHidden` resets to `false` on every closed→open phase transition — `EventCardTray.tsx`'s own
effect, a lifecycle concern the policy module deliberately does not own — so a hide from a previous
round never leaks into the next one.

**The R6 reading is flagged as an assumption, not asserted as settled** (open question Q7, taken at
its stated default because it was never answered). The alternative reading — the toggle persists
after selection, so the player can hide the row while working through a selected card's options — is
one line plus one test row in this same file if the maintainer prefers it; nothing else in the
feature would need to change.

#### 16.2.4 M4 — the pending drawn card renders, and stays honest about why the rest are unavailable

When the projection carries `pendingEventCardResolution` (Accelerated Progress's drawn-but-unresolved
card, §16.3), that card is the *only* one the tray lets the player act on. The engine's own contract
(`EventCardLocation.DrawnForImmediateExecution`'s Javadoc) is that this card is never optional and
never independently playable as an ordinary `PlayEventCard` — the only legal continuation is
`ResolveDrawnEventCard` naming it exactly, and an ordinary `PlayEventCard` in that state is refused
outright.

The tray's hand cards **stay rendered and are visibly unavailable** (`aria-disabled`, a one-line note
naming whose turn it is) rather than vanishing — the same honest-degradation discipline as the
unsupported-card line (§16.4.3): a row that silently empties teaches the player nothing, and a row
that looks clickable when the engine would refuse it is worse. This is not a client-side pre-empt of
the engine's own rejection — nothing here blocks or filters a command; the tray is a display surface
reading a display-only projection field, and every legality answer still comes from `legal` through
the classifier. If the engine ever did offer an ordinary `PlayEventCard` in this state, the options
row would show it the instant its card were selected.

### 16.3 The projection — `eventCardsInHand` / `pendingEventCardResolution` (M1)

`LocalPlayerState` (`src/engine/types.ts`) gained two optional fields, beside the pre-existing
`eventCardsInPlay`:

```ts
/** The local player's own `Revealed` event cards — "in my hand, playable at Regrouping Step 8."
 *  DISPLAY ONLY: this field says what art is on the tray, never whether a card may be played.
 *  That answer comes from `liveStore.legal` and nowhere else. */
eventCardsInHand?: CardId[]

/** The single card at `DrawnForImmediateExecution(me)` — Accelerated Progress's drawn-but-
 *  unresolved card. At most one; absent when none. DISPLAY ONLY, as above. */
pendingEventCardResolution?: CardId
```

Both optional, for the same reason `technologyDeck`/`moduleCounts` are: every pre-existing
hand-built `LocalPlayerState` literal in the test suite must keep compiling unedited. `hand`
(the *combat* hand) and the pre-existing `eventCardsInPlay` — fed by a deliberate **allowlist** over
`InPlayArea(me)`/`InCommonPlayArea` — answered neither question this feature needed: there was
genuinely no projected list of the local player's own playable event cards before this iteration.

**Deriving the row from `legal` alone, exactly as the Technology page does (§16.5), was considered
and rejected as the sole source** — a card the player holds but cannot currently play (limit
reached, not their turn, a pending recursive resolution blocking everything) would simply vanish
from a `legal`-derived row, which this repo has already decided against once (Iteration 4's staging
drag gate, reversed to "always allow, but show it's illegal"). The rejection is partial, though, and
the split is the rule to hold onto: **the projection decides what art is on the row; `legal` still
decides everything else** — which card is clickable, which options appear, what gets submitted.
Nothing in this feature lets a projection field answer a legality question.

**Redaction is two rules, both satisfied by construction** in `projectView.ts`'s
`projectLocalPlayer`, immediately beside the pre-existing `eventCardsInPlay` block:

1. **A `DrawnUnread` card is never named for anyone, including its own owner.** The `eventCardsInHand`
   filter keys on `location['@kind'] === 'Revealed' && location.player === wire.player` — the kind
   check is load-bearing, because a filter on `player === wire.player` alone would also match the
   viewer's own `DrawnUnread` card, which the engine itself never reveals to anyone (its own
   redaction hides it from its owner too).
2. **Another player's `Revealed` cards never appear at all** — this iteration projects no opponent
   count of any kind, because nothing in scope renders one; adding one nobody displays would be
   inventing a surface, not closing a gap.

`projectView.test.ts`'s redaction fixture seeds one card at every one of the engine's six
`EventCardLocation` variants, for two seats, and asserts the projected `eventCardsInHand` contains
*exactly* the viewer's own `Revealed` ids — with the `DrawnUnread`-is-absent case asserted by name,
since it is the one a careless `player === wire.player`-only filter would get wrong.

**R7 shipped as a test only.** `DeclineEventCards` already reached the Commands area unaided before
this iteration (`commandsArea.ts`'s `'prompted'` entry, gated on the `RegroupingFrame`/
`PLAY_EVENT_CARDS` step) — M1 carries no production code for R7 at all, only the regression test
proving it. Building a second Decline surface into the tray or the options row would have been the
`UseIndustrialStrategy` two-Decline-buttons defect (§12.4.7) for the third time in this repo's
history, and a defect this repo has now shipped and fixed twice is exactly the kind of thing worth
naming rather than risking a third time: **every command has exactly one surface**, and
`DeclineEventCards` has no board target, so the Commands bar is its one correct one.

### 16.4 The classifier and the options row — M3/M4

#### 16.4.1 `needsResolutionEditor` already answers R4

`sc-console/core`'s `needsResolutionEditor(def)` already divides every resolution-bearing event-card
design into exactly the two classes R4 asks for, and `src/live/eventCardPlay.ts` *calls* that
predicate rather than re-deriving it:

| `needsResolutionEditor` | Meaning | Requirement | UI |
|---|---|---|---|
| **`false` — "pick"** | every enumerated candidate is already a complete, labelable answer | R4a (one candidate) / R4b (several) | buttons in the Commands bar, submitted verbatim |
| **`true` — "form"** | several independently-chosen components, a genuine cross product | R4c / R4d | hand off to a real UI that already exists |

`needsResolution(def)` (a separate, broader predicate) then splits bucket A (nothing to choose at
all) from bucket B (one component to choose) within the "pick" side — both predicates are read, and
neither is redundant with the other, because a design with no resolution-bearing effect *also*
answers `false` to `needsResolutionEditor`.

**Getting this collapse wrong is a real shipped defect this repo now guards against by name.**
Refinery Bombardement's eight candidates each *are* a complete answer, but gating the "form vs pick"
decision on the broader `needsResolution` (rather than `needsResolutionEditor`) would call it a form
and open a redundant editor for something that needed none. `eventCardPlay.test.ts` pins the fix
with a named regression test — a negative control that computes the same classification off
`needsResolution` and asserts the two predicates disagree on this exact card.

**The most dangerous thing this iteration found reading the two predicates side by side**:
`needsResolution(undefined)` answers **`false`**, the opposite fail-safe polarity from
`needsResolutionEditor(undefined)`'s `true`. An unguarded bucket-A path — "no resolution needed, so
just confirm" — checked before the `def === undefined` case would turn an *unrecognised* card design
into a one-click submit of whatever the server happened to offer, with nothing shown to the player
about what it actually does. `eventCardPlayPlan` guards against this explicitly: it checks
`def === undefined` first and returns `{kind:'unsupported', reason: REASON_UNKNOWN_DESIGN}` before
either predicate is consulted, inheriting `needsResolutionEditor`'s own fail-safe-toward-the-editor
polarity rather than `needsResolution`'s fail-safe-toward-confirm one. This is exactly the class of
mistake the taxonomy work exists to catch, and it is the one worth a reader remembering above the
others in this section.

#### 16.4.2 `EventCardPlayPlan` — one classifier, two consumers, so they can never disagree

```ts
export type EventCardPlayPlan =
  | { kind: 'confirm'; command: Command; label: string }       // R4a
  | { kind: 'pick'; options: readonly EventCardPlayOption[] }   // R4b
  | { kind: 'handoff'; target: HandoffTarget; hint: string }    // R4c/R4d
  | { kind: 'unsupported'; reason: string }                     // honest degradation
```

`eventCardPlayPlan(input)` is pure — no React, no store, no `await` — and every `command` it returns
is an element of the input `legal`, carried by reference (tests assert `toBe`, never `toEqual`,
throughout `eventCardPlay.test.ts`). Both `hud/event/EventCardTray.tsx` (which card is selectable —
though as of M2 that gate is the pending-resolution check only, §16.2.4) and
`src/live/hud/EventCardOptionsRow.tsx` (which buttons render) read the *same* plan, so the row can
never enable a card the options row then has nothing to show for — the same cross-check property
`unitDropCandidates` guarantees for the hover highlight vs. the drop elsewhere in this codebase
(hookup guide §5.2).

`{kind:'unsupported', reason}` is the honest-degradation contract as a type, not a convention: a
card whose resolution this feature cannot compose renders a plain, non-lying line plus the
persistent "open in console ▸" row `CommandChooser` already ships (never `openConfirmFor`'s
pre-navigated confirm screen — see §16.4.4). It never offers a wrong or partial answer, and it never
disappears from the tray.

`HandoffTarget` names three surfaces, one row added per milestone:

```ts
export type HandoffTarget = 'overlayTechnology' | 'overlayUpgrades' | 'grantedUnitStaging'
```

`handoffFor(def)` keys purely on the design's own effect *kind*, never on a flag inside that effect —
`GrantsTechnology(true)`/`GrantsTechnology(false)` (free vs. discounted) hand off to the exact same
page, because the server already expresses the discount as the offered resolution's own payment
(§13.19); a `free`-flag read in this classifier would be a bug.

#### 16.4.3 The options row (`src/live/hud/EventCardOptionsRow.tsx`) — a second gesture-owned row

Rendered by `CommandsArea.tsx` on `StartingForcesConfirmRow`'s exact precedent — its own source
(`useEventCardPlayOptions()`), never produced by `commandsAreaEntries`. Full architectural account,
including why this is a sibling surface rather than an entry in the Commands bar's flat list, is in
§12.4.7's own addition for this feature.

Three things this component is written to never do, each pinned by a named test:

1. **No Decline affordance** — `DeclineEventCards` already has its one surface (§16.3).
2. **No `openConfirmFor`** — both in-scope commands carry `editable: ['eventCardResolution']`, so the
   ordinary `submitAndReport` path would hand them to the console's `ResolutionEditor`, the very
   redirect this feature exists to remove. Every button submits through a new, deliberately narrow
   `submitEventCardOption(cmd)`, which throws if handed any command type outside the three this
   feature covers.
3. **No constructed command** — every button submits a `Command` carried by reference out of
   `legal`, selected by `eventCardPlay.ts`.

For `{kind:'unsupported'}`, the row renders the plan's own reason as a plain line plus an "open in
console ▸" button that opens the console panel on whatever it was last showing — the same plain
panel-open `CommandChooser.tsx` already uses for its own `>1`-candidate case, never a pre-navigated
confirm screen.

### 16.5 M5/M6b — the technology and building/module handoffs

Selecting Technological Advance/Breakthrough, or Base Construction/Brilliant Engineering, in the
tray opens the Build overlay at its already-shipped Technology or Upgrades page (§13.19, §13.29) —
closing the "the overlay does not auto-open for this page" gap recorded in
[`10-known-limitations.md`](./10-known-limitations.md), but **without** the fix that gap's own row
anticipated (widening `overlayPageForFrame` to read `legal`, a change to a shared, contended
derivation this feature deliberately does not make).

**The plan's own proposed mechanism — opening the overlay from `liveGestures.ts` — cannot work, and
this is worth stating plainly because it is the kind of thing that looks obviously fine until the
import boundary is checked.** `liveGestures.ts` is `live/**`; opening the Build overlay means calling
`hud/build/buildStore`'s `openOverlay()`, and `live/**` may never import `hud/**` at all
(`importBoundary.test.ts` rule 2). So the button in `EventCardOptionsRow.tsx` (also `live/hud/**`)
instead bumps a plain `state/`-bridge counter, `uiStore.buildOverlayOpenRequest` — a monotonically
increasing pulse rather than a boolean, so a request can never be silently missed between renders —
and `hud/build/BuildOverlay.tsx`'s own effect (already mounted unconditionally) turns every change
into the exact `openOverlay()` call its manual "Build" button already makes.

**This is a genuinely new, user-initiated trigger, and it is strictly better than the auto-open the
original gap asked for**: it opens *because the player just selected the card*, so it can never fire
for a player who was not asking — the property the deferred auto-open mechanism could not have
guaranteed. `overlayPageForFrame` is untouched by the whole mechanism; *which* page the overlay lands
on is still entirely `legal`'s call (`BuildingModal.tsx`'s `cardFundedPage`/`cardFundedUpgradesPage`
derivations, gated on `page === null`), exactly as it already was for a player who opens the overlay
themselves. A reader checking this claim should grep the diff for `overlayPageForFrame` and find no
hits in any of this feature's files.

Opening the overlay is page-agnostic — `openTechnologyOverlay()` in `EventCardOptionsRow.tsx` is
called verbatim for both the `overlayTechnology` (M5) and `overlayUpgrades` (M6b) handoff targets;
there is no second `open*Overlay` function anywhere in the diff. M6b's own generalization of
`withResolutionPayment` off a bare `technologyId` onto a resolution *locator* (M6a, its own commit,
zero behaviour change — every pre-existing test for that function passed unmodified) is what let
`PurchaseBuildingOrModuleChoice` reuse the exact same nesting one command over; the full account,
including the `free`-variant pricing extension to `buildCost.ts`, is in
[`13-build-modal.md`](./13-build-modal.md) §13.29.

### 16.6 M7 — the granted-unit staging area, and the M3×M7 handoff fix

Selecting a unit-gift card (Scouting Party, Air Support, Invasion Preparation, Reinforcements,
Flagship) opens the staging area with a tile per printed branch the server is offering, dragged onto
a map area — R4d, and the largest single item in this feature.

#### 16.6.1 One drag, one drop, one submit

`GainUnitsChoice` carries **one** planet and **one** area; a branch's units all land there
atomically, and the engine already crosses every printed option with every friendly-or-empty area
before offering it — so each offered candidate is a complete answer. There is nothing to compose:
no local draft store, no "N of M placed" counter, no Confirm row, and deliberately no
`startingForcesStore`-shaped cart (`draft`/`placed`/`transportUiRoute` would all be dead weight
against a one-shot resolution). `src/hud/event/EventCardStaging.tsx` widens
`state/placementStore.ts`'s `PlacementDrag` union with a `'grantedUnit'` variant (no `cost` — a
grant is not paid for; no `placedItemId` — there is no cart entry, the tile is a `legal`-derived read)
and its release, `releaseGrantedUnitPlacement`, invokes the winning drop target's own `onDrop` rather
than submitting directly — exactly as `hud/setup/SetupStaging.tsx`'s `'setupUnit'` release already
does. **A rejected submit rolls nothing back**, because nothing was taken away: the tile is a read,
not client state, and on a rejection it simply keeps rendering, because `legal` still offers it.

The staging area is mounted unconditionally by `HudOverlay.tsx` and self-gates to `null` on a
presence check over `legal` — "is the server offering a `GainUnitsChoice` (or a
`GainTransportsChoice`) for the card the tray has selected, and for which printed branches" — never
a frame field, never a phase test. There is no `openStaging()` anywhere in this repo; "open" is a
consequence of selecting the right card, exactly as R4d describes. That same predicate is what two
other surfaces read to get out of its way — §16.6.4.

#### 16.6.2 Q2, closed — and closed better than the plan expected

The open question the plan flagged as blocking M7's tile design was whether a printed
`UnitGiftOption` could be labelled, and whether a real 3D model could be shown, client-side without
guessing a unit type from the wire's opaque `optionIndex`. **It is closed, and the answer is better
than either of the plan's own two corrections anticipated**: full detail, including both correction
blocks, is in
[`../../agents/tasks/iteration11/q2-answer.md`](../../agents/tasks/iteration11/q2-answer.md).

A granted-unit tile's label and its 3D model are read **independently**, from data the engine already
published, and neither is derived from the other:

- **The label** comes from `sc-console/core`'s own `resolutionModelsFor` (`gainUnits.options[].label`
  — the exact printed-name formatting the console itself would show).
- **The real wire unit ids** come from `CatalogIndex.eventCardDef(card).effects[].options[].units[]`
  — the same published catalog data the label was built from, one level up. Verified present in the
  engine's own exported golden fixture at schema 36.

`src/live/grantedUnits.ts` is the module that keeps the two apart on purpose: it reads the label
through `resolutionModelsFor` (never reimplementing that formatting) and the unit ids through the
catalog definition directly (never parsing the label string back into ids — a display string built
through `catalog.unitName()` is rename- and localisation-fragile, and reconstructing wire data from
it would be exactly the "guessed unit type" Q2 exists to forbid). `scene/map/tokens/unitModelFor.ts`'s
`grantedUnitModelIds` then filters those ids to ones this repo actually ships a model for — an
unrecognised id contributes nothing rather than a plausible-looking wrong unit, deliberately *not*
`unitModelUrl`'s usual race-representative fallback, because that fallback would state a unit type
the card never printed. Three honest degradation levels result: definition and ids resolve → a real
label and a real model; definition resolves but an id has no shipped model → the label still names
it, no model; no definition at all → `Option <n+1>`, no model, but the tile still exists, because
`legal` still offers it.

#### 16.6.3 The M3×M7 handoff fix — a real merge defect, and the process lesson worth keeping

M3 shipped its classifier before M7 existed, and — correctly, at the time — sent all five unit-gift
designs to `{kind:'unsupported', reason: REASON_NEEDS_EDITOR}` ("use the console for now"). M7 later
shipped `EventCardStaging.tsx`, which opens itself off the same `legal` fact the classifier reads —
a `GainUnitsChoice` offered for the selected card. **Each milestone was correct in isolation and
wrong together**: selecting one of the five cards after both had merged showed *both* surfaces at
once — the staging tiles open on the map, and the options row telling the player in the same breath
that the card "isn't playable from the board yet."

This is recorded here rather than only in a commit message because it is a real instance of the
`README` D1/D2 two-surfaces failure class this feature's own cross-cutting decisions warn about
repeatedly (§16.3, §12.4.7) — found not by a test (none failed) but by an agent building on top of
both milestones and reporting what selecting the card actually showed. **The fix adds a fourth
`handoffFor` row** — `GainUnits`/`GainUnitsOrTransports` → `{target: 'grantedUnitStaging', hint:
HINT_GRANTED_UNIT_STAGING}` — but `EventCardOptionsRow.tsx` deliberately renders this one target as a
plain hint line, never a button, and says so in its own header: the staging area already opens
itself the moment the card is selected, so a button that "opens" it would be a second affordance for
the one thing the tray selection already did — the exact defect this fix removes, not a stepping
stone toward eventually giving it a button. The taxonomy itself (18 designs bucket A, 6 bucket B, 14
bucket C) is unchanged by the fix; only the UI plan for these five designs changed, from a console
redirect to a correct, silent hand-off.

#### 16.6.4 While the staging panel is up, it is the only surface

The panel stages two kinds of gift: a **unit** tile per offered `GainUnitsChoice` branch, and — for
a `GainTransportsChoice` — one **transport** tile, dragged onto a route instead of an area. Both can
be present at once (Invasion Preparation's "pick either"), and Emergency Rerouting reaches the
transport tile only after its branch step has been answered with "gain a new one".

Three surfaces have to agree about whether that panel is on screen:

| surface | what it does when the panel is up |
|---|---|
| `hud/event/EventCardStaging.tsx` | renders — this is the panel |
| `hud/event/EventCardTray.tsx` | hides the card row, so the panel is not drawn over it |
| `live/hud/CommandsArea.tsx` | renders **no** event-card options row |

All three read the one predicate, `useEventCardStagingOpen()` (`src/live/liveReact.ts` — the union of
`useGrantedUnitOffers().length > 0` and `useEventCardTransportGainInfo() !== null`), so they cannot
disagree. The rule the bar's silence expresses is the governing one this whole feature derives from:
once the panel is up the **input surface is the panel**, and whatever the bar was showing for the
same card is either a hint the panel already gives or a set of branch buttons already answered — a
second surface competing with the one being used (README D1/D2, §16.3). Two surfaces reading only
the unit half of that predicate is how the button area came to sit under an open transport staging
area (issue #53).

Suppressing the bar also removes the `target`/`branch` plans' Cancel row, which is why the panel's
own `×` performs the identical `clearSelection` — one way back, on the surface the player is
actually looking at. That single store write un-hides the tray and clears any composition through
`EventCardTray`'s existing effects, so there is no second lifetime to keep in step. It is the one
exit: `eventCardTrayToggleVisible` is false while a card is selected, and the `←` Back button that
once sat beside the `×` doing the same thing is gone.

### 16.7 M8 — the two designated cuts

Both items the plan named as optional trailing work were cut, deliberately, and both existing
`10-known-limitations.md` rows are re-dated rather than deleted or left implying coverage:

- **`addOneToHand`** — the engine offers Technological Advance/Breakthrough twice, with and without
  moving a gained copy into the Combat hand; a drag out of the Staging area expresses no such intent
  on its own, and giving the flag a home on the map means deciding it *before* the drag and carrying
  it on `PlacementDrag` beside `funding` — a real edit to a shared drag shape for two designs. A
  player who wants the copy in hand still uses the console's `ResolutionEditor`.
- **The multi-area `DepleteAreas` board composer** — Refinery Sabotage/Materials Shortage's candidate
  list from `legal` is a deliberately non-exhaustive sample of the answer space (14 of the 79
  possible ≤2-subsets on a 12-area board for Refinery Sabotage), so presenting those candidates as
  "your options" would be a lie by omission; both designs classify `{kind:'unsupported'}` with a
  line naming the real reason, distinct from the ordinary "use the console for now" wording.

Cutting either is a scope decision, not a quality failure, per this repo's standing framing for a
designated cut.

### 16.8 Tests

`src/live/eventCardPlay.test.ts` carries the whole taxonomy table as cases, asserting every returned
`command` by `toBe` referential identity against its `legal` source. `EventCardTray.test.tsx` and
`EventCardOptionsRow.test.tsx` (the latter driven *through* `<CommandsArea>`, not the leaf alone, so
the wiring seams are actually exercised) cover R1–R7's acceptance boxes and the two negative Decline
assertions. `EventCardStaging.test.tsx`, `grantedUnits.test.ts`, and `unitModelFor.test.ts` cover the
staging tile's label/model resolution and the drag/drop round trip. `commandBridgeResolutionLocator.test.ts`
is M6a's own proof that the `withResolutionPayment` generalization changed no existing behaviour.

---

[← 15 · The combat viewport](./15-combat-viewport.md) · [Overview](../ui-design.md) · [17 · Platform input →](./17-platform-input.md)
