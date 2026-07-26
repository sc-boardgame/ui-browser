# 09 — Stream 8: the Build overlay's step-driven flow (Units → Buildings/Modules → Base)

**New feature, `ui-browser` only.** Turns the Build overlay from a single-page cart into the
Build order's three sub-steps, driven by a **Next step** button at the bottom of the Building
modal (the right-hand one).

## 0. Baseline — two facts to establish before designing anything

### 0.1 The requested flow matches the engine exactly

`engine/state/BuildStep.java` declares **`UNITS` → `UPGRADES` → `BASE`**, and `BLD-BG-020` spells
out the same sequence: *(1) build workers/transports/units, (2) purchase one building and/or one
module, (3) build one new base.* `BLD-BG-030` forbids reordering or revisiting.

So the brief's Units → Buildings+Modules → Base is the engine's own cursor, one page per step.
Nothing has to be worked around.

> **Upstream doc bug, worth filing:** `rulesEngine/docs/api-reference.md` §3.4's prose says
> *"a `BuildFrame` walks a fixed sub-step cursor: `UNITS` → `BASE` → `UPGRADES`"* — wrong order.
> Its own per-command table (`BuildBase` at step `BASE`, `PurchaseBuildingOrModule` at `UPGRADES`)
> and the enum are right. Same class of defect as `ResearchStep`'s missing third value
> (README §8). `ui-console`'s `BuildStep` type is already in the correct order.

### 0.2 Workers and transports already submit real commands

`src/hud/build/placementDrag.ts` dispatches on `drag.kind` into **three** implemented release
paths — `releaseUnitPlacement`, `releaseWorkerPlacement`, `releaseTransportPlacement` — added in an
Iteration-4 follow-up (its doc 04 §8) *after* that iteration's README declared them out of scope.
The README is stale; the code wins.

This matters twice over:

- `releaseWorkerPlacement` already implements **exactly** the rule this feature needs for a
  target-less purchase: `BuildWorkers` has no map target, so the release is a DOM-rect test against
  `getParkingDropRect()`, inverted — inside the parking rect (or no readable rect) is a no-op, a
  genuine miss fires the build. Buildings and modules are the same shape. **Copy this, don't invent.**
- `releaseTransportPlacement` is the precedent for a non-area target (a route snappoint), which is
  the closest analogue to the Base page's area target.

## 1. The load-bearing decision: the page **is** `BuildFrame.step`

Derive the visible page from the live wire view's open `Frame.BuildFrame.step`. **Do not keep a
local page counter.** Three things fall out for free:

1. **Skipped steps.** `BLD-BG-070`: a player with no base on the active planet skips sub-step 1
   entirely, so the frame can open *at* `UPGRADES`. A counter would show an empty Units page; a
   derived page opens on Buildings, correctly, with no special case.
2. **"Is a base allowed?"** is never predicted. Pass from `UPGRADES` and look at what comes back:
   a `BuildFrame` still open at `BASE` → show the Base page; no `BuildFrame` at all → the order
   closed, so close the overlay. The engine's `BuildOrderQuery` already decides reachability; the
   UI asks rather than re-deriving. This is the whole of the brief's *"if the rulesEngine allows
   the building of a base…"* condition, and it costs one `if`.
3. **The console stays in sync.** A step passed from the Actions tab moves the overlay too,
   because both read the same frame.

The standing rule this follows: *no client-side rulebook* — see
[`../../../ui-element-hookup-guide.md`](../../../ui-element-hookup-guide.md) §3.

## 2. The Next-step button

Rendered at the bottom of the Building modal's right panel, on **every** page.

- **Action:** submit the `PassBuildStep` that `legal-commands` currently offers, **verbatim**, via a
  matcher in `src/live/commandBridge.ts` (`matchPassBuildStep`) — the same presence-only gating
  every other gesture uses. Never construct the command locally.
- **Disabled** when no `PassBuildStep` is on offer (not your turn, no open `BuildFrame`). Disabled,
  not hidden — a missing button reads as a bug; a greyed one reads as "not now".
- **On resolution:** clear the cart and re-derive. Do not optimistically advance the page.
- **Rejection:** surface through the existing `LiveToasts`/`formatRejection` path, page unchanged.

