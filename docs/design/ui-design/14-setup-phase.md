*Part of [UI Design — As-Built](../ui-design.md).*


## 14. The Setup phase — playing it on the board, not in the console

Iteration 7 moved four of the ten `SetupStep`s from console-only editors onto the map/HUD: choosing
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

### 14.1 The ten `SetupStep`s, and the turn signal

`SetupStep` (mirrored from the engine in `ui-console/src/core/model/enums.ts`) has ten values:
`DETERMINE_FIRST_PLAYER`, `CHOOSE_FACTIONS`, `ASSEMBLE_EVENT_DECK`, `DRAW_PLANETS`,
`PLACE_PLANETS_ROUND_1`, `PLACE_PLANETS_ROUND_2`, `PLACE_Z_AXIS_ROUTES`, `PLACE_STARTING_FORCES`,
`SPLIT_DECKS`, `DRAW_STARTING_HANDS`. **Five of the ten are engine-folded** — `SetupDecider.java`'s
`resolveAutoSteps` (rulesEngine, "folds every zero-player-agency Setup step currently open") walks
`DETERMINE_FIRST_PLAYER`, `ASSEMBLE_EVENT_DECK`, `DRAW_PLANETS`, `SPLIT_DECKS`, and
`DRAW_STARTING_HANDS` automatically, with no player command and hence nothing for this repo to hook
up; they can all pass within a single re-seed, and the UI's only obligation toward them is to not
look broken while they flash past (no stuck overlay, no error toast, an empty staging box that
renders `null`). The other five all have exactly one live UI owner: `CHOOSE_FACTIONS` → the faction
picker (§14.2), `PLACE_PLANETS_ROUND_1`/`_ROUND_2` and `PLACE_Z_AXIS_ROUTES` → the Setup staging
area plus the scene placement layers (§14.4–§14.6), `PLACE_STARTING_FORCES` → the same staging area
plus the starting-forces store (§14.7).

`Frame.SetupFrame` — the wire type this repo receives — carries exactly three fields: `step`,
`pendingBaseDecision`, `pendingZAxisRoutePlacement`. It has **no current-player field.** The engine's
own doc comment on the Java record spells out why: several Setup steps are nobody's individual turn,
and the steps that are a turn cycle derive whose turn it is from `Flow.turnOrder`/`Flow.firstPlayer`
plus who has already acted — never a stored cursor on the frame.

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

### 14.2 The faction picker

`src/hud/setup/` — `FactionPicker.tsx`, `FactionCard.tsx`, `FactionCard.css`, `factionCopy.ts`,
`factionPickerModel.ts`. A full-width row of six tall portrait cards, one per `Faction`
(`FACTION_CARD_ORDER` in `factionPickerModel.ts`: race-grouped `MENGSK, RAYNOR, OVERMIND, KERRIGAN,
TASSADAR, ALDARIS`, never sorted by availability), mounted **unconditionally** by `HudOverlay` — the
same "observe, don't gate the mount" discipline `BuildOverlay` already uses. Each card is a pure
presentation component: portrait (top ~2/3, `object-fit: cover`, top-anchored), race + faction name,
then a body (blurb, starting units/workers/transports, ability line, taken-by marker).

