*Part of [UI Design — As-Built](../ui-design.md).*


## 14. The Setup phase — playing it on the board, not in the console

Iteration 7 moved four of the `SetupStep`s from console-only editors onto the map/HUD: choosing
a faction, placing drawn planets and a base, placing the two-ended z-axis route, and composing
starting forces. It landed as six merged streams — `feat/it7-stream0` (projection/asset gaps + the
shared drop-search extraction), `feat/it7-streamA` (the faction picker), `feat/it7-a2-factioncopy`
(the picker's copy table, folded into A), `feat/it7-streamB` (the staging area + planet/base
placement), `feat/it7-streamB-drop` (the planet ghost + drop wiring), `feat/it7-streamC` (starting
forces), and `feat/it7-zaxis` (the z-axis route) — following the plan at
[`../agents/tasks/iteration7/`](../../agents/tasks/iteration7/README.md). As with every section in
this document, what follows is read from `src/`, not copied from the plan; where the two disagree,
the plan docs have been corrected in place (see the `CORRECTION`-style notes cited throughout
[`../agents/tasks/iteration7/`](../../agents/tasks/iteration7/) itself) and this section states only
what shipped.

The console remains a complete, unchanged alternative route through every Setup command — nothing
here retires `src/console/StartingForcesEditor.tsx` or any other editor.

**A late rework, folded in below rather than narrated separately.** After the streams above merged,
the repo owner played the build and reported seven live defects — the faction picker only appearing
after the first pick rather than to every seat on join, the staging area showing text/an `<img>`
instead of the real 3D assets it could share with the build flow, a floating DOM chip instead of a
carried real model while dragging, the half-placed z-axis marker being completely invisible, and
provisional starting-forces tokens reading as barely-there — plus one follow-up feature request
(wheel-rotate the dragged planet). Six of the seven are architectural or defect fixes folded directly
into the relevant subsection below, since they changed *what shipped*, not merely a tuned constant;
the seventh (the starting transport can't be dropped on a z-axis route's minor end) is a deliberate,
recorded deferral — see [`10-known-limitations.md`](./10-known-limitations.md). The acceptance record
for all seven is in
[`../../agents/tasks/iteration7/acceptance-report.md`](../../agents/tasks/iteration7/acceptance-report.md).

### 14.1 The eleven `SetupStep`s, and the turn signal

`SetupStep` has eleven values in the engine (`engine/state/SetupStep.java`), in this order:
`DETERMINE_FIRST_PLAYER`, `CHOOSE_FACTIONS`, `ASSEMBLE_EVENT_DECK`,
`CHOOSE_STAGE_I_LEADERSHIP_CARDS` (Brood War only, `SET-BW-075`), `DRAW_PLANETS`,
`PLACE_PLANETS_ROUND_1`, `PLACE_PLANETS_ROUND_2`, `PLACE_Z_AXIS_ROUTES`, `PLACE_STARTING_FORCES`,
`SPLIT_DECKS`, `DRAW_STARTING_HANDS`. This repo's own mirror of the union lives in
`src/engine/types.ts` (a superset of `sc-console/core`'s copy, which does not list the Brood War
step yet); its declaration order is the engine's real step order and `src/live/liveReact.ts` relies
on that. **Five of the eleven are engine-folded** — `SetupDecider.java`'s `resolveAutoSteps`
(rulesEngine, "folds every zero-player-agency Setup step currently open") walks
`DETERMINE_FIRST_PLAYER`, `ASSEMBLE_EVENT_DECK`, `DRAW_PLANETS`, `SPLIT_DECKS`, and
`DRAW_STARTING_HANDS` automatically, with no player command and hence nothing for this repo to hook
up; they can all pass within a single re-seed, and the UI's only obligation toward them is to not
look broken while they flash past (no stuck overlay, no error toast, an empty staging box that
renders `null`). In a base game the engine also skips `CHOOSE_STAGE_I_LEADERSHIP_CARDS` outright.
The other six all have exactly one live UI owner: `CHOOSE_FACTIONS` and
`CHOOSE_STAGE_I_LEADERSHIP_CARDS` → the Setup picker (§14.2), `PLACE_PLANETS_ROUND_1`/`_ROUND_2` and
`PLACE_Z_AXIS_ROUTES` → the Setup staging area plus the scene placement layers (§14.4–§14.6),
`PLACE_STARTING_FORCES` → the same staging area plus the starting-forces store (§14.7).

`Frame.SetupFrame` — the wire type this repo receives — carries five fields: `step`,
`pendingBaseDecision`, `pendingZAxisRoutePlacement`, `pendingLeadershipChoice` (the open
`SET-BW-075` roster, `null` outside that step — §14.2.4) and `pendingInstallationDecision`. It has
**no current-player field.** The engine's own doc comment on the Java record spells out why: several
Setup steps are nobody's individual turn, and the steps that are a turn cycle derive whose turn it is
from `Flow.turnOrder`/`Flow.firstPlayer` plus who has already acted — never a stored cursor on the
frame.

