# 05 — Milestones, testing, acceptance

## 0. Baseline — measured, not assumed

```
npm test  →  87 test files, 1369 tests, all passing   (verified at plan time)
```

**`docs/design/summarization.md` is badly out of date** and will mislead you: it claims 57 files /
796 tests, describes the repo as of hookup Phase 3, and does not mention `src/hud/build/**` — the
entire build overlay — at all. Trust the code and this plan over it; fixing it is on the
post-landing docs list (§5).

Any test-count regression against 87/1369 means something got deleted, not fixed.

## 1. Milestones

Five commits, each independently green (`npm run build` exit 0, `npm run lint` silent,
`npm test` all-pass) and each independently useful.

| M | Stream | Deliverable | Depends on |
|---|---|---|---|
| **M0** | A | Art processing: `scripts/buildArtCrop.mjs` + prep-assets wiring + `assetDimensions.test.ts` upgraded from existence-only to real dimensions. No renderer change yet. | — |
| **M1** | A | Renderers consume the new icons: track tabs show front-face-only + bigger; worker/transport tiles become images; parking worker/transport get real textures; stale "git-lfs placeholder" comments corrected. **Screenshot.** | M0 |
| **M2** | B | Resource modal open state lifted to `uiStore`; opened by the build overlay's lifecycle; three-panel placement. **Screenshot** (usable map band). | — |
| **M3** | C | `resourceLabels.ts` + rename of user-visible strings; `buildStagingStore`; `resourceModalMode` 3-way; staged-vs-fixed badges; Requested/Available areas; `ProjectionIndex.resourceCardIdByUiId`; `live/buildPayment.ts`. | M2 |
| **M4** | D | `placementStore`; the drag transition; `resolveBuildPlacementTarget`; `submitBuildPlacement`; pending unit + rollback. **Screenshot + a live end-to-end run.** | M3 |

M0/M1 are file-disjoint from M2–M4 and can run in parallel with them.

## 2. Test bar

Repo convention (hookup guide §4.4): **prefer a pure module + colocated `*.test.ts` over a
component/DOM test.** Every decision below is extracted as a pure function precisely so it can be
tested without mounting anything.

### New pure modules that MUST have a test

| Module | What the test pins |
|---|---|
| `scripts/buildArtCrop.mjs` | band detection on the measured row profiles; every building file either detects two bands or has an override; no orphan override entries |
| `src/hud/common/resourceLabels.ts` | `crystal → 'Minerals'`, `gas → 'Gas'` (terminology guardrail) |
| `src/state/buildStaging.ts` | `stageWorker` add/remove, clamp at 0, immutability, no upper clamp |
| `src/hud/bottom/resourceModalPolicy.ts` | the full `(isLive, buildOpen) → mode` table, all four cells |
| `src/hud/build/buildResources.ts` | `availableFromStaging` per type; unknown card ids ignored; empty → `{0,0}` |
| `src/live/buildPayment.ts` | `stagedToPaymentWire` drops non-positive and unmapped entries; round-trips a hand-built `ProjectionIndex` |
| `src/hud/build/placementDrag.ts` | `isClickNotDrag` at/around the threshold |
| `src/state/placementStore.ts` | drag lifecycle; pending add/remove; id monotonicity |
| `src/scene/map/areas.ts` | `worldToPlanetLocal` is the exact inverse of the world+rotationY transform, for all four rotations |

### Extended existing suites

| Suite | Addition |
|---|---|
| `src/state/uiStore.test.ts` | the resource-modal open/ownership transition table (doc 01 §2) |
| `src/hud/build/buildAssets.test.ts` | the three new path resolvers, incl. unknown-leader fallback |
| `src/live/projection/projectView.test.ts` | `resourceCardIdByUiId` agrees with every emitted `resourceCards[i].id`, for planet cards **and** the two default headers |
| `src/live/buildDrop.test.ts` | `resolveBuildPlacementTarget` — nearest accepting target, radius miss, no-camera, target descriptive fields |
| `src/live/liveGestures.test.ts` | `submitBuildPlacement` — 0 candidates → error without submitting; 1 → submits `withPayment(candidate, staged)`; rejection is returned to the caller **and** toasted |
| `src/live/commandBridge.test.ts` | a `withPayment`-substituted `BuildUnit` still differs from the offered candidate **only** in `payment` (the "select, never construct" proof) |
| `scripts/assetDimensions.test.ts` | real dimensions/alpha/aspect for the three new icon families (doc 02 §4) |
| `src/live/importBoundary.test.ts` | must still pass unmodified — run it after the first new cross-directory import, not at the end |