**The mount gate: "at or before `CHOOSE_FACTIONS`," not "at `CHOOSE_FACTIONS`" (live-feedback
widening, two rounds).** `useFactionPickerActive()` (`src/live/liveReact.ts`) originally returned
`null` unless `top.step === 'CHOOSE_FACTIONS'` exactly — a defect an earlier closing pass caught and
widened to "`step === 'CHOOSE_FACTIONS'` **OR** a `ChooseFaction` is actually legal for me right now"
(decision D1). That first widening still left a residual the repo owner's own subsequent live pass
ruled insufficient: "the faction picker only appears to all players after the first player has already
chosen." Root cause: every new game actually starts at `DETERMINE_FIRST_PLAYER`, one of the five
zero-player-agency steps the engine folds automatically (§14.1) while resolving the first
`ChooseFaction`, and the engine folds it **player-by-player as each pick lands**, not all at once — so
a seat whose own pick the engine hasn't folded to yet had neither the step match nor a legal
`ChooseFaction` of its own, and saw nothing until its turn came. Fixed by adding a third, broader
condition: "at or before `CHOOSE_FACTIONS` in `SetupStep`'s own declaration order" —
`SETUP_STEP_ORDER.indexOf(top.step) <= CHOOSE_FACTIONS_ORDER` — rather than hand-listing
`DETERMINE_FIRST_PLAYER` by name, so a future zero-agency step inserted ahead of `CHOOSE_FACTIONS` is
covered by construction instead of needing a second, easy-to-forget edit. The D1 legal-offer branch
stays as its own independent check afterward (`liveReact.ts`'s own comment: kept independent so the
picker still activates on the very first frame even if a future engine reorder ever outran this
hand-copied table). This is explicitly a **display-only, deliberate approximation**, not the
fully-correct fix — the code's own comment names the real fix as an upstream wire field (e.g. a
`currentFactionChooser`) or the engine folding `DETERMINE_FIRST_PLAYER` eagerly instead of lazily; D1
itself is untouched, so a card stays clickable only when a matching `ChooseFaction` is actually
offered, never inferred from the step widening. Regression: `liveReact.test.tsx`'s "is TRUE at
`DETERMINE_FIRST_PLAYER` even with nothing on offer (display-only; D1 still gates clicks)" and its
sibling gate cases, plus `FactionPicker.test.tsx` (the component's first test file, added by the
earlier widening pass).

**`factionPickerModel.ts`** (`(catalog, view, choosable) → FactionCardModel[]`) is the whole
feature's logic, and its central job is keeping **three independent facts apart** rather than
conflating them into one "is this card usable" flag:

| Fact | `FactionCardModel` field | Source |
|---|---|---|
| Taken by whom | `takenBy: string \| undefined` | `view.players` — a seat gets an entry only once it has chosen a faction (decision D2 in the plan: `state.players` is genuinely incomplete during `CHOOSE_FACTIONS`, not a bug); the legal set is empty for every non-chooser and so can never answer "taken" |
| Choosable right now | `choosable: boolean` | the caller-supplied `Set<Faction>` built from per-faction `matchChooseFaction` non-emptiness (D1) |
| My turn at all | *(not a `FactionCardModel` field)* | computed once by the caller as `choosable.size > 0` — i.e. "any" card being choosable, independent of any one card's own flag |

`FactionCardModel.choosable` itself is `choosable.has(faction) && takenBy === undefined` — a card
can be legal-if-I-had-a-turn but still show taken, and the model keeps that distinction explicit
rather than collapsing it. `src/state/factions.test.ts` and `factionPickerModel.test.ts` pin the
invariant `takenBy !== undefined ⇒ choosable === false`.

**The confirm hop.** Clicking an available card does not submit immediately. `FactionPicker.tsx`'s
`chooseFaction` awaits `state/confirmStore.ts`'s `requestConfirm({ title: 'Play as <Leader>
(<Race>)?' })` and only calls `handleFactionCardClick` on `ok` — the existing request/render-split
confirm modal (`hud/common/ConfirmModal.tsx`), not the console's `pendingConfirm`/editor path
(`ChooseFaction` has no `editable` aspect to edit). `matchChooseFaction`
(`src/live/commandBridge.ts`) is a plain structural filter — `c['@type'] === 'ChooseFaction' &&
c.faction === gesture.faction` — never constructing a command; there is never more than one
candidate for a given faction, so `handleFactionCardClick` submits directly with no chooser.