**Decision D1 (the client's turn signal).** Every Setup legal-command generator opens with a turn
check and returns an empty list when it isn't the querying player's turn
(`LegalCommandGenerator.java`'s `legalChooseFactions`/`legalPlacePlanets`/etc., each starting with
exactly that filter). So the client answers "is it my turn?" the same way the hookup guide already
requires it to answer "may I do this?": **a non-empty legal set of the relevant command type.**
Concretely, `src/live/liveReact.ts`'s `useChoosableFactions()` builds a `Set<Faction>` by calling
`matchChooseFaction` once per faction and keeping the ones with `candidates.length > 0`;
`FactionPicker.tsx` then derives "is it my turn at all" as `choosable.size > 0` — deliberately *not*
a dedicated field, because none exists to read. The same shape recurs in every other Setup gesture:
an empty candidate list is read as "not my turn," full stop, and the UI never tries to distinguish
that from a related but different empty-set case (e.g. §14.6's z-axis "route returned to the box").
This is why a `SetupFrame` field for "current placer" was deliberately **not** requested upstream —
the presence check is already correct and cannot drift out of sync with the engine's own rule.

### 14.2 The picker — factions, then Leadership cards

`src/hud/setup/` — `FactionPicker.tsx` (the container), `FactionSelect.tsx` + `FactionRoster.tsx`
+ `FactionDetail.tsx` (the faction surface), `LeadershipSelect.tsx` + `LeadershipCard.tsx` (the
leadership surface), `PickerHeader.tsx` (the header both share), `FactionPicker.css` +
`LeadershipCard.css`, and the pure modules every decision lives in: `factionPickerModel.ts`,
`factionPickerFlow.ts`, `leadershipDeckModel.ts`, `leadershipChoiceModel.ts`,
`leadershipCardSizes.ts`, `factionCopy.ts`. One full-screen, non-dismissible surface
(`position: fixed; inset: 0`, `z-index: 35` — under the pop layer at 40 where the console lives, the
live toasts at 60 and the menu at `--z-menu`, so the console stays reachable throughout) that
carries a game from "which faction am I?" through, under Brood War, "which Leadership card do I
take for this stage?", then disappears on its own when the choice it is serving closes.

Its name is historical: it is the faction picker **and** the Leadership picker, and the Leadership
half is not confined to Setup. The engine asks the same question three times — Stage I during Setup
(`SET-BW-075`) and Stage II/III during a Regrouping phase, rounds later, at that phase's own
`CHOOSE_LEADERSHIP_CARDS` step (`REGR-BW-107`, folded between `RETRIEVE_WORKERS` and
`GAIN_CONQUEST_POINTS` in the round where a new game stage is reached, and skipped in every other
round per `LEAD-BW-030`). One surface serves all three; **which stage is being chosen is the open
roster's own `stage` field**, never the frame kind and never the step.

Screenshots of the shipped surface, taken against a real two-seat Brood War game on a desktop
(1440×900, 1280×720) and a landscape phone (852×393, 740×360), are in
[`screenshots/setup-picker/`](./screenshots/setup-picker/).

#### 14.2.1 Mount gate and mode

`FactionPicker` is mounted **unconditionally** by `HudOverlay` (the `BuildOverlay` discipline: a
component that must observe a step transition cannot be mounted behind that step) and renders `null`
unless `useFactionPickerActive()` (`src/live/liveReact.ts`) is true: live mode **and** the top frame
is a `SetupFrame` at or before `CHOOSE_STAGE_I_LEADERSHIP_CARDS` in step order, **or** the top frame
carries an open Leadership roster, **or** the server is offering this seat a `ChooseFaction` or
`ChooseLeadershipCard` right now. The step-order check is what keeps the surface up from the very
first frame of a new game (`DETERMINE_FIRST_PLAYER`, before any seat's pick has been folded) across
the zero-agency steps in between, with no unmount/remount as they flash past. The roster branch is
what mounts the surface for the Stage II/III choices at all: the roster is on a `RegroupingFrame`
then, so there is no `SetupStep` to compare — and it is independent of the legal-offer branch so the
gate cannot go stale behind the hand-copied step table. Mock mode never mounts anything (no mock
fixture has a `SetupFrame`).

Which surface shows is `factionPickerFlow.ts`'s `pickerMode(step, hasOpenRoster)`: `'leadership'`
exactly when a roster is open or the step is `CHOOSE_STAGE_I_LEADERSHIP_CARDS`, `'faction'`
otherwise. **The roster is the load-bearing input**; the step check is belt and braces for a
`SetupFrame` whose roster a client has not seen yet, and it is no help at all during Regrouping,
where `step` is `null`. A base game never opens a roster, so it never sees the leadership surface.

#### 14.2.2 The faction surface

A header (eyebrow, title, a status pill — *Your pick* in the accent colour, or *Waiting* — and one
sentence of detail) over two panes:

- **The roster** (`FactionRoster.tsx`): six tiles in `FACTION_CARD_ORDER`'s fixed, race-grouped
  order (`MENGSK, RAYNOR | OVERMIND, KERRIGAN | TASSADAR, ALDARIS` — never sorted by availability, so
  a tile never moves under the pointer when another player takes one), grouped under three race
  headings. A tile is a `radio` button: portrait thumbnail, leader name, and a status line
  (*Available* in the faction colour, *Open*, *Taken · <player>*, *Your faction*). Pointing at a
  tile only changes the detail pane — it never submits. Arrow keys walk the six tiles.
- **The detail pane** (`FactionDetail.tsx`): the pointed-at faction at a readable size — the real
  portrait (`/assets/portraits/<leader>.jpg`, 3:4, top-anchored), race eyebrow with the taken-by
  chip, leader name underlined in the faction colour, `factionCopy.ts`'s blurb and faction-ability
  paraphrase (each citing the rule it paraphrases), then the ruleset-dependent block: in a **base
  game** the Faction Sheet's starting forces (`Catalog.startingForces`, `GAL-BG-140`/`150`) as
  count-chips; under **Brood War** the faction's three **Stage I Leadership cards — the real scanned
  faces** (§14.2.3) at a reference size, with the note that the starting forces are printed on the
  card chosen later. The primary button, *Play as <Leader>*, is the commit: `handleFactionCardClick`
  submits the legal `ChooseFaction` for that faction, verbatim. Pointing at a tile and pressing a
  button that names what it does are the two deliberate steps — there is no further confirm dialog.
  When the faction is taken the button reads *Taken by <player>*; when it is not this seat's turn,
  *Waiting for another player…* (decision D1: the frame has no current-chooser field, so no name is
  ever guessed); a faction that is untaken on my turn yet missing from the legal set (a legal cache
  mid-refresh) reads *Not available right now* rather than promising a submit that would find no
  candidate. The button is sticky to the pane's bottom edge, so it never scrolls out of reach when a
  faction's text and cards outgrow the pane.

Which faction the pane shows when nothing is pointed at is `defaultFocusedFaction`: the pointed-at
faction if still on the roster, else the first choosable one, else the first untaken one, else the
first. `factionPickerModel.ts` keeps the three facts a tile needs apart — *taken by whom*
(`view.players`, decision D2: a seat gets a `players` entry only once it has chosen), *choosable
right now* (the caller-supplied set from `useChoosableFactions()`), and *my turn at all*
(`choosable.size > 0`, computed once by the caller) — and enforces `takenBy !== undefined ⇒
choosable === false` by construction. Colour is `FACTION_COLOR_BY_FACTION` (`state/factions.ts`),
applied per tile through `--faction-tile-accent` and per pane through `--faction-detail-accent` —
never the global `--faction-accent`, which means the *local* player's faction.

A double-tap guard (`FactionSelect.tsx`) disables the button while a commit is in flight and
releases it on the next roster change or after `SUBMIT_GUARD_MS`, whichever comes first (a rejected
submit changes no state, so the timer is what re-arms it).

#### 14.2.3 Leadership cards are the real scans

A Leadership card is never drawn by this repo. `LeadershipCard.tsx` renders the shared `<Card>`
(`hud/common/Card.tsx`, hookup guide §1.5) over the card's own `Catalog.cards` entry, so a
Leadership card gets the app's one preview → enlarge path and on-demand image loading, exactly like
a combat or event card; under the face sits a one-line caption — the printed name and, on the
choice surface, the printed starting roster (`leadershipDeckModel.ts`'s `forcesLine`: *3× Marine ·
2× Firebat · 7 workers · 1 transport*) — so a row of small cards is scannable, while the card
itself is where the rules text is read.

**Reading a card, by surface and by pointer.** The read-only PREVIEW row keeps `<Card>`'s ordinary
hover enlarge (there is nothing else to click there). A SELECTABLE card on the choice surface turns
it off — the enlarged overlay portals over the preview and would swallow the very click meant to
select it, the `EventCardTray`/`CardHand` precedent that a clickable card never hover-enlarges — and
carries a *Read card* button in its caption instead, which `LeadershipSelect` turns into
`forceEnlarged` so exactly one card is open at a time and a click anywhere else closes it.

On a touchscreen the preview row's gesture is a **hold**, and what it opens is the app's prominent
display rather than a hover: a `SELECT_PRESS_MS` press writes the one global `uiStore.selectedCardId`
slot through `useCardSelection`, `<Card forceEnlarged>` keeps the portal open **past the release**,
and the shared `document`-level `pointerdown` listener closes it
([`05-card-display-model.md` §4](./05-card-display-model.md)) — the same three pieces the hand and
the in-play strips use, not a fourth mechanism. One thing differs from those three, deliberately:
this surface registers **no** container (`useCardSelection(null)`), so a tap on a preview card
dismisses too, which is what "close it by clicking anywhere" means. A mouse reaches none of it —
`useLongPressHover` is a no-op for `pointerType === 'mouse'` — so desktop hover-enlarge is
unchanged. `<Card>`'s own hover-substitute press still runs underneath (that is what
`enlargeOnHover` buys the mouse, and it cannot be gated per pointer type from outside the
component); it opens the identical portal on the identical card and is simply subsumed once the
finger lifts.

Both surfaces pass `enlargeAnchor="prompt"`: the enlarged card lands in a **fixed** rect derived
from the viewport alone (`cardEnlargeAnchor.ts`'s `promptEnlargedRect`), never around the preview it
grew from — three cards side by side under the default `'preview'` anchor enlarge into three
different places, which on a phone reads as the card moving about.

The faces come from the sibling `assets` repo: `main/<race>/<leader>/cards/lead/lead<stage>-<n>.jpg`
(seven per leader — three Stage I, two Stage II, two Stage III — plus `lead<stage>bg.jpg`, that
stage's card back). `src/live/projection/leadershipCardArtManifest.ts` is the single source of
truth for which scan is which printed card: **the file number is not the engine index** (Mengsk's
`lead1-1.jpg` is *The Sons Of Korhal*, engine index 2; Tassadar's `lead3-1.jpg` is *Ultimate
Sacrifice*, index 1), so every one of the 42 entries names its `sourceFile` and the `printedName`
it was verified against face by face. `scripts/prep-assets.mjs` copies them to
`public/assets/cards/leadership/<leader>/<stageDir>-<index>.jpg` (engine index, 0-based) and
`back-<stageDir>.jpg`; `leadershipCardArtManifest.test.ts` cross-checks the table against the
copied tree and, when `../assets` is checked out, the source tree. Art is resolved by the wire
`(faction, stage, index)` triple, never by printed name — one scan is worded differently from the
engine (`GLIMPSE THE FUTURE` vs. `Glimpse Of The Future`).

`projectCatalog.ts` registers every card in `Catalog.cards` under `uiLeadershipCardId(faction,
stage, index)` — a third, disjoint id namespace (`LEADERSHIP_CARD_ID_OFFSET`, 2 000 000, packing
the triple positionally) beside the raw combat/technology ids and the event range — and publishes
`Catalog.leadershipCards` (per faction, all stages, catalog order: `LeadershipCardInfo` with the
`cardId`, printed name and text, starting roster, traits and `extraChoice`, see §14.2.5) and
`Catalog.leadershipCardBacks` (per faction and stage). `leadershipDeckModel.ts` filters a faction's
cards to one stage and groups the printed roster by name (`groupStartingUnits`, shared with the
faction sheet's line); the deck is `undefined` for a catalog with no `leadershipCards` map at all
(a stub), the honest absence.

Sizes are `leadershipCardSizes.ts`'s pure functions of the viewport (`bottomCardSizes.ts`'s idiom —
a `<Card>` takes a px number and cannot read a media query): the choice cards are as tall as the
room between header and Commit button allows (60% of the viewport height on a desktop, 52% on a
phone-sized one), capped so three fit in one row on a desktop and clamped to [120, 440]px; the
preview cards are 13% of the viewport width in [110, 230]px. On a phone a row that does not fit
scrolls, snapping per card.

#### 14.2.4 The leadership surface

Two frames carry the roster, because the game asks the same question at two different moments. Once
every faction is picked the engine folds `ASSEMBLE_EVENT_DECK`, opens
`CHOOSE_STAGE_I_LEADERSHIP_CARDS` and puts a `PendingLeadershipChoice` on the **`SetupFrame`**;
every later stage opens the same record on the **`RegroupingFrame`** at its `CHOOSE_LEADERSHIP_CARDS`
step. The record is identical either way — `(stage, committed, awaiting, deferred, resolutions)`,
api-reference §8.2 — and `stage` on it is what says which choice is open.

`src/live/setupLeadership.ts` is the one place that field is read: `pendingLeadershipChoice(view)`
narrows it off whichever of the two frames is on top (`sc-console/core` types both as
`pendingLeadershipChoice: PendingLeadershipChoice | null`, the server encoding the engine record
generically), and `leadershipChoiceInfo(view)` turns it into the
`hud/**`-safe `LeadershipChoiceInfo`: the stage, `viewer` (`view.player`), a seating-order `roster`
of `{player, committed}`, `awaitingMe`, and `myCommittedCard`. **Who has committed is derived from
`awaiting`/`deferred`, never from `committed`**: `PlayerView.withoutHiddenLeadershipChoices`
(rulesEngine, `LEAD-BW-020`, Decision D3) blanks every `committed`/`resolutions` entry but the
viewer's own before the view leaves the server, so `committed` holds at most my own card. The same
module reads `isBroodWarRuleset` (`GameState.ruleset.broodWar` — the engine's own switch, never
inferred from the catalog, which carries the card library under both rulesets) and `localFaction`
(my own `players` entry). Four hooks in `liveReact.ts` expose these to `hud/**`:
`useLeadershipChoice()`, `useChoosableLeadershipCards()` (the legal `ChooseLeadershipCard`s, keyed
by `leadershipCardKey` — `engine/types.ts`'s one string spelling of the triple, shared by both
sides of the boundary), `useBroodWarRuleset()`, `useLocalFaction()`.

`LeadershipSelect.tsx` shows my own faction's cards **for the stage the roster names** at the choice
size — three at Stage I, two at Stage II and two at Stage III (during this step a player may look at
his own deck only, `LEAD-BW-090` — browsing the others happens on the faction surface before it) —
a seat roster, and the Commit button. `roster.stage` is read for the deck
(`leadershipDeck(catalog, faction, stage)`), the card backs, the title
(`factionPickerFlow.ts`'s `leadershipSelectTitle`, which is also the dialog's `aria-label`, so the
two can never name different stages), the card-group `aria-label`, and the eyebrow — which says
*Setup* at Stage I and *Regrouping* at Stage II/III, because that is where the player actually is.
Nothing here is a constant. The seat roster is one chip per seat in seating order with that seat's
committed card as a miniature: **face-down** — the seat's own faction's card back for that stage
(`Catalog.leadershipCardBacks`) — for everyone but me, since the server redacts their choice until
the reveal; **face-up** for my own; an empty slot while a seat is still choosing. Clicking a card selects it (a ring in the faction colour; its caption's *Read card* button is how
it is enlarged to read — §14.2.3); *Commit "<name>"* submits the legal `ChooseLeadershipCard` for it, verbatim
(`handleLeadershipCardCommit` → `matchChooseLeadershipCard`, `src/live/commandBridge.ts`, a
structural filter on the composite `LeadershipCardId`). After my commit the surface stays up with my
card ringed and marked *Committed*, the rest of the stage's cards receding, the header counting the
seats still choosing; when the last seat commits the engine reveals and resolves every card
(`LeadershipCardsRevealed`) and advances — to `DRAW_PLANETS` at Stage I, to `GAIN_CONQUEST_POINTS`
at Stage II/III — and the picker is gone.

Once planets are on the board (Stage II/III), the bar also has a *Map* button. It hides the picker without
unmounting it, so a picked card stays picked, and puts a *Cards* button into the phase strip
(`actionSlotStore`) as the way back. The next choice starts at its cards. Desperate Alliance's Event card
choice (`ScenarioEventCardSelect.tsx`) works the same.

#### 14.2.5 What is choosable, and the two cards that need more than a click

`leadershipChoiceModel.ts`'s `leadershipChoiceCards(deck, choosableKeys, roster)` gives every card
one of five states, keeping *offered* (the legal set), *why not offered* (the card's own
`extraChoice`) and *committed* (my own, redaction-safe) apart: `choosable` — the roster awaits me
and the server lists a `ChooseLeadershipCard` for the card; `committed` — my own committed card;
`consoleOnly` — awaiting me but never offered bare because the card's commit needs a mandatory
`LeadershipCardResolution`; `unavailable` — awaiting me, not offered, no resolution to blame (a
mechanic the engine has not authored yet, or a legal cache still catching up); `inert` — not mine
to act on (I have committed another card, the roster doesn't await me, or there is no roster — the
faction-detail preview). `extraChoice` is derived once, in `projectCatalog.ts`, from the card's
first effect kind (api-reference §9.2): `'mandatory'` for *Storage Facilities*
(`GrantsResourceTokensAtGameStartAndEachRegroupingPhase` — its game-start token grant is not
optional, so `LeadershipDecider.validResolution` refuses a bare commit and `LegalCommandGenerator`
never offers one), `'optional'` for *Emperor Arcturus I* (both printed powers are independently
optional, so a bare commit is legal and declines them), `'none'` for the other sixteen. It is
display-only: the legal set alone decides what is clickable; `extraChoice` only lets the picker say
*why* a card is missing from it.

What the player sees: *Storage Facilities* is dimmed with a **Console only** badge and the line
*Needs a resource-token choice the board cannot compose yet — commit this card from the console*;
*Emperor Arcturus I* is choosable, with the line *Committing here declines its optional powers
(choosing starting planets, passing the first-player token) — use the console to exercise them*. Both
are recorded as open limitations in [`10-known-limitations.md`](./10-known-limitations.md): the
board never assembles a `ChooseLeadershipCard` client-side (hookup guide §3.1), so a resolution
form is the missing piece, not a rule the client should learn.

#### 14.2.6 Phone

The phone branch (`hud/common/phoneViewport.ts`'s one media query, registered in
`phoneViewport.test.ts`) is a composition change, not a scaling: the roster column becomes a
horizontal chip strip above the detail pane (race headings collapse to dividers), the portrait
becomes a thumbnail beside the text, the card rows become snap scrollers, the Commit button spans
the width, and the seat miniatures shrink. Type is set in absolute sizes × `--ui-font-scale`
throughout — never as a fraction of a card's width — and whatever does not fit scrolls rather than
shrinking below legibility.

**Nested scrollers and `touch-action`.** The detail pane (`.faction-detail`) scrolls vertically and
the Stage I preview row (`.faction-detail__deck`) inside it scrolls horizontally, so the row is a
scroll container nested in a scroll container. Under `#app-root { touch-action: none }` the used
value at a scroll container is `(own touch-action ∩ inherited) | (axes this box itself scrolls)` —
the re-enable is a UNION with the intersection, not a replacement of it. A row declaring only
`pan-x` therefore intersects the pane's `pan-y` away and gets nothing back for it: the whole card
row, and the gaps beside the cards, become dead to a vertical swipe. The row declares `pan-x pan-y`
instead — `pan-y` being a **delegation**, not a claim about its own overflow: the axis survives the
intersection and the browser hands the pan to `.faction-detail`, the nearest ancestor that scrolls
it. `hud/common/dnd/touchAction.test.ts`'s Table 2 records the delegation explicitly
(`delegates: { axis, to }`, whose target must itself be a listed container that really scrolls that
axis); the DOM ancestry it cannot see — that the pane really encloses the row — is pinned in
`FactionPicker.test.tsx`.

#### 14.2.7 Tests

`factionPickerModel.test.ts` (the three facts and the taken ⇒ not-choosable invariant),
`factionPickerFlow.test.ts` (mode, default focus, status and button copy),
`leadershipDeckModel.test.ts` (stage filter, order, `cardId`, roster grouping, traits, `forcesLine`),
`leadershipChoiceModel.test.ts` (the five states and their hints), `leadershipCardSizes.test.ts`,
`factionCopy.test.ts`, and the DOM-level `FactionPicker.test.tsx` (mount safety, the mock gate, both
surfaces on real-shaped wire frames, real `<Card>` faces in both rows, the face-down opponent chip,
selection and the Commit button, and — driven with real `PointerEvent`s — the preview row's touch
contract: the hold that opens the prominent display and survives the release, the tap that closes
it, the fixed rect all three cards open into, the swipe that opens nothing, and the row's nesting
inside the detail pane). `hud/common/dnd/touchAction.test.ts` holds the CSS half of that last one. On the live side: `setupLeadership.test.ts` (the wire reader,
redaction-safe derivation, `viewer`), `liveReact.test.tsx` (the widened gate and the four hooks),
`commandBridge.test.ts` (`matchChooseLeadershipCard`), `liveGestures.test.ts`
(`handleLeadershipCardCommit`), `projectCatalog.test.ts` (`leadershipCards`, `extraChoice`, the id
namespace, `Catalog.cards` registration, the backs) and `leadershipCardArtManifest.test.ts`.

### 14.3 The shared `resolveSceneDropTarget` extraction and the new setup `DragKind`s

`src/live/buildDrop.ts`'s DOM→scene drop search (raycast the ground plane via
`getLiveCameraController()`, then find the nearest `dropTargets` entry whose `accepts(payload)` is
true within a snap radius) had exactly one caller pair before this iteration. The hookup guide's
§3.7 explicitly deferred generalizing it: "if you're adding a THIRD DOM→scene drop, re-examine
whether even this two-function split still holds." **Iteration 7 added four** new DOM→scene drops
(planet, base token, z-axis end, unit/transport) — Doc 03 §2 made the call explicitly rather than
copy-pasting `buildDrop.ts` again.

**The call made:** extract only the *search* half. `src/live/sceneDrop.ts` now exports
`resolveSceneDropTarget(payload: DragPayloadLike, clientX, clientY): SceneDropResolution | null`,
generalizing `findBuildDropTarget`'s exact original search over an arbitrary `{ kind, id }` payload.
`buildDrop.ts`'s two existing public callers (`handleBuildUnitDrop`, `resolveBuildPlacementTarget`)
now delegate to it with **no behavioural change** — `buildDrop.test.ts` passing **unmodified**
through the extraction commit is the proof the extraction is faithful (the commit added
`sceneDrop.ts` + `sceneDrop.test.ts` and touched only the two lines in `buildDrop.ts` that now call
out, leaving its test file untouched). The *commit* half — what happens once a target is found — was
deliberately **not** extracted, because it differs at every call site:

| Call site | Commit pattern |
|---|---|
| `buildDrop.ts` — `handleBuildUnitDrop` (pre-existing) | fire-and-forget: invokes the target's `onDrop` synchronously |
| `SetupStaging.tsx`'s `onUp` (unit/transport drag) | fire-and-forget `onDrop`, with a local-store unassign as the miss fallback |
| `liveGestures.ts` — `trackSetupPlacementPointer` (planet/base pointermove) | no commit at all — purely local `setHoveredIndex` for highlight tracking |
| `liveGestures.ts` — `releaseSetupPlacementDrag` (planet/base pointerup) | fire-and-forget `onDrop`, whose own implementation (`submitSetupPlanetGhost`) awaits the submit internally and keeps the ghost provisional until it resolves |
| `liveGestures.ts` — `trackSetupZAxisPointer` (z-axis pointermove) | no commit — local `setHoveredIndex`, mirroring the planet case |
| `liveGestures.ts` — `releaseSetupZAxisDrag` (z-axis pointerup) | fire-and-forget `onDrop`, closed over the chosen endpoint |

Six call sites confirm the original judgement: the shared part is the *search*, never the *commit*.
`docs/ui-element-hookup-guide.md` §3.7 records this decision in its own words — see §14.8 below.

Five new `DragKind`s were added to the union in `src/state/uiStore.ts` (mirrored in
`src/scene/dnd/types.ts`): `'setupPlanet'`, `'setupBase'`, `'setupZAxis'`, `'setupUnit'`,
`'setupTransport'`.

### 14.4 The Setup staging area — one component, a step-driven contents table

Parts 2 and 3 of the ask ("a strip at the top holding things I have not placed yet") all describe
the same shape. It is built as **one component**, `src/hud/setup/SetupStaging.tsx`, whose contents
are a **pure function of the current step** rather than four components independently deciding when
to mount — decision D5. `src/hud/setup/setupStagingModel.ts`'s `setupStagingItems(...)` returns a
discriminated `StagingItem[]`, built off exactly this table:

| `SetupFrame.step` | Staging holds |
|---|---|
| `PLACE_PLANETS_ROUND_1` / `_ROUND_2` | unplaced drawn planets, plus a base token while a base decision is pending |
| `PLACE_Z_AXIS_ROUTES` | one z-axis route item (both ends, as one item) |
| `PLACE_STARTING_FORCES` | the player's starting-unit roster (§14.7 — his Faction Sheet's, or under Brood War his Stage I Leadership card's) + one transport |
| anything else | nothing — `setupStagingItems` returns `[]` and the component renders `null` |

The ask's "the z-axis only shows up in the staging area *after* planet placement" falls straight out
of this table as a row, not a conditional buried in JSX. The five `StagingItem` kinds are:

```ts
export type StagingItem =
  | { kind: 'planet'; engineId: string; uiId: string; label: string; art: string | undefined }
  | { kind: 'base' }
  | { kind: 'zaxis' }
  | { kind: 'unit'; rosterIndex: number; unitDefId: string; label: string }
  | { kind: 'transport' }
```

`SetupStaging.tsx` is mounted unconditionally (same discipline as the faction picker), built on
`hud/common/Modal.tsx` with the build staging modal's non-dismissing settings
(`dismissOnClickAway={false}`, `dismissOnEscape={false}`) so it can never be dismissed into a state
where the player has no way to place anything, and placed via `top: var(--hud-safe-top)` (§14.8).
An item that has been placed server-side (or whose command is in flight) drops out of the list on
the next re-seed, not through local state — with one deliberate exception: the starting-forces
roster/transport rows are client-local until Confirm (§14.7), because the whole point of that
gesture is composing an assignment before anything is sent.

Planet art in the staging tile is read from `Catalog.planetsMeta[uiId].faceArt` — the same runtime
path `Planet.tsx` uses to texture a placed planet on the map — not from
`PLANET_MANIFEST_BY_ID[uiId].sourceFile`, which is a build-time-only filename meaningful solely to
`scripts/prep-assets.mjs`'s copy step and never renderable at runtime. See the correction to doc 03
§3 in [`../agents/tasks/iteration7/03-planet-and-base-placement.md`](../../agents/tasks/iteration7/03-planet-and-base-placement.md)
for the full account of why the plan's citation was wrong.

#### 14.4.1 The tiles: from text/`<img>` placeholders to the shared `StagingTile` (defect fix)

What first shipped rendered a flat `<img>` for a planet tile and a plain `<span>` of text for the
other four kinds. Live feedback: *"z-axis, bases and units do not show the actual (3d) assets in the
staging area"* — and more pointedly, *"it looks like the agents completely recreated a staging area
instead of reusing it."* The fix is a real extraction, not a local patch: `src/hud/common/staging/`
(`StagingTile.tsx`, `StagingTile.css`, `PieceLights.tsx`, `stagingTileCamera.ts`), consumed by
**both** the build flow's Inventory tiles (`hud/build/ModelTile.tsx`, migrated onto it as a pure
refactor with no visual diff) and `SetupStaging.tsx`.

**The idiom chosen, and the one not chosen.** The repo already had two ways to stage a real 3D piece
in the DOM HUD: `hud/build/StagingCanvas.tsx`'s **one shared `<Canvas>`** with every piece positioned
inside it (right for the build parking area specifically, because that surface is a *free-drop*
target where pieces need arbitrary positions in one scene), and `hud/build/ModelTile.tsx`'s **one
mini `<Canvas>` per DOM tile** (right for a *list* of independent, individually-labelled,
individually-draggable tiles). Setup's staging area is a step-driven list (the D5 table above), the
second shape, not the first — so `StagingTile` extracts the per-tile idiom, not the shared-canvas one.
The header of `StagingTile.tsx` states the cost plainly rather than assuming it away: each tile is a
real WebGL context, but the counts are small and bounded by the surfaces' own data (at most the
viewer's planets-in-hand plus one base, one z-axis tile, or the roster plus one transport) — a future
surface needing dozens at once should reach for `StagingCanvas`'s idiom, not a third rendering path.

**Supporting extractions.** `PieceLights` is `hud/build/buildModels.tsx`'s old `BuildLights`, moved
verbatim (same three lights, same intensities/positions) since both staging surfaces need the same
ambient-plus-key rig for a solid, untextured piece to read its silhouette. `src/scene/map/tokens/
PlanetModel.tsx` is `Planet.tsx`'s planet-rendering half, extracted so the staging tile and the placed
planet on the board are *provably* one component rather than two that could drift.

**Per-kind camera framing** lives in `src/hud/setup/setupTileFraming.ts`, built on
`stagingTileCamera.ts`'s two families: `MODEL_TILE_CAMERA` (the build tile's original ~23° framing,
verbatim, for an upright piece — a unit) and `flatPieceCamera` (a derived, steep ~65° look-down for a
ground-lying piece — a planet disc, or a base/transport/z-axis marker token — so a flat piece doesn't
foreshorten into a sliver at the upright angle). `flatPieceCamera`'s distance is *derived* from a
named ground width, never a tuned pixel guess: each width comes from the piece's own real scene
constant (`BASE_MARKER_SIZE`, `TRANSPORT_COIN_DIAMETER`, `Z_AXIS_MARKER_SIZE`, `STUB_REACH`) times a
margin, so a piece resized on the board is reframed here automatically instead of silently
overflowing its tile.

**The dispatch itself**, `src/hud/setup/setupStagingModels.tsx`'s `SetupPieceModel`, is a one
kind→mesh table mirroring `hud/build/buildModels.tsx`'s own `ModelView` dispatcher for the Setup
kinds — every branch delegates to a component the board (or the build staging area) already renders
that exact piece with, no new art or loader anywhere: `planet` → `PlanetModel` (the same `World*.obj`
variant + `Catalog.planetsMeta.faceArt` texture `Planet.tsx` wears), `base` → `ModelView
kind="base"`, `unit` → `ModelView kind="unit"` resolved through `unitModelFor` (the wire unit id →
model-registry id lookup), `transport` → `ModelView kind="transport"` (`RouteMarkerToken`, the same
coin the map's route snappoints render), `zaxis` → `ZAxisMarkers`, the same half-disc marker
`SetupPlacementLayer.tsx` already reuses for the half-placed end. `ModelView` is imported narrowly
from `hud/build/**` for its asset lookup only — nothing about the build *cart* (store, composition,
costs, legality) is reachable from Setup. The one tile that stays a `[PLACEHOLDER]` (name + area
count + connector directions, never a broken/guessed asset) is a planet whose art or printed
connectors can't be resolved at all — `PlanetPlaceholderTile` in `SetupStaging.tsx` — because there is
genuinely no `World*.obj` variant to name.

**Tile SIZE, re-tuned per kind (maintainer, live, both devices).** *"On both mobile and desktop, the
setup staging area and the planets & z-axis & base tiles inside of it are too small - make them
larger. For starting unit placement everything is fine."*

The shipped stylesheet sized **every** kind from one shared rule — an 84px tile around a 64px canvas
— and `--ui-scale` bottoms out at `UI_SCALE_MIN = 0.5`, which a portrait phone sits exactly on. So a
phone was drawing a 42px tile around a **32px** planet render, and even the desktop's 64px was thin
for the one tile whose art the player has to *identify* (which world is this?) before dragging it, as
opposed to a unit tile whose label already says what it is.

The fix is **per kind, not global**: `planet`, `base` and `zaxis` get their own geometry (160px tile,
132px canvas — ~1.9× on both devices, since the term is scaled rather than replaced), and
`unit`/`transport` keep the shared 84/64 byte-for-byte, which is the half of the report that asks for
no change at all. Growing the roster row would also have cost wrapping rows nobody asked for: §14.7's
row is the one that renders the most tiles at once.

**How large is safe was countable here rather than guessed.** `SetupDecider.drawPlanets` deals each
player exactly two planets, and `pendingBaseDecisionForMe` can add the base token, so the enlarged
kinds peak at **three** tiles on screen (the z-axis step shows exactly one). Three 160px tiles plus
gaps is ~500px against the panel's own `min(760px, 82vw)` cap, and ~256px against 322px on a 393px
phone at the 0.5 floor — so neither device wraps, which is why this could be a near-doubling instead
of a timid bump, and why the `maxWidth` cap was deliberately **not** raised alongside it. That
arithmetic is executable, not just recorded: `SetupStaging.fit.test.ts` parses the values back out of
the stylesheet and asserts the peak row fits at both scales, so a future re-tune that overflows fails
a test rather than quietly introducing a wrapped row.

The panel itself needed no change — `SETUP_STAGING_PLACEMENT`'s `width: 'fit-content'` (the earlier
over-wide fix, above) means the *area* grows with its tiles for free, which is the other half of the
report. And nothing about the framing moved: `setupTileFraming.ts` frames a fixed ground width in
world units, so a larger canvas renders the same composition bigger rather than re-cropping it.

#### 14.4.2 The drag: from a DOM chip to a carried real model (defect fix)

Dragging a tile used to float a DOM chip (`.setup-staging-drag-chip`) showing only `chip.label` — the
matching live report: *"dragging only shows labels, not the real assets."* This repo already had the
answer for a drag heading to the map: `hud/build/BuildDragContext.tsx`'s `'toMap'` branch renders **no
DOM ghost at all**, because `scene/map/BuildPlacementLayer.tsx` draws the real `<UnitModel>` at the
ground-projected pointer every frame instead. `src/scene/map/SetupCarriedPiece.tsx` is that layer for
the Setup gesture, generalized to all five kinds — the chip is deleted, not restyled, and it also
replaces `SetupPlacementLayer`'s old `CarriedPlanet` (a faint disc + connector ticks at opacity `0.2`,
a hand-drawn stand-in for a model this repo already ships). Same "position written every frame from a
module ref, never from React state" shape as every other carried piece in this repo (hookup guide
§1.8); hidden until the first ground sample lands, so nothing flashes at the world origin. Every kind
renders its real model: planet → `PlanetModel` (translucent, `CARRIED_PLANET_OPACITY = 0.55`, so the
placement ghosts under it stay readable), base → `BaseMarker`, unit → `UnitModel` via `unitModelFor`,
transport → `RouteMarkerToken`, z-axis → `ZAxisMarkers`. This component decides nothing — no
highlighting, no drop search, no submit — it is a pure rendering layer over two stores and one module
ref; see §14.5's wheel-rotation note below for how the carried planet's *orientation* is resolved.