### What NOT to test

Don't add component/DOM tests for `ResourceModal`, `ParkingSpaceModal`, or the new scene layers.
`resourceModalPolicy.ts` is this repo's textbook example of the alternative: the *decision* is a
tested pure function; the component that reads it stays untested. Follow that.

## 3. Screenshot verification — mandatory, not optional

Iteration 3 and 3.1 each shipped "fixes" that had not actually landed, twice, because nobody
looked at the running app. Three of Iteration 4's items are in exactly that class:

| Item | Why a unit test can't confirm it |
|---|---|
| 3 — building fronts, bigger | a wrong band, a wrong aspect box, or `object-fit` letterboxing all pass every path assertion. (The `aspect > 1.4` assertion in doc 02 §4 is the closest a test gets — it catches "not cropped at all", not "cropped the wrong face".) |
| 2 — worker/transport art | ditto; and the *front-vs-back* choice is a visual fact |
| 5 — the drag transition | modal fade, model emergence, highlight rings, provisional styling — none of it is expressible as an assertion |

Capture with the same headless-Chromium approach the order-marker rotation regression was finally
settled with (see `docs/design/ui-design/10-known-limitations.md`). Save shots into this folder
next to `building-ui.png` so the next iteration can diff against them.

## 4. Live end-to-end run (M4)

Unit tests cannot prove the command lands. Run it against a real server:

```sh
cd ../server && ./gradlew run       # prints a seat token per player
cd ../ui-browser && npm run dev     # proxies /api + /admin to :7070
```

Then, with a seat connected and "Map: live" on, walk the acceptance list in
[`04-parking-to-map-placement.md`](./04-parking-to-map-placement.md) §11 — **including the
rejection path** (stage a deliberately wrong payment and confirm the unit returns to the parking
space). The rollback is the half most likely to be wrong and the half nobody exercises by accident.

## 5. Docs to update after landing

The repo's convention is that `docs/design/` is the as-built record and the task plan is only the
rationale; where they disagree, the code wins and the deviation gets written down.

| Doc | Update |
|---|---|
| `docs/design/summarization.md` | folder map (`src/hud/build/**` is entirely absent today, as is anything about the build overlay); the frozen-contract list (`DropTarget`'s new fields, `ProjectionIndex.resourceCardIdByUiId`); the new stores (`placementStore`, `buildStagingStore`); a **Minerals, never Crystal** bullet in *Conventions & guardrails*; the "Where to look for X" table |
| `docs/design/ui-design/06-data-contracts.md` | `ProjectionIndex` + `DropTarget` additions |
| `docs/design/ui-design/07-design-tokens.md` | the three new processed-icon asset families in the permitted-assets table |
| `docs/design/ui-design/08-deviations.md` | an Iteration 4 paragraph, including the two deliberate deviations: (a) a map-composed payment bypassing `openConfirmFor` for this one gesture, with the reasoning from [`04`](./04-parking-to-map-placement.md) §5.2; (b) a scene drop target resolved but committed outside `DropTarget.onDrop` |
| `docs/design/ui-design/09-testing.md` | new file/test counts |
| `docs/design/ui-design/10-known-limitations.md` | worker/transport placement deferred ([`04`](./04-parking-to-map-placement.md) §8); the one-frame pending→real gap; the deferred internal `crystal`→`mineral` rename |
| `docs/design/ui-design/12-live-map.md` | the new gesture in the bridge inventory |
| `docs/ui-element-hookup-guide.md` | §3.7 currently says "if you're adding a second DOM→scene drop, that's the point to reconsider whether generalizing `buildDrop.ts` is now worth it". Iteration 4 **is** that second drop — record the decision taken (a shared resolver + two callers, not a full abstraction) |

## 6. Sizing / ownership suggestion

| Stream | Character | Suggested |
|---|---|---|
| A | image processing + CSS; mechanical once the recipes are pinned, but must be eyeballed | Sonnet 5 |
| B | small, well-specified state lift + placement constants | Sonnet 5 |
| C | broad but shallow: a rename, a store, a mode, a readout; touches many files | Sonnet 5 |
| D | genuinely hard: cross-renderer drag, boundary discipline, async rollback | Opus 5 |

A and B are file-disjoint from each other and from C/D and can run in parallel. C must precede D.
