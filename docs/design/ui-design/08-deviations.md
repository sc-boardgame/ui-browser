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