#### 14.4.3 The "Waiting for other player..." veil

**Maintainer ask:** *"Make it so that the setup staging area appears greyed out with a bigger
cursive text over it 'Waiting for other player...' when it's not the current player's turn."*

**Typeface follow-up, superseding the "cursive" half on sight:** *"the cursive over the staging area
looks stupid, make it normal and modern looking."* The message now uses the app's own
`system-ui, sans-serif` stack — the one every other `hud/**` stylesheet already uses — at weight 600
with a hair of positive `letter-spacing`, and no italic. "Modern" is carried by weight and spacing
rather than by a decorative face, with the panel's own `__title` (700 + `0.04em`) as the house
precedent one notch up. The script face was also the only thing in this panel that could not look
the same on two machines, since it resolved to whichever of three named fonts the OS happened to
ship. **Only the face was reversed** — the *"bigger"* half stands, and the size is unchanged at 22px
against the tile labels' 11px and the title's 13px. `SetupStaging.waiting.test.tsx`'s font pin was
flipped rather than deleted, so a future edit reaching for a decorative face fails a test instead of
shipping.

Otherwise this is **decision D1 (§14.1) rendered**, and nothing more. The condition is
`src/live/setupTurn.ts`'s `setupAwaitingOtherPlayer(step, legal)`: a presence check for any command
type the current step is *about*, over the cached `liveStore.legal`. There is no turn-cursor read
anywhere in it, because there is no cursor to read — §14.1 already establishes that `SetupFrame`
carries no current-player field on purpose, and that re-deriving one from `Flow.turnOrder` +
who-has-acted would be re-implementing a `rulesEngine` rule in the browser.

