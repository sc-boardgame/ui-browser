*Part of [UI Design — As-Built](../ui-design.md).*


## 13. The build modal

A bottom-bar **Build** button opens two coordinated modals — a right-side **Building modal**
(browse/drag buildable things) and a center-top **Staging modal** (a free-drop staging area
with a live cost total). All source lives under `src/hud/build/`.

**As of Iteration 4** (five commits wiring this overlay to a real command — see
[`08-deviations.md`](./08-deviations.md) for the full account), dragging a **unit** (`kind:
'unit'`) out of the staging onto a map area submits a real `BuildUnit`, its payment composed
from workers staged onto resource cards while the overlay is open (§13.4, §13.8).

**Iteration 4 follow-up** (doc `.../iteration4/04-parking-to-map-placement.md` §8, originally
deferred): parked **worker** and **transport** cart items are ALSO real now. Dragging a `kind:
'worker'` item **anywhere outside the staging** submits a real `BuildWorkers(order, count,
payment)` — there is no map target at all, so the release rule is a DOM-rect check against the
staging modal's own drop area rather than a scene raycast; `count` is always `1` (the engine's
`legalBuildWorkers` never offers any other count, so one dragged cart item maps to exactly one
submitted command, verbatim). Dragging a `kind: 'transport'` item onto a route or z-axis snappoint
submits a real `BuildTransport(order, route, payment)`, resolved against the SAME registered
route/z-axis `DropTarget`s `RouteMarkers.tsx` already exposes. `PurchaseBuildingOrModule` is still
not produced by this feature — there is no tile for it at all (§13.9). See §13.8 for the full
account of all three gestures. Before Iteration 4, none of this sent anything to the server — the
whole overlay was a prototype proving out the interaction and 3D-model plumbing ahead of any real
wiring; that history is preserved below where it's still accurate (asset pipeline, model
resolution, drag-and-drop mechanics are largely unchanged by Iteration 4 except where noted).

**As of Iteration 5** (Stream 8 part B — §13.11), the Building modal is no longer a single fixed
page in live mode: it now walks the Build order's own `UNITS → UPGRADES → BASE` sub-steps, driven
by a live-only **Next step** button that submits the server-offered `PassBuildStep`. The page shown
is derived straight from `Frame.BuildFrame.step` (never a local counter), and advancing a step
clears the parking cart and un-stages any workers. Mock mode is completely unaffected — see §13.11
for the full account, including the two placeholder page bodies (Buildings/Modules, Base) left for
a sibling stream to fill in.

### 13.1 Data model — live build data in the catalog

