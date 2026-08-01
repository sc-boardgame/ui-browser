# 1. The Setup surface — measured inventory, and the gaps to close first

Ground truth for everything else in this directory. Every claim here is cited to a file and line in
`rulesEngine/` or `ui-console/` as they stand at the time of writing; **re-check the citations before
building**, since the engine is a live sibling checkout.

---

## 1. The ten Setup steps, and which ones a player actually drives

`SetupStep` (`ui-console/src/core/model/enums.ts:60`, mirroring the engine enum):

| # | Step | Player commands | UI work |
|---|---|---|---|
| 1 | `DETERMINE_FIRST_PLAYER` | none | none |
| 2 | `CHOOSE_FACTIONS` | `ChooseFaction` | **doc 02** |
| 3 | `ASSEMBLE_EVENT_DECK` | none | none |
| 4 | `DRAW_PLANETS` | none | none |
| 5 | `PLACE_PLANETS_ROUND_1` | `PlacePlanet`, `PlaceBase`, `DeclineBasePlacement` | **doc 03** |
| 6 | `PLACE_PLANETS_ROUND_2` | `PlacePlanet`, `PlaceBase` (mandatory now — `GAL-BG-080`) | **doc 03** |
| 7 | `PLACE_Z_AXIS_ROUTES` | `PlaceZAxisRoute` | **doc 04** |
| 8 | `PLACE_STARTING_FORCES` | `PlaceStartingForces` | **doc 05** |
| 9 | `SPLIT_DECKS` | none | none |
| 10 | `DRAW_STARTING_HANDS` | none | none |

