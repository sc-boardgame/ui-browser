*Part of [UI Design — As-Built](../ui-design.md).*


## 9. Testing

- **Runner**: Vitest, configured in `vite.config.ts` (same file configures Vite + Vitest — no
  separate `vitest.config.ts`). Default environment is `'node'` (most logic is DOM-independent);
  a file would opt into `jsdom` per-file with a `// @vitest-environment jsdom` docblock if ever
  needed — none currently is. `globals: false`, so every test file imports `describe`/`it`/`expect`
  from `'vitest'` explicitly.
- **Run**: `npm test` (→ `vitest run`) or `npm run test:watch`.
- **Current status** (verified by running the suite on `feat/issue9-depletion-visibility` after
  merging `main`, i.e. with PR #10 already landed): **120 test files, 2241 tests, all passing.**
  Undocumented interim work landed on `main` between the Iteration-5 measurement below and
  [sc-boardgame/ui-browser#9](https://github.com/sc-boardgame/ui-browser/issues/9)'s fix branching
  off it — measured directly, `main`'s own pre-issue-9 baseline is 117 files / 2130 tests, not
  narrated in the growth chain (this file wasn't kept current for that interim work). The
  seat-joining fix (PR #11 — see [`11-console-panel.md`](./11-console-panel.md) §11.16) then added
  one wholly-new file (`seatInputParse.test.ts`) and extended
  `connectSubmit.test.ts`/`sessionActions.test.ts`, taking `main` to **118 files / 2151 tests**
  (the prior measurement, **109 test files, 1998 tests**, was taken on `feat/iteration5` when this
  file's own Iteration-5 pass, `b706bb3`, was written; see the end of this section for the bridging
  detail from there to 117/2130, none of it folded into a numbered iteration; PR #17's docs backfill
  changed no test file). Issue #9's fix (see [`08-deviations.md`](./08-deviations.md) for the full
  account) took that 118/2151 baseline to **119 files / 2204 tests** (PR #10,
  `fix/issue9-special-build-discount`, one wholly-new file: `paymentEditorHint.test.ts`) and then to
  the measured **120 files / 2241 tests** above (PR #13, `feat/issue9-depletion-visibility`, one
  more wholly-new file: `paymentClassification.test.ts`) — see the table after the Iteration 4 one
  below. Both issue-9 numbers are the post-merge measurements, taken with `main`'s seat-join work
  present; the pre-merge branch measurements were 118/2183 and 119/2220 respectively. The growth
  chain immediately below stops narrating in detail at
  Iteration 4's **96 files / 1614 tests** landing; see the Iteration 5 paragraph immediately after
  it, and `docs/design/summarization.md`, for what closed the gap to the current total. (Iteration
  1 was 14 files / 97 tests — Iteration 2 added 7 files: 6 new
  pure-logic suites plus `scripts/assetDimensions.test.ts`, which lives outside `src/` since it
  checks copied `public/assets/` files rather than app logic. Iteration 2.1 is a fix pass on
  existing files — no new test files, but `gameStore.test.ts`, `z-axis.test.ts`, and
  `handLayout.test.ts` gained/changed cases, netting 187 → 201 tests. Iteration 3 added 2 new
  test files — `src/scene/map/tokens/clusterLayout.test.ts` (Stream A's die-pip helper) and
  `src/hud/common/dnd/snapRegistry.test.ts` (Stream C's DOM nearest-snap helper) — and extended 8
  existing files (`areas.test.ts`, `routes.test.ts`, `z-axis.test.ts`, `resourceLayout.test.ts`,
  `fixtures.test.ts`, `assetDimensions.test.ts`, `cardPosition.test.ts`, `handLayout.test.ts`), plus
  `gameStore.test.ts` for the new `placeWorkerOnResource`/`moveRouteMarker` mutators, netting
  201 → 298 tests across 21 → 23 files. **Iteration 3.1 (the fix pass) added no new test files** —
  it extended three existing ones with ten new cases: `resourceLayout.test.ts` gained a
  `unavailableWorkerYOffsetPx` describe block (item 3, 4 cases), `cardPosition.test.ts` gained a
  describe block exercising the real `window.innerHeight`-sized `liftPx` Card.tsx now passes (D2, 4
  cases), and `z-axis.test.ts` gained 2 cases asserting `Z_AXIS_MARKER_RADIUS` equals the new
  `STUB_BRIDGE_HALF_WIDTH` and exceeds the old, too-small value (B2) — netting 298 → 308 tests,
  still 23 files. A 3.1 follow-up (resource panel swapped left of the event cards + restacked
  vertically; the default crystal/gas modal headers made worker drop targets) added one more
  `gameStore.test.ts` case for `placeWorkerOnResource('default-crystal', ±1)`, → **309 tests**.
  Hookup Phase 2 then added 11 new files under `src/console/` (→ **407 tests / 34 files** — see
  [`11-console-panel.md`](./11-console-panel.md) §11.7 for that file-by-file table) and Hookup
  Phase 3 added the `src/live/` suites (→ **721 tests / 55 files** — see
  [`12-live-map.md`](./12-live-map.md) §12.8), followed by two live-testing bug-fix passes
  (→ 697/55, then → **789 tests / 57 files**). The Build overlay (`src/hud/build/**`) then landed
  as a client-only prototype, pre-Iteration-4, taking the suite to **1369 tests / 87 files** —
  Iteration 4's own measured baseline (this file's table below covers `src/`-rooted suites through
  Iteration 3.1 plus everything Iteration 4 itself touches; the console/live suites have their own
  file-by-file tables in §11.7/§12.8 rather than being duplicated here). **Iteration 4** (wiring
  that overlay to a real `BuildUnit` command) added 9 new pure-module test files
  (`buildResources.test.ts`, `placementDrag.test.ts`, `resourceLabels.test.ts`,
  `buildPayment.test.ts`, `unitDefSpaces.test.ts`, `buildStaging.test.ts`, `placementStore.test.ts`,
  `uiStore.test.ts`, `scripts/buildArtCrop.test.ts`) and extended 11 existing ones
  (`screenSelection.test.ts`, `resourceModalPolicy.test.ts`, `buildAssets.test.ts`,
  `buildComposition.test.ts`, `buildDrop.test.ts`, `commandBridge.test.ts`, `liveGestures.test.ts`,
  `projectCatalog.test.ts`, `projectView.test.ts`, `areas.test.ts`, `assetDimensions.test.ts`)
  across its five commits, landing at **1614 tests / 96 files** — see the table below and
  [`08-deviations.md`](./08-deviations.md) for the per-milestone test-count progression.)
  **Iteration 5** (the console panel's M10/M11 catch-up, five live-defect fixes B1–B5, right-drag
  camera rotation, and the Build overlay step-flow rework — see
  `docs/design/summarization.md`'s Iteration 5 paragraph for the full narrative) adds six wholly-new
  test files — `refreshPolicy.test.ts` (B4's extracted pure auto-refresh/re-root logic),
  `resolutionSteps.test.ts` (the `PlayEventCard` resolution-wizard step computation),
  `orbit.test.ts` (doc 08's pure azimuth math), `buildStepFlow.test.ts` (doc 09's pure
  `BuildFrame.step` → page derivation), `moduleBaseFrontCrop.test.ts`/`moduleMarkerIcons.test.ts`
  (the module/base front-face crop table) — and extends roughly twenty more, including
  `areas.test.ts` (B1's corrected clockwise `CENTROIDS[4]`/`CENTROIDS[3]` convention, asserted by
  name rather than by literal), `menuNav.test.ts`/`screenBuilders.test.ts`/
  `screenSelection.test.ts`/`contextBanner.test.ts` (the console panel's M10/M11 branches),
  `commandBridge.test.ts`/`liveGestures.test.ts` (the new map/HUD gestures S8 adds), landing at
  **1998 tests / 109 files** — this file's own prior measurement, taken when `b706bb3` (the
  Iteration-5 docs pass) was written.

  **Interim fixes since then, not folded into a numbered iteration** (full narrative:
  `docs/design/summarization.md`'s interim-work paragraph, [`12-live-map.md`](./12-live-map.md)
  §12.11, [`11-console-panel.md`](./11-console-panel.md) §11.13–§11.15,
  [`13-build-modal.md`](./13-build-modal.md) §13.8.2) grew the suite further, each commit citing
  its own before/after count: the legal-command-cache/render-timing/post-reveal-chooser fixes
  (new `src/live/legalCache.ts` + its test, extended `orderRevealSignal.test.ts`/
  `projectView.test.ts`/`liveGestures.test.ts`/`buildStepFlow.test.ts`) land at **2043 tests /
  111 files**; a labels fix extending `liveGestures.test.ts` lands at **2046 tests / 111 files**;
  the event-feed game-keying fix (new `feedGameIdentity.ts`/`feedGameIdentity.test.ts`/
  `eventFeedGameChange.test.ts`) and the stale-reveal-signal regression fix (extending
  `orderRevealSignal.test.ts`/`projectView.test.ts` again) each grow the suite independently from
  that same 2043 baseline (to 2063 and 2065 tests respectively, per their own commit messages) and
  land together at **2088 tests / 113 files**; the new `legalcmd` Overview screen + Bugreport tab
  (new `screenList.ts`/`screenTabs.test.ts`, `bugReport.ts`/`bugReport.test.ts`,
  `bugReportSecurity.test.ts`, `rawPayload.ts`/`rawPayload.test.ts` — §11.13) land at **2123 tests
  / 116 files**, then **2130 tests / 117 files** — the measured total on `main` at `5b4b1af` above.
  Not part of this chain, verified separately: `5faa30f` reworked six on-disk asset cross-check
  test files (`planetManifest`/`buildTrackIcons`/`moduleMarkerIcons`/`cardArtManifest`/
  `eventCardArtManifest`/`resourceArtManifest`) to self-skip cleanly in an environment with no
  sibling `../assets` checkout — CI's `verify` job previously worked around two of them (and still
  carries a now-redundant hardcoded exclude list for the other four) — without changing the total
  test/file count either way.

| File | Covers |
|---|---|
| `src/engine/eventCardGrid.test.ts` | `eventCardRect` sprite-sheet cell math — tests a module that is now unused dead code (§5, §8) |
| `src/engine/fixtures/fixtures.test.ts` | The `directions` ↔ `connections` invariant across every fixture planet, plus (Iteration 2) `areas.length === areaCount` and `zAxisStubs ⊆ directions`, plus other fixture-shape sanity checks; **(Iteration 3)** `localPlayer.workers`/`resourceSummary` present, each `resourceCard.workersPlaced` is a number |
| `src/engine/fixtures/planetManifest.test.ts` | (Iter. 2) `parsePlanetFilename` filename-parsing rules; cross-checks `PLANET_MANIFEST` against the real on-disk planet-marker directory |
| `src/hud/bottom/resourceLayout.test.ts` | (Iter. 2) `groupResources` (per-planet crystal/gas grouping), `stackOffset`, `STRIP_HEIGHT_PX` derivation; **(Iteration 3)** the compact-panel field-geometry helpers — `workerPoolHeightPx`/`resourceFieldHeightPx` (measured-aspect-derived), `workerPoolHalfCenters`, `RESOURCE_FIELD_ANCHORS`; **(Iteration 3.1, item 3)** `unavailableWorkerYOffsetPx` — scales linearly with the rendered strip height, matches `UNAVAILABLE_WORKER_Y_OFFSET_FRACTION`, is positive, and that fraction is asserted "modest" (`0 < f < 0.5`) |
| `src/hud/common/cardPosition.test.ts` | Enlarged-card overlay clamping/centering; **(Iteration 3, D1)** `liftPx` shifts `top` up by exactly that amount when unclamped, and the margin clamp still prevents a large lift from pushing a top-of-screen card off-screen; **(Iteration 3.1, D2)** a dedicated describe block exercises `liftPx = viewport.height` (the real magnitude `Card.tsx` now passes) — a bottom-of-screen preview, a mid-screen preview, and a top-of-screen preview all clamp to the same top `margin`, and a position grid sweep asserts the box never overflows the viewport |
| `src/hud/common/dnd/snapRegistry.test.ts` | **NEW (Iteration 3, C§4.3)** `nearestSnap` — nearest-center-within-radius, deterministic tie-break (first-seen wins), `null` when nothing is in range; the pure core of the reusable DOM drag-and-drop system (`useDomDrag`/`SnapRegistry`) |
| `src/hud/common/handLayout.test.ts` | (Rewritten Iter. 2, rewritten again Iter. 2.1) `handRestStep`/`handHoverStep`/`computeHandLayout` count-driven spacing for the compact inline hand; the Iter. 2 reachability-invariant derivations (`handHoverLift`/`focusedCardLift`/`focusedCardScale`) are gone along with the model they supported. **(Iteration 3, D2)** `handContainerWidth(count, cfg)` is asserted to equal the REST-step-derived width regardless of hover state, and the hovered fan's outermost card `translateX` is asserted to exceed half that width (symmetric overflow) |
| `src/hud/common/initials.test.ts` | Leader-name → 2-letter initials rule (stop-word handling) |
| `src/hud/common/loadQueue.test.ts` | Concurrency-capped task queue |
| `src/hud/common/opponents.test.ts` | `selectOpponents` (excludes local player) |
| `src/scene/constants.test.ts` | `worldModelUrl` direction→filename mapping, `gridToWorld` |
| `src/scene/dnd/hitTest.test.ts` | `nearestValidTarget` drop hit-testing |
| `src/scene/lib/ground.test.ts` | `screenToNdc`, `rayGroundIntersection` |
| `src/scene/lib/mapBounds.test.ts` | `computeMapBounds`, `clampTarget`, `boundsCenter` |
| `src/scene/lib/panZoom.test.ts` | `panDelta`, `zoomedDistance`, `zoomTargetShift` |
| `src/scene/map/areas.test.ts` | (Iter. 2) `artToLocal` transform, `areaSnappoints` for 2/3/4-area layouts; **(Iteration 3, A3)** the raised `CENTROIDS[3]` values sit higher (each new `v` > the old `v`) than the pre-Iteration-3 positions, while `CENTROIDS[2]`/`CENTROIDS[4]` are unchanged; **(Iteration 4, item 5)** `worldToPlanetLocal` is the exact inverse of the world+rotationY transform, for all four rotations |
| `src/scene/map/routes.test.ts` | (Iter. 2) `routeSnappoints` midpoints + axis, excluded-endpoint handling; **(Iteration 3, A5)** `routeMarkerWorldPosition` — resolves a route marker's world position from its `routeId`, returns `null` for an unknown route, and is a pure non-mutating lookup |
| `src/scene/map/tokens/clusterLayout.test.ts` | **NEW (Iteration 3, A4.2)** `clusterOffsets(n, step)` — exact die-pip layout for n=1..6 (2=row, 3=triangle, 4=square-no-center, 5=dice-5, 6=2×3), the n≥7 row-major grid fallback, every pattern centered at mean≈(0,0), and offsets scaling linearly with `step` |
| `src/scene/map/z-axis.test.ts` | (Iter. 2) `zAxisMarkerTransform` (arc-faces-away-from-planet), `zAxisSnappoints`; **(Iteration 3)** the marker's flat edge lands exactly at world `STUB_REACH` along `DIRECTION_AXIS[d]` (B2), `zAxisSnappoints` returns one WORLD-space snap per flagged stub at the corrected seam (B3), and `zAxisHalfDiscUVs` lands entirely inside the painted region of the texture (B1); **(Iteration 3.1, B2)** `Z_AXIS_MARKER_RADIUS` equals the new `STUB_BRIDGE_HALF_WIDTH` (so the diameter equals the stub bridge width) and the resulting diameter is asserted `> 1.6` as a regression guard against the old, too-small ~1.22 value |
| `src/scene/map/tokens/layout.test.ts` | `orderStackY` exact-pile math; **(Iteration 3)** `rowOffsets` and its test coverage were retired along with the row-layout it drove — see `clusterLayout.test.ts` above for its replacement |
| `src/state/gameStore.test.ts` | `seed`, `moveUnitGroup`; **(Iteration 3)** `moveRouteMarker` (optimistic route-marker move) and `placeWorkerOnResource` (moves a worker between pool and card, adjusts `workersPlaced`/`available`/`unavailable`/`resourceSummary`, clamped at 0/pool-max) |
| `src/state/palette.test.ts` | `playerColor` wraparound (including negative indices), `raceColor` |
| `scripts/assetDimensions.test.ts` | (Iter. 2, outside `src/`) asserts copied `public/assets/` files (planet markers, z-axis marker, resource headers/cards, hero logos, event cards) actually have the measured pixel dimensions/aspect the layout math assumes — the guardrail against a re-export silently changing a size; **(Iteration 3)** extended with the four new worker/resource assets — `resources/workerpool.png` (1415×501, RGBA), `resources/crystal-blank.png` (592×208, RGBA), `resources/gas-blank.png` (592×223, RGBA), and `markers/special/worker.png` (6000×9000, RGBA — see [§10](./10-known-limitations.md) for the oversized-source-asset note); **(Iteration 4, upgraded from existence-only to real dimensions, items 2/3)** the three PROCESSED-icon families — worker icons (fit 256×256), transport icons (fit 256×256), building fronts (fit 512×512, `aspect > 1.4` regression guard against "not actually cropped") — plus the raw two-sided scans' own dimensions (1024², and 4267² for the one oversized `arcturusmengsk/barracks2.jpg` exception) |

### Iteration 4 — new/extended test files (items 1–5)

| File | Covers |
|---|---|
| `scripts/buildArtCrop.test.ts` | **NEW** — band detection on the measured row profiles for every building marker file; every file either detects two bands or has an explicit override; no orphan override entries (an override for a file that isn't actually exceptional) |
| `src/hud/common/resourceLabels.test.ts` | **NEW** — `RESOURCE_LABEL.crystal === 'Minerals'`, `.gas === 'Gas'` — the terminology guardrail pinning "Minerals, never Crystal" |
| `src/state/buildStaging.test.ts` | **NEW** — `stageWorker` add/remove, clamp at 0 (never negative), no upper clamp, immutability (returns a new object, a 0-count entry is removed rather than kept) |
| `src/state/uiStore.test.ts` | **NEW** — the resource-modal open/ownership transition table in full (`openResourceModal('user'|'build')`/`closeResourceModal`/`closeResourceModalIfBuildOwned`, doc 01 §2) |
| `src/state/placementStore.test.ts` | **NEW** — the parking→map drag lifecycle (`startDrag`/`endDrag`), pending add/remove, and `nextPendingId`'s monotonic (never RNG) id generation |
| `src/hud/bottom/resourceModalPolicy.test.ts` (extended) | The pre-existing boolean gate is now a 3-way `resourceModalMode(isLive, buildOpen)` — all four `(isLive, buildOpen)` cells (`mock`/`staging`/`readonly`), plus the staging-mode hint string |
| `src/hud/build/buildResources.test.ts` | **NEW** — `availableFromStaging` sums per resource type from the staged map + projected cards; unknown/stale card ids are ignored, not thrown on; an empty staged map yields `{crystal: 0, gas: 0}` |
| `src/hud/build/buildComposition.test.ts` (extended) | The pre-existing cart mutators, plus (Iteration 4) `buildStore.restoreItem`'s re-insertion of a captured `PlacedItem` at its exact original id/position, for the placement-rejection rollback |
| `src/hud/build/buildAssets.test.ts` (extended) | The pre-existing raw-scan path resolvers, plus the three new PROCESSED-icon resolvers (`factionWorkerIconArt`/`transportIconArt`/`buildingMarkerFrontArt`), including the unknown-leader → `DEFAULT_LEADER_SLUG` fallback |
| `src/hud/build/placementDrag.test.ts` | **NEW** — `isClickNotDrag` at/around the `DRAG_THRESHOLD_PX` boundary (the boundary itself counts as a click) |
| `src/live/buildPayment.test.ts` | **NEW** — `stagedToPaymentWire` drops non-positive amounts and ui ids absent from `ProjectionIndex.resourceCardIdByUiId` (a stale id after a re-seed); round-trips a hand-built `ProjectionIndex` |
| `src/live/buildDrop.test.ts` (extended) | The pre-existing `handleBuildUnitDrop` coverage, plus `resolveBuildPlacementTarget` — nearest accepting target, a radius miss, no camera mounted, and that the returned target carries the descriptive `uiPlanetId`/`areaIndex`/`ground` fields |
| `src/live/liveGestures.test.ts` (extended) | The pre-existing gesture-matcher coverage, plus `submitBuildPlacement` — 0 candidates → error without submitting; exactly 1 → submits `withPayment(candidate, staged)`; a rejection is both returned to the caller (for the cart rollback) AND toasted |
| `src/live/commandBridge.test.ts` (extended) | The pre-existing matcher coverage, plus a proof that a `withPayment`-substituted `BuildUnit` differs from the offered candidate ONLY in `payment` — the "select, never construct" guarantee |
| `src/live/projection/projectView.test.ts` (extended) | The pre-existing field-by-field coverage, plus `resourceCardIdByUiId` agreeing with every emitted `resourceCards[i].id`, for planet cards AND the two synthetic default headers |
| `src/live/projection/projectCatalog.test.ts` (extended) | The pre-existing mapping coverage; **(the id-space fix, `b8ae652`)** two assertions that had encoded the WRONG (stripped-id) expectation are corrected to assert `BuildingTrack.units[].unitDefId` carries the raw wire id, matching `buildableUnits`/`Catalog.units` |
| `src/live/projection/unitDefSpaces.test.ts` | **NEW (the id-space fix, `b8ae652`)** pins that `Catalog.units`' key and `BuildingTrack.units[].unitDefId` are the same string for the same unit, across all races/leaders — the regression guard against the two id spaces drifting apart again |
| `src/console/screenSelection.test.ts` (extended) | **(the `flow.stack` fix, `b8ae652`)** the two order-stack fixtures now list the active frame at the HEAD of `flow.stack`, matching the corrected convention (see [`08-deviations.md`](./08-deviations.md) and the sibling `sc-console/core` fix, commit `512b40c`) — was inverted before this fix, invisible because the pre-fix fixtures happened to be single-frame |

### The picker (faction roster + detail pane, Brood War Leadership cards) — test files

Measured with this work in place: **345 test files / 8139 tests, all passing** (`npx vitest run`, with
the sibling `assets` checkout absent — `scripts/buildArtCrop.test.ts` and
`src/hud/build/moduleBaseFrontCrop.test.ts` read the raw marker scans from `../assets/main/` when
that directory exists and need real, LFS-materialised files there, not pointers).


| File | Covers |
|---|---|
| `src/hud/setup/factionPickerModel.test.ts` | `factionCardModels`: fixed race-grouped order, `takenBy` from `view.players` (never from the default-leader fallback), the `takenBy ⇒ !choosable` invariant, portrait paths through the shared slug table, starting-force grouping and honest absence |
| `src/hud/setup/factionPickerFlow.test.ts` | `pickerMode` (faction vs. leadership, the roster outranking a lagging step, and a roster with NO Setup step at all — the Stage II/III choice at Regrouping), `defaultFocusedFaction` (pointed-at → first choosable → first untaken → first), the status copy (never names a player), `factionActionLabel`'s four states, `leadershipSelectTitle` naming all three stages |
| `src/hud/setup/leadershipDeckModel.test.ts` | `leadershipDeck`: honest `undefined` for a catalog with no card table, `[]` for a faction/stage with none, stage filter and catalog order, `leadershipCardKey`s, `cardId` pass-through, roster grouping by name via `Catalog.units`, trait derivation (Special Victory/Hero imply staying in play), `forcesLine` |
| `src/hud/setup/leadershipChoiceModel.test.ts` | `leadershipChoiceCards`: the five states (`choosable`/`committed`/`consoleOnly`/`unavailable`/`inert`) and their hints, a commit winning over a stale legal set, no reordering; `seatsStillChoosing` |
| `src/hud/setup/leadershipCardSizes.test.ts` | `leadershipChoiceCardWidthPx` (height-bound vs. width-bound, clamps, the phone case) and `leadershipPreviewCardWidthPx` |
| `src/hud/setup/factionCopy.test.ts` | Every faction has copy; every ability cites a rule id in the `XXX-BG-NNN`/`XXX-BW-NNN` shape; the two leaders of a race share their ability text |
| `src/hud/setup/FactionPicker.test.tsx` (jsdom) | Mount safety in mock and pre-projection live mode; the mock gate; the faction surface (six radio tiles, the offered one choosable, detail pane defaults and its button, pointing never submits, no guessed portrait path, base-game forces vs. Brood War preview of real `<Card>` faces, staying up through `ASSEMBLE_EVENT_DECK` and gone at `DRAW_PLANETS`); the Stage I leadership surface (three real faces of that stage only, choosable/console-only states, selection enabling Commit, a console-only card never selecting, my committed card face-up in my seat chip, an opponent's face-DOWN in their faction's back); the **Stage II/III** surface off a `RegroupingFrame` roster (the leadership surface rather than the faction one, that stage's own cards and title/`aria-label`, a *Regrouping* eyebrow, Commit naming the offered card, an opponent's face-down card in that stage's back) |
| `src/live/setupLeadership.test.ts` | `pendingLeadershipChoice` off the top `SetupFrame` **or `RegroupingFrame`** (null outside the two steps, on a frame kind that carries no roster, and on an empty stack), the roster's `stage` carried through verbatim for all three stages, `leadershipChoiceInfo` (seating-order roster derived from `awaiting`/`deferred`, never from the redacted `committed`; `awaitingMe`; `myCommittedCard`; `viewer`) summarizing a Regrouping roster exactly as a Setup one, `isBroodWarRuleset`, `localFaction` |
| `src/live/liveReact.test.tsx` (extended) | `useFactionPickerActive` through the Stage I step, on an open roster with a lagging step, and on a bare offer; `useChoosableLeadershipCards`, `useLeadershipChoice`, `useBroodWarRuleset`, `useLocalFaction` — each empty/null in mock mode |
| `src/live/commandBridge.test.ts` (extended) | `matchChooseLeadershipCard`: exact `(faction, stage, index)` match, empty for anything not offered, the candidate is the legal entry itself |
| `src/live/liveGestures.test.ts` (extended) | `handleLeadershipCardCommit`: mock mode inert; live mode submits the offered command verbatim without the console confirm; an unoffered card submits nothing |
| `src/live/projection/projectCatalog.test.ts` (extended) | `Catalog.leadershipCards` (every faction, catalog order, every printed field, `cardId`), `extraChoice` from the first effect kind, `Catalog.cards` registration with art resolved by id (not by printed name) and `undefined` off the manifest, the disjoint/injective id namespace, `Catalog.leadershipCardBacks` |
| `src/live/projection/leadershipCardArtManifest.test.ts` | The 42-entry table is the printed set exactly once each; every entry names a scan of its own stage; the two `main/`-scanned decks' own numbering is recorded rather than assumed; path schemes; every public face and back exists; when `../assets` is checked out, every source file exists |
| `src/hud/common/phoneViewport.test.ts`, `hoverMediaQuery.test.ts`, `dnd/touchAction.test.ts` (registries) | `FactionPicker.css` is a declared phone-branch stylesheet; its `:hover` rules and `LeadershipCard.css`'s are gated on `(hover: hover)` with `.faction-tile:focus-visible` ungated; its four scroll containers (`.faction-roster`, `.faction-detail`, `.faction-detail__deck`, `.leadership-select__cards`) declare the axes they scroll |

### Issue #9 (sc-boardgame/ui-browser#9) — new/extended test files

PR #10 (`fix/issue9-special-build-discount`) took the suite from 117 files / 2130 tests to 118
files / 2183 tests on its own branch; PR #13 (`feat/issue9-depletion-visibility`, stacked on it)
took that to 119 files / 2220 tests. Both branches forked before PR #11's seat-join work merged, so
the numbers as landed on `main` are one file / 21 tests higher: **119 files / 2204 tests** after
#10 merged, and the measured **120 files / 2241 tests** after #13. See
[`08-deviations.md`](./08-deviations.md) for the full narrative.

| File | Covers |
|---|---|
| `src/console/paymentEditorHint.test.ts` | **NEW (PR #10)** — `discountHintLine` renders `costHintLine(cost, true)` only when the command itself claims `useSpecialDiscount`, and `undefined` (nothing to show) for every ordinary command and for an unresolvable cost; the verification pass (`17503aa`) adds a genuinely empty canonical payment round-tripping through `createPaymentState`/`toWire` (the exact core functions `PaymentEditor.tsx` calls) back to an empty wire array |
| `src/console/contextBanner.test.ts` (extended) | **(PR #10)** `BuildFrame`'s case now asserts the special/discount wording — special+discount-used, special+discount-available, and the byte-identical non-special banner |
| `src/hud/build/placementDrag.test.ts` (extended) | **(PR #10)** all six release handlers now `consume()` `outcome.spent` rather than recomputing `stagedToPaymentWire` against the full cost — pinned with a discount-composed (smaller, including empty) `spent` map that would have diverged from the old recompute |
| `src/live/buildPayment.test.ts` (extended) | **(PR #10)** `selectConstructionPayment`'s full rule: prefers the non-discounted candidate when the full price is affordable; falls to the discounted candidate only exactly-one-resource short (mineral then gas); a LONE discounted candidate still gets the discount arithmetic, including composing a genuinely empty payment for a fully-discounted 1-mineral item; falls back to `chosen: undefined` for a multiplicity the discount flag alone doesn't explain |
| `src/live/buildStepFlow.test.ts` (extended) | **(PR #10)** `buildSpecialOrderInfo` — special/discount-used reads off the open `BuildFrame`, `null` under the same conditions `buildPageForStep` returns `null` (no open frame, or not the viewer's own) |
| `src/live/commandBridge.test.ts` (extended) | **(PR #10)** `SubmitOutcome.ok` carries an optional `spent`, absent (not a degrade) for every non-construction gesture; the verification pass (`17503aa`) pins that `matchBuildUnitDrop`/`buildableUnitDefIds` report a zero-cost-after-discount `BuildUnit` candidate as buildable, identically to an ordinary candidate — cost-agnostic, never gated on payment length |
| `src/live/liveGestures.test.ts` (extended) | **(PR #10)** the five parking-space submit functions route a >1-candidate case through `selectConstructionPayment` first, falling back to the chooser only for a genuine multi-way ambiguity |
| `src/live/paymentClassification.test.ts` | **NEW (PR #13)** — `classifyStaging` maps a card + a staged amount to `sc-console/core`'s `classifyPayment` outcome; the `isDefault` → `PermanentResourceId` stand-in is exercised for both default header cards |
| `src/hud/bottom/resourceLayout.test.ts` (extended) | **(PR #13)** `worstDepletionOfType` — severity-ranked reduction (`NONE < PARTIALLY_DEPLETED < FULLY_DEPLETED`), excludes `isDefault` cards, `'NONE'` when none are depleted; `depletionLabel` — a short label per state, `undefined` for `NONE`/`undefined` |
| `src/hud/bottom/resourceModalPolicy.test.ts` (extended) | **(PR #13)** `stagingForceMineHint` — the four outcome→text cases, `undefined` outside `'staging'` mode; `isSevereForceMineOutcome` — true only for `DOUBLE_FORCE_MINE_FULL_DEPLETE`/`ILLEGAL` |
| `src/live/projection/projectView.test.ts` (extended) | **(PR #13)** each projected resource card's `depletionState` matches the wire depletion cell it was read from, `undefined` when the planet's depletion array has no entry for that area |
| `src/state/buildStaging.test.ts` (extended) | **(PR #13)** the module header's corrected premise doesn't change `stageWorker`'s behavior — same clamp-at-0/no-upper-clamp cases, now documented against the real reason (force-mine is legal, not "no capacity field exists") |

### Platform input — test files

The suppression policy and the pointer→click activation contract described in
[§17](./17-platform-input.md). Same pattern as everything else: the decision is a pure module, the
component around it is a listener, and each is pinned separately.

| File | Covers |
|---|---|
| `src/platform/contextMenuPolicy.test.ts` | `suppressesContextMenu` against a real jsdom tree — suppressed inside `#app-root` at any depth including the canvas; left alone outside it (the `/join` failure page, a document with no app at all); the console panel and every editable element kind (`input`/`textarea`/`select`/`[contenteditable]`, and a child of one) carved out; a non-element target (`null`, the document, a window) never guessed at |
| `src/hud/ContextMenuSuppressor.test.tsx` | A dispatched, cancelable `contextmenu` really is cancelled on HUD chrome and really is not on the carve-outs; exactly one `document` listener is added on mount and removed on unmount, after which the same event runs to completion; the component renders nothing |
| `src/live/hud/tapActivation.test.ts` | `activationIsTrusted`'s complete eight-row truth table, plus the one row that is the point (a pointer-driven click with no preceding `pointerdown` on that element is rejected) and the two that keep it from over-blocking (a fast genuine tap; `detail` read as a click count, so a double-click's second click still works) |
| `src/live/hud/CommandChooser.tapActivation.test.tsx` | The Android sequence replayed against the real component: the popover opens from a gesture elsewhere, then `mousedown`/`mouseup`/`click` (detail 1, no `pointerdown`) lands on a row. Nothing is submitted, the chooser stays open, the deliberate tap that follows submits the row that was actually tapped, and every row kind is guarded (candidates, extra rows, "open in console ▸"). Mouse, keyboard and `.click()` paths are asserted unchanged. **7 of its 10 rows fail if the guard is removed** |
| `src/hud/common/dnd/touchAction.test.ts` (extended) | The CSS-text half: `#app-root` still carries both WebKit properties, `#app-root img` bans the image drag, `html`/`body` carry no drag rule, and no stylesheet outside the two allowed files declares `-webkit-touch-callout: none` — a declaration that would read as "Android is handled here" and do nothing there |

### The GPU budget — test files

The context/texture budget described in [§18](./18-gpu-budget.md). jsdom implements **no WebGL at
all**, so none of these can create a context, lose one, or measure a framebuffer; each pins the
bookkeeping or the arithmetic and says so.

| File | Covers |
|---|---|
| `src/state/webglContextBudget.test.ts` | The admission/eviction/back-off state machine as pure arithmetic: the starting budget from `navigator.deviceMemory` (including a nonsense report read as *no signal*), first-come admission with the Terran Units page and combat staging as the real scenarios, oldest-first eviction with evicted tiles returning to the FRONT of the queue, and back-off converging on the floor instead of oscillating — with every tile still accounted for |
| `src/hud/common/staging/useTileContextSlot.test.tsx` | The React wiring: a tile asks only while it wants a slot, releases on unmount as well as on scrolling out, a refused tile is served the moment one frees, and the granted count cannot drift upward across repeated mount/unmount cycles |
| `src/scene/lib/cappedTexture.test.ts` | `cappedSize` against this repo's real asset dimensions (6000×9000, 4267², 2048², 1024²) including the resulting GPU-megabyte figures; aspect preservation; degenerate sizes left alone; and the degrade path where no 2D canvas context exists |
| `src/scene/lib/textureCapSweep.test.ts` | The drift alarm — no raw `THREE.TextureLoader` outside the capping module, every `useLoader(THREE.TextureLoader, …)` file calls `capTextureSize`, and a row proving the sweep actually scanned something |
| `src/scene/mapContextRecovery.test.tsx` | `shouldRemountMapCanvas` as a pure decision, then the hook driven by real `webglcontextlost`/`webglcontextrestored` events on a real canvas element: the budget is told, a browser restore is honoured with no remount, a restore that never comes is answered with one, the remount cap holds while back-off continues past it, and the listeners are neither stacked nor leaked |
| `src/hud/common/staging/tileCanvasSettings.test.ts` | The per-tile renderer settings, and that `StagingTile` passes them and consults **both** mount gates |
| `src/assets/assetBudgets.test.ts` | The budget table's arithmetic (family classification, longest-prefix wins, variant naming), and then **every raster in `public/assets` measured with `sharp`** — the backdrop budget proven a no-op for every committed backdrop, and a pinned list of exactly which families the budget shrinks, so an edit that starts shrinking a new one has to come and declare it. Found `portraits/jimraynor.jpg` to be a WebP with a `.jpg` extension |
| `src/hud/common/cardSrcSet.test.ts` | The `srcset` names exactly the widths the generator writes (shared table, so they cannot drift), the primary is always among the candidates, `sizes` is the element's own rendered width, and a non-card image gets no attributes at all rather than a guessed set |
| `src/hud/setup/SetupRotateButtons.test.tsx` (extended) | The touch-target rows: the desktop size unchanged, ≥48px under the touch-primary media query, and that the touch size never multiplies by `--ui-scale` |

The pattern throughout: anything that can be pure (coordinate math, layout math, fixture
invariants, store reducers) is factored out of components/hooks into a plain-TS module and tested
directly, without a live `Canvas` or DOM. `npm run build` (`tsc -b && vite build`) and `npm run lint`
(`oxlint`) both pass clean as of this writing.

---

[← 8 · Deviations from the original plan](./08-deviations.md) · [Overview](../ui-design.md) · [10 · Known limitations / future work & TODO seams →](./10-known-limitations.md)