`SETUP_STEP_ACTIONABLE_COMMANDS` is the hand-maintained step→types table, on `commandsArea.ts`'s
`COMMANDS_AREA_TIERS` precedent. The two planet steps list **three** types rather than one, and that
is the whole subtlety of the feature: `legalPlacePlanets` gates on `currentPlanetPlacer`, so a player
who has just placed a planet and now owes his base decision is no longer the current placer and has
no legal `PlacePlanet` — listing only `PlacePlanet` would grey the staging area out at the exact
moment he has to drag his base token out of it. `PlaceBase`/`DeclineBasePlacement` are in the row for
that reason, and both `setupTurn.test.ts` and `SetupStaging.waiting.test.tsx` pin it by name.

**Two unknown states fail OPEN** (no veil), and the polarity is deliberate — a missed veil costs a
moment of confusion, a false veil greys out a panel the player is supposed to be dragging from:

1. `legal === null` — never fetched, or invalidated by a seat change. Treating "no answer yet" as
   "waiting" would flash the veil for a frame on every step transition and every hotseat switch.
2. a step with no row in the table — the staging area is not mounted for those anyway.

**What it does NOT claim.** It says *"other player"*, never a name: this layer cannot know whose turn
it is. And it does not distinguish "not your turn" from the rarer empty-set-on-your-own-turn cases —
§14.6's `GAL-BG-120` bounce, or a starting-forces roster with no base planet yet. §14.1 already
forbids telling those apart, and the sentence is true in all of them: the player cannot act and play
proceeds to somebody else.

