*Part of [UI Design — As-Built](../ui-design.md).*


## 9. Testing

- **Runner**: Vitest, configured in `vite.config.ts` (same file configures Vite + Vitest — no
  separate `vitest.config.ts`). Default environment is `'node'` (most logic is DOM-independent);
  a file would opt into `jsdom` per-file with a `// @vitest-environment jsdom` docblock if ever
  needed — none currently is. `globals: false`, so every test file imports `describe`/`it`/`expect`
  from `'vitest'` explicitly.
- **Run**: `npm test` (→ `vitest run`) or `npm run test:watch`.
- **Current status** (verified by running the suite, post-Iteration-3.1): **23 test files, 309
  tests, all passing.** (Iteration 1 was 14 files / 97 tests — Iteration 2 added 7 files: 6 new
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
  `gameStore.test.ts` case for `placeWorkerOnResource('default-crystal', ±1)`, → **309 tests**.)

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
| `src/scene/map/areas.test.ts` | (Iter. 2) `artToLocal` transform, `areaSnappoints` for 2/3/4-area layouts; **(Iteration 3, A3)** the raised `CENTROIDS[3]` values sit higher (each new `v` > the old `v`) than the pre-Iteration-3 positions, while `CENTROIDS[2]`/`CENTROIDS[4]` are unchanged |
| `src/scene/map/routes.test.ts` | (Iter. 2) `routeSnappoints` midpoints + axis, excluded-endpoint handling; **(Iteration 3, A5)** `routeMarkerWorldPosition` — resolves a route marker's world position from its `routeId`, returns `null` for an unknown route, and is a pure non-mutating lookup |
| `src/scene/map/tokens/clusterLayout.test.ts` | **NEW (Iteration 3, A4.2)** `clusterOffsets(n, step)` — exact die-pip layout for n=1..6 (2=row, 3=triangle, 4=square-no-center, 5=dice-5, 6=2×3), the n≥7 row-major grid fallback, every pattern centered at mean≈(0,0), and offsets scaling linearly with `step` |
| `src/scene/map/z-axis.test.ts` | (Iter. 2) `zAxisMarkerTransform` (arc-faces-away-from-planet), `zAxisSnappoints`; **(Iteration 3)** the marker's flat edge lands exactly at world `STUB_REACH` along `DIRECTION_AXIS[d]` (B2), `zAxisSnappoints` returns one WORLD-space snap per flagged stub at the corrected seam (B3), and `zAxisHalfDiscUVs` lands entirely inside the painted region of the texture (B1); **(Iteration 3.1, B2)** `Z_AXIS_MARKER_RADIUS` equals the new `STUB_BRIDGE_HALF_WIDTH` (so the diameter equals the stub bridge width) and the resulting diameter is asserted `> 1.6` as a regression guard against the old, too-small ~1.22 value |
| `src/scene/map/tokens/layout.test.ts` | `orderStackY` exact-pile math; **(Iteration 3)** `rowOffsets` and its test coverage were retired along with the row-layout it drove — see `clusterLayout.test.ts` above for its replacement |
| `src/state/gameStore.test.ts` | `seed`, `moveUnitGroup`; **(Iteration 3)** `moveRouteMarker` (optimistic route-marker move) and `placeWorkerOnResource` (moves a worker between pool and card, adjusts `workersPlaced`/`available`/`unavailable`/`resourceSummary`, clamped at 0/pool-max) |
| `src/state/palette.test.ts` | `playerColor` wraparound (including negative indices), `raceColor` |
| `scripts/assetDimensions.test.ts` | (Iter. 2, outside `src/`) asserts copied `public/assets/` files (planet markers, z-axis marker, resource headers/cards, hero logos, event cards) actually have the measured pixel dimensions/aspect the layout math assumes — the guardrail against a re-export silently changing a size; **(Iteration 3)** extended with the four new worker/resource assets — `resources/workerpool.png` (1415×501, RGBA), `resources/crystal-blank.png` (592×208, RGBA), `resources/gas-blank.png` (592×223, RGBA), and `markers/special/worker.png` (6000×9000, RGBA — see [§10](./10-known-limitations.md) for the oversized-source-asset note) |

The pattern throughout: anything that can be pure (coordinate math, layout math, fixture
invariants, store reducers) is factored out of components/hooks into a plain-TS module and tested
directly, without a live `Canvas` or DOM. `npm run build` (`tsc -b && vite build`) and `npm run lint`
(`oxlint`) both pass clean as of this writing.

---

[← 8 · Deviations from the original plan](./08-deviations.md) · [Overview](../ui-design.md) · [10 · Known limitations / future work & TODO seams →](./10-known-limitations.md)
