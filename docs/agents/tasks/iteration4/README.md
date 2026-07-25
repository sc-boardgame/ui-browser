# Iteration 4 — the build modal, from client-only prototype to a real Build command

Five items on top of the recently-added build overlay (`src/hud/build/`, the coordinated
**Build** + **Parking Space** modals). The overlay today is a deliberately self-contained,
client-only cart: `buildStore` never touches `gameStore`, never emits a command, and nothing
reaches the server. Iteration 4 keeps that cart but **wires its output to the real
`BuildUnit` command**, and fixes the art/layout defects visible in `building-ui.png`.

Reference image: [`building-ui.png`](./building-ui.png) — the overlay as it renders today
(Resources modal far-left, Parking Space center-top, Build far-right, live game behind).

Read first, in this order:
- [`../../../design/summarization.md`](../../../design/summarization.md) — repo map, frozen contracts, conventions.
- [`../../../ui-element-hookup-guide.md`](../../../ui-element-hookup-guide.md) — **the** rules for taking a
  UI affordance to a real command. Iteration 4 lives almost entirely inside its §3 ("make it act").
- `rulesEngine/docs/api-reference.md` §3.4 — the `BuildFrame` sub-step cursor and `BuildUnit`'s
  exact components. `server/docs/api-reference.md` — the wire envelope.

## The five items

| # | Item | Doc |
|---|---|---|
| 1 | The resource overview modal must open **together with** the build overlay | [`01-resource-modal-coupling.md`](./01-resource-modal-coupling.md) |
| 2 | Worker + transport art doesn't render correctly (`marker/special/{worker,transport}.jpg`) | [`02-marker-art-processing.md`](./02-marker-art-processing.md) |
| 3 | Building images in the Units section are **two-sided** marker scans — show the front only, bigger | [`02-marker-art-processing.md`](./02-marker-art-processing.md) |
| 4 | Refactor the cost strip into **Requested** + **Available**; Crystal is now called **Minerals** | [`03-minerals-requested-available.md`](./03-minerals-requested-available.md) |
| 5 | Drag a unit from the parking space onto the map → real `BuildUnit` command | [`04-parking-to-map-placement.md`](./04-parking-to-map-placement.md) |

Milestones, test bar, acceptance: [`05-milestones-testing-acceptance.md`](./05-milestones-testing-acceptance.md).

## The load-bearing discovery: the source art is real now

Several comments in `src/hud/build/**` and `scripts/assetDimensions.test.ts` assert that the
per-leader marker JPGs are **git-lfs placeholders that won't decode**, and design decisions were
taken on that basis (`buildModels.tsx` drops the transport texture in favour of a solid-colour
coin; `assetDimensions.test.ts` asserts existence only, not dimensions; `BuildingModal.tsx`'s
`TrackTab` always shows a text label as a fallback).

**That is no longer true.** Verified on disk, all six leaders:

| Asset | Dimensions | Content |
|---|---|---|
| `marker/special/worker.jpg` | 1024×1024 | one irregular faction-coloured marker blob on black + a small faction-colour swatch in the bottom-left corner |
| `marker/special/transport.jpg` | 672×280 | **two** round coin faces side by side (336×280 each); the two faces are the same design (RMSE ≈ 0.28–0.33, i.e. scan noise, not different art) |
| `marker/buildings/*.jpg` | 1024×1024 | a colour bar (rows 0–77) + **two** stacked trapezoid faces — the *front* (level badge + unlocked-unit silhouettes) and the *back* (level badge + blue/green cost badges) |

Every stale "placeholder" comment must be corrected as part of the streams that touch those
files — see [`02-marker-art-processing.md`](./02-marker-art-processing.md) §5.

## Streams

Ordered by dependency, not by item number.

### Stream A — marker art processing (items 2 + 3)
Offline (`sharp`) processing of the worker / transport / building marker scans into
front-face-only, background-keyed icons, plus the renderer changes that consume them. Touches
`scripts/`, `src/hud/build/buildAssets.ts`, `BuildingModal.tsx`, `BuildOverlay.css`,
`buildModels.tsx`. **Fully independent of B/C/D** — file-disjoint, can land first and alone.

### Stream B — modal coupling + layout (item 1)
Lift the resource modal's open state out of `ResourceSummaryPanel`'s local `useState` into
`uiStore`, open it from the build overlay's lifecycle, and re-place all three modals so they
tile without overlap and leave a usable map band for Stream D's drop. Touches `state/uiStore.ts`,
`hud/bottom/ResourceSummaryPanel.tsx`, `hud/build/BuildOverlay.tsx`.