**The one case where that sentence is false, and what is said instead.** Under Brood War two Stage I
Leadership cards — the Overmind's *The Overmind* and the Protoss *Warp Gate* — place an installation
token **after** their holder's starting units land, so `decidePlaceStartingForces` emits an
`InstallationDecisionPending` alongside the placement. While that decision stands the engine offers
`PlaceStartingForces` to **nobody** (`SetupQuery.currentStartingForcesPlacer` returns empty) and
`PlaceInstallation` to exactly the seat that owes it. Five of six seats are honestly waiting; the
sixth is being told to sit still while the whole game waits on him.

> **Superseded (sc-boardgame/ui-browser#100).** `PlaceInstallation` now has a board surface: the
> owed token gets its own staging tile (`hud/installation/InstallationStaging.tsx` — drag it onto a
> lit area, or tap one), and `SetupStaging` renders nothing while the placement is owed, so the
> veil this section describes is never on screen for that seat. `SETUP_CONSOLE_ONLY_COMMANDS` is
> empty; the mechanism stays for the next Setup command without a surface. The original account
> follows.

`PlaceInstallation` is console-only for now — it needs a Setup area click, "exactly like PlaceBase",
which does not exist yet (`commandsArea.ts`'s own Brood War block). So the veil stays up and the
tiles stay inert, because the staging area genuinely cannot issue it; what changes is the **sentence
over them**. `setupTurn.ts`'s `SETUP_CONSOLE_ONLY_COMMANDS` maps step → command type → a label, and
`setupConsoleOnlyNotice` completes it into *"Your turn: place your Leadership card's installation
token — use the console panel (the board has no surface for it yet)."* This is the same move
`commandBridge.ts`'s `CONSOLE_ONLY_BATTLE_COMMANDS` already makes for the combat viewport's stall
banner: when the only thing on offer is a command this surface cannot drive, name it and point at
the console rather than render something that looks like nothing is happening. A row moves out of
that table when its command gets a real gesture, and the notice stops rendering with no other
change.

**Rendering** (`SetupStaging.tsx` + `SetupStaging.css`) is two rules, and the split is load-bearing:

- `.setup-staging--waiting .setup-staging__tiles` greys the row **in place** — `grayscale(1)`, not
  merely `opacity`, so the real 3D asset inside each tile's `<Canvas>` desaturates too (a dimmed but
  still-teal planet reads as "active, just faint") — and sets `pointer-events: none`. **That is the
  entire disabling mechanism**: the drag lifecycle (`onTilePointerDown` → `startDrag` →
  `beginPointerSession`) is one closure shared by all five tile kinds, and adding a `disabled` branch
  to it would put a second turn check on the gesture path where it could disagree with the veil on
  screen. It cannot strand an in-flight drag either — `beginPointerSession` captures the pointer on
  the tile and follows it on `window`, so a drag already running when the veil appears completes or
  cancels normally.
- `.setup-staging__waiting` is an absolutely-positioned **sibling** of the tile row, never a wrapper.
  A wrapper would make the panel's `fit-content` width (§14.4's own over-wide fix) depend on the
  length of the sentence, so the whole staging area would visibly resize on every turn hand-over.