### 2.1 Clearing between steps

The brief asks for the parking space and the Building modal to be *completely cleared* on each
advance. Implement it as an effect keyed on the **derived step**, not on the button click — so a
step change that arrives from anywhere (the console, another of your own seats) clears too:

```
step changed  →  buildStore.clearItems()
              →  placementStore.clearPending()
              →  buildStagingStore.clear()          // un-stage every worker
```

Note the third one is a real decision: staged workers are an *uncommitted payment*, and carrying
them across a step boundary would silently fund a purchase the player staged for something else.
Clear them, and say so in the modal (a one-line note beats a surprise).

## 3. Page 2 — **Buildings** (top) and **Modules** (below)

### 3.1 What to show — from `legal`, never from the catalog

The brief is explicit: *don't always show all building assets, compare to what the rulesEngine
currently allows.* The source of truth is `liveStore.legal`, filtered:

```ts
legal.filter(c => c['@type'] === 'PurchaseBuildingOrModule')
     .filter(c => c.upgrade['@kind'] === 'Building')   // → distinct BuildingDefId
//   .filter(c => c.upgrade['@kind'] === 'Module')     // → distinct ModuleDefId {race, type}
```

This is not a convenience — it is the only correct source. `BLG-BG-030`/`040` allow exactly one
level above your current level on a track, `MOD-BG-010` caps combined module count at your race's
`moduleSpaceLimit`, and both are own-race-only (`WrongRaceUpgrade`). Rendering the catalog and
filtering client-side would re-implement three rules; rendering the legal set implements none.

A tile shows: the marker art, the printed name (`catalog.buildings[id].printedName` / a module
label), and its cost. Empty section → *"no buildings available this order"*, not a blank panel.

### 3.2 Building marker art — a new per-(building, level) table is needed

`buildTrackIcons.ts` maps a *track* to its **highest-level** marker only (`Barracks → barracks3.jpg`);
this page needs the level actually on offer. The on-disk filenames are stem+level:

```
terran/jimraynor/marker/buildings/  barracks2,3 · factory1,2,3 · starport1,2,3
```