Five of ten steps are engine-folded with no command (`SetupDecider.java:125` — "folds every
zero-player-agency Setup step currently open"). They can pass in a single re-seed, so the UI must
tolerate a step it has no screen for without flashing an error (doc 06 §5).

---

## 2. The six commands, exactly as they are on the wire

From `ui-console/src/core/model/commands.ts:103-122` (the mirror the drift alarm keeps honest):

```ts
ChooseFaction        { player, faction: Faction }
PlacePlanet          { player, planet: PlanetId, attachment: Attachment | null }
PlaceBase            { player, planet: PlanetId, areaIndex: number }
DeclineBasePlacement { player }
PlaceZAxisRoute      { player, majorEnd: RouteEndpoint, minorEnd: RouteEndpoint }
PlaceStartingForces  { player, unitAreaIndexes: number[], transportRoute: RouteId }
```

`Attachment` (`commands.ts:49`) is the one nested shape with a **known rename hazard** — the middle
component is `existingPlanetPrintedSide` on engines ≥ `b7d2bc8` and `existingSide` on older ones,
both declared optional, and **every reader must go through `sc-console/core`'s
`attachmentPrintedSide` helper** rather than reading either name. The wire drift alarm cannot see
this (it records top-level component names only). Doc 03 §4 repeats this warning at the call site
where it matters.

> **CORRECTION (post-implementation, iteration 7 as-built) — `attachmentPrintedSide` is not
> reachable from this repo.** It is declared in `ui-console/src/core/commands/labels.ts` but is
> never re-exported through the `sc-console/core` package's `./core` entry point
> (`ui-console/src/core/index.ts`), so `live/**` cannot import it — this repo's `package.json`
> exposes only that one entry point, no deep-path access. The mitigation this doc actually wants —
> one reader, both spellings, tested — is preserved anyway, as `placePlanetAttachmentSides` in
> `src/live/commandBridge.ts`: the single reader of `a.existingPlanetPrintedSide ?? a.existingSide`,
> covered by one test case per spelling plus the neither-present case. If `attachmentPrintedSide` is
> ever exported upstream, `placePlanetAttachmentSides` should become a thin call to it rather than
> staying a parallel implementation. See
> [`../../design/ui-design/14-setup-phase.md`](../../design/ui-design/14-setup-phase.md) §14.5.

`RouteEndpoint` is `{ planet: PlanetId, side: Side }` with `Side` in the **printed/local** frame of
the named tile, not the galaxy compass frame — the same convention `Attachment.newPlanetPrintedSide`
uses. `galaxyLayout.ts`'s `SIDE_TO_DIR` (line 23) is the existing `Side → Direction` map.

### `COMMAND_SPECS` metadata worth knowing

`ui-console/src/core/commands/catalogOfCommands.ts`: all six are `phase: 'setup'`.
`PlaceStartingForces` is the only one with an `editable` aspect (`['areaList']`) and the only one
with a `groupBy` that matters (`['transportRoute']`). `commandTypeNeedsConfirm` therefore returns
`true` for `PlaceStartingForces` and `false` for the other five — doc 05 §4 is where that becomes a
decision rather than a fact.

---

## 3. What `legalCommands()` offers, per command — the single most important section

Everything the UI highlights, greys out, or accepts a drop on comes from here. All five generators
open with a turn check that returns an empty list when it is not your turn (decision **D1**).

### `legalChooseFactions` — `LegalCommandGenerator.java:172`

Tries all six `Faction` values, keeps the ones `decide` accepts. `decideChooseFaction`
(`SetupDecider.java:96`) refuses on wrong phase, wrong step, **not your turn**, and
`FactionAlreadyClaimed`.

⇒ On your turn: one candidate per *still-available* faction. Not your turn: **zero candidates**.
⇒ The picker cannot derive "taken" from the legal set (it is empty for everyone but the chooser).
   It derives "taken" from `state.players` instead — decision **D2**, doc 02 §4.

### `legalPlacePlanets` — `LegalCommandGenerator.java:188`

For each planet in your hand:
- **empty map** ⇒ one candidate with `attachment: null`;
- **non-empty map** ⇒ the full cross product `existing planet × 4 existing sides × 4 new sides`,
  filtered through the real `decide`.

⇒ **The server enumerates every legal placement position and orientation for you.** This is the
single fact that makes doc 03's "highlight where it can go" buildable without a line of client-side
placement geometry: each surviving candidate *is* one highlightable connector.

Worst case volume: 2 hand planets × 11 placed × 4 × 4 = 352 candidates, and only in round 2 of a
six-player game. Fine.

### `legalPlaceBases` / `legalDeclineBasePlacements` — lines 226 / 246

One candidate per area of the planet named by `SetupFrame.pendingBaseDecision.planet`, plus the
zero-field `DeclineBasePlacement` when declining is legal (round 1 only; `GAL-BG-080` forces the
base in round 2). **Both are already wired**: `matchPlaceBase`/`matchDeclineBase`
(`commandBridge.ts:457,473`) → `handleSetupAreaClick` (`liveGestures.ts:943`) →
`AreaMarkers.tsx`'s area click, and `DeclineBasePlacement` is already a Tier-1 prompted entry in the
Commands bar (`commandsArea.ts:126`, prompted when `pendingBaseDecision.player === seat`).

⇒ Doc 03 §6 is mostly *acceptance and polish* for an already-shipped path, not new plumbing.

### `legalPlaceZAxisRoutes` — line 257

Cross product `placed planet × 4 sides × other placed planet × 4 sides`, filtered by `decide`
(`GAL-BG-110` kills same-planet pairs, `GAL-BG-120` kills the whole set when both ends can't be
placed). Worst case 12 × 4 × 11 × 4 = 2112 candidates before filtering, far fewer after — the real
board has ~2 free stubs per planet.

⇒ `GAL-BG-120`'s "not enough slots ⇒ neither end is placed" surfaces as an **empty legal set on your
own turn**, indistinguishable from "not your turn" without more context. Doc 04 §5 handles it.

### `legalPlaceStartingForces` — line 295

`connected routes × every area-index assignment for the roster` — `areaIndexCombinations(rosterSize,
areaCount)` is `areaCount ^ rosterSize` lists (line 320).

⇒ **This is the one combinatorial surface in the whole iteration.** A 5-unit roster on a 3-area
planet with 3 connected routes is `3^5 × 3 = 729` candidates; a 4-area planet would be `4^5 × 3 =
3072`. There is no cap anywhere in the fetch path (`session.legalCommands()` returns the full list,
`liveWiring.ts:73` stores it whole).

**Action item, Stream 0:** measure the real candidate count against a live 2-player game before
building doc 05, and record it in doc 06 §6's risk table. If it is large enough to hurt, the answer
is *not* to filter client-side — it is to compose the command locally and check membership (doc 05
§4), which is what doc 05 specifies anyway.

---

## 4. The gaps — what must be built before any feature doc starts

Six gaps. 1–3 are hard blockers; 4–6 are per-feature and can land with their own stream.

### Gap 1 — a viewer who has not chosen a faction may not be in `state.players`

Decision **D2**. `projectView.ts:564`'s `playersById.get(wire.player)` returns `undefined` for such a
viewer, and `projectLocalPlayer` runs unconditionally for every projection.

**Task:** read `projectLocalPlayer` end to end for `me === undefined`. Every `me.` dereference must
already be optional or must become so; the resulting `LocalPlayerState` must be an honest empty
(no hand, no resources, no buildables) rather than a throw. Add a `projectView.test.ts` case
projecting a wire view whose `state.players` is **empty** and whose `flow.turnOrder` has two seats —
the literal first frame of a real game. This is a correctness fix regardless of the rest of the
iteration.

### Gap 2 — drawn planets are invisible to the projection

`projectView.ts:307` filters `inPlayerHand == null` for layout, and line 341 `continue`s past every
in-hand planet. Correct for the map; fatal for a staging area that must show *my two drawn planets*.

**Task:** add to `LocalPlayerState` (`src/engine/types.ts`):

```ts
/** [Iteration 7] Planets this viewer has drawn and not yet placed (`Planet.inPlayerHand === me`),
 *  in engine order. Empty outside Setup. The map projection deliberately excludes these
 *  (projectView.ts:341) — the staging area is the only thing that renders them. */
planetsInHand: { engineId: string; uiId: string; areaCount: 2 | 3 | 4; directions: Direction[] }[]
```

Projected in the **same** `state.planets` loop that already skips them (no new traversal, per the
`resourceCardIdByUiId` precedent), resolving `uiId` via `engineToUiPlanetId` and the rest via
`PLANET_MANIFEST_BY_ID`. A planet whose ui id is unknown is **omitted with a diagnostic**, never
defaulted — same policy `deriveGalaxyLayout` already applies to an unknown route endpoint.

### Gap 3 — the catalog's per-faction starting data is not projected *for the HUD*

**This gap is narrower than it first looks. Read §3.5 below before sizing it.**

**Task:** project a per-faction starting block onto the ui `Catalog` (`src/engine/types.ts`,
`projectCatalog.ts`):

```ts
/** [Iteration 7] Per-faction Setup data, for ALL six factions — the faction picker renders every
 *  card before anyone has chosen, and `hud/**` may not import `sc-console/core` to read the
 *  CatalogIndex itself. `live/**` does NOT need this (see 01 §3.5): it reads
 *  CatalogIndex.startingUnits/startingWorkers/startingTransports directly. */
startingForces: Record<Faction, { units: string[]; workers: number; transports: number }>
```

Source is `sc-console/core`'s `CatalogIndex.startingUnits(faction)` /
`startingWorkers(faction)` / `startingTransports(faction)`
(`ui-console/src/core/catalogIndex.ts:167,170,175`) — all three already exist and all three are
really on the wire (§3.5). Unit ids are `UnitDefId` strings; the printed name comes from the same
`CatalogIndex.unitName(id)` the console's own roster read uses.

**Consumer: doc 02 only.** Doc 05 does not read this.

---

## 3.5 Where the starting transport (and the rest of the roster) actually comes from

This was researched specifically, because the plan's first draft hedged on it. **It is not a gap.**

**Engine.** `Catalog` (`rulesEngine/.../catalog/Catalog.java:86-88`) carries three per-faction maps
as record components:

| Component | Type | Value |
|---|---|---|
| `startingUnits` | `Map<Faction, PVector<UnitDefId>>` | the `GAL-BG-140` roster, in printed order |
| `startingWorkers` | `Map<Faction, Integer>` | `GAL-BG-150`'s worker grant — **8** for all six factions |
| `startingTransports` | `Map<Faction, Integer>` | `GAL-BG-140`'s "single starting transport" — **1** for all six |

`CatalogFixtures.startingTransports()` (line 379) is real transcribed data from
`docs/data/factions.ods`, and its own doc comment records the important nuance:

> "…even though every faction prints the same value: `Command.PlaceStartingForces`'s single bare
> `transportRoute` field already enforces 'exactly one' structurally, so **nothing reads this
> dynamically today**, but it is still real printed data worth capturing rather than an unrecorded
> assumption."

**Wire.** `CatalogExporter` reflects over every `Catalog` record component
(`CatalogExporter.java:57`), so all three ship automatically. Confirmed present in
`rulesEngine/src/test/java/engine/catalog/catalog.golden.json` (`"startingTransports"` at line
10141, six entries, all `1`; `startingWorkers` all `8`) and documented as row 19 of
`rulesEngine/docs/api-reference.md`'s catalog table. Shape is `IdValue<Faction, V>[]`.

**Console mirror.** `ui-console/src/core/model/catalog.ts:284-287` declares all four faction tables;
`CatalogIndex`'s constructor indexes them in one loop (`catalogIndex.ts:49`) and exposes
`startingUnits` / `startingWorkers` / `startingTransports` / `factionCardPool` accessors, each
returning the honest empty (`[]` / `undefined`) for a partial or stub catalog rather than throwing.

**How the console relays it to a player today** — and this is the part that changes doc 05:

```ts
// ui-console/src/core/commands/setEditors.ts:93
export function startingForcesRows(cmd, view, catalog): StartingForcesRow[]   // { unitDef, label, areaIndex }[]
export function withAreaAssignment(cmd, rowIndex, areaIndex): PlaceStartingForces
```

`startingForcesRows` resolves the **viewer's own faction** off `view.state.players`, reads
`catalog.startingUnits(faction)`, and returns one row per roster entry **in catalog order**, labelled
with `catalog.unitName(unitDef)` and carrying that row's currently-assigned area. `withAreaAssignment`
returns a copy of the command with one index reassigned. Both are `sc-console/core` exports, i.e.
importable from `live/**`.

Two shipped drivers already use exactly this pair: the TUI's `runAreaListEditor`
(`ui-console/src/tui/editors.ts:262`) and **this repo's own**
`src/console/StartingForcesEditor.tsx`.

⇒ **Doc 05's map gesture does not need a new roster read, a new label lookup, or a new composition
helper.** It needs the same two functions, driven by drags instead of number inputs. Doc 05 §2-§4
is written against that.

⇒ The transport specifically: **do not** drive the number of transport staging items off
`startingTransports`. The command has one `transportRoute` field; exactly one transport is a
structural fact, not a data-dependent count. Read `startingTransports` only where it is *displayed*
(doc 02's card), never where it is *counted*.

### Gap 4 — faction portraits are not in the asset allowlist (doc 02)

`assets/main/<race>/<factionSlug>/portrait.jpg` exists on disk for all six factions (verified:
`terran/{arcturusmengsk,jimraynor}`, `zerg/{queenofblades,theovermind}`,
`protoss/{aldaris,tassadar}`). `scripts/prep-assets.mjs` does **not** copy them — its faction-keyed
list is the six `hero-processed.png` logos only (line 351-356).

**Task:** add a `PORTRAIT_FILES` block to `prep-assets.mjs` copying to `portraits/<slug>.jpg`,
mirroring the existing `HERO_FILES` shape and its leader-slug naming, and re-run
`npm run prep-assets`. The faction→slug map already exists in `projectView.ts:104`'s
`HERO_ART_BY_FACTION`; extract the **slug** (not the URL) into one shared table so portrait and hero
art can never disagree about a faction's directory name.

### Gap 5 — there is no faction accent colour (doc 02)

Decision **D3**. `state/palette.ts` has seat colours and one colour per *race*. Add
`FACTION_ACCENT: Record<Faction, string>`.

> **CORRECTION (post-implementation, iteration 7 as-built) — this gap did not exist.**
> `src/state/factions.ts` already exported `FACTION_COLOR_BY_FACTION` (six entries, wire-`Faction`-
> keyed, sourced from `PLAYER_COLORS`, with `factions.test.ts` asserting the six hexes are named in
> exactly one place). The picker reuses that table; no `FACTION_ACCENT` was added to `palette.ts`.
> The new thing is a card-scoped CSS custom property, `--faction-card-accent`, deliberately not
> named `--faction-accent` (already a global `:root` property meaning "the local player's own
> faction colour," `src/hud/useFactionTheme.ts`). See the matching correction on the README's D3 and
> [`../../design/ui-design/14-setup-phase.md`](../../design/ui-design/14-setup-phase.md) §14.2.

### Gap 6 — `PlacePlanet`/`PlaceZAxisRoute`/`PlaceStartingForces` have no matcher

`commandBridge.ts` has `matchPlaceBase`/`matchDeclineBase` and nothing else for Setup. Docs 02-05
each add one pure matcher with a colocated test — non-optional per hookup guide §3.2/§4.4.

---

## 5. What is already built and must not be rebuilt

| Thing | Where | Used by |
|---|---|---|
| `PlaceBase` + `DeclineBasePlacement` area-click gesture | `commandBridge.ts:457,473`, `liveGestures.ts:943`, `AreaMarkers.tsx`'s `onAreaClick` | doc 03 §6 |
| `DeclineBasePlacement` button in the Commands bar | `commandsArea.ts:126` (`COMMANDS_AREA_TIERS`), prompted via `promptedCommandTypes`'s `SetupFrame` case (line 260) | doc 03 §6 — this **is** the "button area" the ask names |
| DOM→scene drop: raycast + nearest-accepting-target | `src/live/buildDrop.ts` (`findBuildDropTarget`, and its two public callers), `src/live/cameraRegistry.ts` | docs 03/04/05 §2 |
| A drag whose commit is awaited and rolled back on rejection | `src/hud/build/placementDrag.ts` | doc 05 §5 |
| Provisional token while a submit is in flight | `state/placementStore.ts` + `scene/map/tokens/PendingUnitTokens.tsx` | doc 03 §5 |
| Centre-top modal, non-dismissing, paired | `hud/build/BuildOverlay.tsx`'s staging modal + `hud/common/Modal.tsx` | doc 03 §3 |
| Galaxy geometry: `placeNeighbour`, `rotateDirection`, `turnsBetween`, `rotationYForQuarterTurns`, `SIDE_TO_DIR` | `src/live/projection/galaxyLayout.ts` | doc 03 §4's ghost preview |
| Chooser popover for >1 candidate | `useChooserStore` + `live/hud/CommandChooser.tsx` | docs 03/04 |
| Confirm modal request/render split | `state/confirmStore.ts` + `hud/common/ConfirmModal.tsx` | doc 05 §6 |

**Anti-goal:** none of docs 02-05 may add a second popover, a second confirm surface, a second
payment/set editor, or a second re-seed path. Every one of those already exists.

---

## 6. Rejections a Setup gesture can produce

For the toast copy (`reportOutcome`) and for doc 06's acceptance. All are in
`ui-console/src/core/model/rejections.ts` with formatter messages in `format/rejection.ts`:
`WrongPhase`, `WrongSetupStep`, `NotYourTurn`, `FactionAlreadyClaimed`, `PlanetNotInHand`,
`NoAdjacentPlanet` / placement-legality family, `AreaIndexOutOfRange`, `AreaUnitLimitExceeded`,
`RouteNotConnected`, `StartingUnitCountMismatch`, `ZAxisEndpointsShareSamePlanet`.

Confirm each name against the current `rejections.ts` before writing a test that asserts one — the
roster grows with the engine, and this list is a snapshot.
