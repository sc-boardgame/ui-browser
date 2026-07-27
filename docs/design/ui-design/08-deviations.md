*Part of [UI Design — As-Built](../ui-design.md).*


## 8. Deviations from the original plan

The plan lives in [`../agents/tasks/implementation-init/`](../../agents/tasks/implementation-init/README.md). Where the as-built code differs, the code is authoritative; differences found by
reading the source (not the plan) are:

### Iteration 2 summary

A second plan, [`../agents/tasks/iteration2/README.md`](../../agents/tasks/iteration2/README.md),
landed on top of everything below (four work streams: **A** data model & assets, **B** planets/
areas/snappoints, **C** cards & hand, **D** resources & faction UI). In one line each:

- Planet faces are now subdivided into 2/3/4 `PlanetArea`s with per-area marker snappoints and
  per-area drop targets (§4.4); the client-drawn planet name label is gone (baked into the art
  instead, §4.2); dangling stubs can carry a textured z-axis half-disc route marker (§4.4),
  re-interpreting the mockup's yellow "N" chip that Iteration 1's `ConquestChip` used to render —
  **"conquest", never "siege"** remains the term for the unrelated per-player victory-point counter
  (`PlayerSummary.conquestPoints`), which this z-axis marker has nothing to do with.
  `PlanetState.conquestMarker` is deprecated (kept, unpopulated) as a result.
- The hand was rebuilt from a collapsed-stack-that-opens-on-hover into an always-revealed,
  count-driven-spacing MTG-Arena fan with a unit-tested reachability invariant (§5) — **this model
  was itself retired by Iteration 2.1, see immediately below**; in-play and draw/discard cards got
  ~25% wider (this part is unaffected by 2.1).
- The resource-card placeholder (`<TokenChip>` per card) became a real resource-card panel grouped
  by planet + crystal/gas, moved to its own top-of-play-area overlay; faction badges everywhere now
  render real hero-logo art via an additive `<FactionBadge imageSrc>` prop (§3, §6, §7).
- The fixture cluster shrank from 7 planets to the 4 the mockup actually shows
  (`erebusstation, vyctorv, tarsonis, bhekarro`) to reconcile with the new filename-encoded
  `planetManifest.ts` (§6) — the panning demo lost its 3 extra off-screen planets as a side effect.