The tiles stay **mounted** throughout: swapping them for the message would tear down and re-create
five WebGL contexts every time the turn passes, and would hide from the player what he is about to
place. The veil covers the panel's `STAGING` title too, on purpose — a bright title over a greyed-out
body reads as a rendering bug rather than as a state.

### 14.5 Planet + base placement — candidate-driven ghosts

**Steps:** `PLACE_PLANETS_ROUND_1`/`_ROUND_2`. **Commands:** `PlacePlanet`, `PlaceBase`,
`DeclineBasePlacement`.

The gesture: `pointerdown` on a staged planet starts an imperative DOM drag; the moment it starts,
every legal destination lights up on the board, computed once from
`matchPlacePlanet(legal, index, { uiPlanetId }).candidates` — a plain structural filter on
`c.planet === engineId`, no geometry (`src/live/commandBridge.ts`). The server has already enumerated
the full `existing planet × 4 existing sides × 4 new sides` cross product server-side and filtered
it through real legality — so **the number of surviving candidates already answers "where can this
go," and the client's whole job is turning each candidate into a place you can drop on.**

**The key architectural point: geometry decides *which* candidate a drop meant, never *whether it is
legal*.** `src/live/setupPlacementGhosts.ts`'s `deriveSetupPlacementGhosts` turns each `PlacePlanet`
candidate into a `PlacementGhost` by computing the position the planet would end up at using the
*same* function the real layout uses — `src/live/projection/galaxyLayout.ts`'s `placeNeighbour`, the
very function `deriveGalaxyLayout` calls to position a planet across a route. Because the ghost is
produced by that shared function on the candidate's own printed sides, it is not a guess: it is the
same computation, on the same inputs, that runs on the next re-seed. Submission is verbatim —
`candidates[ghost.commandIndex]`, never a command the client assembles from a planet id and two
sides — which is what keeps "no client-side rules" intact even though the UI is doing real geometry.

**Reading the attachment's sides.** `PlacePlanet.attachment.existingPlanetPrintedSide` has a known
rename hazard (an older engine spelling, `existingSide`) that `sc-console/core` normally guards with
an `attachmentPrintedSide(a)` helper. That helper is declared in `ui-console/src/core/commands/
labels.ts` but **is not re-exported through the `sc-console/core` package entry point**, so
`live/**` cannot import it. The mitigation actually shipped is `placePlanetAttachmentSides` in
`src/live/commandBridge.ts`: the single reader of both spellings (`a.existingPlanetPrintedSide ??
a.existingSide`), tested for both spellings plus the neither-present case in `commandBridge.test.ts`
and exercised end-to-end by `setupPlacementGhosts.test.ts`. If `attachmentPrintedSide` is ever
exported upstream, this function should become a thin call to it rather than staying a parallel
implementation — see the correction to doc 01 §2/doc 03 §4 in
[`../agents/tasks/iteration7/01-setup-surface-inventory.md`](../../agents/tasks/iteration7/01-setup-surface-inventory.md).

**Rotation — a shipped-and-caught defect, not shipped code.** The plan's doc 03 §4 literally
instructed feeding `placeNeighbour` the *compass* direction of the existing side —
`rotateDirection(printedDir, quarterTurns)` — before calling it. That is wrong:
`galaxyLayout.ts`'s `placeNeighbour(base, baseSide, neighbourSide)` rotates `baseSide` into the
compass frame **on its own first line** (`rotateDirection(baseSide, base.quarterTurns)`), so
following the plan's instruction applies `quarterTurns` twice. Both `Attachment` sides are already
printed (tile-local) and pass straight through unrotated in the shipped code
(`setupPlacementGhosts.ts`); `placeNeighbour` alone performs the one rotation. A negative-control
test (`setupPlacementGhosts.test.ts`) reproduces the plan's literal (wrong) formula and asserts it
disagrees with the real `deriveGalaxyLayout` result in **192 of 256 cases** — the 64 that happen to
agree are exactly the cases where the anchor planet sits at `quarterTurns === 0`, i.e. a
single-rotation test fixture would have passed while shipping the double-rotation bug. This is risk
R1 from the plan's own risk table, realised and caught — see the correction in
[`../agents/tasks/iteration7/03-planet-and-base-placement.md`](../../agents/tasks/iteration7/03-planet-and-base-placement.md)
§4 for the full account, marked prominently since a reader relying on the plan's literal text would
ship the bug.