The UI `Catalog` (`src/engine/types.ts`) gained two fields feeding this modal (and, incidentally,
the map's unit hover tooltip — see [§4.4](./04-map-viewport.md)):

```ts
interface ResourceCost { crystal: number; gas: number }

interface BuildableUnitDef {   // one unit a building track can build — SELF-CONTAINED
  unitDefId: UnitDefId         // the WIRE-CONTRACT id (see the id-space note below)
  name: string                 // printed name, e.g. 'Siege Tank'
  cost: ResourceCost
}

interface BuildingTrack {      // one of a race's three Build-order tabs
  track: 'FIRST' | 'SECOND' | 'THIRD'
  buildingName: string         // the track's own building's printed name, e.g. 'Barracks'
  units: BuildableUnitDef[]    // ordered by the unlocking building's level (BLG-BG-050)
}

interface RaceBuildCosts { worker: ResourceCost; transport: ResourceCost; base: ResourceCost }

interface Catalog {
  // ...existing fields (§6)...
  buildTracks: Record<Race, BuildingTrack[]>
  raceBuildCosts: Record<Race, RaceBuildCosts>
}
```

`BuildingTrack`/`BuildableUnitDef` are deliberately **self-contained** (name + cost live on the
unit entry itself, not just an id to cross-look-up) so the modal never has to cross-look-up
`Catalog.units` for a name/cost — but the id itself IS the same id space as `Catalog.units`.

**The id space, corrected in Iteration 4 (`b8ae652`) — read this before touching either side.**
`BuildableUnitDef.unitDefId` is the WIRE-CONTRACT id: in live mode the same RAW, race-prefixed id
`Catalog.units` is keyed by and `legal-commands`' `BuildUnit.unit` carries (e.g.
`'terran_siege_tank'`, **not** the stripped `'siegetank'`); in mock mode there is only one id
space. This id is carried unchanged through the build-modal cart (`PlacedItem.unitDefId`) and the
staging→map placement gesture (§13.8) so it can be matched against `legal-commands`
(`useBuildableNow`, `matchBuildUnitDrop`) all the way to submission. It is deliberately **NOT** the
model-registry id (`'siegetank'`, the id `src/scene/map/tokens/unitModels.ts`'s `UNIT_MODEL_DEFS`
keys on) — a consumer that needs to resolve a 3D model strips it via `wireUnitTypeToDefId` at the
**single point of lookup** (`buildModels.tsx`'s `ModelView`, §13.5), never earlier.

A prior version of this contract had it backwards — `BuildableUnitDef.unitDefId` was the bare
model-registry id, stripped too early — which silently diverged from `Catalog.units`/
`buildableUnits` (both always the raw wire id) and made a unit parked via the Building modal
permanently undraggable to the map: its `useBuildableNow`/`matchBuildUnitDrop` legality gate
compared a stripped id against the raw wire ids in `legal`, so it never matched, in the committed
code, while every unit test passed. Two `projectCatalog.test.ts` assertions had encoded the wrong
(stripped-id) expectation, and this very doc comment baked the wrong contract in as though
intentional — see [`06-data-contracts.md`](./06-data-contracts.md) and
[`08-deviations.md`](./08-deviations.md) for the full postmortem, and
`src/live/projection/unitDefSpaces.test.ts` (new) for the regression guard.

**Live projection** (`src/live/projection/projectCatalog.ts`):
- `projectBuildTracks(catalog)` groups `catalog.raw.buildings` by race, then by track, sorted by
  building `level`; each building's `unlocksUnit` resolves to a `BuildableUnitDef` carrying the RAW
  wire unit id (never `wireUnitTypeToDefId`-stripped — see the id-space note above) plus the
  unit's printed name/cost. A track's own tab label is its lowest-level building's printed name
  (e.g. Terran FIRST is always "Barracks" regardless of how many levels are actually built).
  Degrades gracefully: an unresolvable `unlocksUnit` is skipped, a race with nothing on a track
  omits that track — never throws.
- `projectRaceBuildCosts(catalog)` reads each race's worker/transport/base cost straight off the
  catalog's `RaceDefJson` accessors.
- Both funnel wire `{mineral, gas}` costs through `toResourceCost` — **`mineral` → `crystal`**,
  the same rename used everywhere else in the projection — degrading a missing cost to `{0, 0}`
  rather than throwing.

**Mock fixture** (`src/engine/fixtures/catalog.ts`) mirrors the same shape by hand, so mock mode
exercises the identical modal code path with hand-authored data instead of a live catalog.

**Follow-up fix (post-Iteration-4, live use) — a track showed every level's units regardless of
what was actually built.** `projectBuildTracks` above projected `catalog.raw.buildings` as static
reference data and concatenated every level's units without consulting any player state at all — a
wiring gap, not a regression: the overlay began as a client-only prototype, and Iteration 4 wired
the cart→command path without ever touching per-player availability. `Player.buildingLevels` had
been on the wire the whole time (never redacted, already typed on `ui-console`'s model, already
seeded in the projection fixture) and simply went unread. It is now projected onto
`LocalPlayerState` and applied by a new pure `availableBuildTracks()`, which filters each track's
units down to the ones its actually-built level unlocks — a display filter over real server facts;
drag/drop legality still comes only from `liveStore.legal`, unchanged.

### 13.2 Opening the modal — the bottom-bar Build button

`src/hud/bottom/BuildableUnits.tsx` (§3) gained a dedicated **Build** button, sitting alongside
its existing tile grid rather than repurposing a background click — this keeps the per-tile
live-mode drag (`useUnitBuildDrag`, unrelated hookup-Phase-3 functionality) from ever being
intercepted. The button calls `buildStore.openOverlay()`; `<BuildOverlay>` is mounted as a sibling
of the tile grid and renders nothing while `buildStore.open` is `false`.

### 13.3 The two modals

`BuildOverlay.tsx` is the single mount point: when open, it renders **both** modals together
(they open/close as a pair) inside one `<BuildDragProvider>` (§13.6), each hosted in its own
`<Modal>` (§3's reusable modal) with an explicit placement override — **with one exception, added
in Iteration 6, Stream I-a (§13.16): the staging modal is not mounted at all on the Strategy
page**, since there is nothing to stage there. That page is otherwise the odd one out throughout
this section — see §13.16 for its own account rather than assuming it follows the pattern below.

| Modal | Placement | Content |
|---|---|---|
| Building modal (`BuildingModal.tsx`) | far-right, `top: 2.5vh; right: 1.5vw; width: 26vw; bottom: var(--hud-safe-bottom); height: auto` (Iteration 6, Stream D — §13.13; corrected here from a long-stale `top: 7vh; height: 85vh` this table had drifted to) | Two flat-purchase tiles (Worker, Transport — flat `<ImageTile>`s as of Iteration 4, §13.3/§13.5) up top, then a Units section: a three-way track-tab selector (one tab per building type) with the selected track's units below as draggable 3D `<ModelTile>`s |
| Staging modal (`StagingModal.tsx`) | center-top, `top: 2.5vh; left: 30vw; width: 38vw; height: 42vh` — **unchanged by Iteration 6, Stream D on purpose** (§13.13) | A free-drop area (`<StagingCanvas>`) where dragged tiles land at their exact release position, a hover cost chip, and (as of Iteration 4, item 4) a two-area **Requested**/**Available** cost readout below it, replacing the old single cost strip |

Both `<Modal>`s pass `dismissOnClickAway={false}` and `dismissOnEscape={false}` (§3's new opt-out
props, §13.6) — clicking the map behind them, or clicking one modal while the other is open, never
closes either; only each modal's own `×` (which calls the same `buildStore.closeOverlay`) does.
**As of Iteration 4, item 1**, opening the Build overlay ALSO opens the resource detail modal
(`ResourceModal`, §3) via `uiStore.openResourceModal('build')` — see §13.8.

**Building modal** (`BuildingModal.tsx`): the local player's race (`RACE_BY_SLUG[leaderSlug]`,
resolved from their own `heroArt`) selects which of `catalog.buildTracks[race]`'s three tracks are
shown. `buildStore.selectedTrackIndex` (reset to `0` on every open) picks the active tab; the
other two tracks' tabs render smaller and greyed, each clickable to switch. A track tab shows its
building's marker art alongside a text label naming the track (three buildings can look similar at
a glance, so the label stays regardless of the art — **not** a placeholder fallback, see the note
below). **As of Iteration 4 (item 3)**, that art is the PROCESSED front-face-only icon
(`buildingMarkerFrontArt(leaderSlug, file)`, via `buildTrackIcons.ts`'s `buildingMarkerFile
(buildingName)`) — rendering the raw two-sided scan used to show a doubled trapezoid (front+back
stacked) at a tiny, letterboxed size; see §13.5/§13.7 and [`08-deviations.md`](./08-deviations.md).
The two flat purchases (Worker, Transport) render as `<ImageTile>` (a plain draggable `<img>` of
the processed marker icon, **new in Iteration 4** — replacing a `<ModelTile>` that used to render
a workaround model, §13.5); each track's units still render as `<ModelTile>` (one mini `<Canvas>`
each) — units genuinely have models, worker/transport markers genuinely have flat art.

**Note, corrected in Iteration 4**: earlier documentation of this section claimed the building
marker jpgs (and `base.jpg`) were git-lfs placeholders that don't decode in this dev environment.
**That was never true** — see §13.5's load-bearing correction and
[`08-deviations.md`](./08-deviations.md).

**Parking-space modal** (`StagingModal.tsx`): `<StagingCanvas>` is the one shared `<Canvas>`
rendering every `buildStore.items` entry via `ModelView` (§13.5) at its exact normalized `(x, y)`
drop position (no snapping) — `x` maps across world X, `y` (screen-vertical) maps onto world Z
depth so drops read as laid out on a receding ground plane. Clicking a placed model removes it
(`buildStore.removeItem`); the modal's own **Clear** button empties the whole cart
(`buildStore.clearItems`, disabled when empty). Hovering a parked piece shows its OWN cost in a
small chip (`itemCost`, `buildCost.ts` — no new arithmetic). **As of Iteration 4, item 4**, below
the canvas sit two labelled readout areas, replacing the old single `crystal N gas N` cost strip
(which used to show the shared `resourcemarkers.jpg` art alongside the numbers — real art, not a
git-lfs placeholder, see §13.7's header):

- **Requested** — the whole cart's cost, unchanged arithmetic
  (`totalCost(placedItemsToBuildItems(items), tracks, raceCosts)`, §13.4) — only the label changed
  (the blue resource is called **Minerals** now, via `resourceLabels.ts`'s `RESOURCE_LABEL`).
- **Available** — what the player has actually staged so far, by dragging workers onto resource
  cards in the resource modal (`availableFromStaging`, `src/hud/build/buildResources.ts`, reading
  `buildStagingStore`). A shortfall (Available < Requested, per type) is TINTED — a display
  comparison only, never a legality check; the server is still the only authority on whether a
  payment is accepted.

Requested vs. Available is **not** "how much is left to pay" — the engine builds exactly ONE unit
per `BuildUnit` command, so Requested is the cart total while a single placement pays whatever is
staged **at that moment**. If the whole cart's cost is staged and only one item is placed, the
server answers `IncorrectResourcePayment` and the drop rolls back (§13.8) — honest, and free of any
client-side partitioning rule (`docs/agents/tasks/iteration4/03-minerals-requested-available.md`
§6). In mock mode (no live session), a footer hint says the staging→map placement gesture doesn't
exist there — see §13.8.

### 13.4 State, composition, and cost — the pure/reactive split

Mirrors the resource-modal precedent (`resourceLayout.ts` + component): the reactive zustand store
is a thin wrapper around pure, unit-tested functions.

- **`buildStore.ts`** (zustand): `open`, `selectedTrackIndex`, and `items: PlacedItem[]` (the
  cart). `openOverlay` always resets the tab to track 0 for a predictable initial view but
  deliberately does **not** clear `items`, so reopening keeps whatever was composed. **Iteration 4,
  item 5**: gained `restoreItem(item)`, which re-inserts a captured `PlacedItem` at its exact
  original id/position — the placement-rejection rollback (§13.8).
- **`buildComposition.ts`** (pure, unit-tested): `PlacedItem { id; kind: 'worker'|'transport'|
  'unit'; unitDefId?; x; y }` with `x`/`y` normalized `0..1` within the parking area (resolution-
  independent). Immutable mutators (`addPlacedItem`/`removePlacedItem`/`movePlacedItem`, each
  returning a new array), a monotonic module-counter id generator (`nextPlacedItemId`, no RNG),
  `dropPositionInRect` (hit-tests a release against a drop rect, normalizing the hit or returning
  `null` for a miss/snap-back), and `placedItemsToBuildItems` (projects the cart onto the
  `BuildItem[]` shape `buildCost.ts` sums).
- **`buildCost.ts`** (pure, unit-tested): `unitCostFromTracks` looks a unit's cost up across every
  track (an unrecognized id degrades to `{0, 0}`, never throws); `itemCost`/`totalCost` resolve and
  sum a cart's cost against `RaceBuildCosts`/`BuildingTrack[]` — agnostic to whether that data came
  from the live projection or the mock fixture.
- **`src/state/buildStagingStore.ts` + `buildStaging.ts`** (Iteration 4, item 4, NEW) — the
  client-local, uncommitted build-PAYMENT staging map, separate from the cart above: which ui
  resource-card id has how many workers staged onto it. `place(cardId, delta)` is a thin zustand
  wrapper over the pure `stageWorker` reducer (clamped at 0, deliberately **no upper clamp** — the
  server validates the payment). Must **not** touch `gameStore` — mutated only by the resource
  modal's new `'staging'` mode (`resourceModalPolicy.ts`'s `resourceModalMode(isLive, buildOpen)`,
  a 3-way `mock`/`staging`/`readonly`), never `gameStore.placeWorkerOnResource`. `clear()` is called
  from `BuildOverlay`'s unmount effect (§13.8) so closing and reopening the overlay never
  resurrects stale staged workers.
  **[sc-boardgame/ui-browser#9]** the module header's old reason for the no-upper-clamp rule —
  "`ResourceCardState` carries no per-card capacity field to check against" — was stale, and
  factually wrong even for the live case (`projectView.ts` maps `value: def.capacity`, so
  `.value` IS the capacity and always has been readable here); the comment is corrected. The real
  reason to still not clamp is what this issue's engine fix settled: staging past printed capacity
  is a LEGAL, consequential move up to two steps over (a force mine — one step
  `PARTIALLY_DEPLETED`s the card, a second `FULLY_DEPLETED`s and removes it), not always illegal, so
  which band a staged count falls into remains the SERVER's rules judgement. New
  `src/live/paymentClassification.ts`'s `classifyStaging(card, paying)` answers "what would
  committing the currently staged count do to this card" by bridging the sibling `ui-console`
  core's new `classifyPayment` (`NORMAL`/`SINGLE_FORCE_MINE`/`DOUBLE_FORCE_MINE_FULL_DEPLETE`/
  `ILLEGAL`) — `hud/**` may not import `sc-console/core` directly, so this bridge lives in `live/`
  alongside `buildPayment.ts`'s existing precedent. `resourceModalPolicy.ts` gained
  `stagingForceMineHint`/`isSevereForceMineOutcome`, the pure text/severity halves;
  `ResourceModal.tsx`'s `CardSnapOverlay` (now taking the whole `ResourceCardState` rather than four
  scattered fields) renders the resulting consequence line in `'staging'` mode only, plus a
  depletion badge (`resourceLayout.ts`'s `depletionLabel`, driven by the newly-projected
  `ResourceCardState.depletionState`) in every mode. **No clamp was added** — surfaced, never
  enforced, per this repo's standing policy. See [`06-data-contracts.md`](./06-data-contracts.md)
  and [`08-deviations.md`](./08-deviations.md) for the full account, including the depended-on
  sibling `ui-console`/`rulesEngine` PRs, all merged ahead of this repo's fix.
- **`src/hud/common/resourceLabels.ts`** (Iteration 4, item 4, NEW) — `RESOURCE_LABEL: Record
  <ResourceType, string> = { crystal: 'Minerals', gas: 'Gas' }`, the ONE place the wire's `MINERAL`
  and the ui's internal `'crystal'` id meet. Every user-visible resource-name string routes through
  it; the internal `crystal` identifier rename itself is deliberately DEFERRED (297 occurrences
  across 29 files — see [`10-known-limitations.md`](./10-known-limitations.md)).

### 13.5 3D model resolution

`buildModels.tsx`'s `ModelView` is the single place a "thing to build" (`worker` / `transport` /
a specific unit) maps onto a rendered mesh — used by the parking-space pieces (`StagingCanvas.tsx`,
every kind) and, **as of Iteration 4**, only by the unit source tiles (`ModelTile.tsx`, one tile =
one mini `<Canvas>`); the worker/transport source tiles are now `ImageTile.tsx` (§13.3), a flat
`<img>`, since the brief names image assets for those two and a mini `<Canvas>` per tile was
unnecessary GPU/context overhead. `unitDefId` arrives in the WIRE-CONTRACT id space (§13.1's
id-space note); `ModelView` is the ONE place it gets stripped to the bare model-registry id
(`wireUnitTypeToDefId`) before resolving a model, deliberately at the point of lookup rather than
earlier:

- **Units**: the per-unit `.obj` via `unitModelUrl`/`unitModelScale` (the exact resolver the map's
  unit tokens use, §4.4), painted the owner's faction color by the shared `<UnitModel>` component.
- **Workers (Iteration 4, corrected)**: a flat, alpha-keyed textured quad (`WorkerMarker`) using the
  SAME processed icon (`factionWorkerIconArt`, §13.7) the building modal's flat `<ImageTile>` shows
  — lying on the ground like the real marker disc it represents, sized to the loaded texture's own
  aspect so its true (non-square) silhouette isn't stretched. This **replaces** the previous
  workaround: the race's own builder `.obj` (`scv`/`probe`/`drone`) with its UVs stripped, painted
  solid, and a corrective `WORKER_MODEL_SCALE = 0.074` undoing `useUnitModel`'s height
  normalization (which otherwise inflated the flat worker `.obj`'s ~1.9-wide × 0.1-tall disc ~19×).
  That workaround existed only because the marker art was believed undecodable — see the note
  below — and is now gone entirely, not just unused.
- **Transport (Iteration 4, corrected)**: `RouteMarkerToken` (`src/scene/map/tokens/
  RouteMarkerToken.tsx`) reused **as-is** — the SAME real, textured coin component the map's route
  snappoints render (§4.4), lying flat like it does on the map. This **replaces** the previous
  `TransportCoin`: a solid faction-color material on the same `coin8.obj` geometry, stood upright
  specifically because an untextured flat coin would have read as an indistinguishable sliver next
  to the flat worker marker — now moot, since the real texture distinguishes the two faces.

**The load-bearing correction (Stream A, Iteration 4)**: both workarounds above existed because
several comments asserted `marker/special/{worker,transport}.jpg` were git-lfs placeholders that
"won't decode." **That was never true** — both decode fine and are real, full-quality progressive
JPEGs (1024×1024 workers, 672×280 transports, verified across all six leaders). See §13.7 and
[`08-deviations.md`](./08-deviations.md) for the full account, including the offline
`scripts/buildArtCrop.mjs` processing step that turns these scans into the flat icons `WorkerMarker`
and the building-track tabs (§13.3) actually render.

`BuildLights` (ambient fill + one key directional + a weaker fill) is a small shared light rig used
by every modal `<Canvas>` so all three model families read consistently.

**Correction (post-Iteration-4, live use) — `ModelView` was not actually the only place the strip
happened.** This section's claim above ("the ONE place `unitDefId` gets stripped... before
resolving a model") held for the parking-space/building-modal rendering `ModelView` covers, but not
for the board itself: dragging a parked unit onto the map rendered the race's DEFAULT unit
(marine/zergling/zealot) instead of the one actually being dragged. Root cause: `scene/map/
BuildPlacementLayer.tsx` (the in-flight ghost, §13.8) and `scene/map/tokens/PendingUnitTokens.tsx`
(the provisional token after a drop, §13.8) each did their own model lookup and were passing the
RAW wire id (e.g. `terran_marine`) straight into `unitModelUrl`, which keys on the bare id and
silently falls back to the race default on a miss — the exact reported symptom, and only the first
of the two call sites had actually been reported at the time. Rather than open-code the strip a
third and fourth time, both now go through one shared `unitModelFor(unitDefId, race)` (in
`scene/map/tokens/`, its own file — `unitModels.ts`'s header requires it stay free of any
`live/`/projection import, and this wrapper is precisely where that `scene → live` edge belongs).
Deliberately **not** routed through the helper: `DragLayer`, `UnitGroupTokens`, and
`DebugUnitTokens` read `UnitGroup.unitDefId`, which `projectView` already strips at projection
time — sending those through a second strip would blur the "already bare here" invariant even
though the function is idempotent.

### 13.6 Drag-and-drop — the cross-portal free-placement drag

The building modal's tiles and the staging modal's drop area live in **separate** `<Modal>`
portals, and the drag sources themselves are heterogeneous — the worker/transport tiles are plain
DOM, but a unit tile's model renders inside its own R3F `<Canvas>` (no DOM ghost can be a sibling
of a mesh). Rather than a per-source hook, one shared controller owns it:

- **`buildDragApi.ts`**: the `BuildDragContext`/`useBuildDrag()` context — `startDrag(payload,
  clientX, clientY)` is the whole surface every source calls (a DOM `onPointerDown` or an R3F
  mesh's). **Iteration 4, item 5**: `BuildDragPayload` gained a `target: 'toStaging' | 'toMap'`
  discriminator.
- **`BuildDragContext.tsx`** (`<BuildDragProvider>`): owns the one floating DOM ghost and the one
  set of `window` pointermove/pointerup listeners. The continuous pointer position is written
  imperatively to the ghost's `style.transform` (never per-move React state, per the repo's
  continuous-values-in-refs rule); only the discrete `dragging` boolean is React state. On release
  it hit-tests against the parking drop area's **live** rect and, on a hit, calls
  `buildStore.addItem` with the normalized position; a miss (or no staging modal mounted) just
  snaps back — nothing is placed. **As of Iteration 4, item 5, the provider runs TWO gestures**,
  discriminated by `target` above, rather than a fourth drag controller being added beside it: the
  original building-modal→parking drag described in this bullet (`target: 'toStaging'`, unchanged)
  and the new staging→map placement (`target: 'toMap'`) — see §13.8, which has no DOM ghost of its
  own (the real 3D model IS the drag ghost, rendered on the map).
- **`stagingDropTarget.ts`**: a tiny module-singleton bridging the two portals — the staging modal
  registers its drop `<div>` on mount (`setStagingDropElement`); the drag controller reads its
  current `getBoundingClientRect()` on release (`getStagingDropRect`). A reduced, single-target
  analog of `common/dnd/snapRegistry.ts`'s live-rect-at-resolve approach — a full registry would be
  over-engineering for the one drop area this prototype needs. Serves the ORIGINAL `'toStaging'`
  drag only; the new `'toMap'` drag (§13.8) targets the map's own registered `DropTarget`s instead.

### 13.7 Asset pipeline additions

`scripts/prep-assets.mjs` gained four new per-leader/shared copy steps feeding this feature (see
also [§4.4](./04-map-viewport.md) for the base-marker asset, which is the same family):

| Asset | Source | Public path | Manifest |
|---|---|---|---|
| Base marker | `main/<race>/<leader>/marker/modules/base.jpg` | `markers/bases/<leader>.jpg` | `src/scene/map/tokens/baseMarkerAssets.ts` |
| Faction worker icon (raw scan) | `main/<race>/<leader>/marker/special/worker.jpg` | `markers/workers/<leader>.jpg` | `src/hud/build/buildAssets.ts` |
| Building-type marker (raw scan) | `main/<race>/<leader>/marker/buildings/<file>.jpg` | `markers/buildings/<leader>/<file>.jpg` | `src/hud/build/buildAssets.ts` |
| Resource-cost strip | `main/shared/marker/planetary/resources/resourcemarkers.jpg` | `markers/planetary/resources/resourcemarkers.jpg` | `src/hud/build/buildAssets.ts` |

The faction-worker namespace is deliberately **new** (`markers/workers/`), distinct from the
pre-existing shared `markers/special/worker.png` the compact resource panel already uses (§3) —
the two are unrelated art, copied by separate steps. Building-marker filenames are verified
identical *within* a race (both terran leaders print the same 8 filenames, etc.) but are still
copied **per leader** rather than deduped to one shared file, so `buildingMarkerArt`'s public path
stays keyed the same way every other per-faction asset family in this codebase is
(`<leader>/<file>`).

**Iteration 4 (Stream A, items 2/3, NEW)**: `scripts/buildArtCrop.mjs` derives three PROCESSED,
front-face-only, background-keyed icon families from the raw scans above — copied BESIDE the raw
originals, never replacing them, so every resolver/copy-step above keeps working untouched:

| Asset | Derived from | Public path | Resolver |
|---|---|---|---|
| Faction worker icon (processed) | the raw worker scan, trimmed + alpha-keyed, resized to fit 256×256 | `markers/workers/<leader>-icon.png` | `factionWorkerIconArt` (`buildAssets.ts`) |
| Transport icon (processed) | the raw transport scan's LEFT coin face only, alpha-keyed, resized to fit 256×256 | `markers/special/transport/<leader>-icon.png` | `transportIconArt` (`buildAssets.ts`) |
| Building-front icon (processed) | the raw building scan, colour bar dropped + back face cropped away, alpha-keyed, resized to fit 512×512 | `markers/buildings/<leader>/<stem>-front.png` | `buildingMarkerFrontArt` (`buildAssets.ts`) |

Front = the upper trapezoid band (both faces carry the level badge; the upper one additionally
carries the unlocked-unit silhouettes, the lower one the cost badges — confirmed by eye across all
three races). Crop-geometry row constants are defined at `REFERENCE_HEIGHT = 1024` and scaled by
`actualHeight/REFERENCE_HEIGHT` — not literal pixel offsets — because
`arcturusmengsk/barracks2.jpg` is 4267×4267 while every other building scan (including
`jimraynor`'s copy of the SAME printed card) is 1024×1024. Six files needed a hand-verified seam
override rather than the automatically band-detected one (their seam never crosses even a lenient
darkness threshold). `scripts/assetDimensions.test.ts` asserts real dimensions/alpha/aspect for all
three families (`aspect > 1.4` on building fronts is the regression guard against "not actually
cropped"). See [`07-design-tokens.md`](./07-design-tokens.md) and
[`08-deviations.md`](./08-deviations.md) for the full account, including the load-bearing
correction this processing step depends on: the raw scans decode fine and were never git-lfs
placeholders (§13.5).

### 13.8 Iteration 4, item 5 (+ follow-up) — staging → map placement, real commands

Dragging a parked **unit** out of `<StagingCanvas>` onto a planet area in the map's own `<Canvas>`
crosses a portal boundary (a `<Canvas>` inside a `position: fixed` modal, sitting on top of the map
`<Canvas>`), a z-index, and a renderer — a genuinely different kind of drag from §13.6's
modal-to-modal one. Full as-built detail lives in
[`12-live-map.md`](./12-live-map.md) §12.4.6 and [`08-deviations.md`](./08-deviations.md); this
section is the build-modal-side summary.

- **Why a plain `window` listener can drive a world position at all**:
  `CameraController.groundHitFromClient` (reached from outside the R3F tree via
  `live/cameraRegistry.ts`) is pure math over the camera and the ground plane — it doesn't care
  which DOM element is under the pointer. So the drag crosses the modal/canvas/z-index boundary
  without any of them being involved, and the real unit model can render on the map from the first
  frame while the cursor is still over the staging modal.
- **`src/hud/build/placementDrag.ts`** is the hud-side glue: `isClickNotDrag` (a parked model's
  press now serves both "click to remove" and "drag to place," discriminated by a `DRAG_THRESHOLD_PX
  = 4` travel threshold), `trackPlacementGround`/`releasePlacementDrag` (the drag's two
  `window`-event bodies), and `useStagingItemPress` (the per-item orchestration hook
  `StagingCanvas` binds). The release sequence, in order: resolve the target
  (`resolveBuildPlacementTarget`, §12.4.6) → on a MISS, done (snap-back, the item never left the
  cart) → on a HIT, capture the cart item BEFORE removing it, add a `PendingUnit` (the provisional
  model rendered on the board), remove it from the cart, `await submitBuildPlacement(...)`, then
  either clear the staging store (success) or `buildStore.restoreItem` the captured item back
  (rejected/errored).
- **`src/state/placementStore.ts`** (new) holds the gesture's state: `drag`/`pending` (discrete,
  zustand) plus a module-level ground ref OUTSIDE zustand (written every `pointermove`, read in
  `useFrame` — this repo's no-`setState`-in-`useFrame`/per-pointermove rule). Lives in `state/`, not
  `hud/`/`live/`, because both `scene/**` and `hud/**` need it and there's no established `hud ↔
  scene` edge.
- **`src/scene/map/BuildPlacementLayer.tsx`** (new, mounted in `Scene.tsx` beside `<DragLayer/>`)
  renders the in-flight placement as the REAL unit model, positioned every frame from
  `placementStore`'s ground ref — the model IS the drag ghost; no DOM ghost is drawn for this
  gesture. **`src/scene/map/tokens/PendingUnitTokens.tsx`** (new) renders each `PendingUnit`,
  world→planet-local via `src/scene/map/areas.ts`'s new `worldToPlanetLocal` (the exact inverse of
  the existing world+rotationY transform, shared with `AreaMarkers`' own unit-group drop so there is
  one implementation, not two), visually distinct (emissive) so a not-yet-confirmed placement never
  reads as a committed unit.
- **The submit itself** (`src/live/liveGestures.ts`'s `submitBuildPlacement`) composes the wire
  payment from `buildStagingStore` (via `live/buildPayment.ts`'s `stagedToPaymentWire`) and submits
  directly — see the two deliberate deviations this creates
  ([`08-deviations.md`](./08-deviations.md)): it bypasses `openConfirmFor` (the payment was already
  composed on the map), and it is resolved but committed OUTSIDE `DropTarget.onDrop` (the gesture
  must `await` an outcome to support the rollback above).
- **Follow-up fix, post-merge — the drag-affordance gate was reversed.** Iteration 4 shipped this
  gate as all-or-nothing: `StagingCanvas`'s `draggable` required `useIsLiveMode() && kind === 'unit'
  && useBuildableNow(unitDefId)` (doc `.../iteration4/04` §7's recommendation), so with no active
  Build order (e.g. it isn't your turn) NOTHING in the staging was ever draggable — a press
  always fell through to the pre-existing click-to-remove path. Reported from live use as "units
  cannot be dragged from the staging (probably because left click is bound to remove unit)" —
  the click binding was never the cause; the all-or-nothing gate was. **Decision: "always allow, but
  show it's illegal"** (over a dev-only toggle, and over silently ungating) — a parked `kind: 'unit'`
  item is now draggable in live mode UNCONDITIONALLY; `buildableNow` no longer gates the drag at all,
  only whether the model reads as inert (dimmed to the same opacity `BuildableUnits.css`'s
  `.hud-buildable-units__tile--inert` uses — the repo's existing disabled vocabulary, not a new one).
  The decision is pinned as a pure function, `src/hud/build/parkingDraggability.ts`'s
  `parkingUnitDraggability` (colocated test). The server remains the sole legality authority either
  way: a drop with no matching legal command still fails cleanly through `submitBuildPlacement`'s
  existing `{kind:'error', ...}` + cart-rollback path — see [`08-deviations.md`](./08-deviations.md)
  for the full account, including the reworded toast message. **Correction:** that record originally
  claimed the reworded message was now reachable for "no active Build order at all"; live
  verification found it wasn't — the shared target search filtered candidates through the same
  `accepts()` check `submitBuildPlacement` itself uses for legality, so an illegal drop never
  reached `submitBuildPlacement` at all. See [`08-deviations.md`](./08-deviations.md)'s "correction:
  the reworded branch was unreachable" entry for the fix (`src/live/buildDrop.ts`'s
  `findBuildDropTarget` now takes a `requireAccepts` flag; the placement path defers legality
  entirely to `submitBuildPlacement`'s own check).
- **Lifecycle honesty**: a `PendingUnit` is removed the moment its `BuildUnit` submit RESOLVES, not
  when the re-seeded view is observed to contain it — there may be a one-frame gap where neither the
  pending token nor the real unit is on the board. That is the architecture-consistent behaviour,
  not a bug — see [`10-known-limitations.md`](./10-known-limitations.md).
- **Verified against a real server end-to-end**, including the rejection path: a deliberately wrong
  payment returns `IncorrectResourcePayment`, the provisional model disappears, and the unit returns
  to its exact parking position. That run also surfaced two real defects invisible to every unit
  test and screenshot — see [`10-known-limitations.md`](./10-known-limitations.md) and
  [`08-deviations.md`](./08-deviations.md) for the full account (a `flow.stack` head/tail inversion,
  fixed cross-repo in `sc-console/core`; an id-space split between `projectCatalog`'s build-track
  units and `buildableUnits`/`Catalog.units`, fixed in this repo — §13.1).

### 13.8.1 Iteration 4 follow-up — worker/transport placement, the deferred item now built

Doc `.../iteration4/04` §8 deliberately scoped `BuildWorkers`/`BuildTransport` out of item 5,
reasoning that neither targets a planet area the way `BuildUnit` does. This follow-up builds both,
reusing every mechanism item 5 established rather than adding a second placement system:

- **`state/placementStore.ts`'s `PlacementDrag`** is now a discriminated union on `kind: 'unit' |
  'worker' | 'transport'`. The `'worker'`/`'transport'` variants carry a `cost: ResourceCost`
  captured at drag-**start** (from the `raceCosts` prop `StagingModal` already resolves once
  for the local player's race) instead of a `unitDefId` — there is no globally-unique id to key a
  cost lookup on the way `BuildUnit`'s wire unit id provides for free.
- **`hud/build/parkingDraggability.ts`**'s `draggable` decision drops its `kind === 'unit'` clause
  entirely: EVERY parked item is draggable in live mode now, on the same "always allow, but show
  it's illegal" rule item 5's own follow-up established. `StagingCanvas.tsx` picks the right
  presence-check per kind for the inert/warning tint (`useBuildableNow`/`useBuildableWorkersNow`/
  `useBuildableTransportNow`, `live/liveReact.ts`) — never gating the drag itself.
- **Worker release rule** (`hud/build/placementDrag.ts`'s `releaseWorkerPlacement`): `BuildWorkers`
  has no map target, so there is nothing to raycast. The maintainer's rule — "dragging them
  anywhere outside the staging results in payment and the build command being fired" — is a
  DOM-rect check against the SAME parking drop area `getStagingDropRect()`/`dropPositionInRect`
  already hit-test the building-modal→parking drag against, inverted: a position that resolves
  INSIDE the rect (or the rect can't be read at all) is a no-op; only a genuine miss fires the
  build. This can never fire from a release that is still, functionally, "inside the modal
  fiddling with the item" — nor does it interfere with click-to-remove, which is decided entirely
  by `isClickNotDrag`'s pixel-threshold BEFORE this rule is ever consulted.
  **Count derivation**: `BuildWorkers(order, count, payment)` is submitted VERBATIM as the server
  offers it — `count` is never constructed client-side. The engine's `legalBuildWorkers` always
  offers exactly `count: 1` (`rulesEngine`'s `LegalCommandGenerator.legalBuildWorkers` javadoc:
  "count = 1 is the one representative quantity offered"), so one dragged `PlacedItem` of `kind:
  'worker'` maps to exactly one submitted `BuildWorkers` — the natural "one worker per dragged
  item" reading falls straight out of the data, not an assumption.
- **Transport release rule** (`releaseTransportPlacement` + `live/buildDrop.ts`'s new
  `resolveTransportPlacementTarget`): resolves against the SAME registered route/z-axis snappoint
  `DropTarget`s `scene/map/RouteMarkers.tsx` already exposes for the route-marker placeholder drag
  (`kind: 'slot'`) — extended with one new optional field, `routeId` (mirroring `planetId`/
  `areaIndex` on an area target), populated from the snap's own id (`route-<a>-<b>` or
  `zaxis-<planet>-<direction>`, `live/projection/galaxyLayout.ts`'s established convention).
  Structural filter, never `accepts()` — the SAME "always allow, but show it's illegal" property
  `resolveBuildPlacementTarget` has for units, so an illegal drop still reaches
  `submitBuildTransportPlacement` and gets a real toast rather than a silent snap-back. The ui
  route id is converted to a wire `RouteId` via `ProjectionIndex.routeIdByUiRoute` — the same map
  every other ui↔wire route lookup in `live/**` already uses; no ad hoc re-derivation.
- **Payment, for both** (`live/liveGestures.ts`'s new `submitBuildWorkersPlacement`/
  `submitBuildTransportPlacement`): identical composition/rollback discipline to
  `submitBuildPlacement` — `live/buildPayment.ts`'s `stagedToPaymentWire` composes the EXACT
  printed cost, `insufficient` short-circuits with a toast and no submit, and an accepted build
  `consume()`s only the spent staging (never `clear()`s the rest). Neither routes through
  `openConfirmFor` — the same deliberate deviation `submitBuildPlacement`'s header documents,
  since the payment was already composed on the map before the drag.
- **Not built, by deliberate choice given a light-verification budget**: no in-flight 3D ghost or
  route ring-highlight for a worker/transport drag (`scene/map/BuildPlacementLayer.tsx` stays
  `kind: 'unit'`-only; the route/z-axis anchor rings `RouteMarkers.tsx` already draws
  unconditionally are the only on-map affordance during a transport drag), and no
  `PendingUnit`-equivalent provisional token for a pending transport (there is no `UnitModel` it
  would represent). Both are plausible follow-ups, not defects — see
  [`10-known-limitations.md`](./10-known-limitations.md).

### 13.8.2 Follow-up fixes — payment overshoot, a covered card value, a swallowed release, and a bad drag clone

Four more defects from the same live-testing round as §13.8/§13.8.1 (branch `fix/build-payment-
parking`), none of which happened to touch this doc at the time:

- **Overpayment was rejected.** `stagedToPaymentWire` sent every staged worker verbatim, so staging
  more than a unit's printed cost produced a server-side `IncorrectResourcePayment` instead of the
  build going through. It now composes a payment matching the cost EXACTLY: per resource type it
  draws from staged cards of that type until that type's cost is met, ascending by ui card id (so
  the same staging always composes the same wire payment) — cost still comes from the
  server-projected catalog and `withPayment` still does the substitution; nothing is invented or
  hand-built client-side. Surplus workers now **stay on their cards** rather than being wiped: the
  accepted-build path used to call `buildStagingStore.clear()` unconditionally, and now
  `consume()`s only the amounts actually drawn via a new pure `consumeStaged` reducer (the
  overlay-**close** path still calls `clear()` — doc 03 §9 requires that reopening the overlay not
  resurrect stale staged workers). Insufficient staging short-circuits before submit with the
  existing "need X / staged Y" toast, rather than sending a payment known to bounce.
- **The staged-worker badge covered the resource card's own printed value.**
  `.resource-modal__card-workers--staged { left: 46% }` (added alongside the staging badge itself,
  M3/Stream C) pushes the badge's bulk into the card's top-right at the detail modal's icon size —
  exactly where the printed value digit is baked into the card art (`x ∈ [0.785, 0.844]` of the
  card, verified against the real assets). Only the STAGED badge was affected (the fixed,
  gamestate-committed badge stays far-left), which is why mock mode looked fine and it took live
  use to surface. Recentred to `x ∈ [0.178, 0.822]`, clear of the printed value; horizontal-only,
  so the top-left-anchored stacked-card reachability (§9) is untouched.
- **A faded, "click-through" build/parking panel was still swallowing a placement release meant for
  the map underneath it.** Doc 09 §6's rule for the worker/transport/building/module releases —
  "outside the parking rect AND not over any other `.hud-modal`" — was correct in principle but
  wrong against the real screen geometry: the three panels mounted during a placement drag are the
  only three `<Modal>` instances in the app, and ALL of them take `hud-modal--placement-drag`
  (`opacity: 0.18` + `pointer-events: none`) for the gesture's duration specifically so the player
  can see and aim at the board underneath — but the release-target check still measured against
  their (unfaded) DOM rects, so a release that looked like it landed on the map could still resolve
  against the panel sitting invisibly-but-still-hit-tested on top of it. Fixed in
  `hud/build/buildComposition.ts`'s `isSubmitRelease` (§13.12), which now also treats a panel
  wearing `hud-modal--placement-drag` as not-actually-there for this check.
- **The card→pool drag clone tracked the cursor with a visible offset, only in that one direction.**
  The floating clone is `position: fixed`, but any ancestor with a CSS `transform` becomes its
  containing block — and the card's badge wrapper carries `translateY(-50%)` while the worker pool
  does not, hence the one-directional asymmetry. The clone is now portaled to `document.body`, so
  its containing block is always the viewport regardless of which direction the drag started from
  — the root cause, not a compensating pixel offset.

Two smaller notes from the same round: the worker-staging pool gained an upper clamp it had
deliberately lacked since Iteration 4 (staging more workers than `workers.available` is now refused
at the UI layer — "you don't physically have this worker" is an affordance limit, not a rules
judgement the server needs to adjudicate, and `ResourceCardState` carries no per-card capacity to
clamp against, so only the pool total is enforced); and a report that staging didn't count with no
active Build order could not be reproduced as a data-flow bug (every gate in the chain is
turn-agnostic by construction) — the one real contributor found and fixed was the pool-exhausted
state having been folded into the tile's functional `disabled` prop, which could brick the whole
drag gesture rather than merely refuse its result, the same "always allow, but show it's illegal"
violation as §13.8's drag-gate fix. Exhaustion is now purely visual.

### 13.9 Known limitations / not yet real

- **No per-track building-purchase affordance.** The modal drags *units* out of a track; there is
  no tile for purchasing the building itself (`PurchaseBuildingOrModule`) or its module slots —
  unaffected by Iteration 4.
- **No per-item reposition UI.** A placed item can be removed (click) but not dragged again to a
  new position within the staging once dropped — only the initial drop position is settable;
  unaffected by Iteration 4.
- **The one-frame pending→real gap** (item 5, §13.8) — architecture-consistent, not a defect; see
  [`10-known-limitations.md`](./10-known-limitations.md).
- **The internal `crystal` → `mineral` identifier rename is deferred** (item 4) — every
  user-visible string says "Minerals" (`resourceLabels.ts`), but the internal `ResourceType` id,
  CSS classes, asset paths, and fixtures still say `crystal` (297 occurrences across 29 files),
  deliberately deferred as pure churn — see [`10-known-limitations.md`](./10-known-limitations.md).

### 13.10 Iteration 5 — per-level building marker art, module art, and two more asset-pipeline findings

Ground laid for the Build overlay's step-driven Units → Buildings/Modules → Base flow (doc
`09-build-overlay-step-flow.md` §3.2-§3.4) — the step flow itself, the drag/placement paths, and
the Base page are separate work; this covers only the art lookups and the pipeline additions they
needed.

**Per-(building, level) marker art.** `buildTrackIcons.ts`'s `buildingMarkerFile` only ever
resolved a track to its highest-level marker (`Barracks -> barracks3.jpg`); the Buildings page
needs the level actually on offer (`legal-commands`' `PurchaseBuildingOrModule`). New
`buildingMarkerFileForLevel(buildingName, level)` (same file) adds a hand-verified
`BUILDING_MARKER_STEM` table (printed name -> `{race, stem}` — none of the nine stems is a
mechanical transform of the printed name: `Robotics Bay -> robo`, `Queen's Nest -> queensnest`,
`Spawning Pool -> spawningpool`, `Gateway -> gate`) and cross-checks the resulting `stem+level`
filename against `buildAssets.ts`'s existing `RACE_BUILDING_MARKER_FILES`. Returns `''` for a
`BuildingType.FIRST`-track level 1 (Barracks/Gateway/Spawning Pool) — pre-installed free at faction
choice, never purchased, so no marker art was ever printed for it — matching every other
degrade-gracefully resolver in this file. `buildTrackIcons.test.ts` cross-checks every (building,
level) the real base-game catalog (`CatalogFixtures.buildings()`) can offer against the on-disk
files under one leader's `marker/buildings/` per race, both directions (every resolved file exists
on disk, and every on-disk file is reachable from some (buildingName, level) pair).

**Module art.** New `src/hud/build/moduleMarkerIcons.ts`: the three base-game `ModuleType`s'
marker filenames (`SUPPLY -> supplymodule.jpg`, `AIR_SUPPORT -> airsupportmodule.jpg`,
`RESEARCH_AND_DEVELOPMENT -> goldmodule.jpg`, maintainer-confirmed) via `moduleMarkerFile(race,
moduleType)`. `assistmodule`/`offensivemodule`/`defensivemodule` on disk are Brood War
(`MOD-BW-*`, engine M12) and have no `ModuleDefId` this (M11.6) engine would ever offer, so they
are deliberately absent from the table. Zerg ships no `supplymodule.jpg` at all (verified with
`ls` against both Zerg leader dirs) — matching `MOD-BG-020` (Zerg have no Supply module) — so
`moduleMarkerFile('zerg', 'SUPPLY')` returns `''` as a real signal, and
`moduleMarkerIcons.test.ts` asserts that directly rather than skipping the case. `buildAssets.ts`
gained the matching raw-copy resolvers (`moduleMarkerFilesForLeader`/`moduleMarkerSourceFile`/
`moduleMarkerArt`, wired into `prep-assets.mjs` beside the building-marker copy step) — RAW copy
only, see the next item for why.

**Asset-pipeline findings (§3.4).**
- `Trapezoid.obj` (the building-marker model) was not yet in `prep-assets.mjs`'s `MODEL_FILES` —
  added; `square.obj` (module/base) was already present.
- **Module and base marker jpgs are confirmed TWO-SIDED**, like the building markers — measured by
  decoding pixels (`sharp` + `rowLuminanceMeans`), not assumed from the "1024×1024" size. Same
  visual convention as the buildings (a top SQUARE face, a bottom HEXAGONAL face, a colour-bar
  border) but a DIFFERENT seam signature: the gap between the two faces is the leader's own
  colour-bar hue (measured luminance 28.3 for one leader's blue), not the buildings' near-black
  gap, so `buildArtCrop.mjs`'s existing `detectSeam` (tuned for `SEAM_LUMINANCE_THRESHOLD = 16`)
  does not fire on it, and a naive higher threshold produced wildly different, unreliable band
  heights per leader/race when tried experimentally (76px to 314px, and null for two of six
  leaders) — exactly the failure mode the order-marker work hit three times. Rather than guess,
  this pass copies the RAW two-sided scans only (`moduleMarkerFilesForLeader` above; `base.jpg`'s
  raw copy already existed via `baseMarkerAssets.ts` and is untouched) and leaves a processed
  `moduleMarkerFrontArt`-equivalent as flagged follow-up work — real, per-leader visual measurement
  in the shape of `buildArtCrop.mjs`'s own `BUILDING_FRONT_OVERRIDE` table, not a mechanical port of
  the building thresholds. See `moduleMarkerIcons.ts`'s trailing doc comment for the full
  measurement. **Whoever wires an actual tile/model for the Modules or Base page must not point it
  at these raw files directly** — that would repeat the doubled-image defect this codebase has
  already fixed three times for buildings.

### 13.11 Iteration 5, Stream 8 part B — the step-driven flow (Units → Buildings/Modules → Base)

Builds on §13.10's art groundwork with the actual page machinery (doc
`09-build-overlay-step-flow.md` §1/§2/§8). **Live-only** (§8 below) — mock mode is untouched.

**§1 — the page IS `Frame.BuildFrame.step`, never a local counter.** `src/live/buildStepFlow.ts`'s
`buildPageForStep(view: WirePlayerView): BuildPage | null` reads `topFrame(view)` and returns its
`step` when the top frame is a `BuildFrame`, else `null`. No page state is kept anywhere else. Three
things fall out for free, exactly as the doc predicts:

- **`BLD-BG-070`'s skip.** A player with no base on the active planet gets a `BuildFrame` that opens
  directly at `UPGRADES` — the derived page is `UPGRADES` from the first render, no special case.
- **"Is a base allowed?"** is never predicted. The Next-step button (below) just submits whatever
  `PassBuildStep` is legal and lets the next re-seed answer: a `BuildFrame` still open at `BASE` ⇒
  the Base page renders; no `BuildFrame` at all ⇒ the order closed.
- **The console and this overlay can't disagree** — both read the same wire frame.

**Partially superseded, on purpose, by §13.21 below (Iteration 6, Stream J3).** The page
DERIVATION described here is unchanged and still current (as widened by §13.15); what has since
changed is the Units page's own CONTENT — its three-way track-tab selector was removed and replaced
by the full per-race roster with a locked/unlocked state per unit. Read this section for the
step-driven page machinery, §13.21 for what page 1 now contains.

`BuildingModal.tsx` renders one of three page bodies off this value (falling back to the Units page
when `page` is `null` — composing the cart is a client-only action either way, unaffected by
legality, so there's no reason to invent a fourth "no order" page for that specific case):
`UnitsPage` (the pre-existing content, unchanged), `BuildingsModulesPage`, and `BasePage`. The
latter two are **deliberate placeholder seams** — a `TODO(doc 09 §3)` / `TODO(doc 09 §4)` body,
nothing more — for the sibling stream that owns the Buildings/Modules tile content + drag (§3.1/3.5,
not built here) and the Base tile + drag-to-area `BuildBase` (§4, not built here).

**§2 — the Next-step button.** Rendered at the bottom of the Building modal's right panel, on every
page, live-mode-only:

- **Matcher** (`matchPassBuildStep`, `src/live/commandBridge.ts`): presence-only, exactly like
  `matchBuildWorkers` — filters `legal` to `@type === 'PassBuildStep'` and nothing else. No field of
  the command is inspected or reconstructed, which is what makes the M10.4 `useSpecialDiscount`
  sequencing hazard (doc 09 §7 — a codec that 400s on a missing OR extra field) a non-issue for this
  path in either direction.
- **Submit** (`submitPassBuildStep`, `src/live/liveGestures.ts`): fire-and-forget, mirroring every
  other map gesture in that file — `PassBuildStep` has no `editable` aspect, so `submitAndReport`
  always takes the direct-submit branch.
- **Gating**: `useCanPassBuildStep()` (`src/live/liveReact.ts`) is a presence-check over
  `matchPassBuildStep(legal).candidates` — the button is `disabled`, never removed from the DOM,
  when nothing is legal (not your turn, no open `BuildFrame`).
- **On resolution**: nothing here advances the page — that's §1's re-derivation once the next
  re-seed lands. A rejection surfaces through the existing `LiveToasts`/`formatRejection` path
  (`reportOutcome`, already wired into `submitAndReport`) with the page exactly where it was; there
  is no optimistic advance to roll back.

**§2.1 — clearing between steps.** `handleBuildStepChange(prevPage, nextPage, actions): boolean`
(`buildStepFlow.ts`) is the pure trigger: it compares the two derived pages and, on any difference —
including `null` on either side — calls `clearItems`/`clearPending`/`clearStaging` and returns
`true`. It is **deliberately blind to where the change came from**: the same function fires
identically whether the transition was this session's own Next-step click, a step passed from the
console, or another of the player's own seats moving the same order — there is no click-handler
dependency to prove. `BuildOverlay.tsx` wires it up as an effect keyed on `page` (from
`useBuildPage()`), not on the button's `onClick`, seeded with the FIRST observed page (not `null`)
so mounting on an already-open step never fires a spurious clear — `buildStore.openOverlay`'s own
"cart deliberately NOT cleared on open" contract (§13.4) stays true. The third clear
(`buildStagingStore.clear()`) is the one worth calling out explicitly: a staged-but-uncommitted
worker is an unspent payment, and carrying it across a step boundary would silently fund whatever
gets built next with resources the player staged for something else. The modal says so in a
one-line note next to the button ("Advancing clears the staging and un-stages any workers —
nothing carries between Build steps") rather than letting it happen silently. A transition INTO "no
`BuildFrame` at all" also closes the whole overlay (`BuildOverlay.tsx`'s same effect, not a second
one) — §1's "the order closed" case.

> **Superseded (maintainer, after Iteration 16):** *"the staging area should no longer
> automatically be cleared eg. when advancing the build step."* `handleBuildStepChange` now only
> drops a pending map placement; the cart and the staged workers both survive every step change
> (closing the overlay still returns staged workers to the pool). The worry above, staged workers
> funding the next step's build, is answered by making the carry-over visible rather than
> impossible: the workers stay on their cards, Requested counts only the current step's items
> (`hud/build/buildStepItems.ts`), and the Next-step button asks for confirmation while anything
> staged still belongs to the current step (`hud/build/advanceConfirm.ts`). The resource
> overview's Auto toggle (`autoAllocateWorkers`, `hud/build/buildResources.ts`) re-stages workers
> for the current step's items whenever they change, and the current step is shown at the top of
> the Staging panel and under the top bar's phase strip (`hud/build/BuildStepIndicator.tsx`).

**§8 — mock mode gate.** `useBuildPage()`/`useCanPassBuildStep()` both check `useIsLiveMode()` at
their own entry (hookup guide §3.4) and return `null`/`false` unconditionally when not live — NOT
inferred from `wireView`/`legal` being absent, because `liveStore.clear()` is not yet called on
every live-mode exit (`liveStore.ts`'s own header), so a stale `wireView` could otherwise leak a
false page into mock mode. `BuildingModal.tsx` ALSO checks `useIsLiveMode()` directly at its own
component entry to decide whether the Next-step button exists in the DOM at all (not merely whether
it's `disabled`) — mock mode never had a step to pass, so there is no button to disable there, only
one to omit.

**Tests**: `src/live/buildStepFlow.test.ts` (`buildPageForStep` against every `BuildPage` value plus
the no-frame-open and BLD-BG-070-skip cases; `handleBuildStepChange`'s trigger condition, including
a transition modeling a change with no button click anywhere in the call), `matchPassBuildStep`'s
cases in `src/live/commandBridge.test.ts`, and `submitPassBuildStep`'s cases in
`src/live/liveGestures.test.ts`.

**Not built here** (left for the sibling stream, per doc 09's split): the Buildings/Modules tile
content + drag-to-purchase (§3.1/§3.5), the Base tile + drag-to-area `BuildBase` (§4), the
`buildComposition.ts`/`buildCost.ts`/`placementStore.ts`/`placementDrag.ts`/`liveGestures.ts`
data-model additions for the two new `PlacedItemKind`s (§5), `isSubmitRelease` (§6), and payment
composition for the new gestures (§7, unchanged — reuses the existing staging store as-is).

**[sc-boardgame/ui-browser#9] `buildSpecialOrderInfo`, a small addition on top of this step-flow
machinery.** `buildStepFlow.ts` gained a second pure query alongside `buildPageForStep`,
`buildSpecialOrderInfo(view)`: whether the currently open `BuildFrame` is a SPECIAL order and
whether its `SPO-BG-060` one-resource discount has already been claimed this order
(`frame.order.special`/`frame.specialDiscountUsed`, both already on the wire since M10.4, just
never read here before). It shares `buildPageForStep`'s exact "own order only" guard
(`top.order.owner === view.player`) and returns `null` under the identical conditions, so a caller
gating on `page !== null` and this together can never disagree. `liveReact.ts`'s
`useBuildSpecialOrderInfo` hook wraps it with the same live-mode gate `useBuildPage` uses;
`BuildingModal.tsx` renders a one-line note ("special order — one resource ... may be paid one
less, once" / "the one-resource discount for this order has already been used") right below the
modal's title whenever it's non-null and `special`. Additive and live-only: an ordinary
(non-special) order, or mock mode, renders nothing new at all.

### 13.12 Iteration 5, Stream 8 part C — Buildings/Modules/Base tile content, purchase/placement, and `isSubmitRelease`

Finishes doc 09: everything part B's own "not built here" list named, plus the two extra items
handed to this pass (the `order.owner` concern, and the two-sided art follow-up).

**§3.1 — tile lists sourced from `legal`, never the catalog.** `commandBridge.ts` gained two
enumerations, mirroring `buildableUnitDefIds`'s existing shape: `purchasableBuildingsFromLegal(legal)`
(distinct `BuildingDefId`s with a legal `PurchaseBuildingOrModule` right now) and
`purchasableModulesFromLegal(legal)` (distinct `{race, type}` `ModuleDefId`s). Both are pure
enumerations over `legal` — no level/race/space-cap check anywhere in either function, which is the
whole point: `BLG-BG-030/040`'s "one level above current, own race only" and `MOD-BG-010`'s module-
space cap are enforced entirely by what the server chooses to put in `legal`. `live/liveReact.ts`'s
`useBuildingsOnOffer()`/`useModulesOnOffer()` wrap them reactively (live-only, `[]` in mock mode);
`hud/build/BuildingModal.tsx`'s `BuildingsModulesPage` renders one `<ImageTile>` per entry (§11.1's
decision — flat art in the modal, a real model in the parking canvas) with its catalog-sourced
printed name/level/cost (`Catalog.buildings`/`Catalog.modules`, new maps — see §5 below) for DISPLAY
only, and the doc's required empty states ("no buildings/modules available this order") when a
section is empty. The mandatory test ("a track at max level and a full module space both render as
absent, no client-side filtering") is exactly this: those cases produce an empty `legal` slice, and
the enumeration functions have no code path that could special-case them even if it wanted to.

**§3.4/§4 — the two-sided art, resolved differently for the model vs. the flat tile.** Part A's
`moduleMarkerIcons.ts` flagged module/base marker jpgs as confirmed two-sided with no verified crop,
and warned against painting them onto a model "as if it were correct." Investigating further found
this codebase already has the right technique for exactly this shape: `scene/map/tokens/
BaseMarker.tsx`/`useBaseMarkerModel.ts` already paint the same two-sided `base.jpg` onto `square.obj`
correctly, because `square.obj` is AUTHORED with a packed UV — its top/bottom REAL geometric faces
each point at one half of a front/back-stacked image already. The defect the warning was guarding
against (a doubled/squished image) only happens when code REASSIGNS a naive full-bleed UV onto a
packed asset (`useZAxisMarkerModel.ts`'s own fix for a genuinely single-faced family) — trusting the
authored UV, as `useBaseMarkerModel` already does, is the correct fix, not a repeat of the mistake.
`hud/build/buildModels.tsx`'s new `PackedMarker` component reuses `useBaseMarkerModel` VERBATIM
(its name is a historical artifact of its first caller, not a restriction on what it may texture)
for `square.obj` (modules and base) and for `Trapezoid.obj` (buildings) — the latter independently
verified by inspecting `Trapezoid.obj`'s own `vt` coordinates: a ~9%-of-height band near v=1 is
excluded from BOTH its real faces' UV, matching this codebase's own measured building-marker
colour-bar height almost exactly, strong evidence the model was authored for this exact source
family. So the parking-canvas 3D model for all three kinds now correctly uses the RAW, uncropped
scan (`buildingMarkerArt`, NOT `buildingMarkerFrontArt` — that processed crop is for the flat
tile only, see below).

The FLAT modal tile (buildings/modules/base — §11.1's `<ImageTile>`) has no packed-UV geometry to
exploit, so THIS pass did NOT attempt a new, unverified crop for modules/base there (the effort/risk
of a rushed hand-measurement pass across six leaders was judged not worth it, and doc 09 itself
offers "render honestly" as the alternative to a hand-verified crop table). Buildings alone had a
real, already-shipped crop (`buildingMarkerFrontArt`, Iteration 4) and used it; modules/base showed
the RAW, uncropped, two-sided scan on the flat tile — a real, visible imperfection, honestly
documented rather than covered by a guessed-and-possibly-wrong crop.

**UPDATE (Iteration 5 follow-up).** The hand-measurement pass this section deferred is done.
`src/hud/build/moduleBaseFrontCrop.ts` records a hand-verified per-(leader, file) front-band crop
for all 22 real module/base files, measured the same way as `BUILDING_FRONT_OVERRIDE` — and, unlike
the earlier failed higher-threshold detector retry (§3.4/§4's opening paragraph above), the
measurement turned out reliable: every file has a pair of flat, matching-luminance border bands
bounding the front face, visually spot-checked one file per race plus the one resolution outlier
(`jimraynor/airsupportmodule.jpg`, 2048×2048). `buildAssets.ts`'s `moduleMarkerFrontArt` /
`baseMarkerAssets.ts`'s `baseMarkerFrontArt` mirror `buildingMarkerFrontArt` exactly (crop, trim,
alpha-key, resize, wired into `scripts/prep-assets.mjs`), and `BuildingModal.tsx` now renders those
instead of the raw scan for modules/base too — degrading to the raw scan only if a future file were
ever added without a fresh measurement pass (none exists today). See `10-known-limitations.md` for
the resolved entry, and `moduleBaseFrontCrop.ts`'s own header for the full account.

**§4 — the Base page.** One tile, `base.jpg` (`marker/modules/`, via the pre-existing
`scene/map/tokens/baseMarkerAssets.ts`) on `square.obj`. Unlike buildings/modules, a base has a map
target: `live/buildDrop.ts` gained `resolveBasePlacementTarget` — a thin, honestly-named wrapper
around the SAME shared search `resolveBuildPlacementTarget` uses (`findBuildDropTarget(..., false)`;
the `unitDefId` parameter that search takes is only ever read on the `requireAccepts: true` branch
neither base nor unit-placement's `false` branch takes, so passing `''` there is genuinely inert).
`live/liveGestures.ts` gained `submitBuildBasePlacement`, unit-shaped exactly like
`submitBuildPlacement`. The Base page tile itself carries no `legal`-presence gate of its own — like
every other parked kind, the drag is "always allow, but show it's illegal" (the established
`parkingDraggability.ts` rule), and the engine is the sole legality authority at submit time
(`NoFriendlyUnitInArea`/`BaseAlreadyOnPlanet`/`BaseAlreadyBuiltThisOrder`/`AreaOccupiedByEnemy`).

**§5 — the data model: a discriminated payload, not a stringified id.** `buildComposition.ts`'s
`PlacedItemKind` gained `'building' | 'module' | 'base'`; `PlacedItem` gained `buildingDefId?:
string` and `moduleDefId?: {race, type}` — kept as REAL typed fields (mirroring the pre-existing
`unitDefId?` convention on the same interface), never a stringified composite id, which is the
doc's actual concern about a `ModuleDefId` (a `{race, type}` composite — stringifying it invites
exactly the id-space split a previous iteration postmortemed). `state/placementStore.ts`'s
`PlacementDrag` — already a true discriminated union — gained matching `'building'/'module'/'base'`
variants, each capturing its printed cost at drag-start (mirrors the pre-existing `worker`/
`transport` convention). `engine/types.ts` gained `BuildingCatalogEntry`/`ModuleCatalogEntry` and
`Catalog.buildings`/`Catalog.modules` (keyed by `BuildingDefId`/`moduleCatalogKey(race, type)`) —
LIVE-projected by `projectCatalog.ts`'s two new functions, empty `{}` in mock mode (doc 09 §8).
`buildCost.ts`'s `itemCost`/`totalCost` gained the two new `BuildItem` kinds and two new required
params (`buildings`, `modules`) to resolve them — `base`'s cost needed no new lookup at all
(`RaceBuildCosts.base` already existed). `placementDrag.ts` gained `releaseBuildingPlacement`/
`releaseModulePlacement` (worker-shaped — no map target) and `releaseBasePlacement` (unit-shaped —
raycast); `commandBridge.ts` gained `matchPurchaseBuildingOrModule`/`matchBuildBase`, both
presence-only structural filters with no legality logic, following every other matcher's shape.

**§6 — `isSubmitRelease`, and the decision taken.** Doc 09 flagged a real inconsistency: the
maintainer's decision for the two new kinds ("only a release over the map submits; over another
modal snaps back") is stricter than the shipped worker/transport rule (fires on ANY release outside
the parking rect, including one over the Resources or Building modal). **The recommendation was
taken: align them.** `buildComposition.ts`'s new `isSubmitRelease(parkingRect, otherModalRects, x,
y)` is the one pure predicate (colocated-tested); `placementDrag.ts`'s `isSubmitReleaseNow` is its
impure DOM-reading wrapper (finds the staging modal's own `.hud-modal` ancestor to exclude, guarded
for the `node` vitest environment where `document` doesn't exist at all). It now gates `worker`,
`transport` (a NEW gate — that release previously ran its raycast unconditionally, and a ground
raycast doesn't consult the DOM at all, so a release visually over another modal could still hit
whatever scene target happened to sit underneath it), `building`, and `module`. `unit`/`base` are
UNCHANGED (still pure raycast, no rect gate) — doc 09 §6 names only the four; a raycast-resolved
area drop already requires landing on a real registered target, which a DOM modal essentially never
overlaps for those two. **This is a small, strictly-safer behaviour change to two shipped paths**
(fewer releases fire, never more) — called out here and in `10-known-limitations.md`, per the doc's
own instruction, rather than slipping it in silently.

**§7 — payment, unchanged.** Both new submit functions (`submitPurchaseBuildingOrModulePlacement`,
`submitBuildBasePlacement`) follow the exact `stagedToPaymentWire` → `withPayment` → `submitDirect`
→ `buildStagingStore.consume(spent)` sequence every other placement gesture already uses, and submit
the offered command VERBATIM (never hand-building the field list) — so the M10.4 `useSpecialDiscount`
sequencing hazard doc 09 flags is a non-issue in either landing order.

**The `order.owner` concern (handed over by part B, resolved here).** `flow.stack` is GLOBAL game
state — `topFrame(view)` returning a `BuildFrame` does not mean it is the VIEWER's own. Confirmed
reachable: `BuildableUnits.tsx`'s "Build" button opens the overlay with no gate at all (not on whose
turn it is), so a player can have their own idle overlay open while a DIFFERENT player's Execution
turn is actively resolving that player's own Build order — every client shares one re-seeded
`wireView`, so the bystander's overlay would otherwise silently walk that other player's steps in
lockstep. Fixed in `buildStepFlow.ts`'s `buildPageForStep`: it now also requires `top.order.owner
=== view.player` (both public, un-redacted fields — only which PLANET a face-down order sits on is
withheld, an unrelated memory element) before returning a page, mirroring `commandBridge.ts`'s own
`viewerOwnsTopOrder` shape. One extra `if`, no client-side rulebook — reading a public field the
wire already provides. Tested in `buildStepFlow.test.ts`.

**Known limitation, not fixed here.** The parked `building`/`module`/`base` items in the parking
canvas do NOT get the inert/warning-tint presence check unit/worker/transport items have
(`useBuildableNow`/`useBuildableWorkersNow`/`useBuildableTransportNow`'s per-kind equivalent) — a
deliberate scope trim (a purely cosmetic hint, not a correctness gap: the drag is always allowed
either way, and the server remains the sole legality authority at submit time regardless). See
`10-known-limitations.md`.

**Tests**: `buildComposition.test.ts` (`isSubmitRelease`, the new `PlacedItemKind`s'
`placedItemsToBuildItems` projection), `buildCost.test.ts` (`buildingCost`/`moduleCost`, the grown
`itemCost`/`totalCost`), `commandBridge.test.ts` (`matchPurchaseBuildingOrModule`, `matchBuildBase`,
`purchasableBuildingsFromLegal`/`purchasableModulesFromLegal`), `liveGestures.test.ts`
(`submitPurchaseBuildingOrModulePlacement`, `submitBuildBasePlacement`), `buildDrop.test.ts`
(`resolveBasePlacementTarget`), `placementDrag.test.ts` (the three new release rules, plus the
worker/transport tests updated for the `isSubmitReleaseNow` gate), `projectCatalog.test.ts`
(`projectBuildingCatalog`/`projectModuleCatalog` via the new `Catalog.buildings`/`Catalog.modules`,
`uiRaceToWireRace`/`wireRaceToUiRace`), and `buildStepFlow.test.ts` (the `order.owner` guard).

**Could not verify without a running server**: which of a `PackedMarker`'s two real geometric faces
ends up visibly "up" in the parking canvas (the model's own authored UV was inspected/reasoned about
statically, not confirmed by looking at a rendered frame) — a cosmetic follow-up if wrong (a
one-line rotation), not a data-integrity issue; and the whole flow's actual look/feel, which doc
09 §9 itself says only a screenshot pass against a real server can confirm.

### 13.13 Iteration 6, Stream D2 — the modals no longer overlap the bottom bar

Docs `.../iteration6/06-build-resource-modal-fixes.md` §2. Two small, independent fixes, both
file-disjoint from D1 (§13.14) and from every other Iteration-6 stream — a two-constant edit plus
one new CSS var, with no component change (`ModalPlacement` already had a `bottom` field; `Modal.tsx`
already spread it into the inline style).

**Superseded, on purpose, by §13.20 below (Iteration 6, Stream J2).** Everything in THIS section
about `RESOURCE_BUILD_PLACEMENT`'s and `BUILDING_PLACEMENT`'s exact numbers stays historically
accurate for what D2 shipped, but the widths/positions have since moved again — `BUILDING_PLACEMENT`
is also renamed `INVENTORY_PLACEMENT`. §13.20 is the current as-built account of all three panels'
geometry; read this section for the bar-aware-bottom-edge MECHANISM (still unchanged), not for the
current numbers.

**The measured problem.** The bottom bar sits `position: fixed; bottom: 0; height: var(--bottom-h)`
(`--bottom-h: clamp(120px, 16.5vh, 200px)`), so its own top edge sits at `100vh - var(--bottom-h)` ≈
83.5vh in the clamp's linear range. `BUILDING_PLACEMENT` and `RESOURCE_BUILD_PLACEMENT` used to
specify a flat `top: 2.5vh; height: 92vh`, putting their bottom edge at 94.5vh — roughly 11vh past
the bar's top edge, overlapping the hand, draw/discard piles, faction logo and compact resource
summary exactly as reported. `PARKING_PLACEMENT` (the Parking-space/Staging modal, `top: 2.5vh;
height: 42vh` ⇒ bottom edge 44.5vh) was already clear of the bar and is **deliberately untouched by
this fix** — Stream J (doc 12 §2.2) re-tiles and renames it later, on purpose, and D2 must not
pre-empt that. The standalone resource modal (`Modal`'s own default placement, no `placement`
override — reached only when the build overlay is closed) used `top: var(--modal-inset)` (16px) +
`height: var(--modal-h)` (a flat `80vh`), which *just* cleared the bar at common viewport heights but
had no margin at all and would overlap it outright on a short window.

**The fix: anchor the bottom edge to the bar, don't guess a height.** The brief is explicit that only
the bottom was wrong, so `top: 2.5vh` stays unchanged for both fixed-side panels. A new shared CSS var
(`src/index.css`) computes a bar-aware safe bottom inset once, so every consumer can't drift apart and
a future change to `--bottom-h` propagates automatically:

```css
--hud-safe-bottom: calc(var(--bottom-h) + 8px);   /* bar height + a small breathing gap */
```

`buildLayout.ts`'s `BUILDING_PLACEMENT`/`RESOURCE_BUILD_PLACEMENT` each drop their fixed `height` and
instead set:

```ts
bottom: 'var(--hud-safe-bottom)',
height: 'auto',   // REQUIRED — see the trap below
```

**The trap, and why `height: 'auto'` is not optional.** `.hud-modal` (`Modal.css`) hard-codes
`height: var(--modal-h)`. A placement that supplies `bottom` but leaves `height` undefined produces
`style.height === undefined`, so the CSS height silently wins and, with `top` also set, `bottom` is
simply ignored — the modal would render exactly as tall as before and the fix would look like it
silently didn't work. `height: 'auto'` in the placement object is what actually hands control to
`top`/`bottom`. `src/hud/build/buildLayout.test.ts` (new) pins both placements against this trap
directly, plus a negative check that `PARKING_PLACEMENT` carries no `bottom` field and keeps its
original fixed `42vh` height.

**The standalone resource modal, deliberately included (open assumption 3, docs .../iteration6/
README.md §5).** `index.css`'s `--modal-h` — the default height a `Modal` renders at when its caller
passes no `placement` at all — is now bar-aware too, for the same reason: `--modal-h: calc(100vh -
var(--modal-inset) - var(--hud-safe-bottom))`. **This is a real behaviour change beyond the literal
ask**, and it affects every `Modal` consumer with no `placement` override — today that is only the
standalone resource modal (`ResourceSummaryPanel.tsx` passes `RESOURCE_BUILD_PLACEMENT` only while
the build overlay is open, and no placement — hence the default — otherwise). It is the correct fix
for a modal that had no bottom margin at all and would visibly overlap the bar on a short window;
recorded here explicitly rather than landing silently, per the plan's own instruction.

**Content still fits — reasoned, not yet screen-verified here.** `.hud-modal__content` is already
`flex: 1 1 auto; min-height: 0; overflow: auto`, so the ~11vh of lost height scrolls rather than
clips if it doesn't fit; that is a regression in its own right for a panel the player drags *out of*,
per doc 06 §2.4. This pass changed only layout constants, touched no content, and did not drive a
real/dev server to confirm on screen — the on-screen check (Building modal's track tabs + unit tiles,
Resource modal's card grid + worker pool, at 16:9 and on a short window) is folded into the
iteration's own live-verification pass (doc 05 §4, step 10), not repeated here as a separate claim.
The staging→map drag band (`buildLayout.ts`'s header comment, roughly `x ∈ [30vw, 68vw] × y ∈ [45vh,
100vh]`) is unaffected by a height change — shortening the two side panels only *widens* it.

**Tests**: `src/hud/build/buildLayout.test.ts` (new — the `bottom`/`height: 'auto'` pair on the two
fixed placements, `top` left unchanged, and the `PARKING_PLACEMENT` negative check).

### 13.14 Iteration 6, Stream D1 — the overlay opens itself when a Build order executes

Docs `.../iteration6/06-build-resource-modal-fixes.md` §1. Independent of D2 (§13.13); a one-line
addition to an existing effect, the cheapest item in the iteration.

**Before this.** The overlay opened only from the bottom-bar **Build** button
(`hud/bottom/BuildableUnits.tsx`'s `openBuildOverlay = useBuildStore((s) => s.openOverlay)`).
Executing a Build order on the map opened nothing — the player had to go find and click the button
themselves, even though §13.11 already derives the overlay's visible PAGE from the live wire view's
`Frame.BuildFrame.step` the moment a Build order is open.

**The fix: make the existing step-change effect symmetric.** `BuildOverlay.tsx`'s effect (§13.11
§2.1) already ran `handleBuildStepChange(prev, page, ...)` on every derived-page change and, on a
real transition landing at `page === null`, closed the overlay (the order closed). The new
`buildStepFlow.ts` function `buildOverlayLifecycleAction(prevPage, nextPage, changed):
'open'|'close'|'none'` names both halves of that same decision from one (prev, next, changed)
observation: `'close'` on a real transition into "no page" (unchanged behaviour), and `'open'` on a
real transition FROM "no page" TO some page — a fresh Build order just opened for this viewer. The
component now calls `openOverlay()` on `'open'` exactly as it already called `closeOverlay()` on
`'close'`.

**Three properties fall out for free, mirroring doc 06 §1.2:**

1. **It fires on a real transition only** (`changed`), never on steady state. Dismissing the
   overlay with its own `×` while the Build order stays open does not change the derived `page`, so
   `changed` is `false` and neither branch fires — the overlay does not spring back. This is the
   regression an auto-open most invites, and it is pinned by
   `buildOverlayLifecycleAction`'s own tests (below), not left to be discovered live.
2. **The resource modal comes along automatically, no second change needed.** `BuildOverlay.tsx`'s
   OTHER effect (Iteration 4, item 1) already opens the resource detail modal
   (`uiStore.openResourceModal('build')`) whenever `open` becomes `true` and closes it on cleanup —
   so `openOverlay()` alone satisfies both halves of "build and resource overview modal open
   automatically."
3. **Mock mode is untouched.** `useBuildPage()` returns `null` unconditionally in mock mode (gated
   at the hook's own entry via `useIsLiveMode()`), so `prevPage`/`nextPage` are always both `null`,
   `changed` is always `false`, and `buildOverlayLifecycleAction` never returns anything but
   `'none'` there.

**The mount-time ordering caveat, made explicit.** `prevPageRef` (§13.11 §2.1) is seeded with the
FIRST observed page, not `null`, so mounting onto an already-open Build step is never mistaken for a
transition — this is what makes property 1 above hold on every render, including the first. One
documented consequence: **a player who reloads the browser mid-Build-order does not get an
auto-open**, because from this component's first render there is nothing to compare against. That is
an accepted trade-off (the Build button still opens the overlay manually; auto-reopening a modal
under a player who just reloaded would be its own annoyance), not an oversight, and it is pinned by
a test rather than left for a future reader to "fix" back into the spring-back bug property 1 avoids.

`<BuildOverlay/>` is confirmed mounted unconditionally by its parent
(`hud/bottom/BuildableUnits.tsx` renders it as a plain sibling of the tile grid, never behind an
`if`) — required for this effect to observe a step change while the overlay is currently closed,
which an auto-*open* needs and an auto-*close* (already open, by definition) never had to.

**Tests**: `src/live/buildStepFlow.test.ts`'s new `describe('buildOverlayLifecycleAction', ...)` —
the `null → 'UNITS'` (and other pages) open case, steady-state non-open, page-to-page transitions
staying `'none'`, the `'UNITS' → null` close case unregressed, the mock-mode always-`null/null/false`
case named explicitly, and the mount-with-a-page-already-open (`prevPageRef` seeding) case.

### 13.15 Iteration 6, Stream H1 — the page cursor generalizes: `BuildPage` → `OverlayPage`

The overlay stops being Build-only (doc `.../iteration6/10-technology-purchase.md` §2). A Research
order's own `TECHNOLOGY` step (`ResearchStep`, M10.2) now drives the SAME overlay through the SAME
page-cursor machinery §13.11 built for the Build order's three sub-steps — no new subsystem, one
more page.

**The type.** `src/live/buildStepFlow.ts`'s `BuildPage` (`'UNITS' | 'UPGRADES' | 'BASE'`) widens to
`OverlayPage` (`'UNITS' | 'UPGRADES' | 'BASE' | 'TECHNOLOGY'`). `buildPageForStep(view)` widens to
`overlayPageForFrame(view)`, whose derivation now branches on the top frame's `@kind`:

```ts
export type OverlayPage = 'UNITS' | 'UPGRADES' | 'BASE' | 'TECHNOLOGY'

export function overlayPageForFrame(view: WirePlayerView): OverlayPage | null {
  const top = topFrame(view)
  if (!top) return null
  if (top['@kind'] === 'BuildFrame' && top.order.owner === view.player) return top.step
  if (top['@kind'] === 'ResearchFrame' && top.order.owner === view.player) {
    return top.step === 'TECHNOLOGY' ? 'TECHNOLOGY' : null
  }
  return null
}
```

Three invariants carried over unchanged from §13.12's `BuildFrame`-only version, now proven for
BOTH frame kinds by `buildStepFlow.test.ts`'s additive Iteration 6 cases: the `order.owner ===
view.player` guard (§13.12's "bystander" concern, replicated for `ResearchFrame`); reading only the
innermost `topFrame`, never a `findFrame` scan; and returning `null` — never a page — for
`ResearchStep.COMBAT_CARDS` (the Commands-area prompt, a sibling Iteration-6 stream) and
`SPECIAL_CAPABILITY` (a mandatory two-way choice with its own UI, not a purchase).

**What this widening gets for free**, with zero code beyond the derivation above: the auto-open
lifecycle (§13.14's `useOverlayPage()`-keyed effect in `BuildOverlay.tsx` — the open half; §13.11
built the page-cursor derivation and the auto-close half it extends) opens the overlay the
moment a Research order reaches `TECHNOLOGY`, alongside the resource modal, exactly like a Build
order; `handleBuildStepChange` clears the cart/pending placement/staged workers on ANY page
transition, including into or out of `'TECHNOLOGY'`, with no new lifecycle code; and the "page is
never a local counter" discipline (§13.11 §1) extends to Research automatically.

**Renamed call sites (three, per the plan doc, done wholesale in this commit)**: `liveReact.
useBuildPage` → `useOverlayPage`; its two consumers, `BuildOverlay.tsx` and
`BuildingModal.tsx:346`. `BuildingModal`'s own page router only ever matches
`'UNITS'`/`'UPGRADES'`/`'BASE'` — a derived `'TECHNOLOGY'` page renders the modal's title and
Next-step button but none of the three page bodies, which is the correct placeholder seam for the
sibling stream that builds the Technology page content (doc 10 §3); no Build-order path can ever
produce `'TECHNOLOGY'`, so all three Build pages render byte-identically to before this widening.

**One deliberate deviation from the plan doc, recorded rather than silently taken.** Doc 10 §2.2
recommends renaming `buildPageForStep`/`BuildPage` wholesale, with no old name left behind. This
repo's own iteration-6 milestone plan (doc `.../iteration6/05-milestones-testing-acceptance.md`
§1.1/M12) requires `buildStepFlow.test.ts`'s **pre-existing** cases to keep passing **unmodified** —
and dozens of those cases call `buildPageForStep(...)` by name in their assertion bodies, so a
wholesale rename would force editing every one of them. Reconciled by keeping `BuildPage` and
`buildPageForStep` as byte-identical, `@deprecated`-tagged aliases of `OverlayPage`/
`overlayPageForFrame` — used SOLELY by the pinned pre-existing test cases; every real call site
(`liveReact.ts`, `BuildOverlay.tsx`, `BuildingModal.tsx`) and every new test case added this
iteration uses the new names. `buildStepFlow.test.ts` gained one additive check that the alias and
the real function agree on every case, so the two can never silently drift apart.

**The `buildSpecialOrderInfo`/page invariant, preserved explicitly (doc 10 §2.2.1).**
`buildSpecialOrderInfo` (§13.11's `sc-boardgame/ui-browser#9` addition) stays `BuildFrame`-only and
un-widened — a technology purchase has no special-order/discount concept. Before this widening, its
`null` conditions were identical to the page function's, so `BuildingModal` could gate on
`page !== null` and `specialOrderInfo` together without them ever disagreeing; on the Technology
page that is no longer true (`page` is `'TECHNOLOGY'`, non-null; `specialOrderInfo` is `null`). The
doc comment on `BuildSpecialOrderInfo` now states the narrower contract explicitly, and
`BuildingModal`'s special-order banner already gated on `specialOrderInfo?.special` rather than on
`page !== null` — so no behavior changed here, only the invariant's documentation caught up with
what the code already did.

**Not built here** (left for the streams doc 10/12 hand this to next): the Technology page's own
tile list/cart kind/cost resolution/submit (doc 10 §3–§7), play-area technologies (doc 10 §9), and
the technology art manifest (doc 10 §8). This section covers only the page-cursor type and its three
renamed call sites — the seam those streams build on.

### 13.16 Iteration 6, Stream I-a — the Strategy page: Industrial Strategy's payment

Docs `.../iteration6/11-strategy-payment.md` §2–§4 (M16). `OverlayPage` widens a THIRD time, to
`'STRATEGY'` — the Industrial Strategy card's payment, driven not by any player's own order but by
a `RegroupingFrame` at `step === 'DESTROY_BASES_AND_TRANSPORTS'` whenever `pendingStrategyChoices`
(a roster computed once at Regrouping-Phase-open) names the viewer. Per `api-reference.md:373-374`
Regrouping Steps 1–7 themselves wait on this choice, so — unlike the Build/Research pages, which
are conveniences — this page's auto-open is the **only** surface that can unblock the phase at all,
now that a console redirect was ruled out (README §5, decision 5).

**Correction (iteration6 integration fix): roster membership alone is not a sufficient gate.**
`pendingStrategyChoices` is ONE roster shared by all three Strategy-choice commands
(`EventCardDecider.strategyChoiceRoster` OR's together the Industrial/Progressive/Specialized
effect matches) — it means "this player owes *some* Strategy decision," never "owes the Industrial
one specifically." A player holding only a Specialized Strategy card is on the roster too, and
`legalUseIndustrialStrategy` for them returns nothing. Gating `'STRATEGY'` on the roster alone used
to auto-open this page for that player with nothing on it (`useIndustrialStrategyPayment()`
resolving to `null`, the "no Strategy choice owed right now" branch below) while their real pending
decision — `UseSpecializedStrategy` — sat in the Commands area the whole time. `overlayPageForFrame`
(`buildStepFlow.ts`) now takes an additional, optional `legal` parameter and, for the `'STRATEGY'`
branch only, also requires `matchUseIndustrialStrategy(legal).candidates.length > 0` — a
presence-check over `legal` reusing `commandBridge.ts`'s own matcher, never a re-derivation of which
Strategy kind is pending from the roster or the card's effect type. `useOverlayPage()`
(`live/liveReact.ts`) always passes the real `legal` list.

**The single-surface rule, stated once for this section, [`12-live-map.md`](./12-live-map.md)
§12.4.7 and [`03-screen-areas.md`](./03-screen-areas.md): every Strategy-choice command has exactly
one surface.** `UseIndustrialStrategy` and `DeclineStrategyChoice` are this page's alone — the
Commands area never offers them (an earlier, M11 version of the bar did, which is the two-surfaces
defect this correction and §12.4.7's own correction both record). `UseProgressiveStrategy` and
`UseSpecializedStrategy` are the Commands area's alone; this page never offers them.

**A premise correction, carried over from doc 11 §1.** The original brief describing this feature
("the same payment mechanism as during a building command … adding the potential discount an event
card may provide") in fact describes TWO different cards, only one of which is a Strategy: the
*Technological Advance* family's card-funded, *discounted* purchase (doc 11 §5, scoped as its own
later milestone, M17) is the one with build options and a discount. **Industrial Strategy — the
subject of this section — buys nothing and has no discount.** It is a flat cost for one conquest
point. This section documents that smaller, actually-shipped page; do not read the "discount"
language elsewhere in this file as applying to it.

**Why the page is degenerate, and that this is the correct answer, not a truncation.** The
right-hand modal normally lists purchasable tiles; here there is nothing to list — nothing is being
bought. `hud/build/BuildingModal.tsx`'s `StrategyPage` renders a single non-draggable cost line
("N conquest point(s) — M mineral(s), K gas") plus two buttons, **Pay** and **Decline**. No item
picker, no cart entry, no discount affordance: doc 11 §3 is explicit that inventing a drag-to-
staging gesture for a card with no item would be "ceremony, not consistency."

**The cost is read from the card's own typed catalog effect, never a literal or a name→cost
lookup** — `live/strategyPayment.ts`'s `industrialStrategyCost(catalog, card)` reads
`catalog.eventCardDef(card).effects.find(e => e.kind ===
'OffersConquestPointForResourceCostAtRegroupingOpen')?.cost`, converting the wire `{mineral, gas}`
shape to the UI `{crystal, gas}` shape the rest of this file uses (`toResourceCost`'s convention,
inlined here since the raw `CatalogIndex` — not the live-projected `Catalog` — is what carries
`eventCardDef`). `card` itself comes from the offered `UseIndustrialStrategy` candidate's own
`card` field (`live/liveReact.ts`'s `useIndustrialStrategyPayment`, wrapping
`commandBridge.ts`'s presence-only `matchUseIndustrialStrategy`) — never hard-coded, so a future
Strategy card with a different printed cost renders correctly with zero code changes. This mirrors
doc 10 §5's rule for technology costs and `paymentEditor.ts:416-423`'s own precedent for this exact
effect.

**One exception to §13.3's "both modals open as a pair."** `BuildOverlay.tsx` does NOT mount the
staging modal at all when the derived page is `'STRATEGY'`. Its Requested/Available cost
readout sums `buildStore.items` (the cart), which stays permanently empty on this page — showing it
anyway would read as "Requested: 0 minerals, 0 gas" beside a tile plainly stating the printed cost
is 1-and-1, a self-contradiction worth avoiding rather than a faithful "nothing parked yet" state.
The Building modal (retitled "Strategy" instead of "Build" for this page) and the standalone
resource modal are the only two surfaces this page needs — and the resource modal needed no new
code to appear here: `BuildOverlay.tsx`'s existing auto-open effect (§13.14) opens it whenever the
overlay is open, for ANY page, and `resourceModalPolicy.ts`'s `'staging'` mode is gated on
`buildOpen` alone, never on which page is showing. Staging workers onto resource cards there IS
this gesture's payment editor, exactly as it already is for `BuildUnit`/`BuildWorkers`/etc.

**No Next-step button.** Regrouping has no `PassBuildStep`/`PassResearchStep` equivalent for this
page to submit — Pay/Decline are its own terminal actions, and `BuildingModal.tsx`'s page router
omits the button entirely (not merely disables it) whenever the derived page is `'STRATEGY'`,
mirroring the existing "mock mode omits it outright" precedent (§13.11 §8) for a different reason
(here, the command simply doesn't exist for this phase).

**Submit** (`live/liveGestures.ts`): `submitUseIndustrialStrategyPayment(staged, cost)` composes
the currently staged workers into a payment matching `cost` EXACTLY via `buildPayment.ts`'s
`stagedToPaymentWire` (no `selectConstructionPayment` discount-pair resolution — Industrial
Strategy never carries a `useSpecialDiscount` pair, and at most one candidate is ever legal), then
`withPayment(chosen, wire)` → `submitDirect` → reports the outcome, and — on success — the caller
(`StrategyPage`'s Pay handler) consumes exactly `outcome.spent` from `buildStagingStore`, leaving
any surplus staged worker exactly where the player put it (mirrors every other construction
gesture's `SubmitOutcome.spent` handling, e.g. `placementDrag.ts`). **Not `openConfirmFor`** —
`UseIndustrialStrategy` carries `editable: ['payment']`, so the ordinary `submitAndReport` path
would otherwise hand it to the console's own payment editor; this is the same deliberate deviation
`submitBuildPlacement`'s header records, doubly justified here since Industrial Strategy has no
console editor of its own to redirect to in the first place (README §5, decision 5).
`submitDeclineStrategyChoice()` submits the server-offered `DeclineStrategyChoice` verbatim,
fire-and-forget through the ordinary `submitAndReport` path (it carries no `editable` aspect, so
that path always direct-submits).

**Tests**: `buildStepFlow.test.ts` (`overlayPageForFrame`'s `RegroupingFrame` branch — the roster-
membership guard, every other `RegroupingStep` returning `null`, several players named
independently, AND — the integration fix — the roster naming the viewer with no legal
`UseIndustrialStrategy` returning `null` rather than `'STRATEGY'`, pinning the empty-auto-open
defect closed), `strategyPayment.test.ts` (the cost resolver reading the typed effect, never a
literal, degrading to `null` rather than guessing), `commandBridge.test.ts`
(`matchUseIndustrialStrategy`/`matchDeclineStrategyChoice`, presence-only), `commandsArea.test.ts`
(the single-surface partition: `UseIndustrialStrategy`/`DeclineStrategyChoice` excluded from the
bar's tables, `UseProgressiveStrategy`/`UseSpecializedStrategy` the only two the bar prompts off
this roster), and `liveGestures.test.ts` (`submitUseIndustrialStrategyPayment` — exact-cost
composition, surplus staged never oversent, insufficient staging short-circuits, a rejection is
returned and toasted, no console confirm/editor opens despite `editable: ['payment']`;
`submitDeclineStrategyChoice` — exactly one verbatim submit, no console confirm/editor;
`submitStrategyChoice` — narrowed to `UseSpecializedStrategy` only, now throwing on
`UseIndustrialStrategy` too).

**Not built here** (deferred as its own, larger milestone — doc 11 §5, M17): the card-funded
*discounted* technology purchase (`Technological Advance`/`Technological Breakthrough`/`Base
Construction`/`Brilliant Engineering`), which reuses the Technology page (doc 10) and submits an
`EventCardResolution.PurchaseTechnologyChoice` inside a `PlayEventCard` — a genuinely different,
larger shape (it must hand a completed resolution back into `ResolutionEditor`'s combinatorial-
collapse machinery, Iteration 5 doc 03) than this section's flat, discount-free payment.

### 13.17 Iteration 6, Stream H2 — the Technology page: one overlay, one cart, one payment system

§13.15 widened the page cursor and left `'TECHNOLOGY'` rendering nothing but the modal's title and
button — the deliberate seam. This section fills it (doc
`.../iteration6/10-technology-purchase.md` §3–§7): during a Research order's `TECHNOLOGY` step the
right-hand modal lists the technologies on offer, one is dragged into the staging, paid for by
staging workers onto resource cards exactly as a unit is, and dragged back out to submit a real
`PurchaseTechnology`.

**The thesis held: this is a generalization, not a subsystem.** No new drag controller, no new
payment editor, no new modal, no new lifecycle. The overlay already had a page cursor derived from
the engine, a drag-to-staging cart, a worker-staging payment composer, a "drag out of staging =
submit" release rule and a Next-step button; technology adds a seventh cart kind, a seventh release
rule and a second `Pass*` command. Everything reused is reused verbatim — `BuildDragContext`'s
`target: 'toStaging'`, `isSubmitRelease`, `stagedToPaymentWire`, `withPayment`, `buildStore.
restoreItem`, `handleBuildStepChange`, and doc 06 D1's auto-open (a Research order opens the
overlay and the resource modal by itself, with zero new code, purely because §13.15's derivation
already reports the page).

#### The tile list is `legal`, and there is no alternative

`commandBridge.ts` gains `purchasableTechnologiesFromLegal(legal): string[]` — the exact
`purchasableBuildingsFromLegal` mirror — plus `matchPurchaseTechnology(legal, {technologyId})` and
`matchPassResearchStep(legal)`. `liveReact.ts` gains `useTechnologiesOnOffer()`,
`useTechnologyCosts()` and `useCanPassResearchStep()`.

An already-purchased technology never appears, and **no code filters a catalog to achieve that** —
the only input is `legal`, so a technology the server stops offering simply stops being enumerated,
with no `if` involved. Here that is not merely the right pattern but the only possible one:
`Player.technologyDeck` is redacted to empty for **every viewer including its own owner**, leaving
only the opaque `technologyDeckSizes`, so no catalog-plus-view path to "what can I buy" exists at
all. (`ui-console`'s own `playerTechnologyDeck` helper says so in its doc comment: *"expect
`undefined` against a real server … production must not depend on it."*)

#### Cost — the single most counter-intuitive rule in the stream

**A technology's NAME does not determine its price.** `PurchaseTechnology.techName` is a bare
printed design name shared by every physical copy of that design; the shipped catalog carries two
distinct `Cloaking Field` designs at different costs (0m/1g and 0m/2g), and the engine prices from
the **lowest-`CardId` matching copy in the player's own deck** — the deck that is redacted. A
`techName → cost` catalog lookup is therefore **wrong**, not merely indirect, and the data it would
need to disambiguate against does not exist client-side.

So the cost comes from **the offered command's own payment**: `legalPurchaseTechnology` pre-fills a
`canonicalPayment` for exactly this technology's cost, so summing that payment *is* the cost. New
module `src/live/technologyCost.ts` owns this, mirroring `ui-console`'s
`technologyCostFor(techName, catalog, {offeredPayment})` precedence, and owns two smaller decisions
with it:

- **Typing a payment entry with no `CatalogIndex`.** A `PaymentWire` entry is
  `{key: ResourceCardId, value}` with no resource type on it, and `ui-browser` never keeps a
  `CatalogIndex` around. The join is `ProjectionIndex.resourceCardIdByUiId` (ui id → wire id, added
  in Iteration 4 for `stagedToPaymentWire`) inverted against `localPlayer.resourceCards` (ui id →
  type), keyed by `idKey`. No new store field, no new wire dependency.
- **An entry that cannot be typed makes the whole cost `undefined`, never a partial sum** — and the
  tile then renders **no** cost readout rather than a wrong one (`buildCostOf`'s standing rule: a
  false cost reads as fact). An EMPTY offered payment, by contrast, is a real `{0, 0}`.

`buildCost.ts` gains `technologyCost(technologyId, technologies)` and a `'technology'` case on
`itemCost`/`totalCost`, taking the `techName → ResourceCost` map as a **trailing optional**
parameter — so every pre-existing call site and test compiles and behaves unchanged. The engine's
`{mineral, gas}` → this repo's `{crystal, gas}` conversion happens at exactly one point, inside
`live/**`, per the doc's instruction.

**There is no discount affordance on this page, deliberately.** `PurchaseTechnology` carries no
`useSpecialDiscount` field at all — unlike the five construction commands — and `ResearchDecider`
calls the **no-discount** `classifyPayment` overload, so `SPO-BG-060`'s special-order discount does
not reach a technology purchase even on a special Research order. Consequently
`submitPurchaseTechnologyPlacement` is the one staging submit that does **not** route through
`selectConstructionPayment` (that function exists solely to choose between a discounted and a
non-discounted variant of the same build; there is never a pair here). It composes straight through
`stagedToPaymentWire`, which keeps the fact visible rather than routing an inapplicable rule around
it. `BuildDecider.paysCost` is an equality here, so **overpaying is rejected exactly as underpaying
is** — there is nothing a discount heuristic could help with. A card-funded *discounted* technology
purchase does exist in the game; it is a different command and a different stream (doc 11 §5).

#### The cart slot is SINGLE, by construction

A successful `PurchaseTechnology` **closes the Research order** — `ResearchStep`'s own javadoc calls
it *"a single, all-or-nothing action"*, and `ResearchFrame` carries no counter and no limit field,
so the step cursor *is* the limit. `buildComposition.ts` therefore gains
`addPlacedItemRespectingSingleSlot`: a `kind: 'technology'` item **replaces** any technology already
parked; every other kind still appends, byte-identically. This is a cart-shape decision, not a
legality judgement — nothing consults `legal`, asks whose turn it is, or predicts an outcome. The
server would reject a second purchase anyway; letting the player park two and discover only at
release that one can never be bought is simply a bad gesture.

#### The tile is a `<Card>`, and that is the whole art seam

Doc 10 §3.3's recommendation, taken. A technology is a card, not a marker: its art is a whole card
image with the standard aspect, and its rules text is what the player most needs to read before
spending. `hud/build/TechnologyTile.tsx` wraps `<Card>` in the shipped `build-model-tile` drag
source (the same `target: 'toStaging'` pointer-down every other tile uses; `<Card>`'s drag
ergonomics did **not** fight `BuildDragContext`, so the `ImageTile` fallback was not needed). Three
things fall out:

1. **Honest absence, for free.** This repo ships no verified technology-card art yet, so every
   technology's `CardDef.art` is `undefined` and `<Card>` renders its data-driven **placeholder
   face** — and, crucially, enqueues no image load at all. Never a broken `<img>` (hookup guide
   §1.4). Pinned by a render test that asserts zero `<img>` elements on the page.
2. **The art seam is a no-op here.** When the technology art manifest lands (doc 10 §8, a separate
   milestone) it sets `art` on those same `CardDef`s through `projectCatalog.ts`'s existing lookup —
   and **this component does not change**. There is no technology-art path, prop or fallback
   anywhere in `hud/**` to update. The staging-canvas model has the same shape: `ModelView`'s new
   `technology` branch takes an optional `technologyArt`, renders the untextured faction-coloured
   model when it is absent, and is the manifest's only other drop-in point.
3. **Hover-enlarge**, so a technology the player has never seen is readable before they buy it. The
   enlarge is collapsed on pointer-down so the portal never sits in the way of the drag.

**The `techName → CardId` bridge (doc 10 §5.1's id-space trap).** An offered command gives the
client only a `techName`; `<Card>` needs a `CardId`; `CatalogIndex` has no `technologyByName()`
accessor. `projectCatalog.ts` scans `catalog.raw.cards` **once** and emits
`Catalog.technologyCardIds`, lowest id per name (mirroring the engine's own choice of representative
copy). Three tests pin it: `printedName === techName` for every technology card, every named
`CardId` resolving to exactly one `CardDef`, and the lowest-id rule against a two-design fixture.
**The map is display-only — nothing reads a cost through it**, which is exactly why two designs
disagreeing on price is harmless there. The field is optional on `Catalog` purely so pre-existing
tests that hand-build a whole catalog literal keep compiling unedited; both real producers always
populate it, and the mock fixture moves in the same commit (`{}` — the page is live-only).

#### Submit, and the Next-step button

`submitPurchaseTechnologyPlacement(technologyId, staged, cost)` is
`submitPurchaseBuildingOrModulePlacement`'s shape one command over: match → compose → `withPayment`
→ `submitDirect` → report, with the outcome returned so `placementDrag.ts` can restore the cart
item. It deliberately skips `openConfirmFor` even though `PurchaseTechnology` declares
`editable: ['payment']` — the same documented deviation `submitBuildPlacement`'s header records
(*"the resource modal IS this gesture's payment editor"*), and handing it to the console panel would
also be a console redirect (README §5, decision 5).

**Under-staging is answered client-side, with an honest toast and no round trip.**
`stagedToPaymentWire` reports `insufficient` before any network call, the item goes straight back
into the cart with its original id and staging position, and the session is never touched — pinned
by a test that asserts `submit` was not called.

The Next-step button now picks its command **by page**: `PassResearchStep` on Technology,
`PassBuildStep` on the three Build pages, each gated on its own presence check (a legal
`PassBuildStep` does not enable the Technology page's button, and vice versa). Its label changes
with it — **"Skip and finish"**, not "Next step", because passing at `TECHNOLOGY` *ends* the order
exactly as buying does rather than advancing to another page. The modal's title reads **Research**
on this page for the same reason. Everything else about the three Build pages is untouched.

#### Not built here

The technology art manifest and the `prep-assets` copy step (doc 10 §8), and play-area technologies
(doc 10 §9) — both separate milestones, both landable after this one, and the purchase flow is
complete and demoable without either. **Both have since landed**: the manifest itself in Stream H4
(all 36 base-game designs verified), then wired into `projectCatalog.ts`'s `art` resolution and
play-area rendering built in Stream H3 — see §13.18 below and `ui-design/05-card-display-model.md`'s
Technology-card art section for what changed once the seam described in point 2 above stopped being
a no-op.

### 13.18 Iteration 6, Stream H3 — play-area technologies render after purchase

§13.17 built the purchase flow end to end but explicitly left the *consequence* of a permanent-
effect purchase unbuilt (see that section's "Not built here"). This section closes it (doc
`.../iteration6/10-technology-purchase.md` §9): a purchased technology whose outcome is a permanent
play-area effect appears next to the event cards in the bottom bar, on the next re-seed, with no
placement gesture to build — buying it (§13.17) is the whole interaction.

**The contract, straight through, with no classification anywhere in the client.**
`LocalPlayerState` gains `playAreaTechnologies: CardId[]`, sitting beside `eventCardsInPlay`
(`src/engine/types.ts`). `projectView.ts`'s `projectLocalPlayer` maps the wire
`Player.playAreaTechnologies` through **verbatim** — same order, no dedup, no filter — right next to
where it already builds `eventCardsInPlay`. This is deliberately the ENTIRE derivation:

> The engine already decided which cards live in the play area. The client's only job is to render
> the list it is handed. `catalog.raw.cards`' `TechnologyCard.outcome` DOES carry a
> `PermanentPlayAreaEffect` kind — and a sibling derivation two lines above this one
> (`technologyUnlockedUnits`) already reads that same `outcome` for an unrelated question (which
> UNITS a technology unlocks to build). It would be easy to reach for the same field here to decide
> *placement* instead of reading `playAreaTechnologies` — that is exactly the client-side rulebook
> doc 10 §9.1 rules out by name, and it would silently break the day an effect moves a card for a
> reason the client can't see. Nothing in this stream's diff inspects `outcome`/`TechnologyOutcome`
> to decide where a card is rendered; the acceptance line is literally "no client-side reading of
> `TechnologyOutcome` to decide that."

Because this widens the frozen `PlayerView` contract, the mock fixtures move in the **same commit**
per the hookup guide's lockstep rule: `engine/fixtures/playerView.ts` seeds two technology-in-play
ids (200-range, distinct from the combat/event ranges already in that file), and
`engine/fixtures/catalog.ts` gains matching `CardDef` entries (no `art` — mock has no live catalog
scan or manifest wiring, so these correctly render `<Card>`'s placeholder face, the same
honest-absence fallback every other art-less mock card already uses).

**Render — a new sibling, not a widened `EventCardsInPlay`.** `src/hud/bottom/TechnologiesInPlay.tsx`
is `EventCardsInPlay.tsx`'s shape exactly (`<Card width={CARD_W_INPLAY}>` per id, same read-only,
hover-enlarge-via-`<Card>` contract) reading `localPlayer.playAreaTechnologies` instead. It is a new
file rather than a `kind` prop on `EventCardsInPlay` because that component's name, `aria-label` and
doc comment are event-specific — two lists with different semantics reading through one component is
exactly how a display grows a prop it shouldn't need. `BottomBar.tsx` mounts it immediately to the
right of `<EventCardsInPlay>`, across a divider — "next to the cards already shown there", the
nearest existing system to what the brief described (there is no other technology-in-play display in
this repo). `<EventCardsInPlay>` keeps the growing flex-spacer role; `<TechnologiesInPlay>` is
fixed-width so the two don't compete for the same space.

**Tests**: `projectView.test.ts` pins verbatim pass-through (including a duplicate-id case proving
there is deliberately no dedup, unlike `technologyUnlockedUnits`); `fixtures.test.ts` extends its
"every `<kind>` id resolves in the catalog" pattern to `playAreaTechnologies`, so mock mode is
provably rendering something real, not silently empty; `projectCatalog.test.ts` pins that a
play-area technology's `CardId` resolves to exactly one `CardDef` sharing the ordinary flat `cards`
map, with no collision against the namespaced event-card range — the id-space pin doc 10 §9.2 item 3
asks for, this stream's version of the Iteration-4 id-space postmortem's defence.

**Art.** Since `<TechnologiesInPlay>` reuses `<Card>` (like `<EventCardsInPlay>`), a play-area
technology automatically shows real card art wherever `projectCatalog.ts`'s `art` resolution finds
one for it — the same `technologyCardArtById` wiring §13.17's "art seam" pointed at, landed
alongside this section (doc 10 §8.0, `ui-design/05-card-display-model.md`'s Technology-card art
section). A design with no verified art still renders `<Card>`'s placeholder face, live or mock.

### 13.19 Iteration 6, Stream I-b — the card-funded *discounted* technology purchase

**The flow the original brief actually described** (doc
[`11-strategy-payment.md`](../../agents/tasks/iteration6/11-strategy-payment.md) §5): *"the same
payment mechanism as during a building command — adding the potential discount that an event card
may provide."* Technological Advance and its family (`GrantsTechnology`, `GrantsBuildingOrModule`,
each with a `free` variant) let a player buy a technology **out of turn and at a discount**, funded
by the card rather than by a Research order.

It reuses §13.17's Technology page whole — the same `<Card>` tiles, the same Staging area, the same
worker-staging payment, the same drag-out-to-submit release. What differs is entirely underneath:
**it is a different command.**

| | Research order (§13.17) | Card-funded (this section) |
|---|---|---|
| Command | `PurchaseTechnology` | `PlayEventCard` |
| Where the payment lives | top-level `payment` | inside `resolutions[].value.payment` |
| `editable` aspect | `['payment']` | `['eventCardResolution']` |
| Discount | none exists on this command | real, and **implicit — no flag on the wire** |
| Ends | the Research order | the Event-card play |

#### The discount is the server's, and this repo never computes one

This is the one rule the whole section exists to hold, so it is worth stating in the negative:
**there is no subtraction anywhere in the diff.** No `free` flag is read, no printed cost is reduced
by one, and nothing restates `BuildDecider.paysCost`'s *"exactly one mineral OR one gas less, never
both"*.

What the engine does instead is publish its answer. `LegalCommandGenerator.canonicalDiscountedPayment`
pre-fills each offered resolution with a payment: **full price when the player can afford it, already
one resource short when he cannot**, and an **empty map** when the effect is `free`. So the price
this surface shows and pays is simply *that payment, summed* — `live/cardFundedPurchase.ts`, the only
module that sums it.

Two consequences fall out for free, both of which would otherwise have been branches:

- **`free: true` needs no special case at all.** Its offered payment is empty ⇒ the price is
  `{0, 0}` ⇒ `stagedToPaymentWire` composes the empty payment the engine requires. Doc 11 §5.2 asked
  for a "no payment required" state; the arithmetic produces it.
- **A player who cannot afford full price is automatically offered the discounted price**, because
  that is the payment the server put in front of him.

The cost of the rule is recorded honestly in
[`10-known-limitations.md`](./10-known-limitations.md): when the player *can* afford full price the
server offers full price, so this surface pays full price. Claiming the discount anyway — which the
engine permits, and which `ui-console`'s `discountPayment()` does — would mean computing a reduced
price client-side. That line is not crossed here.

#### Selecting, not constructing, one level deeper

`sc-console/core`'s `withPayment` reaches a command's **top-level** `payment` field, which
`PlayEventCard` does not have. `commandBridge.withResolutionPayment(cmd, card, technologyId, payment)`
is the nested analogue: it returns the offered command with **exactly one** resolution entry's
payment substituted and every other field — `cards`, the other resolution entries, `techName`,
`addOneToHand` — carried through verbatim. It is still selection in the sense every matcher in that
file is; it never builds a command the server did not offer.

`matchCardFundedTechnologyPurchase` selects on `@type === 'PlayEventCard'`, and the plain purchase's
matcher on `@type === 'PurchaseTechnology'`. **The two are disjoint by command type in both
directions**, which is the resolver's stated invariant and the mechanical reason §13.17's page is
unaffected by any of this — pinned by tests that put both commands in one legal set and assert each
matcher sees only its own.

**`addOneToHand`.** The engine enumerates each purchasable design *twice*, once per value of that
flag. A drag out of the Staging area expresses no *"…and also move a copy into my Combat hand"*
intent, so the gesture names the `false` branch — a statement about what the **gesture** means, not
a legality judgement. The `true` branch remains legal and remains the console `ResolutionEditor`'s.

#### The fork, and where it lives

Both purchases park the identical `kind: 'technology'` cart item, so exactly one place decides which
command a release means: **drag-start**, in `placementDrag.ts`. It asks `legal` which of the two the
server is offering for this `techName` (`cardFundedTechnologyOnOffer`) and records the answer as
`PlacementDrag.funding`, alongside the price captured from the *same* read — so the price can never
belong to the other offer. `'order'` is the default and the value whenever the field is absent, so
every technology drag that predates this stream behaves exactly as it did.

That is the entire fork. The release gate, the cart capture/restore, the `spent` consume and the
honest under-staged toast are all shared code.

#### The page, and why it is not an `OverlayPage`

This is the one page in the overlay **not** selected by `overlayPageForFrame`, and that is a
deliberate answer rather than an omission. The Regrouping step that offers this purchase
(`PLAY_EVENT_CARDS`) is open for every player every round whether or not anyone holds a card that
grants a technology, and the frame carries no roster naming who does — so the wire *view alone
genuinely cannot say* whether the page has anything on it. The honest source is the one the rest of
the modal already uses for every tile list: **ask `legal`.** The page renders exactly while the
server is offering the purchase, and only where the derivation produced no page (`page === null`),
so it can never displace a real Build or Research order's own — pinned by a test that seeds both at
once.

The modal titles itself **Event card** there, and renders **no Next-step button**: there is no
`PassBuildStep`/`PassResearchStep` to submit during a Regrouping Event step, and declining to play
the card is `DeclineEventCards`, a Commands-area command (doc 07).

**`openConfirmFor` is skipped here for the third time in the codebase, and most pointedly.**
`PlayEventCard` carries `editable: ['eventCardResolution']`, so the ordinary `submitAndReport` path
would hand the whole gesture to the console's `ResolutionEditor` — the very surface this milestone
exists so the player no longer has to reach for (README §5, decision 5).

#### Not built here

**The auto-open — CLOSED, iteration 11 M5.** A player who selects Technological Advance/
Breakthrough in the event-card tray (`hud/event/EventCardTray.tsx`, iteration 11 doc 01 §5) gets a
`{kind:'handoff', target:'overlayTechnology'}` plan from `eventCardPlay.ts`, and the options row's
one button (`live/hud/EventCardOptionsRow.tsx`) opens this overlay — without widening
`overlayPageForFrame`, exactly as `10-known-limitations.md:613-620` anticipated a fix might. The
button posts through a small `state/`-bridge counter (`uiStore.buildOverlayOpenRequest`), because
the button itself lives in `live/hud/**`, which may never import this file's `buildStore`
directly; `hud/build/BuildOverlay.tsx`'s own effect turns the request into the exact `openOverlay()`
call the manual "Build" button already makes. **It cannot fire for a player who never selected the
card** — the property the deferred auto-open could not have guaranteed. `10-known-limitations.md`'s
row for this gap is now closed and dated (iteration 11 doc 04 §2 M5).

The `addOneToHand` variant is still open, deferred to iteration 11's own M8 (recorded in
[`10-known-limitations.md`](./10-known-limitations.md), re-dated rather than left implying
coverage) — a player who wants it still uses the console's `ResolutionEditor`.

Full account of the tray/classifier/options-row machinery this handoff is reached from — including
why `liveGestures.ts` itself could not have opened this overlay, and the sibling `overlayUpgrades`
handoff §13.29 below reuses the same bridge for — is in
[`16-event-cards.md`](./16-event-cards.md) §16.5.

### 13.20 Iteration 6, Stream J2 — the three-panel re-tile: Resources narrower, Staging shorter/left, Inventory wider

Docs `.../iteration6/12-inventory-overlay.md` §2 (M19). Builds directly on top of §13.13's D2 fix
(the plan's own ordering: "D2 before J2. Get the bottom edge right in the two-constant fix, then
re-tile on top of it.") and is itself the layout foundation the three Inventory content pages
(§3–§7 of doc 12, milestones M20–M22) build on. **Geometry only** — no page content changed here;
`BuildingModal.tsx`'s own component name, CSS classes (`build-modal__*`) and page bodies are
untouched, even though doc 12 calls the panel **Inventory** from here on. Only the exported
placement constant is renamed, for the three sibling streams that read it next; the rename of the
component/classes themselves is left for whichever of M20–M22 actually restructures the panel's
CONTENT, so a name change isn't tangled with a page redesign in the same diff (the same discipline
doc 12 §2.2 itself required for the Parking→Staging rename, M18).

**The three placements, verbatim** (`src/hud/build/buildLayout.ts`; `--space-2` is `index.css`'s
existing 8px spacing token, `DETAIL_CARD_WIDTH_PX` is `resourceLayout.ts`'s existing 116px
detail-card width, moved there from a private `ResourceModal.tsx` constant so both consumers share
one source of truth):

```ts
export const RESOURCE_BUILD_PLACEMENT: ModalPlacement = {
  top: '2.5vh',
  left: '1vw',
  right: 'auto',
  width: 'calc(234px + 3 * var(--space-2))',
  bottom: 'var(--hud-safe-bottom)',
  height: 'auto',
}

export const STAGING_PLACEMENT: ModalPlacement = {
  top: '2.5vh',
  left: 'calc(1vw + 234px + 4 * var(--space-2))',
  right: 'auto',
  width: '38vw',
  height: '30vh',
}

export const INVENTORY_PLACEMENT: ModalPlacement = {
  top: '2.5vh',
  left: 'calc(39vw + 234px + 5 * var(--space-2))',
  right: '1.5vw',
  width: 'auto',
  bottom: 'var(--hud-safe-bottom)',
  height: 'auto',
}

/** @deprecated byte-identical alias — see below. */
export const BUILDING_PLACEMENT = INVENTORY_PLACEMENT
```

At the shipped `--space-2: 8px` this resolves to: Resources 258px wide at `left: 1vw`; Staging
starting at `calc(1vw + 266px)`, unchanged `38vw` width, now `30vh` tall (was `42vh`); Inventory
starting at `calc(39vw + 274px)`, `right: 1.5vw`, its width computed by the browser as whatever
space remains between the two (≈45vw at a 1920px-wide viewport, ≈38vw at 1280px, narrowing
gracefully — never overlapping — as the window narrows further).

**§2.1 — Resources, narrower, and *why* it's `calc()` instead of a vw literal.** The old `27vw` was
a guess; `ResourceModal.tsx` actually renders exactly two `DETAIL_CARD_WIDTH_PX` (116px) detail
columns side by side (`.resource-modal__row`'s own `gap`, `var(--space-2)`) inside `.hud-modal`'s
own padding (`var(--space-2)` each side) and 1px border (each side) — 234px of fixed content plus
three `--space-2` gaps, **258px total, not a percentage of the viewport at all.** A `vw` width was
rejected on purpose: the content it holds is fixed-px (real card art, not a responsive layout), so
any single vw number either clips that content on a narrow window or wastes space on a wide one —
exactly the "27vw is far more than that needs" problem, just restated at a different width. The
placement still references `var(--space-2)` symbolically (never a bare `8`), so a future edit to
that token propagates automatically, the same discipline `--hud-safe-bottom` already established.

**§2.2 — Staging, shorter and moved left.** `top` and `width` are unchanged (the doc asks only for
a shorter height and a leftward move, not a resize); `left` now reads `calc(1vw + 234px + 4 *
var(--space-2))` — Resources' own left edge, plus Resources' own resolved width, plus **one more**
`var(--space-2)` panel-to-panel gap so Staging sits flush *against*, not *on top of*, Resources.
`height` drops from `42vh` to **`30vh`**, a deliberate ~29% reduction. Unlike Resources' width,
nothing here is derived from fixed content — `<StagingCanvas>` is a genuinely free-drop area with
no intrinsic size, and `.staging-modal__drop` is already `flex: 1 1 auto; min-height: 0`, so it
absorbs whatever height it's given. `30vh` is a deliberate, documented choice sized to keep visible
room for the canvas plus the Requested/Available readout rows below it, while meaningfully growing
the map band beneath it (below).

**This is the geometry D2's own negative test pinned as *unchanged*, and this milestone is the one
that changes it, on purpose.** `buildLayout.test.ts`'s `'STAGING_PLACEMENT is untouched: no bottom
field, its original fixed 42vh height'` case (added by M6/D2, doc 06 §2.2's own instruction: *"D2
must NOT touch the Parking/Staging modal … Stream J re-tiles it later, on purpose"*) is **rewritten
here, not deleted** — the new cases pin the SAME fields (`height`, `left`, `width`, `top`) against
the NEW values with the same rigour the old test had against the old ones, so an *accidental* future
drift is still caught, just against the geometry this milestone actually shipped.

**§2.3 — Inventory, wider, taking the remaining width — literally, via `left`/`right`/`width:
'auto'`, not a guessed vw.** `right: 1.5vw` is unchanged; `left` is built the same way Staging's is
— Staging's own resolved right edge plus one more `var(--space-2)` gap — so Inventory can never
overlap Staging **at any viewport width, by construction**, not merely at one checked screenshot
size (pinned by a parameterized test across six widths from 1920px down to 800px). `width: 'auto'`
is required alongside both `left` and `right` being set — `.hud-modal` hard-codes `width:
var(--modal-w)` in CSS, so a placement that sets `left`/`right` but leaves `width` undefined would
have the CSS width silently win, exactly the `height: 'auto'` trap §13.13 already documents for the
vertical axis, now hit on the horizontal one. With `width: 'auto'`, the browser computes the width
as precisely the space between `left` and `right` — genuinely "takes the remaining width" (doc 12
§2.3), self-adjusting at every window size, rather than a single vw number tuned to fit one
reference width and either overlapping Staging on a narrow window or wasting space on a wide one.

**The rename, and why only the constant moved.** `BUILDING_PLACEMENT` → `INVENTORY_PLACEMENT`
matches doc 12's own terminology for the panel from here on. The OLD name is kept as a
byte-identical, `@deprecated`-tagged alias — mirroring §13.15's `BuildPage`/`buildPageForStep`
precedent exactly — because one pre-existing test (`buildComposition.test.ts`'s `isSubmitRelease`
real-geometry regression suite) imports it by the old name and, per this iteration's own rule, no
pre-existing test may be edited to accommodate a change other than D2's own pinned negative test.
Every real call site (`BuildOverlay.tsx`) and every new test uses the new name.

**The map drop band survives — with real numbers, not an eyeballed screenshot.** New pure functions
in `buildLayout.ts` (`stagingRectPx`, `mapDropBandPx`, `inventoryLeftEdgePx`) resolve the placements
above to actual pixel rects at a given viewport, so `buildLayout.test.ts` can pin the band's size
directly. The band is defined the same conservative way this file's own header comment has since
Iteration 4 — the x-range Staging itself occupies, from Staging's own (now higher, since Staging is
shorter) bottom edge down to the bottom bar's own top edge — a lower bound that ignores the (also
free, usually larger) gaps either side of Staging:

| Viewport | Band width (unchanged — Staging's own width) | Band height, before J2 | Band height, after J2 |
|---|---|---|---|
| 1920×1080 (16:9) | 729.6px (38vw) | 421.2px | **550.8px (+30.8%)** |
| 1280×800 (the iteration4 narrow-window screenshot's own size) | 486.4px (38vw) | 312px | **408px (+30.8%)** |

The band's WIDTH is unchanged (Staging's own width, `38vw`, wasn't touched by this milestone) but
its HEIGHT grows by the same ~31% at both reference sizes — purely a consequence of Staging's
`12vh` reduction landing above a bottom-bar edge that doesn't move. **The band survives; it does
not merely survive, it grows.** A second, structural test (not just these two screenshots) proves
Inventory's widening never eats into it: at six viewport widths from 1920px down to 800px,
Inventory's resolved left edge is checked directly against Staging's own resolved right edge and is
always exactly one `var(--space-2)` gap past it — by construction, not by coincidence at whichever
size happened to get checked.

**Tests**: `src/hud/build/buildLayout.test.ts` — every placement field on all three constants
pinned verbatim (including the rewritten Staging case above and the `BUILDING_PLACEMENT ===
INVENTORY_PLACEMENT` alias-identity check), the map-band-growth table above pinned at both
reference viewports, and the six-viewport "Inventory never overlaps Staging" structural check.
`resourceLayout.ts` gained no new tests of its own (`DETAIL_CARD_WIDTH_PX`'s move is a pure
relocation, already covered by `ResourceModal`'s existing rendering behaviour being unaffected).

**The three Iteration-5 reversals doc 12 documents, recorded here so a later reader doesn't "fix"
them back** — none of the three is implemented by THIS milestone (J2 is geometry-only); they belong
to the Inventory content pages doc 12 §3–§7 describe (M20–M23) and are noted here only because doc
12 as a whole supersedes the layout/page-structure docs this file's earlier sections point to, and
this is the first as-built section written against it:

1. **The tile roster comes from the catalog, not `legal`** (doc 12 §1.1) — reversing Iteration 5
   doc 09 §3.1's *"the tile list is `legal`'s currently-offered commands, **never** the catalog"*.
   The Inventory needs to show maxed/locked/unavailable tiles too, which `legal` alone can never
   enumerate (it only ever offers what's currently purchasable). `legal` still governs what may
   ever actually be *submitted* — only the roster's SOURCE changes.
2. **Staging (not just the drag start) is unconditional, never gated on `legal`** (doc 12 §1.1.1)
   — extending the Iteration-4 follow-up's *"always allow the drag start, but show it's illegal"*
   reversal (`10-known-limitations.md`) one step further, to *"always allow the drag start **and**
   the staging"*, so a player may pre-calculate a purchase's cost during Planning without an active
   order. The submit boundary (drag *out* of Staging) is unchanged and still resolves against
   `legal` alone.
3. **Page navigation is local, manual, and free-browsing** (doc 12 §1.2) — reversing Iteration 5
   doc 09's central decision that the overlay's page is **derived**, never a local counter. The new
   Inventory has three FIXED pages with manual arrows; the engine step still auto-*selects* a page
   on change (the "seed then let the user deviate" policy `useScreenAutoSelect` already uses
   elsewhere), but the player may navigate away afterward — safe because a tile on a non-active step
   simply has no matching `legal` command and so isn't submittable, not because navigation itself is
   restricted.

**Not built here** (left for the sibling milestones, per doc 12's own split): the three Inventory
pages' actual content (Units — §3, M20; Buildings/Modules/Base — §4, M22; Technology — §7, M23),
the shared `<inPlay>/<total>` + cost readout (§5, M21), and the three reversals above (which live
inside that content work, not in this geometry milestone).

### 13.21 Iteration 6, Stream J3 — Inventory page 1 (Units): the whole roster, locked and unlocked

Doc `.../iteration6/12-inventory-overlay.md` §3 (M20), built inside §13.20's re-tiled geometry. The
right-hand panel's first page stops being "the three units you can build from the track you have
selected" and becomes what doc 12 §1 asks for: **a browsable catalogue of every unit the race has,
grouped by its unlocking building, annotated with what you have unlocked.**

**§3.2 — the track tabs are gone.** `TrackTab` (the three-way marker strip), `buildStore
.selectedTrackIndex`, `buildStore.selectTrack` and the whole `.build-track-tab*` CSS block are
**removed**, not left dormant — `openOverlay` no longer resets a selection either. In their place
`UnitsPage` renders a vertical list of labelled sections (`.build-modal__roster-group`), one per
building track, each headed by that track's printed building name plus the same PROCESSED
front-face-only marker icon the tabs used (`buildingMarkerFrontArt` — §13.10's art; the raw
two-sided scan renders as a doubled trapezoid, which is why neither ever used it). The scroll moved
with the structure: it used to sit on the single visible track's `.build-modal__unit-grid`, and now
sits on the enclosing `.build-modal__roster`, so headings scroll *with* their units instead of the
grids scrolling independently underneath fixed headings. Page 2 and page 3 keep the shipped
scrolling grid untouched — only a grid nested inside a roster group is overridden.

**§3.2/§3.3 — the roster classification, and why `availableBuildTracks` was NOT rewritten.**
`buildAvailability.ts` gained `buildUnitRoster(tracks, buildingLevels, technologyUnlockedUnits,
unitNames)`: the **same** inputs and the **same** comparison the shipped filter performs, returning
the full roster with a per-unit `unlocked` flag instead of a cut-down list. Doc 12 §9's test bar
calls for that function to *replace* the filter; it does not, deliberately, for one concrete reason
— `availableBuildTracks` still has a real caller that wants the filter and not the classification:
`BuildOverlay` threads it into `StagingModal` purely as `buildCost.unitCostFromTracks`'s unit→cost
lookup table. Rewriting the shared function would have reached into the staging cost readout for no
benefit, and would have meant editing that module's nine pre-existing tests. So `BuildOverlay` now
resolves the roster twice — `catalogTracks` (unfiltered → Inventory) and `tracks` (filtered →
Staging) — and both functions keep their own tests.

**The two-path unlock rule, which is the one thing on this page that is easy to get plausibly
wrong.** A unit is unlocked when **either**:

1. `buildingLevels[track] >= unit.level` — the building path, the comparison the shipped filter has
   always performed, and the one that covers all but two units in the game; **or**
2. `technologyUnlockedUnits` contains its id — the technology path, `projectView.ts`'s projection
   (Stream U2, doc 13 §4) of the engine's **own** second check: `ConstructionQuery.unitTypeUnlocked`
   falls through to `technologyUnlockFor` over `Player.playAreaTechnologies`.

**Zerg Guardian and Protoss Archon appear in NO `BuildingDef.unlocksUnit` at all** (`BLG-BG-070`/
`080`). Path 1 alone therefore gets both units wrong in every Zerg and Protoss game, while looking
entirely correct on screen — which is why both are tested **by name**, in
`buildAvailability.test.ts` and again in `BuildingModal.units.test.tsx`, including the negative case
that shows exactly what the one-path bug renders.

Path 2 has a **roster** consequence as well as a flag one, and this is the part doc 12 §3.2 does not
anticipate: because those two units hang off no building, `projectBuildTracks` (which walks
`unlocksUnit`) cannot place them in any track — they are absent from `Catalog.buildTracks`
*entirely*, so no per-track `unlocked` flag could ever describe them. `buildUnitRoster` therefore
appends any technology-unlocked id that matched no track unit as its own trailing **Technology**
section (`TECHNOLOGY_UNLOCK_GROUP`), named from `Catalog.units`. **Documented limit:** that section
appears only once the unlocking technology is actually in play — the two units are not shown in a
*locked* state beforehand, because nothing the client currently holds enumerates "the units this
race *could* unlock by technology" ahead of owning the card (`Catalog.factionCardPool` is not
projected — doc 13 §3). Inventing the roster entry to fill the gap would be the "shows everything at
level 3" defect in a new costume. If the gap is worth closing, the fix is upstream, in doc 13 §3's
`factionCardPool` accessor, not here.

**§3.3 — the two greys, and the third one that deliberately does not exist.**

| State | Source | Draggable? | Renders |
|---|---|---|---|
| **Locked** | `buildingLevels` vs `unit.level`, OR'd with `technologyUnlockedUnits` | **No** | `.build-model-tile--locked` — greyed + desaturated (the model included), hover highlight and grab cursor withheld, and a `.build-model-tile__hint` reading *"Requires Barracks 3"* |
| **Unlocked** | same | **Yes, always** | Exactly as before — a normal tile |

`ModelTile` gained `locked`/`hint`, both additive and defaulting to unset, so every pre-J3 call site
renders byte-identically. A locked tile gets **no pointer handler at all** (not a disabled one), is
`aria-disabled` and is out of the tab order. The hint is **printed catalog information** — the level
the catalog itself says this unit hangs off — never a legality verdict; nothing anywhere on this
page writes a hint derived from `legal`'s absence, because "you can't afford this" and "it isn't your
turn" are rules the server declined to explain (hookup guide §3.1). And there is deliberately **no
third "unlocked but not right now" grey**: the tile looks normal, the player may stage it, and the
honest message arrives only if they try to submit.

**§1.1.1 — draggability does not consult `legal`, and the predicate's signature is the guard.**
`inventoryUnitDraggability({ unlocked })` (`buildAvailability.ts`) is extracted as a pure predicate
rather than left as inline boolean algebra precisely so this decision is pinned by a test. It takes
**one** argument key and has no `legal`/`buildableNow` parameter to pass — so re-adding a `legal`
gate cannot be a one-line change, it has to widen the signature, which shows up in review. The
component-level test presses a real pointer on a tile inside a real `BuildDragProvider` **with
`legal` empty** and asserts the drag ghost appears for an unlocked unit and does not for a locked
one. The submit boundary is untouched: dragging back *out* of Staging still resolves against `legal`
in `placementDrag.ts`, and a no-candidate release still produces `liveGestures.ts`'s established
honest toast.

#### The Iteration-5 reversals this milestone actually performs

§13.20 recorded all three of doc 12's reversals but implemented none of them (it was geometry only).
Two of the three are **now built, on this page**, and are restated here in as-built terms so a later
reader does not "fix" either back:

1. **The track tabs are gone (`TrackTab`, `selectedTrackIndex`, `selectTrack` deleted).** Iteration
   5's Units page showed one track at a time behind a three-way selector. The Inventory's whole
   purpose is that you can *see what exists and what you have not unlocked*, which a one-track-at-a-
   time view cannot express. The store fields are removed rather than left unused so there is no
   orphan page state for a future reader to wire a tab strip back onto.
2. **This page's roster comes from the catalog, not `legal`** — reversing Iteration 5 doc 09 §3.1's
   *"the tile list is `legal`'s currently-offered commands, **never** the catalog."* That rule
   remains correct and remains in force for every OTHER page in `BuildingModal.tsx`: pages 2 and 3
   still source their tiles from `legal` (page 2's catalog rostering is M22's job, not this
   milestone's). **This is not a return to the defect `buildAvailability.ts`'s header records.**
   That live complaint was *"the available units are not correct, it always shows ALL units and all
   buildings at level 3"* — i.e. *the player could not tell what they could build*. The fix's own
   data (`Player.buildingLevels`) still answers that question here; it just drives an explicit
   **locked state** instead of a filter, which is what the complaint actually asked for. The module
   changed from **filtering** to *also* **classifying**, squarely within the charter its header
   already claims.

The third reversal (doc 12 §1.2 — local, manual page navigation) is **not** built here: this page
is still reached through the derived `OverlayPage`, exactly as §13.15 describes. The page arrows,
the local navigation state and the conditional Next Step of doc 12 §6 belong to the milestone that
introduces the three-page navigator.

**Not built here** (left for the sibling milestones, per doc 12's own split): the shared
`<inPlay>/<total>` + cost readout (§5, M21) — the seam is the `.build-purchase-tile` wrapper around
each `<ModelTile>` inside `UnitRosterGroup`, which is exactly how `PurchaseTile` already composes
`<ImageTile> + <CostReadout>` on page 2, and every fact that readout needs (`unit.unitDefId` for its
`Catalog.unitComponentCounts` key and its `state.units` filter, `unit.cost` for the price) is
already threaded to that point; page 2's catalog rostering and "Max Level" (§4, M22); page 3 (§7,
M23); the page navigator (§6); and the `BuildingModal` → `InventoryPanel` / `build-modal__*` →
`inventory__*` rename, declined here for the same reason §13.20 declined it — a wholesale rename
touching four page bodies and every class in `BuildOverlay.css` would bury the one thing this diff
is about.

**One thing to watch, recorded rather than fixed.** Showing the whole roster at once means one R3F
`<Canvas>` per unit tile — up to 9 for a full three-track race, plus the Staging canvas and the map,
where the old single-track view mounted at most 3. That is within the browser's live-WebGL-context
budget today and nothing regressed in use, but it is the page's one scaling risk, and `ModelTile` is
the single place a static thumbnail would swap in if it ever bites.

**Tests**: `src/hud/build/buildAvailability.test.ts` — 23 new pure cases beside the nine pre-existing
`availableBuildTracks` ones (untouched): full-roster shape and grouping, both unlock paths
independently, Guardian and Archon by name in three configurations plus the one-path negative, the
`Requires <building> <level>` hint's exact text, the honest-absence of a cost for a
technology-unlocked unit, and `inventoryUnitDraggability`'s two cases plus its one-argument
signature. `src/hud/build/BuildingModal.units.test.tsx` (new, jsdom) — 12 render cases: all three
sections present with no tab control anywhere, the full roster rendering with an **empty** `legal`,
the greyed set and its hints, the locked tile's `aria-disabled`/tab-order, real pointer-driven
drag-start on an unlocked tile and its absence on a locked one, and Guardian rendering unlocked from
`technologyUnlockedUnits` alone. It stubs `@react-three/fiber`'s `<Canvas>` at the module boundary —
jsdom has no WebGL context, which is exactly why the two pre-existing `BuildingModal` render tests
pass an empty `tracks` array and never exercise this page; every element asserted on is
`ModelTile`'s own plain DOM, outside the canvas, and nothing in the drag path is mocked.

**Mock mode**: unchanged in kind. It has no `technologyUnlockedUnits` and its `buildingLevels` is
whatever the mock seed carries, so the page renders the mock roster with the same locked/unlocked
classification the live one gets — an honest empty page where the mock catalog is empty, per doc 12
§8. No mock fixture was hand-authored to fill it.

---

---

### 13.22 Iteration 6, Stream J4 — the shared `<inPlay>/<total>` + cost readout

Doc `.../iteration6/12-inventory-overlay.md` §5 (M21). This milestone had two hard prerequisites,
both landed just before it (doc `.../iteration6/13-upstream-and-mirror-work.md` §1/§4): `UnitId`
gaining a real `owner` (still transitional — see below) and the projection carrying the catalog
maximums (`Catalog.unitComponentCounts`/`moduleComponentCounts`/`moduleSpaceLimit`/
`raceBuildComponentCounts`, `LocalPlayerState.moduleCounts`). What was still missing, and what this
milestone adds, is the OTHER half of every pair — the real, per-game **in-play** counts — plus the
shared component that renders both annotations.

**The projection addition (`src/live/projection/projectView.ts`, `projectLocalPlayer`).** Two new
`LocalPlayerState` fields, both OPTIONAL and left genuinely absent (never a fabricated `{}`/`0`) in
mock mode, which has no wire `state.units`/`state.transports`/`state.bases` to count (doc 12 §8):

```ts
// engine/types.ts, LocalPlayerState
unitCounts?: Record<UnitDefId, number>              // per unit type, RAW wire id (e.g. 'terran_marine')
raceBuildCounts?: RaceBuildComponentCounts           // { worker, transport, base }
```

`unitCounts` is counted directly off the full `state.units` list — doc 12 §5.2's own instruction,
*"count `state.units` where `id.owner === me && id.type === X`"* — keyed by the SAME raw,
race-prefixed id `Catalog.unitComponentCounts`/`BuildableUnitDef.unitDefId` use, **not** the
stripped model-registry id `PlanetState.unitGroups[].unitDefId` carries (`wireUnitTypeToDefId`'s
own doc comment explains why those are two different id spaces — conflating them would key every
lookup wrong). Ownership is read through `unitOwner`, `projectView.ts`'s existing TRANSITIONAL
dual-shape helper for the doc 13 §1 `UnitId.owner` mirror gap — the SAME helper the per-planet
unit-group loop already used, reused rather than duplicated, so this milestone adds no second
owner comparison anywhere. `raceBuildCounts.worker` is the full pool (`available + unavailable` —
the stock cap counts every worker, not just placed ones); `.transport`/`.base` are counted by real
wire ownership (`TransportId`/`BaseId.owner`, which — unlike `UnitId` — already carry a real owner
on today's wire, so neither needs a transitional helper at all).

**The pure derivation layer (`src/hud/build/inPlayCount.ts`) — the API two later milestones
consume, verbatim:**

```ts
export interface InPlayTotal {
  inPlay: number
  total: number
}

export function unitInPlayTotal(catalog: Catalog, localPlayer: LocalPlayerState, id: UnitDefId): InPlayTotal | undefined
export function moduleInPlayTotal(catalog: Catalog, localPlayer: LocalPlayerState, race: Race, type: string): InPlayTotal | undefined
export function moduleRaceInPlayTotal(catalog: Catalog, localPlayer: LocalPlayerState, race: Race): InPlayTotal | undefined

export type RaceBuildKind = 'worker' | 'transport' | 'base'
export function raceBuildInPlayTotal(catalog: Catalog, localPlayer: LocalPlayerState, race: Race, kind: RaceBuildKind): InPlayTotal | undefined
```

Every function is pure, total, and returns `undefined` — never a guessed number — whenever either
half of the pair is genuinely unknown. Two DIFFERENT absence rules coexist on purpose, and both are
pinned in `inPlayCount.test.ts`:

- **`total` absent from the catalog** (several pre-existing tests hand-build a whole `Catalog`
  literal without these Iteration-6 fields, and this iteration's own bar forbids editing them) →
  `undefined`, always.
- **`unitCounts`/`raceBuildCounts` absent as a WHOLE MAP** (mock mode, which never projects
  either) → ALSO `undefined`, even if the catalog max is known — showing `0/6` there would
  contradict the mock map's own real unit tokens. This is stricter than the already-shipped
  `moduleCounts` (Stream U2): an entry simply missing from a PRESENT map is treated as a real,
  server-sourced zero (`moduleInPlayTotal` keeps that looser rule, since mock already populates
  `moduleCounts` as an honest `{}` — changing that convention wasn't this milestone's to make).

**The component layer (`src/hud/build/InventoryReadout.tsx`):**

```tsx
export function CostReadout({ cost }: { cost: ResourceCost }): JSX.Element
export function InPlayCount({ count }: { count: InPlayTotal | undefined }): JSX.Element | null
```

`<CostReadout>` is `<mineralIcon><cost> <gasIcon><cost>`, built from the Staging area's own
`crystal-blank.png`/`gas-blank.png` icons and the pinned `--resource-crystal-accent`/
`--resource-gas-accent` CSS vars — no new assets, no new colours, per doc 12 §5.1. Each value
carries a `title` built from `RESOURCE_LABEL` (*"Minerals"*, never *"Crystal"*) for the wording
guardrail, without cluttering the compact tile visually with full text labels. `<InPlayCount>`
renders `{inPlay}/{total}`, or literally nothing (`null` — not an empty wrapper) when handed
`undefined`.

**~~A documented deviation from doc 12 §5.1's literal wording.~~ RESOLVED — the deviation is gone.**
Doc 12 §5.1 asked to *"promote `CostReadout` out of `BuildingModal.tsx` … into a shared component
used by all three pages, switched to the icon images. One implementation, one place to change."*
Stream J4 could not finish it: two of `BuildingModal.tsx`'s consumers — `TechnologyPage` and the
card-funded `CardFundedTechnologyPage` — had PRE-EXISTING pinned tests
(`BuildingModal.technology.test.tsx`, `BuildingModal.cardFundedTechnology.test.tsx`) asserting the
OLD glyph `textContent` verbatim (`'1◆ 0▲'`, via `.build-purchase-tile__cost`), and that iteration's
bar forbade editing a pre-existing test. So a private `LegacyCostReadout` survived, scoped to those
two call sites, and this paragraph ended *"worth finishing once a later milestone is free to touch
those two test files."*

**A later report finished it, and it came from the maintainer rather than from a milestone:** *"the
Research Technology Inventory UI that opens up when we execute a research command still uses the old
icons for technology card cost — we should unify this so it uses the same system / layout as when
opening the inventory manually."* That is exactly the inconsistency this paragraph predicted would
be noticed. Both Technology pages now use `InventoryReadout.tsx`'s `CostReadout`,
`LegacyCostReadout` is deleted, and there is one implementation for every Inventory tile — the "one
place to change" doc 12 §5.1 asked for.

The two suites were updated rather than rewritten: their readers now pull the two icon items and
reformat them into the same `1◆ 0▲` strings they already asserted, so **every expected value is
byte-identical** and the pricing claims they make are provably unchanged. One neighbouring row
needed a genuine correction — a *"still no `<img>`"* assertion scanned the whole page, which was
only ever equivalent to "this tile has no image" while the page contained no other image at all;
the shared readout renders two resource icons, so it is now scoped to the tile, which is what the
row was always about.

**Wired in, minimally, on the two page-2 areas this milestone safely owns.** Doc 12 §4 names
`<inPlay>/<total>` for Modules and Base (not Buildings — a maxed building shows *"Max Level"*
instead, a different, later concern). `BuildingsModulesPage`'s module tiles now pass
`moduleInPlayTotal(catalog, localPlayer, offer.race, offer.type)`; `BasePage`'s tile now passes
`raceBuildInPlayTotal(catalog, localPlayer, race, 'base')`. **Inventory page 1 (Units) is
deliberately NOT touched here** — a different implementer is rebuilding it in parallel (doc
`.../iteration6/README.md`'s M20) and was told to leave a seam for this readout rather than build
its own; `unitInPlayTotal`/`raceBuildInPlayTotal('worker'|'transport')` plus `<InPlayCount>` are
that seam, ready to import.

**The hard rule this milestone was warned it could break, and didn't.** `<inPlay>/<total>` is a
projection readout, never a legality check: nothing in `inPlayCount.ts` or `InventoryReadout.tsx`
compares `inPlay` to `total` to decide anything, greys anything out, or reads `legal`. Draggability
stays exactly what §1.1.1 (§13.20's reversal #2) already established — unconditional except for the
structurally-locked case, decided entirely elsewhere.

**Mind Control** (the documented exception to `UnitId.owner` being a mint-time fact, doc 13 §1) is
not special-cased anywhere in this milestone's code — `unitCounts` simply counts whatever
`unitOwner` says each `state.units` entry belongs to on the CURRENT snapshot, so a Mind-Controlled
unit is counted for its current, not original, owner automatically, with no extra logic.

**Tests**: `src/hud/build/inPlayCount.test.ts` (13 cases — the pairing logic, both absence rules,
per-type and race-headline module sums, all three `raceBuildInPlayTotal` kinds);
`src/hud/build/InventoryReadout.test.tsx` (5 cases — `<InPlayCount>` renders nothing for `undefined`
and a real element for a genuine zero, `<CostReadout>`'s icon markup and `RESOURCE_LABEL` wording);
`src/live/projection/projectView.test.ts` gained a `unitCounts`/`raceBuildCounts` block against the
shared fixture, PLUS a dual-shape pair mirroring the existing `unitOwner` block exactly — one test
against today's wire (`Unit.controller`), one against a hand-reshaped payload simulating the
post-re-pin wire (`UnitId.owner`), both asserting the identical `unitCounts` output, pinning that
this milestone's counting survives the `UnitId` mirror-fix transition doc 13 §1 describes.

---

### 13.23 Iteration 6, Stream J5 — Inventory page 2 (Buildings, Modules): "Max Level" and the module caps, plus closing page 1's M21 seam

Doc `.../iteration6/12-inventory-overlay.md` §4 (M22), built inside §13.20's re-tiled geometry and
on top of §13.21 (M20)/§13.22 (M21). Two pieces: page 2's own content, and a small wiring job M20
deliberately left open for whoever landed after M21.

**Page 2 gets the SAME reversal `UnitsPage` (M20/§13.21) already got, applied to
`BuildingsModulesPage`.** Iteration 5 doc 09 §3.1's rule — *"the tile list is `legal`'s
currently-offered `PurchaseBuildingOrModule`s, **NEVER** the catalog"* — meant a building track
already at its own max level, or a module type nothing currently offers, simply never rendered. The
Inventory's whole premise (doc 12 §1) is a browsable catalogue of everything the race could ever
build, so both areas below are now pure catalog classifications, read from `useGameStore`, never
from `legal`. `useBuildingsOnOffer`/`useModulesOnOffer` (`live/liveReact.ts`) are no longer imported
by `BuildingModal.tsx` as of this milestone — and, per doc 12 §4's own prediction that "what remains
of their role is supplying the `legal` set the submit resolves against", that role turns out to
already belong to someone else: `placementDrag.ts`'s `matchPurchaseBuildingOrModule` resolves
straight against `liveStore.legal` at drag-OUT time and never read either hook to begin with, so
removing them from this file changes nothing about submission. The two hooks are left defined
(genuinely unused after this milestone, in exactly the state doc 12 §4 anticipated) rather than
deleted — a later cleanup pass's call, not this diff's.

**The new pure module, `src/hud/build/buildingsModulesRoster.ts`** — kept separate from
`buildAvailability.ts` (page 1's classification module) for the same one-concern-per-file reason
`buildCost.ts`/`inPlayCount.ts` are already split out:

```ts
export interface RosteredBuilding {
  printedName: string
  buildingDefId: string   // the level THIS TILE represents
  level: number
  cost?: ResourceCost      // absent exactly when `maxed`
  maxed: boolean
}
export function buildBuildingRoster(buildings, tracks, buildingLevels, race): RosteredBuilding[]
export function inventoryBuildingDraggability(args: { maxed: boolean }): { draggable: boolean }

export interface RosteredModule { race: Race; type: ModuleType; cost: ResourceCost }
export function buildModuleRoster(modules, race): RosteredModule[]
```

**"Max Level" is the highest level `Catalog.buildings` actually carries for that building, never a
hard-coded 3.** `buildBuildingRoster` groups `Catalog.buildings` by `(race, printedName)`, one group
per `tracks` entry (so the tile inherits its `BuildingTrackId` for the `buildingLevels` lookup
without needing a `track` field on `BuildingCatalogEntry` itself). `builtLevel + 1` selects the tile
shown; when no such level exists in the group, the tile shows the group's own highest level instead,
`maxed: true`, `cost: undefined` — never a fabricated `0/0`. Robotics Bay/Queen's Nest/Spire max at
2, everything else at 3, and the function never assumes otherwise; a `builtLevel` already past the
highest known level (should not happen for a real catalog) degrades to `maxed` against that highest
level rather than throwing.

**That search needs one printing per level, and `projectCatalog.ts` is what guarantees it.** The
catalog is ruleset-neutral: it carries both printings of every component, and a Brood War building
*replaces* a base level rather than extending the track (`SET-BW-007`), so `terran_starport_2`
(`BASE_ONLY`) and `terran_starport_2_bw` (`BROOD_WAR_ONLY`) share a race, a printed name and a
level. `projectBuildingCatalog` therefore filters by the running game's `ruleset.broodWar`
(`availableUnder`, the same predicate `projectBuildTracks` applies to the track projection), leaving
exactly one entry per triple. Without it the group above held two level-2 candidates and took
whichever the catalog listed first — the base one — so a Brood War game's Buildings page offered a
`buildingDefId` no legal `PurchaseBuildingOrModule` would ever name: a tile that looked normal,
dragged normally, and then did nothing on release, because `matchPurchaseBuildingOrModule` found no
candidate (issue #65). The disambiguation lives in the projection rather than in each caller,
because a `Catalog.buildings` holding one printing per component is what every reader of it already
assumes.

**Modules need no per-race special-casing at all.** `buildModuleRoster` filters `Catalog.modules` to
`race`, full stop. Zerg's absent Supply module (`MOD-BG-020`) falls out automatically, because the
real catalog never defines one for Zerg in the first place — `catalog.modules` simply has no
`'zerg:SUPPLY'` entry to iterate. Writing a "skip Zerg Supply" branch would have been exactly the
client-side special case doc 12 §4 rules out; the fix is that there is no branch. `Catalog.modules`
carries the same `availableUnder` filter as the buildings map — no two module entries ever collide
on their `(race, type)` key, so nothing there can pick the wrong printing, but a base game must not
be shown the three Brood War module types as purchasable.

**The draggability rule mirrors page 1's `inventoryUnitDraggability` on purpose, including the
one-argument-key trick.** `inventoryBuildingDraggability({ maxed })` cannot see `legal` — there is no
parameter for it to smuggle one through, so re-adding a `legal` gate later has to widen the
signature, which shows up in review, exactly as doc 12 §3.3's remark about page 1's sibling predicate
intended. The one structural non-draggable case on this page is a maxed building; modules and base
are never maxed and are always draggable.

**`ImageTile` gained `locked`/`hint`, mirroring `ModelTile`'s identical pair from M20 byte-for-byte**
(same class (`build-model-tile--locked`), same `aria-disabled`/tab-order treatment, same "no pointer
handler at all when locked, not a disabled one"). The ONLY caller that ever sets it is
`PurchaseTile`'s new `maxed` prop, for a maxed building: `hint="Max Level"` renders through the SAME
`.build-model-tile__hint` slot page 1's locked units print their catalog hint through — reusing that
slot rather than inventing a second "small text under a tile" convention, and incidentally giving
"Max Level" the exact small-italic-grey styling doc 12 §4 asked for with zero new CSS. `PurchaseTile`'s
`cost` prop became optional (`ResourceCost | undefined`) to carry the "no cost when maxed" case; every
other caller (module, base) still always passes a real cost.

**Base needed no change at all.** Doc 12 §4's third bullet — *"Base — a single tile, same
annotations. Cost from `raceBuildCosts.base`"* — was already true before this milestone:
`BasePage` was never `legal`-sourced (it renders one fixed tile, unconditionally), and its
`<inPlay>/<total>` was already wired by M21 (§13.22). Confirmed, not touched.

**The `[M21 seam]` on page 1 is closed.** M20 left `UnitRosterGroup`'s `<ModelTile>` un-wrapped on
purpose, because M21's shared readout was landing in parallel and page 1 wasn't M21's to touch; M21
then wired the readout into every page it safely could (page 2's module/base tiles) but explicitly
left page 1 alone, recording the seam in `13-build-modal.md` §13.22 verbatim: *"a different
implementer is rebuilding it in parallel … and was told to leave a seam for this readout rather than
build its own."* Both M20 and M21 have since landed, so this milestone closes it: each unit tile in
`UnitRosterGroup` is now wrapped in a `.build-purchase-tile` div carrying `<InPlayCount
count={unitInPlayTotal(catalog, localPlayer, unit.unitDefId)} />` above the tile and
`{unit.cost && <CostReadout cost={unit.cost} />}` below it — the exact composition `PurchaseTile`
already used on page 2, and the exact honesty rule `RosteredUnit.cost`'s own doc comment calls for:
a technology-unlocked unit (Guardian/Archon) has no `BuildableUnitDef` anywhere to carry a cost, so
its `cost` arrives `undefined` and the readout renders nothing rather than a false `0/0`. Locked
units keep showing their catalog hint (`unit.requires`) exactly as before — the count/cost readout
is additive, not a replacement for that.

**The hard rule this milestone was warned it could break, and didn't.** Neither `buildBuildingRoster`
nor `buildModuleRoster` nor either draggability predicate reads `inPlay`, `total`, `legal`, or any
comparison between them. "Max Level" is printed catalog information (the highest level the catalog
itself carries), exactly the same category of fact page 1's "Requires Barracks 2" hint already is —
never a legality verdict. A module at its cap (`inPlay === total`) stays a real, unconditional drag
source; the component test bar below pins that explicitly rather than leaving it as a review check.

**Not built here, deferred per doc 12's own split**: the page navigator (§6 — arrows, local page
state, the conditional Next Step) and page 3/Technology (§7, blocked on the doc 13 §2 engine PR,
tracked as M23/J6). This milestone's own page router is unchanged — page 2 is still reached only
through the derived `OverlayPage` (`effectivePage === 'UPGRADES'`), exactly as before.

**Tests**: `src/hud/build/buildingsModulesRoster.test.ts` (14 cases, pure) — the next-level/cost
pairing, "Max Level" against an UNEVEN per-building max (Barracks/Starport to 3, a short track to
2), an already-past-max `builtLevel` degrading rather than throwing, an empty/absent catalog
degrading to an empty roster, race-scoping for both buildings and modules, Zerg's absent Supply
module needing no branch, an unrecognized module `type` string being skipped rather than rendered
broken, and `inventoryBuildingDraggability`'s two cases plus its one-argument signature.
`src/hud/build/BuildingModal.buildingsModules.test.tsx` (13 cases, jsdom, no `@react-three/fiber`
mock needed — this page renders `<ImageTile>`, never a `<Canvas>`) — the full roster rendering with
an EMPTY `legal`, the next-level cost line, "Max Level" replacing it with the tile greyed and
undraggable, the uneven-max case seen from the component, real pointer-driven drag-start on an
unmaxed building and its absence on a maxed one, a module's `<inPlay>/<total>` absent/present/AT-CAP
(pinning the no-gating rule as real render+drag behaviour, not just the pure predicate's return
value), and the mock-mode empty-catalog case rendering honest empty-state text rather than throwing
or inventing a roster. `BuildingModal.units.test.tsx` (page 1, pre-existing) required **no edits** —
it selects tiles by `.build-model-tile`, unaffected by the new `.build-purchase-tile` wrapper — and
still passes verbatim, which is this milestone's own proof that closing the M21 seam didn't disturb
page 1's shipped behaviour.

---

### 13.24 Iteration 6, Stream J6 — the Inventory's page 3, Technology, and the un-redaction it depends on

Doc `.../iteration6/12-inventory-overlay.md` §7 (M23). The engine PR that unblocks this page
(`.../iteration6/13-upstream-and-mirror-work.md` §2 — un-redact `Player.technologyDeck`) **merged**
during this milestone (`sc-boardgame/rulesEngine#13`, commit `270457c`) — but `server/.engine-ref`
still pins an ancestor commit (`3298dac`) that predates it, verified directly
(`git merge-base --is-ancestor 270457c 3298dac` fails). **So this page was built fully against the
un-redacted shape, and it degrades honestly on every connection today**, because that is the actual
state of the wire right now, not a hypothetical for later.

**The `ui-console` mirror needed no change.** `view.ts`'s `Player.technologyDeck: CardId[]` was
already a field on the wire-mirror type before this PR — only its runtime VALUES were redacted to
`[]`. The one thing this stream added on the `ui-browser` side is the projection of that
already-typed field (`projectView.ts`'s `projectLocalPlayer`) plus two new catalog projections
(`projectCatalog.ts`): `CardDef.cost` (a technology's printed cost, keyed by `CardId`) and
`Catalog.factionTechnologyCardIds` (a faction's full technology roster, for the page's "Available"
area) — both additive, optional fields, following the same "real producer always populates it,
optional purely so a pre-existing hand-built `Catalog`/`LocalPlayerState` literal keeps compiling"
convention `technologyCardIds`/`unitComponentCounts` already established.

#### A genuinely separate surface from the existing `TechnologyPage` (§13.17) — not a replacement

The two answer different questions and must coexist, because one pre-existing pinned test
(`BuildingModal.technology.test.tsx`) fixes `TechnologyPage`'s exact roster/shape — it asserts the
tile list is `legal`'s offers and ONLY `legal`'s offers, with an exact `.build-modal__subtitle`
list of `['Technology']`. Doc 12 §1.1's reversal (roster from the catalog, not `legal`) is the
OPPOSITE rule, so folding the new content into that component would have broken the pin outright.

**Correction (§13.27): the "Roster source" row below describes the split as M23 built it, which
was backwards — see §13.27 for the corrected split and why.**

|  | `TechnologyPage` (§13.17, unchanged) | `TechnologyInventoryPage` (new, this milestone) |
|---|---|---|
| Answers | "What can I buy RIGHT NOW" | "What have I already bought, and what's still in my pile to buy" |
| Roster source (as M23 shipped it — **superseded, §13.27**) | `legal` only | The catalog: `technologyDeck ∪ playAreaTechnologies` ("In Deck"), `factionTechnologyCardIds` minus that ("Available") |
| Reachable | Only during the viewer's own active Research order's `TECHNOLOGY` step | Any time (doc 12 §6: "the Inventory is browsable with no order open") |
| Price | Each offer's own payment, by `techName` (doc 10 §5) | `Catalog.cards[cardId].cost`, by `CardId` (doc 13 §2) |

A technology can appear on both at once with no contradiction: still in the deck (so `owned:
false`, draggable) on the new page, and also offered by `legal` (so listed) on the old one — they
are different slices of the same truth, not two answers to the same question.

#### Reused verbatim, once again

The thesis that held for §13.17 ("this is a generalization, not a subsystem") held again here: no
new cart kind, no new matcher, no new payment path. A not-yet-bought "In Deck" tile is
`TechnologyTile` with the SAME `target: 'toStaging'` drag, staged into the SAME cart slot, paid and
submitted through the SAME `submitPurchaseTechnologyPlacement` — Staging and submit resolve against
`legal` exactly as before (doc 12 §1.1.1: staging is unconditional, for pre-calculation; the
drop-out submit is where `legal` has always actually lived). This page adds a roster and a price,
nothing about the payment/submit machinery.

**One real correctness fix was needed in `TechnologyTile` for this reuse to be right.** The
component's existing `techName → CardId` resolution (`Catalog.technologyCardIds`, doc 10 §5.1) picks
the LOWEST `CardId` sharing a name — the right choice for `TechnologyPage`, which only ever has a
bare `techName` from `legal` and no way to know which specific copy. This page always DOES know the
specific copy (it reads real `CardId`s off `technologyDeck`/`playAreaTechnologies` directly), so
`TechnologyTile` gained an optional `cardId` prop that overrides the name lookup when the caller
already has one — otherwise the two-`Cloaking-Field`-designs case would silently show this player
the WRONG design's face whenever they held the higher-id copy. `locked`/`hint` were added the same
way `ModelTile` gained them in Stream J3 (doc 12 §3.3): additive, defaulting to unset, so
`TechnologyPage`/`CardFundedTechnologyPage` render byte-identically.

#### The two areas, and the two lock reasons

**Correction (§13.27): this subsection describes M23's shipped split, which the maintainer
reported backwards and which §13.27 corrects. Kept for the historical record; do not use it as a
reference for the current behaviour.**

**In Deck** (`technologyDeck ∪ playAreaTechnologies`): a deck entry (not yet bought) is a real drag
source; a play-area entry (already bought) is locked — nothing left to buy, the technology
equivalent of a maxed building's "Max Level". **Available** (this faction's printed roster minus
everything owned) is always locked — there is no command that lets a player acquire a technology
outside their own dealt deck, so it is informational, not a purchase surface. Both locked cases
reuse the exact same `.build-model-tile--locked`/`.build-model-tile__hint` visual language Stream
J3 established, rather than inventing a second one.

`technologyRosterDraggability({ owned })` (`hud/build/technologyInventory.ts`) is the one-argument
pure predicate that decides it — mirroring `inventoryUnitDraggability`'s own signature-as-guard
shape from doc 12 §3.3: it cannot see `legal` because it has no parameter for it, so a future
"just add a legality check" edit has to widen the signature, which shows up in review.

#### Pricing by `CardId` — what the un-redaction is actually for (doc 13 §2)

A technology's printed NAME does not determine its price: the shipped catalog carries two
`Cloaking Field` designs at different costs, and the engine prices a purchase from the
lowest-`CardId` copy in the player's OWN deck. With the deck genuinely visible, this player's
specific `CardId` is known, and `Catalog.cards[cardId].cost` is exact — no name, no ambiguity.
`technologyCatalogCost` (`hud/build/technologyInventory.ts`) is the one place this lookup happens,
folded into `buildTechnologyInventoryRoster`'s own entries. Pinned by both a pure test with two
hand-built same-named designs at different costs, and a component test asserting the tile actually
shown is the one the player's OWN deck holds, not the catalog's lowest-id stand-in.

#### The degraded path — honest, not papered over

**Correction (§13.27): the "what degrades" list below describes M23's shipped split — which side
degraded is now the OPPOSITE of what's written here. See §13.27.**

`buildTechnologyInventoryRoster` returns `degraded: true` whenever `technologyDeck` is empty or
absent — the case that is true on EVERY live connection today, since the wire still redacts it.
This is deliberately not an attempt to distinguish "genuinely empty" (every design purchased) from
"redacted empty": both produce the identical `[]`, and guessing which one is true would be exactly
the kind of client-side inference the hookup guide's honest-absence rule forbids.

What degrades, precisely (as M23 shipped it — **superseded, §13.27**):

- **"In Deck" still shows `playAreaTechnologies`** — that field has never been redacted for any
  viewer, so it stays exactly as accurate as it always was. Only the still-in-deck portion is
  missing, and the page says so in plain language rather than showing nothing with no explanation.
- **"Available" is suppressed entirely, not partially computed.** With the deck's true contents
  invisible, `factionPool − owned` would show almost the WHOLE faction roster as "available to
  research" — a fabricated list wearing an honest label, worse than an explanatory note. The page
  shows the note instead.
- **No price is ever guessed by name as a fallback.** This is doc 13 §2's entire argument: pricing
  by `techName` is ambiguous by construction, which is precisely what the un-redaction exists to
  fix. An entry the roster can't resolve renders no cost at all, never a `techName`-keyed guess.

**The exact condition under which the notice disappears, everywhere:** `server/.engine-ref`
re-pins to a `rulesEngine` revision descending from `270457c`. No further `ui-browser` change is
required — `LocalPlayerState.technologyDeck` is already projected unconditionally today, it is
simply empty. Recorded in `docs/design/ui-design/10-known-limitations.md`'s own row for this.

#### The page's home: an interim toggle, not doc 12 §6's navigator

**Note, corrected in the J-navigator milestone (§13.25).** Everything below this note describes the
toggle exactly as it shipped in M23 — kept for the historical record of why it was built this way —
but it no longer exists in the current tree. Doc 12 §6's real navigator has landed and REPLACED it
outright, folding this page into the same three-page arrows every other Inventory page now uses.
See §13.25 for the current shape; do not use `browseTechnologyInventory` or
`.build-modal__inventory-nav-button` as a reference for new code — both are gone.

Doc 12 §6 describes a free-browsing 3-page navigator (arrows) shared by all three Inventory pages,
with the engine step still auto-selecting a page on change. That navigator is sibling milestone
J5's job (Inventory page 2's catalog-rostered Buildings/Modules/Base merge) and had not landed when
this milestone was built. Inventing the FULL 3-page navigator here would have meant redoing J5's
own page-2 restructuring work twice. Instead, `BuildingModal.tsx` gained a small, self-contained
local toggle (`browseTechnologyInventory` state, `.build-modal__inventory-nav-button`) that:

- is available whenever nothing else already owns this modal's slot for a real pending decision
  (hidden during the engine-derived `TECHNOLOGY`/`STRATEGY` pages and the card-funded purchase page
  — all three keep their shipped, pinned behaviour completely untouched);
- resets to the default page whenever the ENGINE-derived page actually changes — the same "seed
  then let the user deviate" policy doc 12 §1.2 describes for the real navigator, applied in
  miniature so a fresh order is never left hidden behind a stale manual browse state.

**Recorded as a known follow-up, not silently left as the final shape**: when J5's real navigator
lands, this toggle should fold into it as the third page-arrow position rather than surviving
alongside it — see `docs/design/ui-design/10-known-limitations.md`. **Done — §13.25.**

**Tests, as they shipped in M23 (superseded twice — see §13.25 for the navigator rewrite and
§13.27 for the roster-content fix; neither test file's M23 assertions described below are current
any more).**
`src/hud/build/technologyInventory.test.ts` (15 cases — pricing by `CardId` including
the two-Cloaking-Field-designs case, the roster derivation for both areas, the degraded-empty-deck
path including the "In Deck still shows the play area" and "Available is suppressed, not
partially computed" rules, and the one-argument `technologyRosterDraggability` signature) is
UNCHANGED and still current — it pins pure logic the navigator never touched.
`src/hud/build/BuildingModal.technologyInventory.test.tsx` (12 cases — the toggle's default/open/
closed states, the roster actually on screen including the correct same-named-design tile, the
locked states and their hints, the degraded notice and its "Available" replacement text, and that
the toggle is absent — never displacing `TechnologyPage` — during a real active Research order's
`TECHNOLOGY` step) was REWRITTEN by the J-navigator milestone, not merely edited: its entire subject
(the toggle) no longer exists, so a byte-for-byte pin of it can't be kept — but every CONTENT-level
assertion (the roster, the locked states, the degraded path) carried forward unchanged, only the
navigation trigger changed from a toggle click to arrow clicks. `projectCatalog.test.ts` and
`projectView.test.ts` each gained a handful of new cases (additive only, no pre-existing case
touched) for `CardDef.cost`, `factionTechnologyCardIds` and the `technologyDeck` projection —
untouched by the navigator.

---

### 13.25 Iteration 6 — the J-navigator: the Inventory's real page-arrows, and the derived/local reconciliation

Doc `.../iteration6/12-inventory-overlay.md` §6, plus the local-page-navigation reversal §1.2
describes. This is the piece every milestone that touched the Inventory deferred out of its own
scope, each for a locally sound reason — M20 (§13.21) left it "untouched", M22 (§13.23) deferred it
explicitly as "the page navigator (doc 12 §6)", and M23 (§13.24) built a small interim toggle and
said so. All three pages (Units — §13.21, Buildings/Modules/Base — §13.23, Technology — §13.24) were
finished before this milestone; this is the piece that lets a player move between them freely, and
it retires M23's toggle rather than letting a second mechanism survive beside it.

#### The reconciliation, decided explicitly (doc 12 §1.2's own instruction: "reconcile, don't choose")

Doc 12 §1.2's tension is real: §13.11/§13.15 established the overlay's page as **derived**, never a
local counter, specifically so the console and the map overlay can never disagree and so a step
advancing (or `BLD-BG-070`'s base-skip) just works with zero prediction code. The new Inventory
wants **local, free-browsing** navigation between three fixed pages. Both stay true, reconciled the
same way `useScreenAutoSelect` already reconciles the console's Overview tabs against
`defaultScreen` — **the derived value seeds the local one; the player may deviate; a further real
derived change reseeds, overriding the deviation.**

Concretely (`src/hud/build/inventoryNav.ts`, consumed by `BuildingModal.tsx`'s own local
`inventoryPage` state):

- **Local pages**: `'UNITS' | 'UPGRADES' | 'TECHNOLOGY_INVENTORY'` — three, matching doc 12 §6's own
  count ("the Inventory always has three pages, whatever the game state"). Deliberately named
  `TECHNOLOGY_INVENTORY`, distinct from `OverlayPage`'s own `'TECHNOLOGY'` member (the Research
  order's engine-driven page, `TechnologyPage` — a full takeover, not part of this navigator at
  all): conflating the two names was exactly the trap M23's own doc comment had to hand-write
  around ("a genuinely separate surface... not a replacement"); a distinct name removes the need to.
- **Seeding** (`inventorySeedForOverlayPage`): a derived `OverlayPage` of `'UNITS'` seeds the local
  `'UNITS'` page; `'UPGRADES'` **or** `'BASE'` both seed `'UPGRADES'` — see "Why Base folds in"
  below; `'TECHNOLOGY'` (Research), `'STRATEGY'`, and `null` (no order) seed nothing, because none
  of them are part of the Inventory's own domain (they're full takeovers, or there's simply no
  Inventory content to seed).
- **Reseed policy** (`reconcileInventoryPage`, a pure function of `(prevOverlayPage, nextOverlayPage,
  currentLocalPage)`): a REAL transition (`prev !== next`) whose new value seeds something
  overrides the local page unconditionally; a real transition whose new value seeds nothing (into a
  full takeover, or into "no order") leaves the local page exactly where it was, so the player's
  place in the Inventory is preserved for whenever they return to browsing it; no transition at all
  is always a no-op — this is the half that lets the player deviate and stay deviated.
- **One deliberate difference from `useScreenAutoSelect`'s own policy, spelled out because the doc
  explicitly says to "reuse that policy's structure, including its stop-auto-selecting behaviour."**
  `useScreenAutoSelect`'s `manualRef` never resets — once the console player picks a tab, auto-
  selection stops for that panel's ENTIRE LIFETIME. The Inventory's derived page can legitimately
  change SEVERAL times while the modal stays open (a Build order walks `UNITS → UPGRADES → BASE` one
  `PassBuildStep` at a time), and doc 12 §1.2 is explicit that each of those real transitions should
  re-show the new step's page: *"when the order advances to `UPGRADES`, the player is shown
  Buildings & Modules. After that they may navigate away."* So "stop auto-selecting" here is scoped
  to ONE derived value, re-armed on every subsequent real change, rather than locked for the panel's
  lifetime — precisely the shape M23's interim toggle already used in miniature
  (`useEffect(() => setBrowse(false), [page])`), now generalized from a boolean to three pages and
  factored into a named, independently-tested policy function instead of living inline.

**Why Base folds into the same local page as Buildings/Modules, rather than getting a fourth slot.**
The engine's own `BuildFrame.step` genuinely has three values (`UNITS`, `UPGRADES`, `BASE`) because
a Build order walks three separate sub-steps, each its own `PassBuildStep` — that machinery is
untouched. But doc 12 titles its OWN page 2 **"Buildings, Modules, Base"** (§4) — one browsable page,
three areas — and this repo's milestone plan names it the same way (`05-milestones-testing-
acceptance.md` M22: "Inventory page 2 (Buildings/Modules/Base)"). The task that commissioned this
milestone names the Inventory's pages the same way doc 12 does: "Units / Buildings & Modules /
Technology" — three, not four. `BuildingModal.tsx`'s `'UPGRADES'` local page therefore now renders
`BuildingsModulesPage` AND `BasePage` together (a divider between them, matching the visual seam
already used between Buildings and Modules within the first of those two); the engine's real `BASE`
step still exists, still drives the Next-step button and the special-order hint exactly as before,
and still seeds this SAME local page — it simply doesn't need a fourth arrow position of its own.
This was verified safe against every pre-existing pinned test before landing: no test asserts Base's
ABSENCE from the `'UPGRADES'` page's rendered output (`BuildingModal.buildingsModules.test.tsx`
selects its Buildings/Modules grids by fixed index, `[0]`/`[1]`, unaffected by a third
`.build-modal__units` block appended after them), and no test exercised `BASE`'s OWN rendering in
isolation at all (`BasePage` had no dedicated component test — only pure `buildStepFlow.test.ts`
cases referenced the `'BASE'` `OverlayPage` value, unrelated to what renders).

#### The conditional Next Step (doc 12 §6)

Doc 12 §6: *"Next Step renders only when there is an active order whose step the button can
advance... Its `disabled`/presence is a presence-check over `legal`... never a frame inspection."*
Before this milestone the Next-step block was unconditionally rendered (disabled-but-visible when
not legal) whenever live mode showed a Build-flavoured page — harmless while the overlay only ever
existed during an active order, but the Inventory is now openable and browsable with **no** order at
all (the bottom-bar Build button is renamed **Inventory**, doc 12 §6's own "explicit open
affordance" — `BuildableUnits.tsx`), which would otherwise leave a permanently-disabled dead button
on every such visit. So PRESENCE — not merely `disabled` — is now itself the presence-check on the
Inventory's three local pages: the block renders only when `useCanPassBuildStep()` is true, and it
renders IDENTICALLY regardless of which local page is currently viewed, because (doc 12 §6) "it acts
on the engine's current step, not the page being viewed." Browsing to the Technology-inventory page
mid an active Build order no longer hides the button the way M23's interim toggle did — that hiding
was never actually asked for by doc 12, only a side effect of the toggle's own narrower scope.

**One page keeps the OLD, unconditional-presence rule verbatim, and that is deliberate, not an
inconsistency.** The engine Research order's own `'TECHNOLOGY'` page (`TechnologyPage`, a full
takeover, unrelated to the Inventory's local navigator) still renders its Next-step variant
UNCONDITIONALLY whenever that page is showing, `disabled` exactly when `useCanPassResearchStep()` is
false — `BuildingModal.technology.test.tsx`'s pre-existing, pinned cases (*"is DISABLED on the
Technology page when no PassResearchStep is offered (presence-gated, not assumed)"*) assert exactly
that rendered-but-disabled shape, and this iteration's own bar forbids editing a pre-existing test.
The two rules can coexist without contradiction: a real Research order's `TECHNOLOGY` step is by
definition an order that IS open (there is always something to potentially pass, even in the rare
moment `PassResearchStep` itself isn't currently legal), which is exactly the case the OLD rule was
written for; the NEW conditional rule exists specifically for the Inventory's browse-with-no-order
case the old rule never had to handle, because that case did not exist before this milestone.

#### What's gone, what's new

| | Before (M23 interim) | After (this milestone) |
|---|---|---|
| Mechanism | One boolean toggle (`browseTechnologyInventory`), one button | Local `inventoryPage` state (3 values), two arrows + a label |
| Reachable pages | Units (default) ⇄ Technology inventory | Units ⇄ Buildings & Modules (+ Base) ⇄ Technology inventory, freely, either direction |
| Seed policy | Resets to Units on every derived-page change | Seeds to the derived page's own local page (§ above) on every REAL derived-page change |
| Next Step while browsing | Hidden on the one local page the toggle owned | Present/absent uniformly across all three, keyed only to `legal` |
| Open affordance | Bottom-bar **Build** button | Bottom-bar **Inventory** button (renamed, doc 12 §6) |

`src/hud/build/inventoryNav.ts`'s own header carries the same reconciliation account for a reader
who lands there directly; this section is the narrative version for a reader working through the
file top-to-bottom.

**Tests**: `src/hud/build/inventoryNav.test.ts` (20 cases, pure) — the cycle order and its wrap in
both directions, every `OverlayPage → local page` seeding case including `'BASE' → 'UPGRADES'` and
the two full-takeover/no-order cases seeding nothing, and `reconcileInventoryPage`'s full policy:
no-op on no transition, reseed-wins on a real transition, reseed re-armed on a SECOND real
transition (the property that distinguishes this from `useScreenAutoSelect`'s permanent lock), and
preservation across a transition into/through a full-takeover page.
`src/hud/build/BuildingModal.inventoryNav.test.tsx` (14 cases, jsdom) — the derived seed for all
three `OverlayPage` values including Base's own tile rendering alongside Buildings/Modules on the
shared page, a real derived transition overriding a manual browse and the override being re-armed a
second time, a transition to "no order" preserving the last-browsed page, the conditional Next
Step's full absent/present/re-hidden lifecycle across all three local pages, that the OLD toggle
class (`.build-modal__inventory-nav-button`) is gone and exactly one `.build-modal__inventory-nav`
block ever renders, and that mock mode renders no arrows and always the Units page regardless of
interaction. `src/hud/build/BuildingModal.technologyInventory.test.tsx` (15 cases — up from M23's
12) was REWRITTEN, not merely edited, because its entire subject (the toggle) no longer exists —
see §13.24's correction note for the full account of what changed and what didn't. Every OTHER
pre-existing test file in `src/hud/build/` and `src/live/buildStepFlow.test.ts` passes UNMODIFIED —
in particular `BuildingModal.buildingsModules.test.tsx` and `BuildingModal.units.test.tsx`, whose
continued passing is this milestone's own proof that folding Base into the shared page and
switching page routing from the derived `effectivePage` to the local `inventoryContentPage`
disturbed neither page's previously-shipped rendering.

**Not built here**: the "Buildings & Modules" local page's INTERNAL layout is unchanged beyond the
Base tile's addition (still `BuildingsModulesPage` then `BasePage`, not re-flowed into one merged
grid) — doc 12 §4 asks only that the three areas share one browsable page, not that their existing
per-area layouts be redesigned. `BuildableUnits.tsx`'s CSS class (`hud-buildable-units__open-build`)
and its container comment predating Iteration 6 are left as they were beyond the visible label and
title text — a class/comment rename touching an unrelated component was judged not worth bundling
into this diff.

---

### 13.26 Post-Iteration-6 fix: the panel's own title still read "Build"

**Correction.** §13.25's own table (*"What's gone, what's new"*) records the bottom-bar **open
affordance** changing from a **Build** button to an **Inventory** button — but no section of this
file, and no J-milestone's own diff, ever touched `BuildingModal.tsx`'s `.build-modal__title`
itself. The panel's own heading kept reading **Build** on its default (`showInventory`) branch even
with no order open at all — confirmed live, not merely inferred: a mock-mode smoke pass
(`docs/agents/tasks/iteration6/live-verification.md` §3b) opened the panel via the **Inventory**
button and screenshotted the result (`.../screenshots/02-inventory-resources-staging-open.png`) with
the header still reading "Build," and recorded the gap explicitly rather than treating it as
resolved. This section documents the follow-up fix that closes it.

**Why the fallback string itself is unchanged, and what changed instead.** Every reachable input to
that fallback — mock mode; live mode with no order at all; live mode with a bystander order or an
order at a non-purchasable step (`ResearchStep.COMBAT_CARDS`); live mode with a REAL Build order
genuinely active — is independently pinned, verbatim, by a pre-existing test written during one of
the J-milestones above (`BuildingModal.buildingsModules.test.tsx`'s *"titles itself Build, not
Research or Strategy"*; `BuildingModal.inventoryNav.test.tsx`'s *"a transition to 'no order'"* case;
`BuildingModal.technologyInventory.test.tsx`'s *"no order open"*/wrap-around cases;
`BuildingModal.technology.test.tsx`'s COMBAT_CARDS/bystander/mock-mode cases). This iteration's own
bar forbids editing any pre-existing test, and no rewording of `.build-modal__title`'s fallback
string can satisfy all of them at once — they collectively cover the entire input space. The fix
therefore **adds** rather than **rewrites**: a new, primary heading,
`<p className="build-modal__panel-title">Inventory</p>`, renders whenever `showInventory` is true
(i.e. on exactly the Inventory's three local pages — Units, Buildings & Modules, and the Technology
inventory — never on the Strategy, Research-Technology or card-funded Event-card full-takeovers,
which correctly are NOT the Inventory and render no such label). The pre-existing element keeps its
class (`build-modal__title`) and its exact, byte-identical text logic — still literally "Build" in
every state those tests pin, still literally "Technology" on the Inventory's own third page — but is
demoted, via a CSS-only modifier (`build-modal__title--sub`), to a small secondary caption beneath
the new primary label wherever it appears alongside it. The "you are acting on a Build/Research
order" meaning those secondary words carry is therefore preserved rather than lost, exactly where it
is still true, just no longer the only thing the player reads.

**Tests**: `src/hud/build/BuildingModal.panelTitle.test.tsx` (new — 7 cases): the new label present
in mock mode (the exact live-verification scenario), present with no order open in live mode,
present with a real Build order active, present alongside the unchanged "Technology" caption on the
Inventory's third page, and absent — with each page's own pre-existing caption untouched — on the
Strategy, Research-Technology and card-funded pages. Every pre-existing `BuildingModal.*.test.tsx`
file passes unmodified; their continued passing is this fix's own proof that no rendered text
changed anywhere they look.

---

### 13.27 Post-Iteration-6 fix: the Technology inventory's "In Deck"/"Available" split was backwards

**Correction.** §13.24 built "In Deck" as `technologyDeck ∪ playAreaTechnologies` and "Available"
as this faction's printed roster minus that union. The maintainer reported this backwards, in
their own words: *"'In Deck' should only show what was already bought from the technology pile.
'Available' should be what is still in the technology pile, available to be bought."* This section
documents the fix (`fix/i6-fix-tech-roster`) that corrects it — a semantics fix only, no layout,
no new command, no new field.

**What `Player.technologyDeck` actually is, verified against `rulesEngine` rather than assumed
from its name.** `SetupDecider.splitFactionDecks` (`SET_BG_090`) partitions this player's ENTIRE
`Catalog.factionCardPool` into `technologyDeck` (every `TechnologyCard`) and a combat draw pile —
so `technologyDeck` starts as this player's own complete, personal, not-yet-purchased technology
pile, never a shared market to diff a faction-wide roster against.
`ResearchApplier.applyTechnologyPurchased` REMOVES the bought `CardId` from `technologyDeck` on
every purchase and adds it to `playAreaTechnologies` (a `PLAY_AREA`-destined purchase) or
`combatCardDrawPile` (a `COMBAT_DECK`-destined one; see the residual gap below).
`LegalCommandGenerator` generates every offered `PurchaseTechnology` straight off this same
`player.technologyDeck()`. So `technologyDeck` **is** "the technology pile, available to be
bought," in the maintainer's own phrasing, and `playAreaTechnologies` **is** "what was already
bought from the pile" — §13.24's `owned`/`available` sources were exactly reversed, and
`Catalog.factionTechnologyCardIds` (the printed faction roster §13.24 diffed "Available" against)
was never the right source at all: every design in it is ALREADY in one of this player's own two
piles from the moment Setup finishes, so a faction-pool diff can only ever compute "the whole
roster minus what I hold" — which is not "available to buy" under any correct reading, redacted
deck or not.

**The corrected split** (`hud/build/technologyInventory.ts`'s `buildTechnologyInventoryRoster`,
now with no `faction`/catalog-pool parameter at all — it needs only this player's own two piles):

| Area | Contents | Source |
|---|---|---|
| **In Deck** | Technologies already bought | `Player.playAreaTechnologies` only |
| **Available** | Technologies still in the pile, purchasable | `Player.technologyDeck` only |

`technologyRosterDraggability({ owned })` (unchanged — its semantics were always correct; only
which array fed it as `owned: true` vs. `owned: false` was wrong) now applies uniformly to BOTH
grids: an "In Deck" tile is always locked (`owned: true`, hint "Already in your play area"), an
"Available" tile is always a real, unlocked drag source (`owned: false`). §13.24's "Available" grid
had hard-coded `locked` rather than consulting the predicate at all — a smell in hindsight, now
resolved as a side effect of the correction rather than a separate cleanup.

#### The degraded path flips sides, and gets strictly better

§13.24's degraded state suppressed "Available" while showing "In Deck" (`playAreaTechnologies`)
normally, because that was the only field the old split's "In Deck" read that was never redacted.
The corrected split makes this simpler, not just relabelled: **"In Deck" no longer reads
`technologyDeck` at all**, so it has no degraded state whatsoever any more — it renders accurately
on every connection, today's included. Only "Available" (which now literally IS `technologyDeck`)
can degrade, and does, for the identical reason and by the identical mechanism §13.24 already used:
`degraded: true` whenever `technologyDeck` is empty or absent, not attempting to distinguish
"genuinely empty" from "redacted empty" (both produce `[]`, and guessing which is which would be
the client-side inference the hookup guide's honest-absence rule forbids). While degraded,
"Available" is suppressed and replaced with a plain notice — an empty "Available" grid would
silently claim "nothing left to buy," which is exactly as fabricated a claim as §13.24's original
"almost my whole faction roster" bug was, just wearing the opposite face.

**This is a strict improvement in what ships today.** `server/.engine-ref` still pins an ancestor
of the merged un-redaction PR (`3298dac`, predating `270457c` — unchanged since §13.24), so
`technologyDeck` is still `[]` on every live connection. Under §13.24's split that meant "In Deck"
was the only accurate area and "Available" was always a notice. Under the corrected split, "In
Deck" is STILL always accurate (it never depended on the redacted field to begin with) and
"Available" is STILL always a notice — but now the area that degrades is the one the maintainer's
model actually calls "Available," and the area that never degrades is the one they call "In Deck,"
which is the intuitively-expected direction: a player can always see what they've bought, and the
gap is honestly confined to "what's still purchasable," which is precisely the piece the wire
cannot yet supply.

**One residual gap, unaffected by this fix (doc 12 §7.4, unchanged from §13.24):** a technology
purchased to the `COMBAT_DECK` destination moves to `Player.combatCardDrawPile`, which stays
blanked for every viewer by a separate redaction path. That purchase is real and already bought,
but it appears in neither area — the same gap §13.24 already recorded, now simply restated against
`owned`'s corrected source (`playAreaTechnologies`) instead of the old union.

**Tests.** `src/hud/build/technologyInventory.test.ts` — the pure roster/degraded-path cases were
REPLACED, not merely relabelled: the roster derivation tests now assert `owned` is
`playAreaTechnologies`-only and `available` is `technologyDeck`-only, and the degraded-path tests
now assert "In Deck" is identical whether the roster is degraded or not (a case that could not
exist under §13.24's split, where "In Deck" itself partly depended on the redacted field).
`src/hud/build/BuildingModal.technologyInventory.test.tsx` — same treatment: the roster/locked-state
assertions now check the OPPOSITE grid for draggability and lock hints, and the degraded-path
assertions now check that the notice guards "Available," not "In Deck." Both files' navigation,
pricing-by-`CardId`, and Cloaking-Field-two-designs assertions are unaffected — this is a roster-
composition fix, not a pricing or navigation one. No other pre-existing test file in the repo
references either area's copy or composition, so no other file needed a change; the full suite
(146 files / 2939 tests) passes, `npm run build` and `npm run lint` are clean, and mock mode is
unaffected beyond the same generic degraded-path rendering every live-redacted connection also
gets — no mock-specific branch was added or removed.

`docs/design/ui-design/10-known-limitations.md`'s Technology-inventory row is updated in place to
describe the corrected split and the flipped degraded side, rather than adding a second row for the
same page.

### 13.28 Post-Iteration-6 fixes: the Staging canvas, and technology cards end to end

Six defects reported from live play, in one pass. Four are about the **Staging** canvas; two finish
the technology-card work §13.17/§13.24/§13.27 started. Every one of them is a rendering or pricing
defect — no command, no legality rule and no wire shape changed anywhere in this pass.

#### 13.28.1 The Staging drop offset — the mapping was never the camera's inverse

*"When ANY thing (marker, card or unit) is placed in the staging area, it is never placed exactly
where I dropped it off — there is always some sort of weird offset."*

`BuildDragContext` normalizes the release point against the drop area's screen rect
(`dropPositionInRect`, 0..1 in SCREEN space) and `StagingCanvas` mapped that pair onto world
coordinates **linearly** — `(x - 0.5) * STAGING_WORLD_WIDTH`, `(y - 0.5) * STAGING_WORLD_DEPTH`. A
tilted perspective camera projects the ground plane onto the screen non-linearly in both axes, and
those two world extents (3.0 × 1.6) had no relationship at all to what the camera actually framed
(~9.4 × ~7.0 at the shipped angle). The mapping was therefore wrong twice over: a systematic offset
that grew toward the edges, *plus* a scale mismatch that confined every drop to roughly the middle
third of the panel.

New `src/hud/build/stagingLayout.ts` replaces the guess with the exact inverse of the projection:
`stagingGroundPoint(x, y, aspect)` builds the camera ray through the released point's NDC and
intersects it with y = 0. `STAGING_WORLD_WIDTH`/`STAGING_WORLD_DEPTH` are **deleted**, not retuned —
there is no arbitrary world extent left to drift out of agreement with the camera, because the same
module now owns both. The live canvas aspect comes from R3F's own `size` (`useStagingAspect`), so
the mapping stays correct at any panel shape and re-derives on resize. `stagingLayout.test.ts` pins
the property rather than any coordinate: an independent re-projection round-trips every normalized
drop position back to itself, at two different aspects.

#### 13.28.2 The Staging camera — much more top-down

*"All markers and cards are placed in the staging area at too much of an angle (we want more of a
top down view there)."* The shipped camera sat at `[0, 2.1, 3.0]` looking at `(0, 0.12, 0)` — ~35°
above the ground, so flat that the visible ground was ~9.4 across by ~7.0 deep inside a panel only a
fifth as tall as it is wide.

`STAGING_CAMERA_ELEVATION_DEG` is now **75°**, at the same viewing distance (so the horizontal
framing, and therefore every model's apparent width, is unchanged) and aimed at a genuine ground
point (`(0, 0, 0)` — the old target sat *above* the plane, which put the world origin off the
panel's own centre). The visible ground becomes ~9.4 × ~2.9 against a panel aspect of ~3.4:
near-isotropic. Deliberately short of straight down, which would flatten every 3D unit model into an
unrecognizable blob seen from directly overhead.

#### 13.28.3 Staged pieces were far too small

Every parked piece rendered at its raw scene size — a unit model is `UNIT_MODEL_HEIGHT` (0.374)
across a ground the camera frames ~9.4 world units wide, i.e. ~4% of the panel's width, ~29px in a
730px panel. `STAGING_MODEL_SCALE` multiplies each kind up, per family rather than one number:
`unit`/`worker`/`transport` ×2.5; `module`/`base` ×2.8; `building` ×3.2; `technology` ×3.0 — the flat
marker/card faces get more because the thing being read IS the printed face (a building's level art,
a card's rules text). These are multipliers of each kind's OWN base geometry, which is why
`technology` is not simply the largest number and still ends up the largest piece on screen: a card
renders as a full-bleed quad at the printed 1354×2089 ratio (§13.28.8), so ×3.0 puts it at ~13% of
the panel's width but ~65% of its depth. It can afford that — the cart holds at most one technology
at a time (`addPlacedItemRespectingSingleSlot`). Applied as a wrapping `<group scale>` in
`ParkedItem` with the position on that same group, so a piece grows in place rather than sliding off
its drop point; `ModelView` itself is untouched, and `ModelTile`'s own mini-canvases (its only other
caller) render exactly as before.

#### 13.28.4 A staged technology showed no cost

*"Technology cards do not seem to have their correct cost when placed into the staging area."*
`buildCost.technologyCost` had exactly one source: the `techName → ResourceCost` map derived from the
**offered** `PurchaseTechnology` commands (§13.17 — still the right primary source, being the
engine's own published price for a purchase actually on offer). But the Inventory's Technology page
is browsable with no Research order open at all, so nothing is offered, the map is empty, and a
technology staged from there priced at a flat `{0, 0}` — in the Requested total and in the per-item
hover chip alike.

`technologyCost` gains a second, ordered source: the catalog, keyed by that copy's exact `CardId`.
This is **not** the by-name catalog lookup §13.17 rules out — a `CardId` names one physical printed
design, so its cost is exact, which is the same argument `technologyInventory.ts` already makes for
the Inventory's own readouts. The id travels from the tile through the drag
(`BuildDragPayload.technologyCardId`) into the cart (`PlacedItem`/`BuildItem.technologyCardId`) as a
**pricing key only** — the submit still carries `technologyId` verbatim and never reads it, so doc 10
§5.1's three-id-space trap is untouched. An offered payment always wins where one exists.

#### 13.28.5 Technology art is per FACTION, and per printed COPY

Two corrections to `technologyArtManifest.ts`, both reported ("separate technology card assets exist
even for the different factions, not only the races"; "some technology cards have the same name …
they still may have different values and different card assets … however they share the same
asset").

**Per faction.** The manifest picked ONE leader per race as that race's sole art source, for two
stated reasons — technologies are race-level in the *rules*, and `terran/arcturusmengsk` had no
`technology/` directory at all, so terran had only one option anyway. Both halves are now false: that
directory exists (22 files), so all six leaders have one, and the files genuinely differ between the
two leaders of a race (`md5sum`-verified on `Nuke`, `Recall`, `Consume`). A technology is race-level
as a rule, but its printed card is faction-specific art. The table is keyed by LEADER now, every
leader's own directory is read, and the public layout is `/assets/cards/technology/<leader>/…`.

**Per printed copy.** A faction's pile carries two or three separate `CardId` copies of most designs,
and every value-bearing design's copies print *different* combat values — `Yamato Gun` major 9/9 AND
10/9, `Increased Carrier Capacity` 9/8 · 9/9 · 10/9, `Burrow` 0/5 AND 0/6. Two copies a player can
hold at once, which the Inventory already lists independently, were rendering the same face. Each
entry now carries an ordered `sourceFiles` list, one per printed copy, and `projectCatalog.ts`
resolves art **per `CardId`** through `assignTechnologyArtVariants`: a copy whose printed major
values match a filename's `<attack>-<health>` suffix takes that file; the rest fill in order (which
is what rescues the three designs the upstream pack misnames — `Siege Mode`, `Increased Reaver
Capacity`, `Improved Flyer Attack`, where the leftover file IS the missing copy's real scan, just
labelled wrong); a copy with no scan left shares the last, which happens only between copies printing
identical values.

The colocated test now asserts exhaustiveness in BOTH directions — every listed file exists on disk,
*and* every file on disk is either claimed by an entry or listed in
`TECHNOLOGY_EXCLUDED_SOURCE_FILES` (Brood War designs, plus `queenofblades`'s one anomalous
protoss-named file). A newly-added scan upstream can no longer be silently ignored the way
`arcturusmengsk`'s whole directory was. Public assets grow from 31 MB to 128 MB, in line with the
224 MB of per-leader combat-card art already tracked, and `prep-assets.mjs` builds every destination
path through the manifest's own `technologyArtPath` rather than a second copy of the layout rule.

#### 13.28.6 The Inventory Technology page: one grid, and where its hover-enlarge goes

*"Remove the separation of 'In Deck' and 'Available' — we only want to display all technology cards
that are currently in the technology deck."* §13.27's corrected split is therefore not re-labelled
but **removed**: `buildTechnologyInventoryRoster` takes one pile (`technologyDeck`), returns one list
(`cards` + `degraded`), and reads `playAreaTechnologies` not at all — already-bought technologies
have their own surface, the play-area strip (§13.18). With the split went the per-entry `owned` flag
and `technologyRosterDraggability`: there is no locked case left on this page, because being in the
deck and being purchasable are the same fact. The degraded notice now guards the whole page,
unchanged in mechanism.

Separately: *"when hovering over technology cards, they should be prominently displayed further to
the left, below the Staging Area. Currently they are displayed at the top directly overlapping the
Inventory."* `<Card>` gains an `enlargeAnchor` prop — `'preview'` (the default: every shipped call
site's existing top-of-viewport behaviour, right for the hand/discard/event cards, whose previews sit
LOW) or `'stagingBelow'`, which pins the overlay into `buildLayout.mapDropBandPx`'s free band and
sizes it to that band. Reusing the band the panel geometry already computes means the anchor cannot
drift out of agreement with the panels: re-tune `STAGING_PLACEMENT` and it follows.
`TechnologyTile` uses it unconditionally — every technology tile lives in the right-hand Inventory
panel, so the top anchor was covering the very grid being browsed in all of them.

#### 13.28.8 A staged technology rendered upside down and cropped

*"Dragging technology cards into the staging area is weird. They are displayed upside down and
cropped in the staging area (looks like zoomed in on the card — the card is not fully visible)."*

A parked technology rendered through `PackedMarker` on `square.obj`, the same path the
module/base/building markers use — which is correct for THEM and wrong for a card, for a reason
specific to that model. `square.obj` is authored with a **packed UV**: its top and bottom geometric
faces each map to one HALF of a front-over-back marker scan, which is precisely why
`useBaseMarkerModel.ts` preserves the authored `uv` instead of reassigning a full-bleed one (that
hook's own header records the earlier bug from doing the opposite). Painting a whole card image onto
it therefore showed one half of the card, stretched from the card's tall 1354×2089 shape onto a
square face — the reported "zoomed in, not fully visible" — with its orientation decided by the
marker UV rather than by the card, hence "upside down".

A technology card is not a two-sided token; it is one full-bleed image, so it now gets a full-bleed
quad. New `CardMarker` in `buildModels.tsx` mirrors `WorkerMarker`'s transform exactly
(`rotation={[-Math.PI / 2, 0, 0]}`, so the quad lies on the ground and the texture's top edge points
away from the camera — up the screen under the Staging camera's top-down view) and derives its height
from the loaded texture's own aspect, falling back to the printed `CARD_ASPECT` so an art-less or
not-yet-loaded card is already card-shaped rather than briefly square. `MeshBasicMaterial`, like
`WorkerMarker` and unlike `PackedMarker`'s lit `MeshStandardMaterial`: printed rules text should read
at full contrast rather than be shaded by the light rig. The art seam is untouched — `textureUrl` is
still `technologyArt ?? null`, and the `null` branch renders a plain faction-coloured card-shaped
quad with no texture load attempted at all. `PackedMarker` and the three marker families that
legitimately use it are unchanged.

`STAGING_MODEL_SCALE.technology` drops ×3.4 → ×3.0 in the same change, because the base geometry it
multiplies is no longer a 0.442-wide square slab but a 0.411-wide card at a 1.543 aspect — at ×3.4
the card would have covered ~74% of the panel's depth.

#### 13.28.9 A name-resolved technology showed the wrong FACTION's card

*"I am Queen of Blades zerg and when dragging a tech card into the staging area it becomes the
Overmind technology card."*

`Catalog.technologyCardIds` is a `techName -> CardId` bridge `projectCatalog.ts` builds for one job:
giving `<Card>` *some* id to render when all a caller has is a bare `techName` from an offered
`PurchaseTechnology`. It keeps the **lowest** `CardId` sharing that name **across the whole
catalog** — and the catalog lays each faction's pool out in blocks, so for every zerg design the
Overmind's copy has a lower id than Kerrigan's. Two call sites resolved through it alone: the
Staging canvas's parked model and the offer-driven Technology page's own tiles.

This was harmless while technology art was race-keyed — both zerg leaders resolved to the same file,
so the wrong `CardId` still produced the right image. **§13.28.5 is what made it visible**: once art
became per-faction, the wrong `CardId` genuinely means the wrong faction's scan. This subsection is
the other half of that change, not an independent defect.

New pure `hud/build/ownTechnologyCard.ts`'s `ownTechnologyCardId(techName, faction, catalog)`
resolves within the viewer's own `Catalog.factionTechnologyCardIds[faction]` first — which can only
ever return a card that faction actually prints — and falls back to the global bridge only when that
can't answer (mock mode, which projects no pool; an unrecognized faction; a design the faction
doesn't print). Where a design has several printed copies it returns the first, which is all a bare
name can determine; a caller that knows WHICH copy it means passes the `CardId` directly and never
comes here (`TechnologyTile`'s `cardId` prop, `PlacedItem.technologyCardId` — the pricing key
§13.28.4 added, now doing double duty as the art key for anything staged from the Inventory).

It deliberately does NOT read `LocalPlayerState.technologyDeck`, which would be equally
faction-correct but is redacted to `[]` on a server pinned before `rulesEngine` `270457c` — a fix
that has to work on today's wire cannot depend on it, and it is no more precise than the pool anyway.

#### 13.28.10 The same card popup, hovering a parked technology in Staging

*"Please hook up the prominent displaying of a technology card when hovering over to the staging
area — I also want to see the technology card pop up when hovering over it in the staging area. When
dragging it it needs to disappear though, keep that in mind!"*

The Inventory's tiles got the `'stagingBelow'` popup in §13.28.6, but a technology already parked in
Staging had none. The obstacle is that a parked card is an **R3F mesh inside a `<Canvas>`**: there is
no `<Card>` element to hover, no preview rect to grow from, and no way to render a DOM portal out of
that reconciler's tree. Building a second popup for it would have broken the hookup guide §1.5 rule
(*"any card-shaped surface reuses `<Card>` — do not build a second preview/enlarge/load path"*).

So the overlay was **extracted** rather than duplicated: `hud/common/CardEnlargedOverlay.tsx` now
owns the portal, the anchor→style decision and the face rendering, and `<Card>` renders it for its
own hover/focus/`forceEnlarged` path exactly as before (`CardPlaceholderFace` moved to its own
module in the same pass, since both files need it and neither may export a non-component beside its
component). `StagingModal` — plain DOM, and already receiving the hovered item id through the
`onHoverItem` callback the per-item cost chip has used since Iteration 4 — renders the same
component with the same anchor. There is still exactly one enlarge path.

Deliberately NOT folded into `CardEnlargedOverlay`: the open/close rules. The two surfaces have
genuinely different ones, and the component knowing about `placementStore` would be the wrong
coupling.

**The drag case is a real hazard, not a nicety.** `StagingCanvas`'s `ParkedItem` returns `null`
while its own placement drag is in flight, so the hovered mesh UNMOUNTS mid-gesture and may never
emit the `onPointerOut` that would otherwise clear `hoveredItemId` — the popup would have been left
hanging over the map for the whole drag, which is exactly where the piece is being dragged TO.
`StagingModal` therefore gates the popup on `placementStore.drag` (a discrete start/end-only
subscription, never a per-move one) rather than trusting a pointer event that provably may not
arrive; `StagingModal.technologyHover.test.tsx` pins that with the hover id deliberately left set,
which is the state the missing pointer-out leaves behind.

The card shown is resolved the same two ways the parked model's own texture is (§13.28.9): the
exact staged copy when the drag carried a `technologyCardId`, else the viewer's own faction's copy
via `ownTechnologyCardId` — so the popup and the model under it can never show different cards.

#### 13.28.11 A second base on the same planet never rendered (issue #32)

*"For some reason the base of player 2 (terran) on antiga prime on a2 is not visible - maybe because
we already have a base on a1 of the zerg player?"* — the reporter's own guess was exactly right.

`PlanetState.base` was a SINGLE optional base, filled by
`state.bases.find(b => b.value.planet === engineId)`. A planet holds one base per AREA, so on a
contested planet each player has their own; `.find` returns the first the wire happens to list and
the rest were dropped before they ever reached the map. The attached state has player1 on Antiga
Prime area 1 and player2 on area 2 — player1's won, so player2's base was invisible.

`PlanetState.bases: PlanetBase[]` replaces it, and `Planet.tsx` maps over the list instead of
rendering at most one. The load-bearing part is that a base now has an id of its own: `BaseMarker`'s
header used to state outright that *"a base has no addressable id"*, so everything addressed one by
its PLANET — `handleBaseClick(planetId)`, `ProjectionIndex.baseIdByUiPlanet`, a `'base'` drag whose
`entityId` was the planet id. All three could only ever name one base per planet. New pure
`live/projection/baseUiId.ts` mints `uiBaseId(planet, areaIndex)`; the index is re-keyed to
`baseIdByUiBase`, the click passes the base's own id, and the drag carries it as `entityId` so
`DragLayer` renders the base actually in flight. Composed from `(planet, area)` rather than the wire
`BaseId`'s `(owner, index)` because the render side is what mints it — `Planet.tsx` knows the area it
is drawing in, and one base per area makes that unique. First writer wins on a collision, so which
base a click destroys can never depend on wire list order.

`bases` is REQUIRED (an empty array), not optional: "no bases here" is a fact worth stating, and it
keeps every consumer on one shape instead of a `?? []` at each call site.

#### 13.28.12 Incidental: the `sc-console/core` wire-mirror catch-up

Not part of the report, but required to build. The sibling `ui-console` merged its `UnitId.owner`
mirror (doc 13 §1's U0) and schemaVersion 35 (`UnitDef.assist`; `supportValue` no longer nullable)
while this repo's own test fixtures still described the older shape, leaving 22 type errors on a
clean checkout. Fixed mechanically: `UnitId` literals carry `owner`, `Unit.controller` is dropped
from `sampleWireView`, unit defs carry `assist` and a plain `supportValue`.
`projectView.test.ts`'s two dual-shape transition blocks flip direction — the fixture is the NEW
shape now, so the helper reshapes back to the OLD one; `unitOwner`'s both-ways read stays pinned,
because a server on an older engine still sends the legacy payload.

### 13.29 Iteration 11, M6b — the card-funded building/module purchase (§13.19's structural twin)

**One `EventCardResolution` kind lifted off the console onto the board a second time.** Base
Construction (`GrantsBuildingOrModule(false)`, *"at a discount of 1 resource"*) and Brilliant
Engineering (`GrantsBuildingOrModule(true)`, *"one free building or module"*) reuse §13.12's
Buildings/Modules page whole — the same `PurchaseTile`, the same Staging area, the same
worker-staging payment, the same drag-out-to-submit release. What differs is entirely underneath,
in exactly the shape §13.19 already established one command over:

| | Plain purchase (§13.12) | Card-funded (this section) |
|---|---|---|
| Command | `PurchaseBuildingOrModule` | `PlayEventCard` |
| Where the payment lives | top-level `payment` | inside `resolutions[].value.payment` |
| `editable` aspect | `['payment']` | `['eventCardResolution']` |
| Discount | `useSpecialDiscount` flag exists | real, and **implicit — no flag on the wire** |
| Ends | the Build order | the Event-card play |

**§13.19's whole discount rule holds verbatim, and is not restated here as a review note.** There is
no subtraction anywhere in the diff: `LegalCommandGenerator.canonicalDiscountedPayment` pre-fills
the offered resolution's payment (full price, one short, or an EMPTY map when `free`), and
`live/cardFundedPurchase.ts`'s building/module sibling sums whatever that payment says. Brilliant
Engineering's `free: true` needs no branch at all — its empty offered payment sums to `{0, 0}`, and
the Staging area's own requested/hovered readouts show that zero rather than the catalog's non-zero
printed cost (the ONE genuine extension over §13.19's own scope, below).

**Selecting, one level deeper, over a structural value instead of a bare name.** §13.19's
`withResolutionPayment` generalization (M6a, its own commit — *"take a resolution locator instead of
a bare `technologyId`, with every pre-existing test passing unmodified"*) is what this section
actually needed: `commandBridge.upgradeEquals(a, b)` compares two wire `Upgrade`s structurally (a
`Building` by its id, a `Module` by its composite `{race, type}`), and
`cardFundedBuildingOrModuleChoiceIn`/`matchCardFundedBuildingOrModulePurchase` are
`cardFundedTechnologyChoiceIn`/`matchCardFundedTechnologyPurchase` copied onto it. Disjoint from
`matchPurchaseBuildingOrModule` by command `@type`, in both directions, pinned the same way.

**The fork lives at drag-start, exactly where §13.19 put it.** `placementDrag.ts`'s
`buildingOrModuleFunding` is `technologyFunding`'s twin: it asks `legal`
(`cardFundedBuildingOrModuleOnOffer`) which of the two commands a drag of this upgrade means, and
records the answer — plus the price captured from the SAME read — on the widened
`PlacementDrag.funding` field the `'building'`/`'module'` variants now carry alongside `'technology'`.
`'order'` stays the default, so every pre-existing drag is byte-identical.

**The page, and why it is not an `OverlayPage`, restated for the same reason.** `PLAY_EVENT_CARDS`
carries no roster naming who holds a granting card, so `CardFundedBuildingOrModulePage` is selected
from `legal` (`useCardFundedBuildingOrModulesOnOffer`), rendered only where the derivation produced
no page (`page === null`) — pinned by a test seeding a real Build order and a card-funded offer at
once. One wrinkle §13.19 never had to resolve: the technology and buildings/modules card-funded
pages are two full-takeovers of the SAME modal slot, and a maintainer's ruling could in principle
offer both at once (two different Event cards, each granting something). `cardFundedUpgradesPage`
is additionally gated on `!cardFundedPage` — the technology page wins the tie, arbitrarily but
harmlessly, since neither card's own playability is affected by which one this one overlay slot
happens to be showing.

**The one genuine extension beyond §13.19's own scope.** §13.19 never fed the card-funded
technology price back into the Staging area's own cost readouts for a PARKED item — a staged
technology already had its own offered-price map wired in from M13. Buildings/modules had no such
wiring at all (`buildingCost`/`moduleCost` always read the catalog), so without an equivalent
addition here, Brilliant Engineering's parked tile would have shown its full catalog price while
sitting in the cart — a false, non-zero number for something the server is genuinely giving away
free, exactly the "a false cost reads as fact" defect class §13.28.4 exists to prevent. `buildCost.
itemCost`/`totalCost` gain two more trailing optional parameters, `cardFundedBuildings`/
`cardFundedModules` (`live/cardFundedPurchase.ts`'s `cardFundedBuildingOrModulePriceMaps`, fed
through `liveReact.useBuildingOrModuleCosts()`), consulted FIRST for `'building'`/`'module'` — the
`technologies` override's exact shape, kept as two maps rather than one merged one because
`buildingCost`/`moduleCost` are themselves two catalog maps with no shared key space.

`openConfirmFor` is skipped here for the same reason as §13.19: `PlayEventCard` carries
`editable: ['eventCardResolution']`, and the resource modal already IS this gesture's payment
editor.

**Reached from the tray the same way Technological Advance is.** `eventCardPlay.ts`'s `handoffFor`
gains a `GrantsBuildingOrModule → 'overlayUpgrades'` row alongside its pre-existing
`GrantsTechnology → 'overlayTechnology'` one, and `EventCardOptionsRow.tsx`'s handoff button opens
the SAME overlay through the SAME `uiStore.buildOverlayOpenRequest` bridge — opening the overlay is
page-agnostic, so there is no second `open*Overlay` function anywhere in the diff.

### 13.30 The Inventory is sized, and Staging is the panel that flexes

> *"The Inventory panel (right panel) is too large (on desktop). Make it only as large as it has to
> be in order for the 3 buildings (build page) to fit. Important, the size should still be static
> and never change! Stretch the staging area longer accordingly."* — and, mid-change: *"Make sure
> that it still looks good on mobile."*

**This reverses §13's long-standing width rule**, so read the Iteration 6 Stream J2/J3 sections
above (doc 12 §2.2/§2.3, quoted in `buildLayout.ts`) as history rather than as current behaviour.
Since Iteration 6's re-tile the Inventory had been the row's FLEXIBLE panel —
`width: 'auto'` between a `left` chained off Staging's preferred `38vw` and its own `1.5vw` right
inset, i.e. "takes the remaining width", literally. That is exactly why it grew without bound: at
1920×1080 it resolved to **868.4px** to hold a page whose widest content is three 150px tiles. The
two roles are now swapped. The Inventory takes a width derived from its own content; Staging takes
the remainder.

**The width is the Buildings page, arithmetically.** `.build-modal__unit-grid--buildings` is
`repeat(auto-fill, minmax(calc(150px * var(--ui-scale)), 1fr))` with `gap: var(--space-2)`, so three
tracks need `3 × 150 × scale` plus two inter-tile gaps; add the panel's two side paddings and two
borders and that is `482 × scale + 2`, i.e. **484px at `--ui-scale: 1`**. `auto-fill` then yields
exactly three columns and never a fourth (a fourth needs 624px of content box against the 466px
this leaves).

**Plus 15px that paper would have missed.** `.build-modal__page-scroll` is `overflow-y: auto` and
the Buildings page is taller than the panel, so on any platform whose scrollbars take their own
space (Linux/Windows Chrome, as against the overlay scrollbars macOS and headless Chromium use) the
grid's content box loses 15px. Measured directly in headless Chromium against the built stylesheet:
at 484px with a space-taking scrollbar the grid resolves to **two** columns; at 499px it resolves to
three. The term is unscaled — a scrollbar is chrome the browser draws at a platform size, the same
argument `MODAL_BORDER_PX` already makes. Shipped width: **499px at `--ui-scale: 1`**.

**Static, in the literal sense asked for** — not "capped" or "bounded". `inventoryWidthPx` returns
the same 499px at 1280×720, 1440×900, 1920×1080, 2560×1440 and 3440×1440, because every term is
either a constant or `--ui-scale`, and `--ui-scale` is itself `1` at every viewport ≥1280×720.
`buildLayout.test.ts` asserts that as a set-of-one over the whole desktop range.

| Viewport | Inventory (was → is) | Staging (was → is) |
|---|---|---|
| 1280×720 | 487.6 → **499** | 486.4 → **475** |
| 1440×900 | 582.8 → **499** | 547.2 → **631** |
| 1920×1080 | 868.4 → **499** | 729.6 → **1099** |
| 3440×1440 | 1772.8 → **499** | 1307.2 → **2581** |

**The one thing this costs.** At 1280 wide the Inventory's real content width and Staging's old
`38vw` do not both fit — they overrun by 11.4px — and the ask is explicit about which gives way. So
Staging is 11.4px narrower at the documented desktop minimum, and the map drop band (Staging's own
x-range, §2.2) goes from 178 022 px² to 173 850 px², a **2.3% reduction**, deliberately rebaselined
in `buildLayout.test.ts`'s `done-when 4`. Everywhere wider it is a large gain: the band's width at
1920×1080 goes 729.6 → 1099px (+50.6%).

**Mobile is untouched, and that is a branch rather than a coincidence.** Three tiles need 258px at
`--ui-scale: 0.5`, while a 393px-wide phone has 245px for Staging *and* the Inventory together — the
fixed width is not tight there, it is unreachable. `INVENTORY_WIDTH_CSS`'s second step hands the row
straight back to the pre-change rule, so a portrait phone resolves byte-identically to what shipped:
**Inventory 95.8px, Staging 149.3px at 393×852**, verified in real 393/360/320/412/430-wide viewports
in headless Chromium as well as pinned numerically. The alternative — letting the Inventory take
everything above Staging's canvas floor — was rejected on measurement: it would have moved ~39px
from Staging's drop canvas to an Inventory that still shows exactly ONE tile per row at any of these
widths. A LANDSCAPE phone (852×393) does have room, so it takes the fixed width and gains on both
counts: Inventory 356.5 → 280.1px with three columns, Staging 323.8 → 400.1px.

Source: `hud/build/buildLayout.ts` (`INVENTORY_BUILDINGS_COLUMNS`, `INVENTORY_FIXED_WIDTH_CSS`,
`INVENTORY_WIDTH_CSS`, `STAGING_WIDTH_CSS`, and their `*Px` mirrors). The CSS gate that expresses
"apply the fixed width only if it fits" is a multiplication rather than a conditional, because CSS
has no boolean — the same trick, documented in the same terms, as `hud/common/Modal.css`'s
`--hud-modal-close-shift`.

---

[← 12 · The live map](./12-live-map.md) · [Overview](../ui-design.md) · [14 · The Setup phase →](./14-setup-phase.md)