The stem is **not** derivable from the printed name — `Robotics Bay → robo2.jpg` already proves it
(`buildTrackIcons.ts`'s own table). So add a hand-verified stem table plus
`buildingMarkerFileForLevel(buildingName, level)`, with an on-disk cross-check test — the
`planetManifest.ts` / `cardArtManifest.ts` / `resourceArtManifest.ts` precedent this repo uses for
exactly this class of mapping.

Note **level 1 art is missing for some tracks** (there is no `barracks1.jpg`): level 1 is the
starting building, installed at faction choice and never purchasable, so it should never be
requested. Have the resolver return `''` and the tile fall back to its text label — the same
degrade-gracefully shape `buildingMarkerFile` already has — rather than assuming the file exists.

### 3.3 Module art — 3 of the 7 files, and the R&D mapping

The base game has exactly three `ModuleType`s. Confirmed mapping:

| `ModuleType` | File |
|---|---|
| `SUPPLY` | `supplymodule.jpg` |
| `AIR_SUPPORT` | `airsupportmodule.jpg` |
| `RESEARCH_AND_DEVELOPMENT` | **`goldmodule.jpg`** (maintainer-confirmed) |

`assistmodule` / `offensivemodule` / `defensivemodule` are **Brood War** modules (`MOD-BW-*`, engine
M12) — do not render them; they have no `ModuleDefId` the engine would ever offer. Zerg ships no
`supplymodule.jpg`, matching `MOD-BG-020` (Zerg have no Supply module) — so a missing file is a real
signal, not an error to paper over. Put the table in one tested module beside `buildTrackIcons.ts`.

### 3.4 Models and the asset pipeline

| Kind | Model | Status |
|---|---|---|
| Building | `assets/main/shared/models/Trapezoid.obj` | **not yet copied** — add to `MODEL_FILES` in `scripts/prep-assets.mjs` |
| Module | `assets/main/shared/models/square.obj` | already copied to `public/assets/models/square.obj` |
| Base | `square.obj` | same |

**Do not assume the scans are single-faced.** Building marker jpgs are documented (Iteration 4
doc 02) as 1024×1024 with a colour bar plus **two stacked** trapezoid faces, which is why
`scripts/buildArtCrop.mjs` + `buildingMarkerFrontArt` exist. The module and base jpgs are also
1024×1024 — run the same inspection on them before wiring a texture, and if they are two-sided,
put them through the existing crop pipeline rather than a new one. Painting a two-sided scan
straight onto a model's UVs is the exact failure the order-marker work hit three times
(`summarization.md`'s three regression-fix notes); the crop step exists because of it.

### 3.5 Dragging

Identical to the existing worker/transport tiles: an `<ImageTile>` (or `<ModelTile>` if the model
reads better at tile size — pick one and say why) dragged into the parking space through the
existing `BuildDragContext` `target: 'toParking'` path. No new drag controller.

## 4. Page 3 — **Base**

Shown only when the post-pass state has a `BuildFrame` at `BASE` (§1). One tile: `base.jpg` from
`marker/modules/`, on `square.obj`.

Unlike buildings and modules, a base **has a map target** — `BuildBase(player, order, areaIndex,
payment, useSpecialDiscount)`. So its release is the *unit* path, not the worker path: reuse
`resolveBuildPlacementTarget`'s raycast to find the area under the pointer, and add
`submitBuildBasePlacement` beside the three existing submits in `src/live/liveGestures.ts`.

The engine enforces the rest (`NoFriendlyUnitInArea`, `BaseAlreadyOnPlanet`,
`BaseAlreadyBuiltThisOrder`, `AreaOccupiedByEnemy`); the UI offers the drag and renders the
rejection.

Its Next-step button passes the **last** sub-step, which closes the order — so the overlay closes
too. Same code path as §1's "no `BuildFrame` came back".

## 5. Data-model changes

| Where | Change |
|---|---|
| `buildComposition.ts` | `PlacedItemKind` `'worker' \| 'transport' \| 'unit'` → **+ `'building' \| 'module' \| 'base'`**. `PlacedItem.unitDefId?: string` is already a loose "which thing" slot; either generalise it to a discriminated payload (`{kind:'building', buildingDefId}` / `{kind:'module', moduleDefId:{race,type}}`) or keep one `defId` string and encode the module id — **prefer the discriminated union**: a `ModuleDefId` is a composite `{race, type}` and stringifying it invites exactly the id-space split Iteration 4 postmortemed. |
| `buildCost.ts` | cost lookups for the two new kinds — `catalog.buildings[id].cost`, `catalog.modules[id].cost`. |
| `placementStore.ts` | `PlacementDrag` gains the three new variants. |
| `placementDrag.ts` | `releaseBuildingPlacement` / `releaseModulePlacement` (worker-shaped: rect test, no raycast) and `releaseBasePlacement` (unit-shaped: raycast to an area). |
| `liveGestures.ts` | `submitPurchaseBuildingOrModulePlacement`, `submitBuildBasePlacement`. |
| `commandBridge.ts` | `matchPurchaseBuildingOrModule`, `matchBuildBase`, `matchPassBuildStep` — presence-only matchers, no legality logic. |

## 6. Drop semantics — a decision, and an inconsistency to resolve

**Maintainer's decision for the new kinds: only a release over the map submits; a release over
another modal snaps back.** A mis-aimed drag that overshoots the parking space onto the Resources
or Building modal must not spend resources — there is no undo.

**But the shipped worker/transport rule is different**: `releaseWorkerPlacement` fires on *any*
position outside the parking rect, including one over a neighbouring modal. So implementing the
brief as stated leaves two rules in one overlay.

Recommendation: **align them** — factor one shared predicate (`isSubmitRelease(clientX, clientY)`:
outside the parking rect **and** not over any other `hud-modal`) and use it for workers, transports,
buildings and modules alike. It is a small, strictly-safer behaviour change to two shipped paths;
call it out in the commit message and the deviations doc rather than slipping it in. If the
maintainer would rather leave worker/transport behaviour untouched, keep the new predicate for the
new kinds only and record the divergence in `10-known-limitations.md` — but do not leave it
undocumented.

## 7. Payment — unchanged, with one sequencing hazard

Staging is identical to units/workers/transports: workers staged onto resource cards in the
resource modal's `'staging'` mode → `stagedToPaymentWire(staged, cards, cost, index)` at release →
`buildStagingStore.consume(spent)` on acceptance. No new payment concept.

**Sequencing hazard with Streams 1–2:** both `PurchaseBuildingOrModule` and `BuildBase` gained a
trailing `useSpecialDiscount` field in engine M10.4 (docs [01](./01-wire-contract-catchup.md) §1.2,
[02](./02-research-modules-buildings-special-orders.md) §1.3), and the server codec rejects a
missing *or* extra field with `400`. So:

- Land this **after** S1/S2 and the server re-pin (doc 00) → submit the offered command verbatim,
  `useSpecialDiscount` included, and everything just works.
- Land it **before** → it must send the old 4-field shape, and it breaks the moment the server
  moves.

Submitting the legal command **verbatim** (rather than constructing it) makes this a non-issue in
both directions — one more reason the matchers must not build commands by hand.

## 8. Mock mode

**Live-only** (maintainer's decision). There is no `BuildFrame` and no `legal` list without a seat,
so pages 2/3 have nothing truthful to show. In mock mode the overlay renders exactly what it does
today, and the Next-step button is absent. No second optimistic path.

Gate at the component entry (`useIsLiveMode()`), never inside a store — the hookup guide §3.4 rule.

## 9. Tests

Pure modules + colocated tests, per this repo's stated preference:

- `buildingMarkerFileForLevel` — every (building, level) the catalog can offer; the level-1
  `''` fallback; an on-disk existence cross-check like `resourceArtManifest.test.ts`.
- The module-type → file table, incl. Zerg's absent Supply.
- `buildPageForStep(view)` — the derived-page function: `UNITS`/`UPGRADES`/`BASE`/none-open, and a
  frame that opens directly at `UPGRADES` (the `BLD-BG-070` skip).
- `isSubmitRelease(rect, modals, x, y)` — inside parking, over another modal, over the map.
- The three new matchers, against a fixture `legal` array.
- Cost lookups for the two new kinds.

Plus **screenshots** of all three pages against a real server. This is a multi-page interactive
flow; unit tests cannot confirm it looks or feels right, and three prior iterations shipped visual
work nobody had looked at.

## 10. Definition of done

- [ ] The overlay's page follows `BuildFrame.step`, including a frame that opens at `UPGRADES`.
- [ ] Next step submits the offered `PassBuildStep`, clears cart + pending + staging, and is
      disabled when no pass is legal.
- [ ] Buildings/Modules show **only** what `legal-commands` currently offers; a track already at
      max level and a full module space both render as absent, with no client-side filtering.
- [ ] Dragging a building or module out over the map purchases it, paid from staged workers; over
      another modal it snaps back.
- [ ] The Base page appears iff the engine offers `BuildBase` after the upgrades pass, and a drag
      into an area builds the base there.
- [ ] The last Next step closes the order and the overlay.
- [ ] `Trapezoid.obj` is copied by `prep-assets`; module/base scans are verified single- or
      two-sided and textured accordingly.
- [ ] `npm run build && npm run lint && npm test` clean; screenshots committed.

## 11. Open items — flagged, not blocking

1. **`ImageTile` vs `ModelTile` for buildings/modules.** The brief names `.obj` files, which implies
   real models in the parking space (as units get). The *tile* in the modal could still be flat art,
   like the worker/transport tiles. Recommendation: flat `<ImageTile>` in the modal, real model in
   the parking canvas — that is exactly what units already do (a mini `<Canvas>` per tile is
   expensive, and the modal is a picker, not a viewer).
2. **One purchase per order.** `BLD-BG-010` allows at most one building **and** one module per Build
   order, and the engine enforces it (`BuildingAlreadyPurchasedThisOrder` /
   `ModuleAlreadyPurchasedThisOrder`). After a successful purchase the offer disappears from `legal`,
   so the section empties by itself — no client-side counter. Verify this live rather than trusting
   the paragraph.
3. **Multiple items parked at once.** The parking space can hold several; each is submitted
   individually on its own drag-out, exactly as units are. Nothing here batches.