**Ghost coordinates are grid, not world.** The plan's `PlacementGhost` sketch named a `world: {x,
z}` field "from `placeNeighbour` + `gridToWorld`". `gridToWorld` lives in `src/scene/constants.ts`,
which neither `live/**` nor `state/**` may import (`live/importBoundary.test.ts` enforces this at
scan time). So the shipped `PlacementGhost` (`src/state/setupPlacementStore.ts`) carries a **grid**
cell, `{ x: number; z: number }`, exactly the same coarse cell `PlanetState.pos` carries — not a
world position. `src/scene/map/SetupPlacementLayer.tsx` calls `gridToWorld(ghost.grid.x,
ghost.grid.z)` at render time, the identical pattern `Planet.tsx` already uses for a placed planet —
one conversion, in the one layer that owns world space. See the correction in doc 03 §4.

**The empty-map case.** Zero candidates carry an attachment ⇒ zero ghosts; a single board-wide drop
target (`setup-first-planet`) covers the board plane so a drop anywhere submits the sole
`attachment: null` candidate, and the engine — not the client — centres it.

**Provisional rendering.** While a submit is in flight, the chosen ghost renders as a solid
provisional planet and clears **when the submit resolves**, not when the re-seed is later observed
to contain the planet — `placementStore`'s existing "LIFECYCLE HONESTY" rule (decision D6). A
one-frame gap where neither ghost nor real planet is on the board is accepted, architecture-
consistent behaviour, consistent with the repo's no-optimistic-placement stance.

**Wheel-rotate the dragged planet (new feature, requested after a live playtest).** Several
candidates can legitimately share the *same* `{grid, quarterTurns}` (`setupPlacementGhosts.ts`'s own
header), but the far more common case is the mirror image this feature is for: several candidates
resolve to the same `grid` cell at *different* `quarterTurns`, because the server enumerated one
`PlacePlanet` per printed side the dragged tile could present at that attachment. "Rotate the planet"
therefore never computes a new angle — it walks to the next candidate that already shares the hovered
ghost's cell, a **selection among the server's offered candidates, never a client-side angle**.
`src/live/setupPlacementCycle.ts` is that walk, kept pure and store/DOM-free: `groupPlacementCandidates`
groups ghosts by grid-cell key, and `cycleCandidateIndex` steps `hoveredIndex` to the next/previous
member of its group (a no-op for a lone candidate, or when nothing is hovered). The wheel handler,
`handleSetupPlacementWheel` (`live/liveGestures.ts`), is wired into `scene/controls/usePanZoom.ts`'s
existing wheel listener ahead of the zoom call: it returns `true` (consuming the notch, skipping zoom)
for the *entire duration* of a `'setupPlanet'` drag, not just the moments a cycle actually happens, so
scrolling never zooms the map out from under a planet drag even when nothing is hovered yet. **The
suppression self-heals by construction**: the check is read fresh from `setupPlacementStore` on every
wheel event rather than cached in a ref/flag, so the moment the drag ends — by drop, cancel, or any
other exit, all of which funnel through the one place that clears `dragging` — the very next wheel
notch sees the drag gone and zooms again, with nothing to explicitly reset. The carried planet
(`SetupCarriedPiece.tsx`) renders at the wheel-selected candidate's own `rotationY` (falling back to
the printed, unrotated orientation when nothing is selected — never a guess).

A subtlety the feature's own tests and code comments call out by name: several candidates sharing a
grid cell also share that cell's registered drop target's `worldAnchor`, so the nearest-target search
`trackSetupPlacementPointer`/`releaseSetupPlacementDrag` both use always resolves to the *same* one of
those tied targets (a `<`, not `<=`, comparison — first-registered wins, independent of wheel
selection). Two things exist because of this tie: (1) `trackSetupPlacementPointer` only resets
`hoveredIndex` from a fresh pointer-move search when that search names a genuinely *different* grid
cell than the one already selected — otherwise a normal pointer-move jitter during a wheel cycle would
silently overwrite the wheel's own selection on the very next frame; (2) the ghost's registered
`onDrop` (`SetupPlacementLayer.tsx`) reads `setupPlacementStore`'s **current `hoveredIndex`** at drop
time and submits *that* candidate, falling back to its own literal ghost only when nothing is
selected — rather than trusting "I am the target that was hit," which would always resubmit the
same (first-registered) sibling regardless of which one the wheel had chosen.

**Rotate buttons beside the wheel (Iteration 13).** The wheel-cycle above has no touch spelling —
there is no "wheel notch" on a phone. On a maintainer ruling, iteration 13 added two small
left/right rotate buttons (`src/hud/setup/SetupRotateButtons.tsx`), fixed at the bottom left during
planet placement:

> *"For the rotation of planets, add 2 small left right rotate buttons at the bottom left during
> setup (one finger drags, one finger presses rotation button)."*

**They render on desktop too, beside the still-working wheel.** That is what keeps them inside
iteration 13's rule that a phone gets the same UI rather than a different one — a control both
platforms have is a feature, not a mobile branch. Gating them to touch would have been the
violation, and an earlier draft of the plan objected to exactly that gating rather than to the
button.

They are a **second caller of the existing walk, not a second implementation of it**:
`cycleSetupPlacement(direction)` is extracted in `liveGestures.ts` and is now the only caller of
`cycleCandidateIndex`; the wheel handler routes through it too. One walk, three callers, so the
three can never disagree.

Three details, each of which would break the feature on its own:

- **The two return values must not be folded together.** `handleSetupPlacementWheel` returns `true`
  for the *entire duration* of a drag (the zoom suppression described above);
  `cycleSetupPlacement` returns whether a cycle actually *happened*. Collapsing them would silently
  re-enable map zoom mid-drag — a regression of the shipped fix, with no test failing. The wheel
  handler therefore calls `cycleSetupPlacement` as a bare statement and discards its result.
- **The buttons act on `onPointerDown`, not `onClick`** — a multi-touch sequence may never
  synthesize a click — and they are `disabled` rather than unmounted when no drag is in flight, so
  nothing materialises under a finger mid-gesture. They are their own fixed-position element, never
  a child of `SetupStaging`, so they cannot end up inside a container that fades or goes
  `pointer-events: none` during a drag; this repo has shipped that defect twice.
- **"One finger drags, one finger presses" requires per-pointer isolation.** Before iteration 13 no
  drag system filtered by `pointerId`, so a second finger's `pointerup` — anywhere, including on a
  button — ended the planet drag. `SetupStaging.tsx` now threads the real `pointerId` through
  `beginPointerSession` (see [`02-architecture.md`](./02-architecture.md)); the buttons never
  capture the drag's pointer.

The half that made this small was already built: `trackSetupPlacementPointer`'s same-grid-cell guard,
written for wheel jitter, covers the button case identically — without it the still-held drag
finger's next `pointermove` would wipe the button's selection one frame later.

**The base.** `PlaceBase`/`DeclineBasePlacement` already worked end to end before this iteration
(the area-click gesture, `handleSetupAreaClick`); iteration 7's job was making them
**discoverable**, additively. `liveGestures.ts`'s `submitSetupBaseDrop`/`liveAcceptsSetupBaseDrop`
add a base-token drag onto an `AreaMarkers` target as a second, additive path — the pre-existing
click keeps working unchanged, and `DeclineBasePlacement` keeps its one surface, the Commands bar's
Tier-1 prompted entry (`commandsArea.ts`, `frame.pendingBaseDecision?.player === seat`).
**`DeclineBasePlacement` is deliberately not reachable from the drag** — a drag onto an area means
"put the base here" and nothing else; combining it with a Decline option in the same gesture would
be a second Decline surface in all but name, the exact defect the iteration-6 integration fix
(`commandsArea.ts`'s own `CORRECTION` header) undid once already. The result: the base *click* is
strictly one gesture shorter than the base *drag* and is the only one of the two that can offer
Decline — an intentional asymmetry, not an oversight (open item O6, resolved; see the correction in
[`06-milestones-testing-acceptance.md`](../../agents/tasks/iteration7/06-milestones-testing-acceptance.md)).

### 14.6 The z-axis two-stage gesture

**Step:** `PLACE_Z_AXIS_ROUTES`. **Command:** `PlaceZAxisRoute { player, majorEnd, minorEnd }`.

`PlaceZAxisRoute` is the one Setup command naming **two** endpoints on two different planets
(`GAL-BG-110`), distinguishing a **major** end (which will carry a transport, `MOB-BG-110`) from a
**minor** end — one drag cannot express that. The shipped gesture is **two placements, one
command**: dropping on a highlighted stub records the major end **locally** (nothing is sent yet) —
`src/live/liveGestures.ts`'s `resolveZAxisMajorDrop` calls only `setZAxisMajorEnd(endpoint)` — then
re-derives the highlight set to every legal minor endpoint paired with that major end
(`zAxisMinorEndpointsFor`). Only the **second** drop actually submits, resolving to exactly one
candidate via `matchPlaceZAxisRouteMinor` and firing one `submitDirect` call.

The half-placed major end lives in `src/state/setupPlacementStore.ts` as one extra discrete field,
`zAxisMajorEnd: ZAxisEndpoint | null` — purely **client-local**: nothing about it is derived from or
reported to `SetupFrame`, and it is explicitly documented as never treated as progress the server
knows about (the server's own knowledge of the route stays at exactly zero until the second drop
resolves). It is reset on a setup-step change, on Escape/re-clicking the staging tile
(`cancelSetupZAxisChoice`), and after a successful submit. `SetupPlacementLayer.tsx` renders it as a
`<ZAxisHalfPlacedMarker>` the moment a major end is chosen — the real marker art, at reduced opacity,
so "I have chosen this end" reads as the same object that will land there.

**Why that marker was completely invisible (defect fix, root-caused).** Live report: "placing the
first end of a z-axis route shows nothing until the second end is placed." `ZAxisMarkers.tsx`'s
material combines `transparent: true` with a binary `alphaTest` cutoff against a luma-keyed texture
(a fragment is either fully background or fully marker). three.js's fixed shader chain multiplies the
material's own `opacity` uniform into the fragment's alpha **before** the `alphaTest` comparison runs
— so `alphaTest` is really tested against `opacity × textureAlpha`, not the texture's raw alpha alone.
The half-placed preview passed `opacity={0.45}`, and the shared `alphaTest` had only ever been tuned
against a *real, placed* marker's opacity of `1` (threshold `0.5`) — so every fragment of the preview
sat below the cutoff and was discarded, rendering nothing at all rather than "dimly visible." Fixed in
`src/scene/map/tokens/zAxisMarkerGeometry.ts`, which now centralises both numbers so they can never
drift apart again: `ZAXIS_MARKER_ALPHA_TEST = 0.05` (comfortably below every opacity any caller uses,
comfortably above `0` so the keyed-out background still discards) and `ZAXIS_HALF_PLACED_OPACITY =
0.45` (the preview's own established "chosen, not yet confirmed" band, unchanged — the threshold moved
to accommodate it, not the other way around). `zAxisMarkerGeometry.test.ts` pins the invariant
directly: the alphaTest threshold must stay strictly below both the half-placed preview opacity and a
real marker's opacity of `1`, and strictly above `0`.

`src/live/setupZAxis.ts`'s `zAxisMajorEndpoints(legal, planetIdMap)` and
`zAxisMinorEndpointsFor(legal, major, planetIdMap)` produce the two highlight sets. Both take a
`planetIdMap: PlanetIdMapping` parameter that the plan's doc 04 §3 sketch omitted — needed because
`RouteEndpoint.planet` is an **engine** id on the wire while the function's own return type
(`ZAxisEndpoint.uiPlanetId`) is a **UI** id; `toUiEndpoint` inside the module performs that
conversion. See the correction in
[`../agents/tasks/iteration7/04-zaxis-placement.md`](../../agents/tasks/iteration7/04-zaxis-placement.md)
§3. Both functions read exactly one of `majorEnd`/`minorEnd` and never fall back to the other, by
design — the module's own header calls out `sc-boardgame/ui-browser#36`'s endpoint-asymmetry trap
(a UI route id naming only its major end) as the one-level-earlier version of the same mistake, and
`setupZAxis.test.ts`'s asymmetry regression pins that a planet appearing only as a minor end must
never surface as a major endpoint.

When `GAL-BG-120` applies ("not enough slots to legally place both ends ⇒ neither is placed, the
route returns to the box"), the candidate set is simply empty on the player's own turn —
indistinguishable from "not my turn" per decision D1. The staging area renders the z-axis item only
when at least one candidate exists; no "your route could not be placed" message is written, since
the client cannot tell that case apart from "waiting for another player" without a wire field that
doesn't exist.

### 14.7 Starting forces — compose locally, submit once

**Step:** `PLACE_STARTING_FORCES`. **Command:** `PlaceStartingForces { player, unitAreaIndexes:
number[], transportRoute: RouteId }`.

Every other Setup gesture submits on release. This one cannot: the command carries the area
assignment of *every* starting unit plus the transport's route, all at once — placing one unit is a
fraction of a command, not a whole one. So the shape is **compose locally, submit once**:

**What the roster IS, before anything is composed from it.** `unitAreaIndexes` is index-aligned to
the player's starting roster and sized by it, so "which roster" is load-bearing for the whole
gesture, not just for the tiles' labels. `GAL-BW-145`: base game — his **Faction Sheet**
(`GAL-BG-140`); Brood War — his **own chosen Stage I Leadership card** (`LEAD-BW-060`), a Brood War
Faction Sheet's `startingUnits` being structurally empty because the roster moved onto the card.
That resolution lives once, in `sc-console/core`'s `startingUnitRoster` (which `startingForcesRows`
is built on), mirroring the engine's own single resolver `SetupQuery.startingRosterFor` that both
its decider and its legal-command generator read; `src/live/liveReact.ts`'s
`useStartingForcesRoster()` is the `hud/**`-safe wrapper, and `setupStagingModel.ts` maps it
one-tile-per-`rosterIndex`, never sorted and never collapsed. A listing that disagrees with the
engine's roster does not merely mislabel: rows past the real roster's length match no legal
candidate, so `areaAcceptsRosterUnit` highlights nothing for them and they cannot be dropped
anywhere — reported live as *"it showed me 5 units but I was only able to place 3"* (an Overmind
player holding *Endless Hunger*, whose three units the base sheet's five were standing in for).

- `src/state/startingForcesStore.ts` holds `draft: PlaceStartingForces | null` — the command **under
  construction**, seeded from an offered legal candidate the first time the step opens and edited
  immutably via `sc-console/core`'s own `withAreaAssignment`. This is a deliberate "the thing on
  screen and the thing eventually submitted are the same object" shape, the same one
  `submitStrategyChoice`/console editors already use elsewhere in the repo — strictly better than a
  parallel `Map<rosterIndex, areaIndex>`, since the two representations can never drift apart.
  Alongside the draft: `placed: ReadonlySet<number>` (which roster indexes have actually been
  assigned — necessary because `unitAreaIndexes` has no "unassigned" value; it is always a full
  array of roster length, where `0` means "area 0," not "not yet placed") and
  `transportUiRoute: string | null`.
- Each unit dragged onto an area of the player's base planet calls `assign(rosterIndex, areaIndex)`
  (→ `withAreaAssignment` + `placed.add`); the transport dragged onto a connected route calls
  `setTransportRoute`. `areaAcceptsRosterUnit`/`routeAcceptsTransport` (`src/live/setupForces.ts`)
  gate the highlight during the drag: each is a pure `legal.some(...)` presence check over whether
  at least one legal `PlaceStartingForces` candidate agrees with the current partial assignment and
  places this unit/route as proposed — never a hand-written rule.
- **The per-area unit limit needs no client-side check anywhere.** Neither `areaAcceptsRosterUnit`
  nor `routeAcceptsTransport` contains a count comparison. Because the engine already enumerates the
  entire legal assignment space, an area that would overflow its limit (`GAL-BG-160`) simply has no
  surviving candidate once the rest of the partial assignment is accounted for — the drop is refused
  by the ordinary `accepts` path with no limit encoded anywhere client-side, the "free bonus" the
  plan's doc 05 §4 predicted.
- `matchStartingForces(legal, { draft })` (`src/live/commandBridge.ts`) resolves the composed draft
  to the one legal candidate whose `transportRoute` and full, **order-sensitive** `unitAreaIndexes`
  array match exactly — a presence check, not a rule evaluator.
- `submitStartingForces()` (`src/live/liveGestures.ts`) fires exactly once, from the Commands bar's
  `StartingForcesConfirmRow`, and submits `matchStartingForces`'s **one** resulting candidate
  verbatim — never the locally-built draft — keeping "only ever select, never construct" literally
  true even though the draft and the candidate are equal by construction.

**A deliberate deviation from the plan, not an error.** The plan's doc 05 §4 says Confirm is enabled
"iff `matchStartingForces` returns exactly one candidate." The shipped `useStartingForcesConfirm()`
(`src/live/liveReact.ts`) adds a guard the plan doesn't state: `placed.size === roster.length &&
transportUiRoute !== null`, checked **before** even calling `matchStartingForces`. This exists
because the seeded draft's own `transportRoute` is itself a real, legal value (it came from an
offered candidate) — without the extra guard, a player who has placed every unit but never touched
the transport tile could see Confirm enable on the strength of a route they never chose, silently
disagreeing with the staging area's own "transport still unplaced" tile. See the note recorded in
[`../agents/tasks/iteration7/05-starting-forces.md`](../../agents/tasks/iteration7/05-starting-forces.md).

**Provisional tokens (open item O5, resolved).** The plan left open whether provisional
starting-unit tokens would reuse `placementStore.pending` or need a parallel list.
`src/scene/map/StartingForcesLayer.tsx` takes neither: it holds **no token list at all**, reading
`startingForcesStore`'s own `draft`+`placed` directly on every render and resolving each placed
roster index's world position from the **already-registered** area drop target's own `worldAnchor`
(`useUiStore.dropTargets['<planet>#area<n>']`) — fully derived, nothing stored twice.

**Provisional token opacity (defect fix — "too transparent, barely visible").** The visual treatment
was originally a straight copy of `tokens/PendingUnitTokens.tsx`'s pulsing-emissive/reduced-opacity
look for a one-round-trip in-flight command ghost. A starting-forces token is a different kind of
provisional, though: it is a *committed local assignment* the player is actively composing, on the
board for as long as it takes to place their whole roster, so it needs to read as *present but not yet
confirmed*, not as barely-there. The real culprit wasn't the base opacity (already a constant `0.55`,
never itself pulsed) but the **emissive glow riding on top of it, which pulsed all the way down to
`0.15`** — for a real fraction of every cycle, a translucent base colour with no glow reads as washed
into the board underneath it. Fixed by (1) raising the base opacity to `PENDING_OPACITY = 0.65` — not
a new number, but `RouteMarkers.tsx`'s own `RouteSnapRing` resting-state opacity, the established
"real, not yet interacted with" baseline elsewhere on the same map — and (2) dropping the pulse
entirely for a fixed `PENDING_EMISSIVE_INTENSITY = 0.65` (the old pulse's own ceiling value, reused
rather than invented): a composing-in-progress assignment should hold steady, not flicker toward
invisible. Kept translucent (not opaque) so it stays visually distinct from a real, placed unit token.

`PlaceStartingForces` stays out of `COMMANDS_AREA_TIERS` (that table means "submit a legal candidate
verbatim as a plain button," which would let the bar offer an arbitrary server-enumerated
assignment) and stays in `EXCLUDED_COMMAND_TYPES`, whose reason string now names the gesture's own
row, `StartingForcesConfirmRow`, by name — the drift-alarm table keeps telling the truth about where
the command's one surface is.

### 14.8 The hookup guide's own record of the extraction

`docs/ui-element-hookup-guide.md` §3.7 already tracked the build overlay's DOM→scene drop as a case
study and explicitly asked whoever added a third such drop to revisit its two-function split. This
iteration is the one that did — see that section's own closing paragraph, appended as part of this
same documentation pass, for the extraction's rationale and its six-call-site count in the guide's
own words.

---

[← 13 · The build modal](./13-build-modal.md) · [Overview](../ui-design.md)
