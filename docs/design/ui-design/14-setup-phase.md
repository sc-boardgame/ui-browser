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
TASSADAR, ALDARIS`, never sorted by availability), mounted **unconditionally** by `HudOverlay` and
returning `null` unless `useFactionPickerActive()` says the top frame is a `SetupFrame` with
`step === 'CHOOSE_FACTIONS'` — the same "observe, don't gate the mount" discipline `BuildOverlay`
already uses. Each card is a pure presentation component: portrait (top ~2/3, `object-fit: cover`,
top-anchored), race + faction name, then a body (blurb, starting units/workers/transports, ability
line, taken-by marker).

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
(`cancelSetupZAxisChoice`), and after a successful submit.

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