**Colour.** The FALSE plan claim that "there is no faction accent colour" is corrected in
[`../agents/tasks/iteration7/README.md`](../../agents/tasks/iteration7/README.md)'s D3 and
[`01-setup-surface-inventory.md`](../../agents/tasks/iteration7/01-setup-surface-inventory.md)'s
Gap 5 — see those corrections for the full account. As shipped: `src/state/factions.ts` already
exported `FACTION_COLOR_BY_FACTION: Record<Faction, string>`, six entries sourced from
`PLAYER_COLORS` (`palette.ts`) via `FACTION_COLOR_BY_SLUG`, with `factions.test.ts` asserting by
set-equality that the six faction colors are exactly the six `PLAYER_COLORS` values — i.e. the six
hexes are named in exactly one place. No `FACTION_ACCENT` table was added; the picker reuses this
existing table. It is applied through a **new** CSS custom property, `--faction-card-accent`, set
inline per card (`FactionCard.tsx`, `style={{ '--faction-card-accent': model.accent }}`) —
deliberately **not** named `--faction-accent`, because that name is already a global `:root`
property with a different, established meaning: "the local player's own faction colour"
(`src/hud/useFactionTheme.ts`, which sets it from the viewer's own `heroArt`-derived faction and is
consumed by `TopBar.css`'s active-phase highlight and `PlayBoundary.css`'s frame border). Reusing
that name inside the picker would have shadowed a global meaning with a per-card one; the new,
differently-named property keeps the two apart.

**Copy.** `factionCopy.ts` is hand-authored UI copy — `FACTION_COPY: Record<Faction, FactionCopy>`
(`leaderName`, `blurb`, `ability`, `ruleId`) — explicitly **not** game data and never consulted by a
gesture, matcher, or legality check (decision D4). Each `ability` line cites the `rulesEngine` rule
it paraphrases (e.g. Terran → `MOB-BG-130`), and `factionCopy.test.ts` asserts every faction has an
entry and every rule id matches the `XXX-BG-NNN`/`XXX-BW-NNN` citation pattern. The three numeric
stat lines (starting units/workers/transports) are real catalog data, never typed out — read from
`Catalog.startingForces` (a new per-faction projection, doc 01 Gap 3), which mirrors
`sc-console/core`'s `CatalogIndex.startingUnits`/`startingWorkers`/`startingTransports`.

**Card sizing and text scaling (defect fix — clipped ability text, all six cards, not just
Overmind).** Cards originally sized text in fixed `px`/viewport units against a `max-width: 220px`
card. Live feedback reported clipped ability text on the Overmind card specifically, but reading
`FactionCard.css` shows the real cause was universal: every text size was independent of the card's
own `max-width`, so card and text saturated at different viewport widths with nothing keeping them in
proportion — Overmind's ability line was simply the first to overflow, not the only one that could.
Fixed by (1) raising `max-width` 220px → 360px, and (2) switching every text size in the card body to
a `cqw` (container-query width) `clamp()` against `container-type: inline-size` set on the card root
— the same idiom `hud/common/Card.css`'s `.hud-card__face` already established for its own name/stat
text — so text now scales with the *card's* own rendered width instead of the viewport's. **Soft race
grouping.** Card order stays fixed (`FACTION_CARD_ORDER`, above); a wider gap plus a faint vertical
hairline is added purely via `:nth-child(3)`/`:nth-child(5)` CSS position selectors, before the 3rd
and 5th card, matching the fixed race-paired order — never a reorder, never a third field threaded
through the model.

**The console-toggle occlusion fix.** The picker's `inset: 0` full-viewport overlay used to paint
over `.console-toggle` (`src/console/ConsolePanel.css`) at a `z-index` below it, making the console
unreachable while the picker was up — an audit-found defect distinct from, but reported alongside,
the sizing fix. Fixed by raising `.console-toggle` to `--z-hud-pop` (40), the same layer the picker
itself renders at, so the console stays reachable throughout `CHOOSE_FACTIONS` rather than being
blocked until the step ends.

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
| `PLACE_STARTING_FORCES` | the faction's starting-unit roster + one transport |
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