- The event-card sprite-sheet-slicing pipeline (Iteration 1's asset set E) was fully retired in
  favor of individual high-quality files; `eventCardGrid.ts` is now dead code (§5, §8 below).

### Iteration 2.1 summary

A short follow-up fix pass landed on top of Iteration 2, addressing gaps the Iteration 2 summary
above flagged as presentational-only or as tuning that hadn't been checked against a live render:

- **Per-area unit membership is now real, not round-robin display** (§4.4/§4.6): `UnitGroup`
  gained `areaIndex`; `UnitGroupTokens.tsx` renders each group at its own area; `gameStore.
  moveUnitGroup` gained a `toAreaIndex` parameter and a dedicated same-planet area→area branch.
  This closes the exact TODO seam the Iteration 2 summary above and §10 used to flag.
- **Order markers are now the real, textured `hexagon.obj` model** (§4.4) with the real Terran
  order art, sized up via `ORDER_MARKER_SCALE`, and no longer owner-tinted — the art conveys the
  order type. `hexagon.obj` (asset set F) is no longer unused.
- **The z-axis marker rotation was corrected** (§4.4): the base half-disc's arc bulges local −Z,
  not +Z as Iteration 2 assumed, so every marker's arc was pointing at the planet instead of away
  from it; the fix is a `+ π` half-turn (`atan2(dx, dz) + π`).
- **The hand was reworked from a screen-centered MTG-Arena fan into a compact inline slot** in
  `BottomBar`'s right cluster (§3, §5): heavy overlap at rest, only a slight spread on hover, and
  enlarging is now driven by a persistent click (`uiStore.selectedCardId` + `<Card forceEnlarged>`)
  rather than hover. The reachability-invariant hover-lift machinery was retired along with it.

### Iteration 3 summary

A third plan, [`../agents/tasks/iteration3/README.md`](../../agents/tasks/iteration3/README.md),
landed on top of Iteration 2.1 as four parallel work streams (**A** scene markers & snappoints,
**B** z-axis rework, **C** resources/worker-pool/modal, **D** card display & hand polish), sharing
one small contract-first commit (Stream C's `types.ts` extension). In one line each:

- **Stream A** deleted the stray `BaseMarker` square entirely (component, render, constants);
  retuned `ORDER_HEX_LOCAL`/`ORDER_MARKER_SCALE` and raised `CENTROIDS[3]` (3-area planets only);
  roughly halved `UNIT_TOKEN_SIZE`; replaced `UnitGroupTokens`' 1-D `rowOffsets` row with a new
  pure die-pip `clusterLayout.ts` (`clusterOffsets`, unit-tested for n=1..6 + an n≥7 grid fallback);
  and added a draggable placeholder `RouteMarkerToken` that snaps onto route snappoints, wiring a
  new `'routeMarker'` `DragKind`, a `PlayerView.routeMarkers?` fixture field, and
  `gameStore.routeMarkers`/`moveRouteMarker` (§4.4/§4.6, §6).
- **Stream B** fixed the z-axis marker's texture/geometry mismatch by authoring explicit UVs
  (`zAxisHalfDiscUVs`) rather than the simpler repeat/offset-flip fallback the plan offered as an
  alternative; repositioned the marker so its **flat edge** (not a hand-tuned tip fraction) lands
  exactly at the stub seam (`STUB_REACH`), removing `Z_AXIS_STUB_FRAC` entirely; and registered
  world-space z-axis route snappoints as `'routeMarker'` drop targets, reusing Stream A's contract
  verbatim (§4.4).
- **Stream C** replaced the read-only per-planet resource-card strip (`ResourceCards.tsx`) with a
  compact 4-field `ResourceSummaryPanel` (module placeholder + unavailable-workers/worker-pool/
  crystal/gas) driven by new server-provided `WorkerPoolState`/`ResourceSummary` fields; added a
  **reusable** `Modal` component (zero resource-specific code) that the panel opens on click; and
  built a reusable DOM drag-and-drop-with-snappoints system (`hud/common/dnd/{useDomDrag,
  snapRegistry}`) so the modal's `ResourceModal` can drag worker tokens onto per-card snappoints via
  `gameStore.placeWorkerOnResource` (§4.4 is scene-only — see §6/§7 for the contract/asset side).
- **Stream D** added a `liftPx` parameter to `computeEnlargedPosition` (biases the enlarged overlay
  upward before clamping) and applied it via `Card.tsx`'s `ENLARGED_LIFT_FRACTION = 0.35` to both
  the hover-enlarge and the hand's click-`forceEnlarged` triggers; and isolated the hand's
  hover-spread from its `BottomBar` siblings by deriving `handContainerWidth` from the **rest** step
  only (a new pure helper) and letting the hover fan overflow the now-fixed slot symmetrically via
  `overflow: visible`, plus a `--hand-shift-left` nudge so the wider hover fan clears the
  draw/discard piles (§5).

The suite grew from 201 tests (21 files) to **298 tests (23 files)** — see [§9](./09-testing.md).

**Plan-vs-code deviations found while implementing Iteration 3** (the plan explicitly allowed the
first two; the third and fourth are executor choices worth recording):

| Area | Plan | As-built | Where |
|---|---|---|---|
| Z-axis texture fix approach (B1) | Offered two options — "preferred: author explicit UVs... simpler fallback: flip the texture" — and suggested trying the 2-line flip first | Shipped the **preferred, harder** option directly (authored UVs via `zAxisHalfDiscUVs`), skipping the flip fallback | `src/scene/map/zAxis.ts`, `src/scene/map/tokens/ZAxisMarker.tsx` |
| Z-axis seam offset (B2) | Described the fix as "derive `k` from the geometry" implying a nonzero hand-computed offset constant, and said to "raise `Z_AXIS_STUB_FRAC`" | The half-disc's diameter edge passes through its own centre vertex (`CircleGeometry(thetaStart=π, thetaLength=π)`), so the derived offset is exactly `k = 0` — the marker's centre IS placed at `STUB_REACH`, and `Z_AXIS_STUB_FRAC` was deleted outright rather than retuned | `src/scene/map/zAxis.ts` header comment |
| `RouteMarkerToken` props (A5) | Suggested props like `{ routeId, onPointerDown }` on the component itself | Shipped presentational-only (no `routeId`/`entityId` prop at all) — the owning renderer (`RouteMarkers.tsx`/`ZAxisMarker.tsx`) wraps it in its own positioned `<group onPointerDown>`, mirroring `UnitChip`'s convention instead | `src/scene/map/tokens/RouteMarkerToken.tsx` header comment |
| Route-marker placeholder state (A5/B3 §2) | Presented two options, "Recommendation: (b)" a fixture-seeded field | Shipped exactly recommendation (b): `PlayerView.routeMarkers?`, seeded once per real connection AND once per `zAxisStubs` entry, owned by `gameStore.routeMarkers`/`moveRouteMarker` | `src/engine/types.ts`, `src/engine/fixtures/playerView.ts`, `src/state/gameStore.ts` |

### Iteration 3.1 summary

A short fix pass, [`../agents/tasks/iteration3.1/README.md`](../../agents/tasks/iteration3.1/README.md),
landed on top of Iteration 3, driven by maintainer feedback plus two fresh screenshots
(`iteration3/current-2.png`, `iteration3/cards.png`) that showed three of Iteration 3's fixes
hadn't actually landed as intended once viewed live. Three streams, six numbered items:

- **Stream C2** (items 1, 2, 3, 6): moved `<ResourceSummaryPanel>` out of its Iteration-3 fixed
  top-of-map overlay and INLINE into `<BottomBar>`, next to `<EventCardsInPlay>` (§3); removed the
  duplicate `[PLACEHOLDER]` "MODULES" stub the panel used to render; doubled the worker-symbol icon
  everywhere it renders via two new CSS custom properties, `--worker-icon-size`/
  `--worker-icon-size-detail` (§7); offset the compact panel's "Unavailable Workers" number lower
  than "Worker Pool" to match the `workerpool.png` art's two differently-inset halves
  (`unavailableWorkerYOffsetPx`, §3); and reworked the resource modal's per-planet cards — removed
  the per-card value overlay, added default-resource crystal/gas column headers (wiring the
  already-piped-but-unused `catalog.resourceHeaders` assets), and moved each card's DnD snappoint +
  worker badge to a top-left anchor so stacked cards stay reachable (§3).
- **Stream B2** (item 4): retuned `Z_AXIS_MARKER_RADIUS` from a hand-tuned fraction of
  `PLANET_DISC_RADIUS` to a new `STUB_BRIDGE_HALF_WIDTH = 1.0` derived from the World OBJ stub
  geometry, so the half-disc's diameter equals the stub bridge's own width and it caps the bridge
  flush instead of reading as a small, detached disc — screenshot-matched against
  `main-screen-figma.png` (§4).
- **Stream D2** (item 5): replaced the Iteration-3 `ENLARGED_LIFT_FRACTION` (a fraction of the
  enlarged card's own height, which a screenshot showed was visibly ineffective) with
  `ENLARGED_TOP_ANCHOR_FRACTION = 1`, scaling the lift by the full **viewport** height instead —
  reliably pinning every enlarged card to the top margin regardless of preview position or card
  size, so the bottom bar stays visible/clickable underneath (§5).

**Iteration 3.1 follow-up (maintainer feedback, same day):** the resource summary panel was moved
to the **left** of `EventCardsInPlay` (was to its right) and its fields **restacked vertically**
(worker-pool strip on top, crystal/gas row below — `flex-direction: column`, per-field widths
shrunk to fit `--bottom-h`); and the modal's two **default crystal/gas column headers were made
worker drop targets**, backed by dedicated `default-crystal`/`default-gas` `ResourceCardState`
entries (`isDefault: true`, filtered out of the per-planet grid) so the unchanged
`placeWorkerOnResource` reducer handles them via the shared `CardSnapOverlay`.

The suite grew from 298 tests (23 files) to **308** after the 3.1 fix pass, then to **309 tests
(23 files)** with the follow-up's `placeWorkerOnResource('default-crystal', ±1)` case — no new
test files — see [§9](./09-testing.md).

### Iteration 4 summary

A fourth plan, [`../../agents/tasks/iteration4/README.md`](../../agents/tasks/iteration4/README.md),
landed on top of Hookup Phase 3 (and its two live-testing bug-fix passes) plus the pre-existing
Build overlay — `src/hud/build/**`, a client-only prototype until now, see
[`13-build-modal.md`](./13-build-modal.md) — wiring that overlay's cart to a real `BuildUnit`
command. Five items, four dependency-ordered streams (`A ──▶ (independent)`, `B ──▶ C ──▶ D`):

- **Stream A** (items 2, 3 — art processing, independent of B/C/D, can land alone): corrected the
  load-bearing "these per-leader marker scans are git-lfs placeholders that won't decode" belief
  baked into several source comments and real design decisions (a solid-color transport coin, a
  `WORKER_MODEL_SCALE` fudge undoing height normalization, an always-on text fallback label) — the
  scans are real, full-quality JPEGs (1024×1024 workers, 672×280 transports, two-sided building
  standees). Added `scripts/buildArtCrop.mjs`, an offline `sharp`-based crop turning each scan into
  a front-face-only, background-keyed icon (new `-icon.png`/`-front.png` names, copied BESIDE the
  untouched raw originals — the map's existing two-face coin texture and every pre-existing
  resolver keep working unchanged), plus the renderer changes that consume them (track tabs,
  worker/transport flat tiles, parking-space pieces). Two things the plan's recipe didn't survive
  contact with: `arcturusmengsk/barracks2.jpg` is 4267×4267 while every other building scan
  (including `jimraynor`'s copy of the SAME printed card) is 1024×1024 — every crop-geometry row
  constant is defined at `REFERENCE_HEIGHT = 1024` and scaled by `actualHeight/REFERENCE_HEIGHT`,
  not as literal pixel offsets; and six files (`arcturusmengsk` barracks3/starport2, `tassadar`
  gate2/gate3/stargate2) needed a hand-verified seam override rather than the automatically
  band-detected one, because their band seam never crosses even a lenient darkness threshold. All
  42 leader×file combinations were measured directly, each override carrying its own rationale.
- **Stream B** (item 1 — modal coupling + layout): lifted the resource detail modal's open state
  out of `ResourceSummaryPanel`'s local `useState` into `uiStore`, with an ownership bit
  (`resourceModalOpenedByBuild`) so a modal the user opened themselves survives the build overlay
  closing, driven from `BuildOverlay`'s own mount/unmount effect — not a zustand setter reaching
  into another store, which this repo avoids everywhere else. Re-placed all three panels
  (Resources/Parking/Build) so they tile without overlap and leave a contiguous map band across the
  centre-bottom for Stream D's drop.
- **Stream C** (item 4 — Minerals, Requested/Available; depends on B, blocks D): renamed every
  user-visible resource string ("Minerals," never "Crystal," matching the wire's own `MINERAL`)
  through one new module, `src/hud/common/resourceLabels.ts`; split the parking modal's single cost
  strip into **Requested** (the whole cart's cost) and **Available** (what's staged); added a
  client-local, uncommitted `buildStagingStore` (workers staged onto resource cards while composing
  a build — never `gameStore`, since live mode does no optimistic mutation for a command that has a
  real path); gave the resource modal a third mode (`mock`/`staging`/`readonly`, a pure tested
  function); and added `ProjectionIndex.resourceCardIdByUiId`, the reverse lookup a composed
  payment needs (see [`06-data-contracts.md`](./06-data-contracts.md)). No upper clamp on staging,
  deliberately — "you can't stage more than available" would be a client-side rule; the server's
  `IllegalResourcePayment`/`InsufficientWorkers` are the authority. Deliberately DEFERRED the
  internal `crystal` → `mineral` identifier rename (297 occurrences across 29 files — CSS classes,
  asset paths, the frozen `ResourceType`, fixtures) as pure churn with no visible effect that would
  collide with every other stream's diff — see [`10-known-limitations.md`](./10-known-limitations.md).
- **Stream D** (item 5, the hard one — parking space → map placement; depends on C): dragging a
  unit out of the parking space crosses a portal boundary (a `<Canvas>` inside a fixed modal sitting
  on top of the map `<Canvas>`), a z-index, and a renderer. Made tractable because
  `CameraController.groundHitFromClient` is pure math over the camera and the ground plane — it
  does not care which DOM element is under the pointer — so a plain `window` `pointermove` listener
  drives a world position straight through the modal, and the real unit model renders on the map
  from the first frame while the cursor is still over the parking modal (the 3D model IS the drag
  ghost; no DOM ghost is drawn for this branch). Structure follows existing seams: the existing
  `BuildDragProvider` gained a `target` discriminator (`'toParking' | 'toMap'`) instead of a fourth
  drag controller; `resolveBuildPlacementTarget` returns the same nearest-accepting-target search
  `handleBuildUnitDrop` already did (one search, two callers, `AreaMarkers`' `accepts`/`onDrop`
  contract untouched, no new `DragKind`); `worldToPlanetLocal` was extracted from `AreaMarkers` so
  the pending token and the drop share one implementation. `matchBuildUnitDrop` itself is
  unchanged — its existing `topFrame` gate already IS the brief's "only during an actual building
  command" restriction, so no client-side rule was written for it. Placement is live-only; mock
  mode gets a hint, not a second optimistic-mutation path (deferred per [`04-parking-to-map-placement.md`](../../agents/tasks/iteration4/04-parking-to-map-placement.md) §7's recommendation).

#### The two deliberate deviations (Stream D)

| Deviation | What | Why |
|---|---|---|
| (a) Map-composed payment bypasses `openConfirmFor` | `BuildUnit` has an `editable: ['payment']` aspect, so the established path (`submitBuildDrop`, the pre-existing `BuildableUnits`-tile drop) is `openConfirmFor` → the console's own `PaymentEditor`. `submitBuildPlacement` (`src/live/liveGestures.ts`) does **not** do this for the parking→map gesture — it composes the wire payment itself (`stagedToPaymentWire`) and calls `withPayment`/`submitDirect` directly. | The player has ALREADY composed the payment on the map, by dragging workers onto resource cards while the build overlay is open (Stream C's staging store) — the resource modal IS this gesture's payment editor. Routing it through the console would ask the same question twice. No second editor is built: the command that reaches the wire is still the server-OFFERED candidate with one field substituted (`withPayment`) — select, never construct — and every OTHER editable command still uses the console mailbox. |
| (b) A scene drop target is resolved but committed outside `DropTarget.onDrop` | Every other area drop (unit-group, the `BuildableUnits` tile) commits through the target's own registered `onDrop`. The parking→map placement does not: `resolveBuildPlacementTarget` (`src/live/buildDrop.ts`) RETURNS the resolved `{uiPlanetId, areaIndex, ground}` instead of invoking anything, and `src/hud/build/placementDrag.ts`'s `releasePlacementDrag` is what actually stages the pending unit, submits, and rolls back — all outside `AreaMarkers`' `onDrop`. | The gesture has to compose a payment and AWAIT an outcome (so it can roll the parking cart back on rejection), neither of which fits `onDrop: (payload) => void`. Rather than change `onDrop`'s signature for every existing caller to accommodate one new one, the shared raycast + nearest-accepting-target search was factored into one private function (`findBuildDropTarget`) with two public entry points — `handleBuildUnitDrop` (invokes `onDrop`, unchanged) and `resolveBuildPlacementTarget` (returns the resolution) — so `AreaMarkers`' `accepts`/`onDrop` contract needed no change and no new `DragKind` was introduced. This is also the decision recorded at [`../ui-element-hookup-guide.md`](../ui-element-hookup-guide.md) §3.7, which had explicitly named "a second DOM→scene drop" as the point to reconsider generalizing `buildDrop.ts` — the decision taken was the smaller one (a shared resolver, two callers), not a full abstraction. |

#### Two real defects a live end-to-end run surfaced (not anticipated by the plan)

Iteration 4's own milestone plan required a live end-to-end run against a real server (doc 05 §4)
precisely because "unit tests and screenshots both passed" had already twice been proven
insufficient — Iterations 3 and 3.1 both shipped fixes that hadn't actually landed, caught only by
looking at the running app (see [`10-known-limitations.md`](./10-known-limitations.md)). This run
found two real defects — both invisible to the full unit-test suite and to every screenshot taken,
and both are the reason item 5 read as working when it silently was not:

1. **`topFrame`/`findFrame` read the wrong end of `flow.stack`.** `rulesEngine/docs/api-reference.md`
   §8.2 documents the stack's HEAD as the frame currently being resolved; the accessors this repo
   depends on (`matchBuildUnitDrop`'s `topFrame(wireView)` gate) returned the TAIL instead.
   Invisible in every prior test and screenshot because a single-frame stack has head === tail; it
   only bites on a nested stack like `[BuildFrame, ExecutionFrame]` — exactly what item 5's
   `BuildFrame`-only gate depends on. It made the whole feature silently dead against a real server
   despite passing every unit test. The trap that plausibly produced the inversion: the SAME
   api-reference document describes `GameState.orderStacks` with the OPPOSITE convention (list order
   IS stack order, bottom→top). **Fixed in the sibling repo, `sc-console/core`, commit `512b40c`** —
   a cross-repo dependency of this iteration, not a code change in `ui-browser` itself.
   `src/console/screenSelection.test.ts`'s two stack fixtures (which listed the active frame last,
   matching the inverted convention) were corrected in this repo's own merge commit (`b8ae652`) to
   put it at the head, matching the sibling fix.
2. **The id-space split** between `projectCatalog`'s build-track units and `buildableUnits`/
   `Catalog.units` — see [`06-data-contracts.md`](./06-data-contracts.md) for the full account; fixed
   in this repo's own merge commit (`b8ae652`).

Two smaller defects, both caused by combining Stream A with Stream D rather than by either stream
alone, fixed in the same merge:

- `ImageTile.tsx` (new in Stream A) omitted the `target` discriminator Stream D made required on
  `BuildDragPayload` — a type error that only existed in the merged tree.
- Merge conflicts were confined to `ParkingCanvas.tsx`/`ParkingSpaceModal.tsx`, where Stream A
  threaded a `leaderSlug` for real marker art through the same code Streams C and D had rewritten;
  both sides' intent was preserved by hand.

#### Test counts

| Point | Files | Tests |
|---|---|---|
| Iteration 4 plan-time baseline (pre-existing Build overlay prototype + Hookup Phase 3 + its two bug-fix passes) | 87 | 1369 |
| M2 (Stream B) | 88 | 1381 |
| M3 (Stream C) | 92 | 1413 |
| M4 (Stream D) | 94 | 1479 |
| M0+M1 (Stream A, parallel branch) | 88 | 1503 |
| Merge (`b8ae652`) — Streams A+D combined, id-space bug fixed, nothing lost | **96** | **1614** |

See [`09-testing.md`](./09-testing.md) for the file-by-file breakdown.

### Iteration 4 follow-up (post-merge fix) — the parking-space drag gate, reversed

A defect reported from live use, on top of the merged Iteration 4 tree above: **"units cannot be
dragged from the parking space (probably because left click is bound to remove unit)."** The click
binding was never the cause. `ParkingCanvas.tsx`'s drag affordance (§13.8's `doc .../iteration4/04`
§7 recommendation, followed as shipped) gated on `useIsLiveMode() && kind === 'unit' &&
useBuildableNow(unitDefId)` — **all-or-nothing**. With no active Build order (e.g. it isn't your
turn), `useBuildableNow` is false for every unit, so `draggable` was false for the whole parking
space and every press fell through to the pre-existing click-to-remove path — which is exactly what
the reported symptom looks like from the outside, even though the actual cause is the gate, not the
click/drag split (`placementDrag.ts`'s `isClickNotDrag`, unchanged and still a comfortable 4px
threshold — re-checked as part of this fix and left alone, see below).

**Maintainer decision: "always allow, but show it's illegal."** Considered and rejected: a dev-only
toggle (doesn't help exercise the real flow against a real server) and silently ungating with no
visual cue (the drag would still fail server-side with no explanation of why it looked available).
What shipped:

| Area | Before | After |
|---|---|---|
| Drag gate | `live && kind === 'unit' && buildableNow` | `live && kind === 'unit'` — `buildableNow` no longer gates the drag at all |
| Visual | none (an ungated unit and a gated-off unit looked identical — there was no "gated-off but visible" state to render) | a draggable-but-not-currently-legal unit dims to `INERT_OPACITY = 0.45`, the SAME value `BuildableUnits.css`'s `.hud-buildable-units__tile--inert` already uses (no new visual language) |
| Decision, pinned | inline boolean expression in `ParkingCanvas.tsx` | extracted to `src/hud/build/parkingDraggability.ts`'s `parkingUnitDraggability` (pure, colocated `*.test.ts`) |
| Worker/transport | not map-draggable (doc 04 §8) | **unchanged** — still not map-draggable, regardless of `live`/`buildableNow`; out of scope both before and after this fix |

**No client-side rule was added.** `parkingUnitDraggability` only decides whether the affordance is
*offered* (a presentational fact, driven by the SAME presence-check `useBuildableNow` already did)
and whether to tint it — it does not decide, guess, or duplicate *why* a `BuildUnit` is or isn't
legal. The server remains the sole legality authority: a drop with no matching legal command still
runs through the SAME rollback path this drag always had — `submitBuildPlacement`
(`src/live/liveGestures.ts`) returns `{kind: 'error', ...}`, and `placementDrag.ts`'s
`releasePlacementDrag` puts the item back in the cart at its original id/position exactly as it
already did for the pre-existing "dropped in the wrong area" case (pinned by
`placementDrag.test.ts`'s "an ERROR (nothing legal here) rolls the cart back exactly like a
rejection" case, unmodified by this fix — the rollback behavior was already correct and already
tested; only the affordance gate above it changed).

**The error toast, message reworded — but, as filed, NOT actually reachable through this gesture
(corrected below).** Before this fix, `submitBuildPlacement`'s 0-candidates branch was reachable
only for a wrong-AREA drop (the old gate already required a legal `BuildUnit` to exist SOMEWHERE
before a drag could start). With the gate reversed, the intent was for the same branch to also
become the outcome for "no active Build order at all" — a much more common case in practice — so
its message was reworded from `'no legal BuildUnit here'` (leaking the internal command name, and
phrased for the rarer case) to `"can't build this here right now — no legal build order accepts
it"`: a fact, not a guessed cause (never "it isn't your turn" or "wrong area" — legality is the
server's call alone, hookup guide §3.1). **This record was wrong about the branch actually being
reachable — see the correction immediately below, filed after live verification caught the drop
producing zero feedback.**

### Iteration 4 follow-up — correction: the reworded branch was unreachable (live-verification bug fix)

Live verification of the fix above found a real defect: dropping an illegal parked unit onto the
map produced **zero feedback** — no toast, no console notice, the unit just silently returned to
its parking space. Three drops at different coordinates, same result. The paragraph above,
written when the drag gate was reversed, claimed the reworded 0-candidates message was "now also
the outcome for 'no active Build order at all'." **That claim was false** — the branch was
structurally unreachable through this gesture, for a reason the drag-gate fix didn't touch:

- `placementDrag.ts`'s `releasePlacementDrag` resolves a drop target via
  `src/live/buildDrop.ts`'s `resolveBuildPlacementTarget` and returns immediately (silent
  snap-back) if it comes back `null` — `submitBuildPlacement` is never even called on a miss.
- `resolveBuildPlacementTarget` (before this correction) shared its target search with
  `handleBuildUnitDrop` (the unrelated `BuildableUnits` tile drop) and BOTH callers filtered
  candidates through `t.accepts(payload)`.
- For an `AreaMarkers` target, `accepts()` for a `'buildUnit'` payload routes through
  `liveAcceptsBuildDrop` → `matchBuildUnitDrop` — **the exact same legality check**
  `submitBuildPlacement` runs afterwards.

So a non-null target already implied `matchBuildUnitDrop` had found at least one candidate. An
illegal drop never resolved to a target at all: it missed at the `resolveBuildPlacementTarget`
stage, silently, before `submitBuildPlacement` — and its 0-candidates branch — ever ran. The
branch's message was correctly reworded for a case it could never actually be reached for.

**A second, independent gap made the branch's toast a no-op even when reached in a test:**
`submitBuildPlacement`'s 0-candidates branch returned its `{kind: 'error', ...}` outcome directly,
without calling the module's own `reportOutcome` (the function that pushes to `LiveToasts` and
`consoleStore.notices`) — unlike its final `submitDirect` outcome, which does. Every OTHER early
return in `submitBuildPlacement` gets away with the same omission harmlessly, because each one was
*also* unreachable in practice (belt-and-braces guards). Once the branch above becomes genuinely
reachable, that stops being harmless.

**The fix, in `src/live/buildDrop.ts`:** the shared private search, `findBuildDropTarget`, now
takes a `requireAccepts: boolean` parameter — one search, still two callers, no forked copy.
`handleBuildUnitDrop` passes `true` and is **unchanged**: it must still refuse a target whose
`accepts()` rejects the payload, since it invokes that target's `onDrop` directly (pinned by
`buildDrop.test.ts`'s `'never drops on a target whose accepts() rejects the payload, even if
nearest'`, untouched by this fix). `resolveBuildPlacementTarget` now passes `false`: it never calls
`accepts()` at all, filtering candidates only STRUCTURALLY (must be a real area target —
`planetId`/`areaIndex` both defined, so a route snappoint still resolves to `null`, unchanged).
Legality moves entirely to `submitBuildPlacement`'s own `matchBuildUnitDrop` check at submit time —
which is what this record, and `13-build-modal.md`, had wrongly assumed was already happening.

**And in `src/live/liveGestures.ts`:** `submitBuildPlacement`'s 0-candidates branch now calls
`reportOutcome` before returning, so the toast and the console notice actually fire.

Together: dropping an illegal parked unit now resolves a target → reaches `submitBuildPlacement` →
hits the `candidates.length === 0` branch → pushes the toast (`"can't build this here right now —
no legal build order accepts it"`) and a console notice → rolls the cart back, restoring the unit
to its exact parking position (the rollback path itself was already correct and untouched).
Dropping on genuinely empty space (no area under the cursor) is still a silent snap-back — that was
always correct behavior, not the bug.

Regression tests: `buildDrop.test.ts` (`resolveBuildPlacementTarget` resolving a target even when
its `accepts()` rejects the payload, and even when every registered target rejects it — the "no
active Build order at all" case by name; `accepts()` is asserted never called at all for this
caller; `handleBuildUnitDrop` still refusing a non-accepting target, proving the other caller is
unchanged; genuinely empty space still resolving `null`), `liveGestures.test.ts` (0 candidates now
also pushes the toast + notice, not just the returned outcome), and `placementDrag.test.ts` (the
full release sequence, with a target whose `accepts()` mirrors the real rejecting case, still
reaching `submitBuildPlacement`, toasting, and restoring the cart item).

**Click-vs-drag threshold, re-checked, not retuned.** The maintainer's own diagnosis flagged the
click/drag split as a plausible second source of confusion once every unit is draggable: a slightly
imprecise click meaning "remove" could now start a drag instead. `isClickNotDrag`'s `4px` threshold
(`placementDrag.ts`) was re-examined, not changed — it is deliberately tighter than the scene's own
`CLICK_TRAVEL_THRESHOLD_PX = 5` (planet click-vs-pan) precisely because this press begins inside a
small modal canvas where a few pixels of slip already reads as an intentional move, and it was
already exercised by `placementDrag.test.ts`'s Euclidean-distance cases before this fix. The
all-or-nothing GATE, not the threshold, was the reported defect's actual cause — reversing the gate
does not by itself make an accidental few-pixel slip any more or less likely to cross a 4px radius.
If click-vs-remove still reads as too easy to trigger once live testing resumes, that is a follow-up
tuning question, not something this fix changed.

### Iteration 5, Stream 8 part C — `isSubmitRelease`: a deliberate, strictly-safer change to two SHIPPED release paths

Doc `09-build-overlay-step-flow.md` §6 named a real inconsistency, not a bug in either path taken
alone: the maintainer's decision for the two NEW gestures this pass adds (building/module purchase)
is *"only a release over the map submits; a release over another modal snaps back."* The shipped
worker release rule (Iteration 4 follow-up) is looser — it fires on ANY release outside the parking
rect, including one over the Resources or Building modal. Doc 09 §6 explicitly offered two options
("align them" vs. "leave worker/transport alone, document the divergence") and recommended the
former; **the recommendation was taken.**

**What changed, concretely:**
- `hud/build/buildComposition.ts` gained one pure predicate, `isSubmitRelease(parkingRect,
  otherModalRects, clientX, clientY)` — outside the parking rect AND not over any other
  `.hud-modal`. Colocated-tested (`buildComposition.test.ts`).
- `hud/build/placementDrag.ts`'s `releaseWorkerPlacement` now uses it in place of the old inverted
  rect-only check.
- `releaseTransportPlacement` GAINS a check it never had at all: its raycast used to run
  unconditionally on every release. A ground raycast (`live/cameraRegistry.ts`) does not consult the
  DOM at all, so a release visually over another modal could previously still resolve to whatever
  scene target happened to sit underneath that modal.
- The two new gestures (`releaseBuildingPlacement`/`releaseModulePlacement`) use the same predicate
  from the start — no divergence to reconcile for them.
- `unit`/`base` placement are UNCHANGED (still pure raycast, no rect gate) — doc 09 §6 names only
  the four worker/transport/building/module gestures.

**Why this is safe to fold into a "part C" pass rather than a separate fix:** the change is
STRICTLY SAFER in both directions it touches — some releases that used to fire now snap back
instead (a mis-aimed drag over another modal no longer spends resources); none that used to snap
back now fire. No existing, passing test asserted the OLD (looser) behaviour as a requirement;
`placementDrag.test.ts`'s pre-existing worker/transport test fixtures needed only a parking-rect
registration added to their `beforeEach` (they previously exercised no-DOM releases that happened
to already sit outside any hud-modal, since none was ever registered) — not a behavioural
contradiction to resolve.

See [`13-build-modal.md`](./13-build-modal.md) §13.12 and
[`10-known-limitations.md`](./10-known-limitations.md) for the user-facing framing of the same
change.
### Iteration 5 summary (Stream 5 — console panel M10/M11 catch-up)

[`../../agents/tasks/iteration5/README.md`](../../agents/tasks/iteration5/README.md) catches the
console panel up to engine M10 (Research/modules/buildings/special orders) and M11 (Event-card
effects). Streams 1–4 land the wire/command/formatting work in the sibling `sc-console/core`;
Stream 5 (doc 05) is the React surface with no `core` equivalent — a fifth editor
(`ResolutionEditor.tsx`) for the new `eventCardResolution` aspect, two new Overview screens
(`research`/`eventcards`), and `contextBanner`/`screenSelection` M10/M11 branches. Full as-built
detail: [`11-console-panel.md` §11.12](./11-console-panel.md#1112-iteration-5-the-m1011-catch-up-event-card-resolution-editor-two-new-screens).

One deviation from doc 05's literal wording:

| Deviation | What | Why |
|---|---|---|
| Candidate-list plumbing (doc 05 §4.1) | Doc 05's "recommended" approach: extend `sc-console`'s `MenuNode` with a `collapsedCommands` field at collapse time, threaded through `menuNav`'s confirm screen into `EditorProps.candidates`. | This stream's `ui-console` checkout is a **read-only reference** (its Iteration-5 work is already landed and owned elsewhere) — extending a sibling-repo type wasn't available. Shipped instead: `DoMenu.tsx` keeps the raw `legal` array it already fetched via `session.legalCommands()` to build the menu tree in local state, threaded straight through `ConfirmSend` into `EditorProps.candidates?: Command[]`. `ResolutionEditor` calls the already-exported `candidateResolutionsFor(candidates, cmd.cards, card)` to filter it — the same "no second fetch, no `legalSeq` race" property the doc's recommendation was after, without a sibling-repo edit. Recorded in `editorTypes.ts`'s header comment. |

Also absorbed, not a deviation but worth recording: Stream 3 (sibling repo) changed `buildMenuTree`
so a command type with exactly one legal candidate hoists to a top-level LEAF instead of a
one-child GROUP (`decline event cards (1)` → enter → `decline event cards` was two keystrokes for
no information). `menuNav.test.ts`'s pre-existing M9 fixture (8 command types, one candidate each)
asserted the old "always wrap in a group" shape and started failing when the sibling's `dist/`
picked up the change; its assertion was updated to the new, intended shape rather than weakened.

Test count: **106 files / 1848 tests** (1 known-failing, the `menuNav.test.ts` case above) →
**107 files / 1873 tests**, 0 failures. (This is Stream 5's own landing point, not the
iteration's final total — Streams 6–8, below and in `10-known-limitations.md`, add more on top;
the measured total as of `feat/iteration5` when this file's own Iteration-5 docs pass (`b706bb3`)
was written is **109 files / 1998 tests**, see `docs/design/summarization.md`.)

### Interim fixes after the Iteration 5 docs pass (not a numbered iteration)

Real defect fixes landed on `main` after `b706bb3` — some on the same `feat/iteration5` branch
before it even merged, some afterward — that this doc pass didn't narrate at the time. Rather than
duplicate the detail here, this is a pointer to where each one is written up, since most of them are
scoped to one specific subsystem's own chapter: **five (plus four smaller, later-added) live
defects found by actually using the Build overlay** against a real server
(`fix/build-payment-parking` — building-level gating, the parking-drag gate reversed, an illegal
drop now toasting, `BuildWorkers`/`BuildTransport` from the parking space, exact-cost payment
composition, a covered card value, a swallowed release, and a wrong drag model) —
[`13-build-modal.md`](./13-build-modal.md) §13.1/§13.5/§13.8/§13.8.1/§13.8.2; **the `/join`
connection handoff** and the accompanying **cross-origin transport correction** (superseding this
doc's own Iteration-5-era same-origin-proxy framing at §11.3) —
[`11-console-panel.md`](./11-console-panel.md) §11.3/§11.14; **five more live-map defect fixes**
(a seat-blind legal-command cache, reveal-flip timing, a stale-view race, a missing post-reveal
chooser, a labels fix, and a regression in the reveal-flip fix) —
[`12-live-map.md`](./12-live-map.md) §12.11; **the event feed re-keyed on the game, not the base
URL** — [`11-console-panel.md`](./11-console-panel.md) §11.15; and **a new `legalcmd` Overview
screen + Bugreport tab**, which — unlike everything else in this list — documented itself in the
same commits: [`11-console-panel.md`](./11-console-panel.md) §11.13. Test-count bridge from
109/1998 to the current 117/2130 (measured on `main`): [`09-testing.md`](./09-testing.md).

### Issue #9 (sc-boardgame/ui-browser#9) — the special-order discount, and depletion visibility

Reported bug: "the special build order does not allow to build something with one less resources"
and "resource depletion is not yet implemented / doesn't work on console or ui side — it doesn't
give the option to build things." Both halves were real, and both root causes were in the sibling
`rulesEngine` — this repo's own fix is client-visible plumbing for contracts the engine now offers,
not a rules fix of its own. Landed in two stacked PRs on top of `main`'s then-current **117 files /
2130 tests** baseline (untouched by anything narrated in this file up to here — see
`docs/design/summarization.md`'s `npm test` comment for the honest gap).

**Root cause, sibling repos (not a change in this repo):** `rulesEngine`'s `LegalCommandGenerator`
hardcoded `useSpecialDiscount=false` on all five construction commands and priced only at full
`canonicalPayment` — rule `SPO-BG-060`'s one-resource discount, correctly implemented in
`BuildDecider` all along, was structurally unreachable by any client (`rulesEngine` PR #5); and
`canonicalPayment` never offered a force-mining payment, so no player could ever force-mine through
any "submit the offered candidate" path (`rulesEngine` PR #6, stacked on #5). Sibling `ui-console`'s
isomorphic core (PR #3) stopped its `optionLine`/`tallyLine` clamping the overdraft away and now
labels the consequence, plus gained additive `classifyPayment`/`PaymentOutcome`/
`PaymentOption.depletion` exports. **All three PRs have since merged**, ahead of this repo's own
fix — see [`06-data-contracts.md`](./06-data-contracts.md)'s Issue #9 section for the
client-visible contract consequences (a construction command can now appear twice in
`legal-commands`; a composed payment can legitimately be an empty wire map).

**PR #10, `fix/issue9-special-build-discount`** (six commits, branched off `main`):
`src/live/buildPayment.ts` gained `selectConstructionPayment`, and all five construction submit
paths in `src/live/liveGestures.ts` route their >1-candidate case through it before falling back to
the existing chooser. **The rule** (the full citation trail lives in the function's own header
comment, quoting `BuildDecider.paysCost`/`BuildApplier.markDiscountUsed` line numbers): prefer the
non-discounted candidate whenever the staged payment covers the full printed price; fall to the
discounted candidate only when staged is exactly one resource (mineral, then gas — a deterministic
tie-break) short of the full price. The asymmetry is deliberate, not a style choice —
`BuildDecider.paysCost` accepts an exact-match payment REGARDLESS of `useSpecialDiscount`, so a
discounted candidate's own check is a strict superset of a plain candidate's, but `BuildApplier`
still sets `Frame.BuildFrame.specialDiscountUsed` from the raw request flag (`event.discountUsed()`)
whenever a discounted candidate is accepted — paying it in full would silently burn the order's
one-time discount for nothing, which is worse than the bug this fix closes.

Two bugs were found while verifying the empty-payment case (a 1-mineral item made FREE — issue #9's
own reported scenario), both fixed in the same PR:

1. `selectConstructionPayment` only attempted the discount arithmetic when it saw exactly TWO
   candidates (the ordinary discounted/non-discounted pair). A LONE discounted candidate — the
   shape a fully-discounted, zero-priced build's `legal-commands` entry can actually take — fell
   through to reporting `insufficient` against the untouched staging map instead of composing the
   genuinely empty payment. Fixed: a lone candidate that itself claims the discount now gets the
   same arithmetic, defensively (the engine is expected to always offer both variants together, so
   a solitary discounted candidate "shouldn't" arise, but nothing in the function relies on that).
2. All six release handlers in `src/hud/build/placementDrag.ts` independently RECOMPUTED the
   payment — via a second `stagedToPaymentWire` call against the unit's FULL printed cost — to
   decide what to `consume()` from the staging store, rather than reading what was actually
   submitted. That recompute was safe only as long as every submission was priced at the full cost;
   once a discount candidate could compose a smaller (sometimes empty) payment, the recompute
   diverged, reported `insufficient`, **skipped `consume()` entirely, and permanently left an
   already-spent worker marked as still staged** — a real, silent state-corruption bug, not merely
   a display glitch. Fixed by threading the real `spent` map the chosen composition drew from all
   the way out through `SubmitOutcome.ok.spent` (`commandBridge.ts`, new optional field); every
   release handler now `consume()`s that map directly and never recomputes.

Also in PR #10, all additive and byte-identical for a non-special order: `src/console/
paymentEditorHint.ts` (new, pure) renders a `costHintLine` discount hint in the console's
`PaymentEditor` when the command itself claims the discount, mirroring `ui-console/src/tui/
editors.ts`'s `runPaymentEditor` derivation exactly; `contextBanner.ts`'s `BuildFrame` case gained
wording naming a special order and whether its discount is still available; and
`buildStepFlow.ts`'s new pure `buildSpecialOrderInfo` → a `liveReact.ts` hook →
`BuildingModal.tsx`'s one-line note surfaces the same fact in the map-side Build overlay.
**Verified correct and pinned, not changed:** `matchBuildUnitDrop`/`buildableUnitDefIds`/parking
draggability are all structural and never read cost, so a zero-cost item already presented as
buildable before this fix; console Send is never disabled by an empty payment. **No `ui-console`
change was needed for menu rendering**: `useSpecialDiscount` is deliberately absent from every
command's `groupBy` and from the collapsible editable aspects, so `buildMenuTree` already renders
the discounted/non-discounted pair as two separate leaves, distinguished by `labelCommand`'s
existing `discountSuffix`.

Test count: **117 files / 2130 tests → 118 files / 2183 tests** (one wholly-new file,
`paymentEditorHint.test.ts`).

**PR #13, `feat/issue9-depletion-visibility`** (five commits, stacked on PR #10): the raw
`ResourceDepletionState` is now projected (`src/engine/types.ts`, `projectView.ts`) instead of
collapsing to a boolean. `ResourceModal` shows a persistent depletion badge per card, in every
mode, via the shared `CardSnapOverlay` (refactored to take the whole `ResourceCardState` rather
than four scattered fields, so it has what the classification needs), plus a force-mine consequence
line in `'staging'` mode only (`live/paymentClassification.ts`'s new `classifyStaging`, bridging
`ui-console`'s `classifyPayment`); `ResourceSummaryPanel` shows a per-type worst-state badge
(`resourceLayout.ts`'s new `worstDepletionOfType`, severity-ranked over the player's own real,
non-default cards). Both additive — a non-depleted card with a `NORMAL`/no outcome renders neither
line, unchanged from before this fix.

`src/state/buildStaging.ts`'s module header used to claim `ResourceCardState` carries no
per-card-capacity field client-side, and reasoned from that premise that a capacity clamp couldn't
be written even if wanted. **That premise was stale, and was factually wrong even for the live
case**: `projectView.ts` maps `value: def.capacity`, so `ResourceCardState.value` IS the card's
printed capacity and always has been readable from here. The comment is corrected; the real reason
to still not clamp is the one this issue's engine fix settled — staging past printed capacity is a
LEGAL, consequential force-mine up to two steps over (`SINGLE_FORCE_MINE` then
`DOUBLE_FORCE_MINE_FULL_DEPLETE`), not always illegal, and which band a given staged count falls
into is the SERVER's rules judgement to enforce via rejection — the same reasoning the pool clamp
above it already established. **No clamping was added** — deliberate, per this repo's repeated
"the client never enforces legality" policy — but the previous genuine gap, silence (a staged
assignment about to force-mine or destroy a card gave no indication at all), is now closed by
surfacing the classification, never enforcing it.

Test count: **118 files / 2183 tests → 119 files / 2220 tests** (one more wholly-new file,
`paymentClassification.test.ts`), measured on `feat/issue9-depletion-visibility`. See
[`09-testing.md`](./09-testing.md) for the file-by-file additions and
[`06-data-contracts.md`](./06-data-contracts.md) for the type/contract detail.

### Iteration 2 / 2.1 summaries

| Area | Plan | As-built | Where |
|---|---|---|---|
| Camera default/focus distance | Not numerically specified; tuning left to implementation | `CAMERA_DEFAULT_FOCUS_DISTANCE = 15`, explicitly tuned during the Phase 7 integration pass; code comment records the prior value (`10`) was "too tight: planets/labels clipped at the edges" on a 1280+ wide viewport | `src/scene/constants.ts` |
| Play boundary implementation | "Two viable implementations... choose deliberately" (in-scene vs. CSS overlay) | Both exist in the tree; CSS overlay (`src/hud/PlayBoundary.tsx`) is active, the in-scene `THREE.LineLoop` (`src/scene/PlayBoundary.tsx`) is kept but gated off via `SHOW_IN_SCENE_PLAY_BOUNDARY = false` | §4.7 above |
| `discardTopId` | `LocalPlayerState` sketch in `06-assets-and-data.md` §3 has no such field; discard was only a count | Added as an **optional** field so `<DrawDiscardPiles>` can show the mockup's reference-card-face discard pile via `<Card>`, falling back to `<CardBack count>` when absent (e.g. a server that only ever sends a count) | `src/engine/types.ts` `LocalPlayerState.discardTopId`; `src/hud/bottom/DrawDiscardPiles.tsx` |
| `constants.ts` vs `sceneConstants.ts` split | Plan's folder sketch (`02-tech-architecture.md` §5) lists one `scene/constants.ts` | Split into `scene/constants.ts` (frozen, world-scale/camera/chrome — shared/cross-cutting) and `scene/sceneConstants.ts` (scene-local: pan/zoom feel, click-vs-drag thresholds, drag/token sizing, debug flags) — a refinement made during implementation, not spelled out in the plan | `src/scene/constants.ts` header comment vs `src/scene/sceneConstants.ts` header comment |
| Menu button | "Opens nothing meaningful yet — a stub menu/panel or a `console.log`/no-op with a TODO" | Goes slightly further than the minimum: a small popover ("Menu" / "Not implemented in this prototype.") rather than a bare `console.log`, still functionally a no-op | `src/hud/top/TopBar.tsx` |
| `directions → axis` convention | Deferred as open question #8 ("postpone... verify against 1–2 models, then test") | Settled and codified as a fixed `DIRECTION_AXIS` map in `constants.ts`, with `rotationY` as the documented escape hatch — no longer an open question | `src/scene/constants.ts` |
| Token OBJs (asset set F) | Optional — "use it only if the core is done; otherwise primitives are fine" | Not used at all; every attachment is a primitive mesh (plus the Iteration 2 textured z-axis marker, and a drei `<Text>` for a unit group's count) | §4.4 above |
| Event-card / combat-card re-encoding (Iteration 1) | "Re-encoding... to WebP/AVIF... is encouraged" (for all card categories) | Only applied to the Iteration 1 sliced event-card cells (`.webp`); combat cards and the card back stayed as source `.jpg`. **Superseded in Iteration 2**: the sliced `.webp` cells and the sprite sheet they came from are gone entirely — see the next row | `public/assets/cards/` |
| Event-card sprite sheet (Iteration 2) | Docs `iteration2/01-data-model-and-assets.md` §4.5 says "wire the new high-quality event-card files" | Went further than "wire in": the upstream sprite sheet (`eventcardsfront.jpg`) and `event/new/` were removed entirely in the shared assets tree, so the slicing pipeline has no source to slice. `eventCardGrid.ts`/`eventCardGrid.test.ts` are left in the tree, intact, but **unused dead code** rather than being deleted or repurposed | `src/engine/eventCardGrid.ts`, `scripts/prep-assets.mjs` header comment |
| Fixture cluster size (Iteration 2) | `iteration2/01` §5.1: "may keep 1-2 extra [planets]" for panning coverage — extending it is explicitly optional, not required | Dropped all 3 extra Iteration 1 panning planets (`antigaprime, chausara, paladinobelt`) rather than keeping any, since their old `directions` conflicted with the new manifest and reconciling them wasn't required | `src/engine/fixtures/playerView.ts` header comment |
| Unit-to-area assignment (Iteration 2, superseded 2.1) | `iteration2/02` describes per-area snappoints or units; doesn't mandate a specific distribution algorithm for existing fixture unit groups | Iteration 2 shipped round-robin display only (`UnitGroupTokens.tsx`), explicitly presentational since the store didn't yet expose real per-area occupancy. **Iteration 2.1 closed this seam**: `UnitGroup.areaIndex` is real data, seeded per fixture group and updated by `gameStore.moveUnitGroup` on drop | `src/engine/types.ts`, `src/scene/map/tokens/UnitGroupTokens.tsx`, `src/state/gameStore.ts` |
| Concurrency-capped image queue | Spec: "cap concurrent fetches/decodes" (no concrete design mandated) | Implemented as a standalone, unit-tested pure module (`createConcurrencyQueue`), shared module-wide with an `inFlight` de-dupe map | `src/hud/common/loadQueue.ts` |
| Shared pop layer | Conceptual `z-40` layer described in `03-layout-system.md` §2 | Formalized as a dedicated `<PopLayerProvider>` + context, rather than an ad hoc portal target per consumer. **Iteration 2**: `<CardHand>` briefly stopped using it (own fixed overlay instead). **Iteration 2.1**: `<CardHand>` is back inline and its click-enlarged card portals into the shared layer again via `<Card forceEnlarged>` — see §5 | `src/hud/common/PopLayer.tsx` / `popLayerContext.ts` |

---

[← 7 · Design tokens & visual language](./07-design-tokens.md) · [Overview](../ui-design.md) · [9 · Testing →](./09-testing.md)
