*Part of [UI Design — As-Built](../ui-design.md).*


## 9. Testing

- **Runner**: Vitest, configured in `vite.config.ts` (same file configures Vite + Vitest — no
  separate `vitest.config.ts`). Default environment is `'node'` (most logic is DOM-independent);
  a file would opt into `jsdom` per-file with a `// @vitest-environment jsdom` docblock if ever
  needed — none currently is. `globals: false`, so every test file imports `describe`/`it`/`expect`
  from `'vitest'` explicitly.
- **Run**: `npm test` (→ `vitest run`) or `npm run test:watch`.
- **Current status** (verified by running the suite, post-Iteration-2.1): **21 test files, 201
  tests, all passing.** (Iteration 1 was 14 files / 97 tests — Iteration 2 added 7 files: 6 new
  pure-logic suites plus `scripts/assetDimensions.test.ts`, which lives outside `src/` since it
  checks copied `public/assets/` files rather than app logic. Iteration 2.1 is a fix pass on
  existing files — no new test files, but `gameStore.test.ts`, `z-axis.test.ts`, and
  `handLayout.test.ts` gained/changed cases, netting 187 → 201 tests.)

| File | Covers |
|---|---|
| `src/engine/eventCardGrid.test.ts` | `eventCardRect` sprite-sheet cell math — tests a module that is now unused dead code (§5, §8) |
| `src/engine/fixtures/fixtures.test.ts` | The `directions` ↔ `connections` invariant across every fixture planet, plus (Iteration 2) `areas.length === areaCount` and `zAxisStubs ⊆ directions`, plus other fixture-shape sanity checks |
| `src/engine/fixtures/planetManifest.test.ts` | (Iter. 2) `parsePlanetFilename` filename-parsing rules; cross-checks `PLANET_MANIFEST` against the real on-disk planet-marker directory |
| `src/hud/bottom/resourceLayout.test.ts` | (Iter. 2) `groupResources` (per-planet crystal/gas grouping), `stackOffset`, `STRIP_HEIGHT_PX` derivation |
| `src/hud/common/cardPosition.test.ts` | Enlarged-card overlay clamping/centering |
| `src/hud/common/handLayout.test.ts` | (Rewritten Iter. 2, rewritten again Iter. 2.1) `handRestStep`/`handHoverStep`/`computeHandLayout` count-driven spacing for the compact inline hand; the Iter. 2 reachability-invariant derivations (`handHoverLift`/`focusedCardLift`/`focusedCardScale`) are gone along with the model they supported |
| `src/hud/common/initials.test.ts` | Leader-name → 2-letter initials rule (stop-word handling) |
| `src/hud/common/loadQueue.test.ts` | Concurrency-capped task queue |
| `src/hud/common/opponents.test.ts` | `selectOpponents` (excludes local player) |
| `src/scene/constants.test.ts` | `worldModelUrl` direction→filename mapping, `gridToWorld` |
| `src/scene/dnd/hitTest.test.ts` | `nearestValidTarget` drop hit-testing |
| `src/scene/lib/ground.test.ts` | `screenToNdc`, `rayGroundIntersection` |
| `src/scene/lib/mapBounds.test.ts` | `computeMapBounds`, `clampTarget`, `boundsCenter` |
| `src/scene/lib/panZoom.test.ts` | `panDelta`, `zoomedDistance`, `zoomTargetShift` |
| `src/scene/map/areas.test.ts` | (Iter. 2) `artToLocal` transform, `areaSnappoints` for 2/3/4-area layouts |
| `src/scene/map/routes.test.ts` | (Iter. 2) `routeSnappoints` midpoints + axis, excluded-endpoint handling |
| `src/scene/map/z-axis.test.ts` | (Iter. 2) `zAxisMarkerTransform` (arc-faces-away-from-planet), `zAxisSnappoints` |
| `src/scene/map/tokens/layout.test.ts` | `rowOffsets`; (Iter. 2) `orderStackY` exact-pile math |
| `src/state/gameStore.test.ts` | `seed`, `moveUnitGroup` |
| `src/state/palette.test.ts` | `playerColor` wraparound (including negative indices), `raceColor` |
| `scripts/assetDimensions.test.ts` | (Iter. 2, outside `src/`) asserts copied `public/assets/` files (planet markers, z-axis marker, resource headers/cards, hero logos, event cards) actually have the measured pixel dimensions/aspect the layout math assumes — the guardrail against a re-export silently changing a size |

The pattern throughout: anything that can be pure (coordinate math, layout math, fixture
invariants, store reducers) is factored out of components/hooks into a plain-TS module and tested
directly, without a live `Canvas` or DOM. `npm run build` (`tsc -b && vite build`) and `npm run lint`
(`oxlint`) both pass clean as of this writing.

---

[← 8 · Deviations from the original plan](./08-deviations.md) · [Overview](../ui-design.md) · [10 · Known limitations / future work & TODO seams →](./10-known-limitations.md)