### Stream C — Minerals / Requested / Available (item 4)
The terminology rename, the staged worker-assignment store, the resource modal's new
*staging* mode, and the two-area cost readout in the parking modal. Touches
`hud/common/resourceLabels.ts` (new), `state/buildStagingStore.ts` (new),
`hud/bottom/{ResourceModal,resourceModalPolicy}.*`, `hud/build/ParkingSpaceModal.tsx`,
`live/projection/projectView.ts` (one new `ProjectionIndex` field).
**Depends on B** (the resource modal has to be open alongside the build overlay for staging to
be reachable). **Blocks D** (the composed payment comes from C's staging store).

### Stream D — parking space → map placement (item 5)
The hard one. A cross-surface drag out of a modal-hosted `<Canvas>` onto the map `<Canvas>`
behind it, an optimistic pending unit, a real `BuildUnit` submit carrying C's payment, and a
rollback that returns the unit to the parking space on rejection. Touches
`state/placementStore.ts` (new), `scene/map/BuildPlacementLayer.tsx` + `tokens/PendingUnitTokens.tsx`
(new), `scene/Scene.tsx`, `state/uiStore.ts` (`DropTarget` gains `planetId`/`areaIndex`),
`live/buildDrop.ts`, `live/liveGestures.ts`, `live/buildPayment.ts` (new),
`hud/build/{ParkingCanvas,placementDrag}.tsx`.

```
A ─────────────────────────────────────────►  (independent, land any time)
B ──────────► C ──────────► D
```

## Scope boundaries — call these out rather than silently widening

- **Item 5 covers `kind: 'unit'` only.** The parking space also holds `worker` and `transport`
  items, but those are *different commands*: `BuildWorkers(count, payment)` has no map target at
  all (it's a count), and `BuildTransport(route, payment)` targets a **route**, not a planet area.
  Dragging either onto the map stays a no-op snap-back this iteration; see
  [`04-parking-to-map-placement.md`](./04-parking-to-map-placement.md) §8 for the follow-up sketch.
- **One drop = one `BuildUnit`.** The engine builds exactly one unit per command. The cart can
  hold many; each is placed (and paid for) individually. "Requested" therefore describes the whole
  cart's eventual cost, while the payment sent on a single drop is whatever is staged *at that
  moment* — see [`03-minerals-requested-available.md`](./03-minerals-requested-available.md) §6
  for why this is the honest shape and how the UI signals it.
- **No client-side rulebook, still.** Everything about "can I build this here" comes from the
  presence of a matching command in `liveStore.legal`. The `BuildFrame`-only restriction the brief
  asks for is not a check we write — it already falls out of `matchBuildUnitDrop`'s existing
  `topFrame(wireView)` gate.
- **Mock mode stays untouched.** Every new live behaviour is gated at the gesture entry point
  (`liveModeActive()` / `useIsLiveMode()`), never inside a store — hookup guide §3.4.

## Assumptions to confirm (flagged, not blocking)

1. **Which trapezoid is the building marker's "front".** Both faces carry the level badge; the
   *upper* band consistently carries the unlocked-unit silhouettes and the *lower* band the
   blue/green cost badges. The plan takes **the upper band as the front**, and encodes it as a
   single flippable constant plus a per-file override table, so correcting it is a one-line
   change (see [`02`](./02-marker-art-processing.md) §2.3). Confirm against the physical tiles.
2. **How far the "Crystal → Minerals" rename should go.** The plan renames every user-visible
   string immediately and *defers* the internal `crystal` → `mineral` identifier rename (297
   occurrences across 29 files, plus asset filenames). Recommendation and the counter-argument are
   in [`03`](./03-minerals-requested-available.md) §2.
3. **Mock-mode behaviour for the map drop.** Recommended: snap back with a "live mode only" hint,
   rather than adding a second optimistic-mutation path. See [`04`](./04-parking-to-map-placement.md) §7.

## Green bar

Unchanged from every prior iteration — all three must be clean before anything is considered done:

```bash
npm run build     # tsc -b && vite build — exit 0
npm run lint      # oxlint — prints nothing
npm test          # vitest run — all pass, including the new suites
```

**Measured baseline at plan time: 87 test files, 1369 tests, all passing.** Note that
`docs/design/summarization.md` claims 57 files / 796 tests and never mentions `src/hud/build/**` —
it predates the build overlay entirely. Where it disagrees with the code, the code wins; see
[`05`](./05-milestones-testing-acceptance.md) §0 and §5.

Plus, for Streams A and D, a **screenshot of the running app**. Iterations 3 and 3.1 both shipped
"fixes" that hadn't actually landed because nobody looked; the art crops (A) and the drag
transition (D) are exactly the class of change unit tests cannot confirm.
