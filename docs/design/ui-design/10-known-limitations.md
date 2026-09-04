*Part of [UI Design — As-Built](../ui-design.md).*


## 10. Known limitations / future work & TODO seams

Every deliberate seam is marked in source with a `TODO` comment; the significant ones:

| Seam | What's stubbed | Where |
|---|---|---|
| Command dispatch | `EngineClient.sendCommand` logs and no-ops; token drops mutate `gameStore` directly instead of going through a command. **Resolved for live mode (hookup Phase 3)**: unit-group drags, planet clicks, order-stack reveals, Setup base clicks, and buildable-unit drags all submit real wire commands through `src/live/commandBridge.ts` + the shared `GameSession` once a seat is active — see [`12-live-map.md`](./12-live-map.md) §12.4. `EngineClient.sendCommand` itself stays a deliberate vestige on **both** implementations (mock and `SessionEngineClient`) — real commands bypass it entirely (§12.3.2) — and **mock mode is unchanged**: with no connection, token drops still mutate `gameStore` directly | `src/engine/mockClient.ts`, `src/engine/engineClient.ts`, `src/scene/map/AreaMarkers.tsx` (`onDrop`), `src/scene/controls/useDragToken.ts`, `src/live/commandBridge.ts` |
| Event reconciliation | `subscribeEvents` yields nothing on either `EngineClient` implementation (still true — hookup Phase 3 keeps it a vestige, see `SessionEngineClient.ts`'s header comment); `gameStore.moveUnitGroup`/`moveRouteMarker`/`placeWorkerOnResource` are explicitly commented as prototype-only optimistic mutations, used **only in mock mode**. **Live mode (hookup Phase 3)** reconciles a different way — not by folding events, but by re-fetching and re-projecting the view after every accepted command (`src/live/liveWiring.ts`'s re-seed loop, inheriting `ui-console`'s FR-3.3 "no client-side event folding" decision); unit drags in live mode deliberately skip optimism altogether (§12.4.2) rather than reuse `moveUnitGroup`'s pattern | `src/engine/EngineProvider.tsx`, `src/state/gameStore.ts`, `src/live/liveWiring.ts`, `src/live/liveGestures.ts` |
| Card → map drag | Dragging a hand card onto the map (to play it) is not built; the `DragKind = 'card'` variant exists in the type but no card ever initiates a drag. **Still true post-Phase-3** — combat-card play stays console territory this phase (scope guard, see [`12-live-map.md`](./12-live-map.md) §12.1) | `src/state/uiStore.ts` `DragKind`, `src/hud/bottom/CardHand.tsx` header comment |
| Unit tile → map drag — **retired, Iteration 14, M2** | `<BuildableUnits>`'s own tile-drag (hookup Phase 3, M4: a tile with at least one legal `BuildUnit` became draggable, dropping on an area routing through the console's payment-confirm flow) died with the component the ask deletes — *"Remove the 'Buildable units' section completely (only keep the inventory button)."* `live/buildDrop.ts`'s `handleBuildUnitDrop` (its only producer) is deleted along with its test block, and `scene/map/AreaMarkers.tsx`'s two `p.kind === 'buildUnit'` branches were found — by actually running `stagingDragHandover.test.tsx`, not by reading the code — to be unreachable dead code once that producer was gone, so they are removed too. **What survives, verified live**: `resolveBuildPlacementTarget`/`findBuildDropTarget` (still consumed by the Staging→map placement drag, `hud/build/placementDrag.ts`), `live/buildDragStore.ts`, `live/liveReact.ts`'s `useBuildableNow`, and the `'buildUnit'` `DragKind` itself (`scene/dnd/types.ts`, `state/uiStore.ts`) — nothing downstream of those was touched, only the two now-dead consumers. The superseding path — Staging→map placement, opened from the surviving Inventory button — was already the richer mechanism; this is accepted, not a regression | `src/live/buildDrop.ts`, `src/scene/map/AreaMarkers.tsx`, `src/hud/build/placementDrag.ts` |
| Cross-boundary DOM→Canvas drop | The drop-target registry (`uiStore.dropTargets`) is deliberately source-agnostic so a future DOM-originated drag (a card from a popup) could feed the same `onDrop` path, bridging via the same `screenToNdc`/ground-raycast helpers already used for intra-map drag — documented but not implemented as a generic mechanism. The worked instance this row used to cite — the `BuildableUnits` tile → planet-area drop — is retired along with the component (see the row above); the pattern lives on in the Staging→map placement drag instead (`hud/build/placementDrag.ts`'s release hit-test reaches the scene's ground raycast via `src/live/cameraRegistry.ts`, a module-level ref written by `CameraControlProvider.tsx`, since the real camera context lives inside the R3F tree, out of a DOM component's reach). A generic DOM→Canvas abstraction for *other* future sources (e.g. a card from a popup) is still not built — this remains one worked instance, not the general mechanism | `src/scene/dnd/types.ts`, `src/scene/lib/ground.ts` header comments, `src/hud/build/placementDrag.ts`, `src/live/cameraRegistry.ts` |
| `SlotBox` is unreferenced in production code (Iteration 14, M2) | Iteration 14's plan justified keeping `SlotBox.tsx` on the grounds that `CardPlaceholderFace.tsx` uses it — but that file only *mentions* it in a comment (*"Consistent with the repo's `[PLACEHOLDER]` idiom (SlotBox/IconStub)"*), it does not import or render it. `SlotBox`'s only real consumer was `ModuleSlots.tsx`, which item 2 of the ask deletes outright (*"Remove the module slots completely"*). `SlotBox` was kept deliberately rather than deleted along with it — pruning it was out of this milestone's own file-ownership scope — so it is now dead code, not a seam: a candidate for deletion in a future pass, not something to build on | `src/hud/common/SlotBox.tsx`, `src/hud/common/CardPlaceholderFace.tsx` |
| `resources/workerpool.png` is an orphaned asset (Iteration 14, item 3) | The bottom HUD's worker-pool background strip is deleted (*"Remove the workerpool bg entirely"*) and replaced by a background-free worker row (two small icon+count halves). No reference to `workerpool.png` remains anywhere in `src/**`; the file, `scripts/prep-assets.mjs`'s copy entry, and `scripts/assetDimensions.test.ts`'s dimension assertion are all left in place deliberately (`docs/agents/tasks/iteration14/08-open-questions.md` Q4's default) — removing an asset from the build pipeline is a separate, independently-testable change from removing the renderer that used it, and bundling the two would make a failing asset-pipeline test look like a UI regression. A future pass that actually wants the file gone should do it as its own commit: the asset, the prep-assets copy entry, the dimensions test, and the `07-design-tokens.md` "only-permitted-assets" table row, together | `public/assets/resources/workerpool.png`, `scripts/prep-assets.mjs`, `scripts/assetDimensions.test.ts` |
| Brood War is wire-complete but has no live surface (Iteration 17) | The client speaks rulesEngine `0e05081` end to end — Command 66→99, RedactedEvent/Event 117→173, Rejection 130→191, catalog schema 36→65 — and **the browser console panel can drive a full Brood War game today**, since it is `COMMAND_SPECS`-driven. The live map and HUD cannot, with one exception: the Stage I Leadership choice is owned by the Setup picker (`src/hud/setup/**`, doc 14 §14.2 — the real card scans, a secret commit, and a face-down roster), while the play-area card row and the Stage II/III Regrouping choices are not drawn; installations and guard tokens are not on the board, heroes have no marker, the Defend order has no Planning-phase affordance, and the combat overlay has no prompt for the new Step 7 pauses — so a Brood War game played on the map alone stops, correctly but silently, at each of those remaining points (`src/console/contextBanner.ts` does name the reason). Two things people expect to be missing are **already done**, because the assets were in place: the 8 Brood War units (models and `unitModels.ts` registry entries) and all 70 Event cards (`eventCardArtManifest.ts`). **5 of the 6 Brood War planets are also done** — their marker filenames already encoded directions and area count, and the engine's own `PlanetDef` agrees with every one; only Moria remains, because its moon is a genuine fifth area needing a model-selection seam that is not `directions`. Several projection seams compile and deliberately render nothing rather than inventing data — the Star order projects as a `build` slot, every area projects `unitCategory: 'all'`, a unit held off-board on a Leadership card is omitted from the map's unit groups, and the per-race module-space cap is omitted when a race's two factions disagree. **The work list, the milestones and the open questions are [`docs/agents/tasks/iteration17/`](../../agents/tasks/iteration17/README.md)**; its companion in source is `src/live/commandsArea.ts`'s `EXCLUDED_COMMAND_TYPES`, which names the surface each of the 33 new commands will need and is enforced by a drift alarm | `src/live/projection/projectView.ts`, `src/live/projection/projectBattle.ts`, `src/live/projection/projectCatalog.ts`, `src/live/commandsArea.ts`, `src/engine/__fixtures__/baseRuleset.ts` |
| Real menu/settings | Menu button opens a static "not implemented" popover only | `src/hud/top/TopBar.tsx` |
| Opponent-card interaction | Clicking a `<PlayerOverviewCard>` does nothing (by design — out of scope per the plan's maintainer answer, not a bug) | `src/hud/left/PlayerOverviewCard.tsx` |
| Dead code: event-card sprite-sheet slicing (iter. 2) | `eventCardGrid.ts`/`eventCardGrid.test.ts` are no longer called from anywhere (the sprite sheet they sliced was removed upstream) — a candidate for deletion rather than a seam to build on | `src/engine/eventCardGrid.ts` |
| Build modal → command dispatch (building-modal task) | **Resolved, Iteration 4 item 5 + its follow-up.** Dragging ANY parked cart item out of the parking space now submits a real command: `kind: 'unit'` → `BuildUnit` on a map area (§13.8); `kind: 'worker'` → `BuildWorkers`, released anywhere OUTSIDE the parking space (no map target — see the row below); `kind: 'transport'` → `BuildTransport`, released on a route/z-axis snappoint. See [`13-build-modal.md`](./13-build-modal.md) §13.8/§13.8.1, [`12-live-map.md`](./12-live-map.md). ~~There is still no affordance for purchasing a building itself (`PurchaseBuildingOrModule`) or its module slots — see the row below.~~ **Resolved, Iteration 6, Stream J5 (M22, doc 12 §4)** — see the row below, itself now marked resolved. See the "crystal→mineral rename deferred" entry below for the other Iteration-4 deferral | `src/hud/build/buildStore.ts`, `src/hud/build/BuildOverlay.tsx`, `src/hud/build/placementDrag.ts`, `src/live/liveGestures.ts` (`submitBuildPlacement`/`submitBuildWorkersPlacement`/`submitBuildTransportPlacement`) |
| No per-track building-purchase affordance — **RESOLVED (Iteration 6, Stream J5, doc 12 §4, milestone M22)** | This row previously said the modal drags units out of a track with no tile for purchasing the building itself or its module slots, and that Iteration 5 Stream 8 part B left `BuildingsModulesPage`'s body a placeholder (`TODO(doc 09 §3)`). **That is no longer true.** Iteration 6, Stream J5 rebuilt `BuildingsModulesPage` as a real catalog-rostered page (doc 12 §4): a `PurchaseTile` per building type and per module type, each with a real `<InPlayCount>`/`<CostReadout>` pair and a real `ImageTile` drag source into Staging; dragging one out resolves against `legal` through `matchPurchaseBuildingOrModule` (`placementDrag.ts`'s `releaseBuildingPlacement`/`releaseModulePlacement` — release-handling logic that had existed since Iteration 5 Stream 8 part C but was unreachable with no tile to drag). The `TODO(doc 09 §3)` comment is gone from the source | `src/hud/build/BuildingModal.tsx`, `src/hud/build/buildingsModulesRoster.ts` |
| No Base-page tile/placement — **RESOLVED (Iteration 6, Stream J5, doc 12 §4, milestone M22)** | This row previously said the page exists but its body is a placeholder (`BasePage`, `TODO(doc 09 §4)`), with the tile and the drag-to-area `BuildBase` placement left as a different stream's scope. **That is no longer true.** `BasePage` now renders a real `PurchaseTile` (front-face art, cost, `<inPlay>/<total>`), draggable into Staging like every other kind (doc 12 §1.1.1); dragging it out resolves against a planet area via `resolveBasePlacementTarget`, release-handling logic Iteration 5 Stream 8 part C had already built but which had no tile to trigger it until now. The `TODO(doc 09 §4)` comment is gone from the source | `src/hud/build/BuildingModal.tsx` |
| Build overlay step flow | **Resolved, Iteration 5, Stream 8 part B** (doc `.../iteration5/09-build-overlay-step-flow.md` §1/§2). The Build overlay's visible page IS `Frame.BuildFrame.step` (`buildPageForStep`, no local page counter) — `BLD-BG-070`'s skip-to-`UPGRADES` and "is a base allowed" both fall out for free. A `Next step` button at the bottom of the Building modal (live-only, doc 09 §8) submits whatever `PassBuildStep` is legal, VERBATIM (`matchPassBuildStep`); disabled, not hidden, when none is offered. A step CHANGE (from any source — this session's own click, the console, another seat) clears the parking cart, any pending placement, and any staged-but-uncommitted workers (`buildStepFlow.handleBuildStepChange`) — the modal says so in a one-line note next to the button. Mock mode is untouched: no page derivation, no button | `src/live/buildStepFlow.ts`, `src/live/commandBridge.ts` (`matchPassBuildStep`), `src/live/liveGestures.ts` (`submitPassBuildStep`), `src/live/liveReact.ts` (`useBuildPage`/`useCanPassBuildStep`), `src/hud/build/BuildOverlay.tsx`, `src/hud/build/BuildingModal.tsx` |
| ~~Worker/transport parking→map placement is out of scope (Iteration 4, item 5)~~ — **Resolved, Iteration 4 follow-up.** | Item 5 originally covered `kind: 'unit'` cart items only; `worker`/`transport` items dragged onto the map used to snap back with no command, by design. Now built: `BuildWorkers` (no map target — released anywhere outside the parking space's own drop area fires it, a DOM-rect check via `getParkingDropRect`/`dropPositionInRect`, `count` always `1` per dragged item since the engine's `legalBuildWorkers` never offers any other count) and `BuildTransport` (resolved against a route/z-axis snappoint via a new `resolveTransportPlacementTarget`, mirroring `resolveBuildPlacementTarget`'s "structural filter, never `accepts()`" property so an illegal drop still toasts). Both reuse the exact same payment-composition/rollback discipline the unit gesture established (`stagedToPaymentWire` + `consume`, never `clear`). See [`13-build-modal.md`](./13-build-modal.md) §13.8.1 for the full account, including two deliberately UNBUILT pieces given a light-verification budget: no in-flight 3D ghost or route ring-highlight for these two drags (the unit case's `BuildPlacementLayer`/`AreaMarkers` ring-highlight stay `kind: 'unit'`-only), and no `PendingUnit`-equivalent provisional token for a pending transport | `src/hud/build/placementDrag.ts` (`releaseWorkerPlacement`/`releaseTransportPlacement`), `src/live/buildDrop.ts` (`resolveTransportPlacementTarget`), `src/live/liveGestures.ts` (`submitBuildWorkersPlacement`/`submitBuildTransportPlacement`), `src/live/commandBridge.ts` (`matchBuildWorkers`/`matchBuildTransport`), `src/scene/map/RouteMarkers.tsx` (`routeId` on its `DropTarget`) |
| The one-frame pending→real gap (Iteration 4, item 5) | A `PendingUnit` (the provisional, visually-distinct token rendered on the board while a `BuildUnit` submit is in flight) is removed the moment its submit RESOLVES, not when the re-seeded view is OBSERVED to contain the new unit. Since this repo does no client-side event folding (the re-seed is a full `gameStore.seed()` overwrite that lands roughly one RTT later), there may be a one-frame gap where neither the pending token nor the real unit is on the board. This is the architecture-consistent behaviour, not a bug to fix — closing it would need a second update path (a `viewSeq` subscription that guesses which new `UnitGroup` corresponds to the just-submitted command), which is exactly what the hookup guide §2.4 forbids | `src/state/placementStore.ts` (module header), `src/hud/build/placementDrag.ts` (`releasePlacementDrag`) |
| Internal `crystal` → `mineral` identifier rename deferred (Iteration 4, item 4) | Every USER-VISIBLE string was renamed to "Minerals" immediately (`src/hud/common/resourceLabels.ts`'s `RESOURCE_LABEL`, the "Minerals, never Crystal" guardrail in `docs/design/summarization.md`'s Conventions & guardrails). The INTERNAL ui `ResourceType` id, CSS class names, asset paths, mock fixtures, and roughly 297 occurrences across 29 files (including eight test files) still say `crystal` — deliberately deferred as a mechanical, purely-internal rename with no visible effect, so it wouldn't collide with every other Iteration-4 stream's diff. See `docs/agents/tasks/iteration4/03-minerals-requested-available.md` §2 for the recommendation/counter-argument and [`08-deviations.md`](./08-deviations.md) for the Iteration 4 summary | `src/engine/types.ts` (`ResourceType`), CSS files under `src/hud/bottom/`, `src/engine/fixtures/` |
| Base/marker art needs a real LFS checkout — **STALE, corrected** | This row previously claimed `BaseMarker`'s `base.jpg` and the build modal's per-leader marker jpgs were git-lfs placeholder text files that don't decode in this dev environment. **That claim is false and has been for some time**: `base.jpg` was materialized from LFS before Iteration 4 even started (pre-Iteration-4 commit `70693a4`), and Iteration 4's own Stream A (items 2/3) independently verified and corrected the SAME false belief for the worker/transport/building marker scans — they are real, full-quality JPEGs (1024×1024 workers, 672×280 transports, two-sided building standees; one exception, `arcturusmengsk/barracks2.jpg`, is 4267×4267). The load-bearing lesson: several source comments and real design decisions (a solid-color transport coin, a `WORKER_MODEL_SCALE` fudge, an always-on text-label fallback) had been built on this false premise and are now corrected/removed — see [`08-deviations.md`](./08-deviations.md)'s Iteration 4 summary and [`13-build-modal.md`](./13-build-modal.md). `BaseMarker`'s faction-color tint (§4.4.3) and the building modal's text labels (§13.3) remain in place, but now as ordinary presentational choices (a label naming the track; a tint shown before a texture loads), not placeholder-art fallbacks | `src/scene/map/tokens/baseMarkerAssets.ts`, `src/hud/build/buildAssets.ts`, `scripts/buildArtCrop.mjs`, `scripts/prep-assets.mjs` |
| Retreat overflow is invisible — **upstream ask** (Iteration 6, Stream B, doc 03 §5) | **The engine does not reject an over-capacity retreat destination. It accepts it and silently destroys the excess**, in the client-supplied `units` order (`Command.java:783-786`, `BattleDecider.java:2427-2436`) — so a player retreating four units into a two-capacity area loses two of them and, without help, is told nothing. What ships instead is an **honest absence plus a static caution**: `RetreatPicker` always shows *"units beyond the destination's capacity are destroyed, in the order listed above — the list is a priority order"*, which computes nothing and cannot be wrong, and surfaces the list's ordering as the priority it genuinely is. **A client-side overflow COUNT was considered and deliberately rejected**, and the reason is the point of this row: deciding what counts against a destination's limit is not reading a static number — `MOB-BG-090`'s `+2` enemy-area allowance is *order-scoped and derived from board state* (doc 01 §4.4), so any client computation would be a re-implementation of the rulebook (hookup guide §3.1), and a wrong one would be **worse than silence** — a confident wrong number attached to an irreversible action. **The ask**: a server-provided "this many will be destroyed" field on the offered `Retreat`, exactly as `discardTopId` was handled (hookup guide §2.5, option 2) — render the honest absence, request the field. The same silent-overflow behaviour applies to `UseRetreatEventCard` and `PlayEventCard`/`RelocateUnitsChoice`, both of which stay console-only this iteration. Secondary, and covered by the `UnitId` owner row below: the picker's unit list comes from core's pure `retreatUnitChoices`, which still filters on `Unit.controller`, so it inherits that row's re-pin hazard and that row's fix | `src/live/hud/RetreatPicker.tsx` (the caution copy), `src/live/hud/retreatPickerStore.ts`, [`12-live-map.md`](./12-live-map.md) §12.4.8 |
| `UnitId` owner — transitional dual-shape read (Iteration 6, doc 13 §1) | The engine's `UnitId` gained a permanent `owner` and `Unit` dropped `controller` (rulesEngine commit `aaee8ec`, "Gap-fix plan Step 0: give UnitId a real, permanent owner", 2026-07-27 13:48). `server/.engine-ref` still pins `3298dac`, a verified ancestor of `aaee8ec`, so today's wire — and the `sc-console` mirror's TS types, since [`ui-console#4`](https://github.com/sc-boardgame/ui-console/pull/4) hasn't merged — still send/declare `Unit.controller`, not `UnitId.owner`. `projectView.ts`'s `unitOwner()` helper reads BOTH shapes (`id.owner` if present, else `.controller`) so unit grouping/colouring/`ug-` ids stay correct whichever shape lands on the wire; a dual-shape test pair in `projectView.test.ts` proves both. **Delete once BOTH**: ui-console PR #4 merges (so the imported `UnitId`/`Unit` types carry the new shape) **and** `server/.engine-ref` re-pins past `aaee8ec` (so the wire actually sends it) — then read `unit.id.owner` directly at the one call site and delete the helper and the now-redundant old-shape test. **UPDATE — the ui-console#4 half of that dependency was measured, by accident, not just predicted.** The `ui-console` checkout was briefly left on the mirror branch ([`fix/unitid-owner-mirror`](https://github.com/sc-boardgame/ui-console/pull/4), still OPEN) while this repo built against it, and `npm run build` failed with **~20 `TS2741` errors**. The runtime is fine — `unitOwner()` itself typechecks against either shape. What breaks is the *fixtures*: several `UnitId` object literals construct `{ area, index }` (or similar) with no `owner`, which stop satisfying the mirror's now-required `owner` field the moment `ui-console#4` merges — independent of whether `server/.engine-ref` has re-pinned. Confirmed sites: `src/live/projection/__fixtures__/sampleWireView.ts` plus several `*.test.ts` files' inline `UnitId` literals. **So the merge of ui-console#4 alone, before any server re-pin, is expected to turn this repo's build red** — not the runtime, not `unitOwner()`, just these fixture literals. **The fix, to be done in the same change that consumes the merged mirror**: add `owner` to every one of those fixture `UnitId` literals (any placeholder player id is fine pre-re-pin, since nothing reads it live yet) — a mechanical, low-risk edit, not a design question | `src/live/projection/projectView.ts` (`unitOwner`, the unit-group loop), `src/live/projection/projectView.test.ts` ("unit ownership reads both UnitId shapes" block), `src/live/projection/__fixtures__/sampleWireView.ts` |
| U2 projection gaps — CORRECTED, a real consumer now exists (Iteration 6, Streams U2 + J4, doc 13 §4 / doc 12 §5.2) | This row previously read "no UI consumer yet". **That is now false for the maximum half of the pair and for two of the three annotated kinds** — Stream J4 (M21) added the missing IN-PLAY half (`LocalPlayerState.unitCounts`/`raceBuildCounts`, projected in `projectView.ts`, counted off `state.units`/`state.transports`/`state.bases` — `unitCounts` through the SAME transitional `unitOwner` helper the row below documents, so it inherits that row's re-pin fix for free) plus a shared, pure pairing layer (`src/hud/build/inPlayCount.ts`: `unitInPlayTotal`/`moduleInPlayTotal`/`moduleRaceInPlayTotal`/`raceBuildInPlayTotal`) and a shared render pair (`src/hud/build/InventoryReadout.tsx`: `<CostReadout>`/`<InPlayCount>`) — see [`13-build-modal.md`](./13-build-modal.md) §13.22 for the full account. **Wired into real pages**: `BuildingsModulesPage`'s module tiles (`moduleComponentCounts`/`moduleCounts`) and `BasePage`'s base tile (`raceBuildComponentCounts`/`raceBuildCounts`) now show a real `<inPlay>/<total>`. **Still no consumer** for `technologyUnlockedUnits` (feeds `buildAvailability.ts`'s unlock rule, not this milestone's scope), and the race-headline `moduleSpaceLimit`/`moduleRaceInPlayTotal` sum (derived and tested, but no page renders it yet). **UPDATE (Iteration 6, Stream J5, M22, doc 12 §4/§5.2): the `unitComponentCounts` gap is closed too.** This row previously said Inventory page 1's unit tiles (`unitComponentCounts`) had no consumer, left the same seam M21 recorded rather than building its own. `UnitRosterGroup` (Page 1, Units) now wraps every unit tile in the same `<InPlayCount>`/`<CostReadout>` pair the other pages use, keyed by `unitInPlayTotal(catalog, localPlayer, unit.unitDefId)` — closed not by M20 itself but by M22's later pass over the page (the component's own header comment: *"The M21 seam, closed"*). The other two gaps this row names — the race-headline sum and `technologyUnlockedUnits` — remain exactly as described. `ModuleSlots.tsx` still reads only the pre-existing boolean `moduleSlots`, unchanged on purpose (doc 06's Iteration 6 section explains why the real counts are a new sibling field, not a replacement). Mock mode: `unitCounts`/`raceBuildCounts` are deliberately left absent (not `0`/`{}`) rather than populated — J4's own honesty rule (doc 12 §5.2) treats a wholly-unprojected in-play map as "no data", so the Inventory renders nothing there rather than a count contradicted by the mock map's own real unit tokens; see `inPlayCount.ts`'s header for the full absence-vs-real-zero distinction | `src/live/projection/projectCatalog.ts`, `src/live/projection/projectView.ts`, `src/engine/types.ts`, `src/hud/bottom/ModuleSlots.tsx`, `src/hud/build/inPlayCount.ts`, `src/hud/build/InventoryReadout.tsx`, `src/hud/build/BuildingModal.tsx` |
| A locked Inventory tile's draggability is a client-side unlock check, not a `legal` presence-check (Iteration 6, Stream J3/J5, doc 12 §3.2/§3.3, recorded post-acceptance-audit) | Every other build/inventory affordance in this iteration is a presence-check over `liveStore.legal` — no client-side rule. **One exception, deliberate and documented in the plan itself:** `src/hud/build/buildAvailability.ts`'s `rosteredTrackUnit` computes `` `const unlocked = unit.level <= builtLevel \|\| techUnlocked.has(unit.unitDefId)` ``, and `inventoryUnitDraggability` returns `{ draggable: args.unlocked }` — so whether a locked unit tile can be dragged at all is decided by this comparison, not by asking `legal`. It restates the engine's `ConstructionQuery.unitTypeUnlocked` (the building-level branch, then the fall-through to `technologyUnlockFor` over `playAreaTechnologies`, read via the supporting `src/live/projection/projectView.ts` line `outcome.kind === 'PermanentPlayAreaEffect' && outcome.unlock` → `technologyUnlockedUnits`). **Why it's here and not treated as a defect:** doc 12 §3.2 specifies the comparison verbatim and §3.3 mandates the non-draggable locked state with a "requires Barracks 2"-style hint; the building-level half of the comparison predates this iteration (`availableBuildTracks`'s `unit.level <= builtLevel`, unchanged on `main`) and Iteration 6 only widened the *shape* of the answer (full roster + flag, not a filtered list) — it did not introduce the rule. Both inputs are server-printed facts (`Catalog.buildTracks[].units[].level`, `Player.buildingLevels`, `LocalPlayerState.technologyUnlockedUnits`), so the check cannot drift from the server the way a hard-coded number could, and the **submit** boundary is untouched: `placementDrag.ts`'s `matchPurchaseBuildingOrModule` still resolves straight against `liveStore.legal`, so this can grey a tile but can never cause an illegal command to be sent or a legal one to be refused. Implementing only the building-level half would have looked plausible while permanently greying Zerg Guardian and Protoss Archon (both unlocked purely by technology, never by building level) in every game of those factions — the doc's own call-out, and the reason both paths were built. **The reconciliation:** doc `agents/tasks/iteration6/05-milestones-testing-acceptance.md` §5's checklist line ("no boolean expression anywhere restates a rule from `rulesEngine/`") was narrowed, not the code changed, to "no boolean expression decides whether a command may be sent" plus this named exception — see that file's own correction note. Near-miss, for contrast: `buildingsModulesRoster.ts`'s `maxed = next === undefined` is an existence check (no catalog entry for the next level), not a cap comparison, so it stays on the readout side of the line | `src/hud/build/buildAvailability.ts` (`rosteredTrackUnit`, `inventoryUnitDraggability`), `src/live/projection/projectView.ts` (`technologyUnlockedUnits`), `src/hud/build/buildingsModulesRoster.ts` (`buildBuildingRoster`) |
| Inventory Technology page (page 3) — degraded, honestly, until the server re-pins (Iteration 6, Stream J6, doc 12 §7 / doc 13 §2) | **Built fully against the un-redacted `Player.technologyDeck` shape, and it shows.** The `rulesEngine` PR that un-redacts the field (*"`Player.technologyDeck` should NEVER be redacted"*) is **MERGED** — `sc-boardgame/rulesEngine#13`, commit `270457c`. But `server/.engine-ref` still pins `3298dac`, a verified ANCESTOR of `270457c` (`git merge-base --is-ancestor 270457c 3298dac` fails) — so **today's live wire still redacts `Player.technologyDeck` to `[]` for every viewer, including its own owner**, exactly as before the PR. **CORRECTED (`fix/i6-fix-tech-roster`, `13-build-modal.md` §13.27): the In Deck/Available split itself was backwards, and the fix also reshapes what degrades.** Reading `rulesEngine` (`SetupDecider.splitFactionDecks`, `ResearchApplier.applyTechnologyPurchased`, `LegalCommandGenerator`) settles what `Player.technologyDeck` actually is: this player's own complete, personal, not-yet-purchased technology pile — the exact set `legal`'s `PurchaseTechnology` draws from — not a shared market to diff a faction-wide roster against. So "In Deck" is `Player.playAreaTechnologies` only (already bought) and "Available" is `Player.technologyDeck` only (still in the pile, purchasable) — `Catalog.factionTechnologyCardIds` is no longer read by this page at all. **What's visible today**: "In Deck" (`playAreaTechnologies`, never redacted, for anyone) renders accurately on every connection — it no longer has a degraded state at all, each entry priced exactly (`Catalog.cards[cardId].cost`, keyed by `CardId` — doc 13 §2's whole argument for why a `techName`-keyed price would be wrong). **What's NOT visible today**: "Available" (`technologyDeck` itself) — showing it as an empty grid against a redacted-empty deck would falsely claim "nothing left to buy", so the page suppresses it and shows a plain notice instead of guessing. This is the SAME field degrading as before the correction, just now correctly labelled "Available" instead of incorrectly gating "In Deck". The `ui-console` wire-mirror needed no PR of its own; `Player.technologyDeck: CardId[]` was already a typed field there, only its runtime values were redacted. **Delete the degraded-mode branch (`hud/build/technologyInventory.ts`'s `degraded` flag and the "Available" notice it drives) once `server/.engine-ref` re-pins to a commit descending from `270457c`** — no other `ui-browser` change is needed; `LocalPlayerState.technologyDeck` is already projected unconditionally, so real `CardId`s start flowing through with zero code change the moment the pin moves. **UPDATED again, post-Iteration-6 (`13-build-modal.md` §13.28.6): the In Deck/Available split is GONE.** At the maintainer's request (*"Remove the separation of 'In Deck' and 'Available' — we only want to display all technology cards that are currently in the technology deck."*) the page is now ONE grid sourced from `Player.technologyDeck` alone; `playAreaTechnologies` is not read by it at all (already-bought technologies have their own surface, the play-area strip). The per-entry `owned` flag and `technologyRosterDraggability` are deleted with the split — every tile is an unlocked drag source, because being in the deck and being purchasable are the same fact. Everything this row says about the DEGRADED state still holds verbatim, now guarding the whole page rather than one of two areas: `technologyDeck` is still `[]` on today's wire, the page still shows a plain notice rather than a falsely-empty grid, and the branch to delete once `server/.engine-ref` re-pins past `270457c` is still `hud/build/technologyInventory.ts`'s `degraded` flag. **RESOLVED (Iteration 6, the J-navigator, `13-build-modal.md` §13.25):** the page used to be reached through a small interim manual toggle (`BuildingModal.tsx`'s `browseTechnologyInventory`); it now folds into doc 12 §6's real free-browsing 3-page navigator (`hud/build/inventoryNav.ts`) as that navigator's third page-arrow position, exactly as this row previously asked for — the toggle and its `.build-modal__inventory-nav-button` are gone, not left alongside it | `src/hud/build/technologyInventory.ts`, `src/hud/build/BuildingModal.tsx` (`TechnologyInventoryPage`), `src/hud/build/inventoryNav.ts`, `src/live/projection/projectView.ts` (`technologyDeck`), `src/live/projection/projectCatalog.ts` (`CardDef.cost`; `factionTechnologyCardIds` is still projected but no longer consumed by this page as of the correction) |
| `WithdrawCloakedUnit` has no map gesture (Iteration 6, Stream C, doc 04 §4.1) | Deliberately deferred, not merely unbuilt: the command carries `skirmishIndex`, not a `UnitId` — the actual unit comes from the engine's own pending cursor, `BattleFrame.pending.awaitingCloakWithdrawal[side]` (`BattleDecider.java:2513`). The map has no rendering of "the unit in skirmish 2" at all — skirmish pairing structure exists only inside the console's battle screen, which stays console-only by the standing Phase-3 scope guard (README §4: "the combat/battle screen stays console-only"). A map gesture here would first require rendering skirmish pairings on the board, which is a battle-UI feature, not a movement one, and should be scoped as its own stream rather than forcing a one-off path into this one | `src/live/commandsArea.ts` (`WithdrawCloakedUnit: 'BattleFrame — combat UI planned separately'`) |
| *Storage Facilities* cannot be committed from the board (Setup picker, `SET-BW-075`) | Its game-start resource-token grant is mandatory (`LeadershipDecider.validResolution`, rulesEngine), so a bare `ChooseLeadershipCard` is refused and `LegalCommandGenerator` never offers one — there is no legal candidate for the board to submit verbatim, and the board never assembles a command client-side (hookup guide §3.1). The picker shows the card dimmed with a **Console only** badge and says so; the console's composer, which builds a `GrantsResourceTokensChoice` resolution, is the route. The fix is a small token-split form on the board that submits a `ChooseLeadershipCard` carrying that resolution — a form, not a rule | `src/hud/setup/leadershipChoiceModel.ts` (`consoleOnly`), `src/live/projection/projectCatalog.ts` (`extraChoice`) |
| *Emperor Arcturus I*'s optional powers are declined when committed from the board (Setup picker) | Both printed powers (choosing your two starting planets; handing the first-player token on) are independently optional, so the bare legal `ChooseLeadershipCard` the picker submits is a legal commit that declines them. The card's caption says so and points at the console, whose composer can attach a `SelectsStartingPlanetsAndReassignsFirstPlayer` resolution. Same fix shape as the row above | `src/hud/setup/leadershipChoiceModel.ts` (`HINT_OPTIONAL_POWERS_DECLINED`) |
| Stage II/III Leadership-card choices stay console-only | The Setup picker owns only `SET-BW-075`'s Stage I roster. The Regrouping-Phase `REGR-BW-107` choice (Stage II at the stage change, Stage III likewise) reuses the same wire `PendingLeadershipChoice` on `Frame.RegroupingFrame`, so the same modules (`setupLeadership.ts`'s reader, `leadershipChoiceModel.ts`, `LeadershipSelect.tsx`) would carry it — a surface to mount at Regrouping Step 5, not new logic | `src/live/commandsArea.ts` (`ChooseLeadershipCard: 'Setup/Regrouping UI of its own'`), `src/live/setupLeadership.ts` |
| `UseRetreatEventCard` has no map gesture (Iteration 6, Stream C, doc 04 §4.2) | Deliberately deferred: its destination is an area (nameable by the map), but the thing the player *acts on* is an Event card in their play area, not a board token — the gesture is fundamentally "play a card", not "move a unit". Card→map drag is itself an open known limitation (the "Card → map drag" row above: `DragKind = 'card'` exists in the type but no card ever initiates a drag) — this command should land WITH that feature once built, not force a bespoke one-off path for a single card type. It also moves *all* the player's units in the contested area without ever naming them, so even a future card-drag gesture would need to communicate "all of them", which the retreat gesture (doc 03, §12.4.8) doesn't have to | `src/live/commandsArea.ts` (`UseRetreatEventCard: 'BattleFrame — combat UI planned separately'`), `src/state/uiStore.ts` `DragKind` |
| `PlaceStartingForces` has no map gesture (Iteration 6, Stream C, doc 04 §4.3) | Deliberately deferred as a DIFFERENT interaction model, not a difficulty: `unitAreaIndexes` is a positional list, index-aligned to `Catalog.startingUnits[faction]`'s fixed roster order (`Event.StartingForcesPlaced`) — there are no unit ids to drag, because the units do not exist on the board yet. One command assigns the WHOLE force in one shot, and its `editable: ['areaList']` aspect exists precisely because it's a bulk assignment. A drag-per-unit gesture would have to accumulate uncommitted client-side state across many drags and submit once — the `buildStagingStore` pattern, not the "one drag submits one command" pattern this iteration is built around. Setup already has a working console path (`StartingForcesEditor.tsx`) | `src/console/StartingForcesEditor.tsx`, `src/console/menuNav.ts`, `src/live/commandsArea.ts` (`PlaceStartingForces: "editable aspect ('areaList') — Setup's own UI besides"`) |
| The common play area (The End Draws Near) is display-only — **deliberately unmodeled, per the maintainer's own ruling** (Iteration 12, M6, R-B, doc `.../iteration12/03-new-surfaces.md` §2) | The maintainer's ruling, verbatim: *"CommonPlayArea (The End Draws Near) — this is not yet implemented — for now just display the 'common play area' cards in the top left corner of the map (only when there is actually something in the common playarea)."* `CommonPlayArea.tsx` does exactly that and nothing else: it reads the new `LocalPlayerState.eventCardsInCommonPlay` projection field (split out of `eventCardsInPlay`'s old allowlist in the same commit — that field used to silently merge the ownerless `InCommonPlayArea` cards into the viewer's own in-play strip, with nothing to tell them apart) and renders them, read-only, top-left below the TopBar. It is NOT clickable this iteration even though The End Draws Near can target a common-area card — that interaction belongs to R-A's opponents'-play-area picker (a later milestone), which shows *targets*; two clickable surfaces for one choice would be the display-side form of the "two surfaces, one `legal` fact" defect this repo has now shipped more than once. No common-play-area BEHAVIOUR (what The End Draws Near actually does, whether/how a card leaves the common area) is modelled anywhere in this client | `src/hud/event/CommonPlayArea.tsx`, `src/engine/types.ts` (`LocalPlayerState.eventCardsInCommonPlay`), `src/live/projection/projectView.ts` |
| ~~The depletion marker's face orientation is **UNVERIFIED**~~ — **RESOLVED, and the assumption was backwards** | This row stood as an open unknown from Iteration 12's M0: the two-sided `depletemarkers.jpg` has red on one printed face and yellow on the other, and which mesh face maps to which colour *is not readable from vertex counts or UV ranges*. What shipped was an assumption, deliberately pinned as a named constant per state so a wrong-face report would be a one-line fix rather than a UV or asset edit. **The maintainer has now reported it from the running app** — *"currently it is on the red side when only partly depleted and on the yellow side when fully depleted — it should be the other way around"* — so the model's un-rotated resting face is the RED cross, and `ROTATION_X_BY_STATE` now reads `FULLY_DEPLETED: 0` / `PARTIALLY_DEPLETED: Math.PI`. **The fix cost exactly what this row said it would: two constants exchanged, nothing else touched.** That is the entry's real lesson and the reason to keep it rather than delete it — the shape (guess something unknowable, isolate the guess behind one named constant, say out loud that it is a guess) turned a wrong assumption into a two-line correction instead of a hunt through geometry and textures. The three pre-existing tests were all face-AGNOSTIC (differ / stable / half a turn apart) and stayed green through a fully-inverted marker; a row pinning the verified faces concretely now sits beside them. | `src/scene/map/tokens/depletionMarkerGeometry.ts` (`ROTATION_X_BY_STATE`) |
| `ROUTE_PICK_RADIUS` (Stellar Maelstrom's route-click target, Iteration 12, M3) is **UNVERIFIED for comfort at default zoom** — live smoke run reached P1 only | `src/scene/sceneConstants.ts` sets `ROUTE_PICK_RADIUS = ROUTE_MARKER_RADIUS * 2.5` — an invisible, larger-than-the-visible-ring click target so a route is comfortably clickable, sized by a stated constraint (two adjacent route snaps' pick discs can never overlap) rather than by trying it in a running game. A live smoke run did happen (P1 PASS), but both playthroughs ended in round-1 combat before reaching Regrouping — so P3's Stellar Maelstrom card play was never exercised. This is the one number in this milestone actually worth tuning from a live session before trusting it at every zoom level the camera allows | `src/scene/sceneConstants.ts` (`ROUTE_PICK_RADIUS`), `src/scene/map/RouteMarkers.tsx` |
| ~~`SwapZAxisRouteEndpointsChoice` (Navigation Error) has no map gesture~~ — **CLOSED, Iteration 12, M11.** The maintainer asked for it after the plan's own Q3 default had cut it | **Shipped, and smaller than the plan predicted.** Reading `rulesEngine` showed the pick is an **unordered** pair of route ends on two different routes, not the "two-step ordered pick with a major/minor-end distinction" the plan sized at 3.5: `LegalCommandGenerator.swapZAxisRouteEndpointsChoices` offers both `(r1, r2)` and `(r2, r1)`, `EventCardDecider.resolveSwapsZAxisRouteEndpoints` is symmetric in the two slots, and `RegroupingApplier.applyNavigationRouteEndpointsSwapped` applies two independent route writes. `major`/`minor` is a property of WHICH end was clicked, and both ends of a z-axis route already render their own snappoint — so no new UI vocabulary, no new store field, and no new Confirm row were needed. `'routeEnd'` is in `WIRED_TARGET_KINDS`; clicking one end narrows the highlight to the ends `legal` actually pairs it with, and M4's shipped `ConfirmComposeRow` submits. See [`12-live-map.md`](./12-live-map.md) §12.12.6 | `src/live/eventCardTargets.ts`, `src/live/eventCardTargeting.ts`, `src/live/eventCardPlay.ts`, `src/live/liveGestures.ts`, `src/scene/map/RouteMarkers.tsx` |
| `PlayEventCard`/`RelocateUnitsChoice` (Surprise Assault) still has no map gesture — **RESOLVED, Iteration 12, M7 — with one gap the plan itself flagged and did not close** (Iteration 6, Stream C, doc 04 §4.4; iteration 11 `.../03-resolution-kinds/08-relocateUnits.md`; iteration 12 `.../04-milestones.md` Wave 3) | Originally deferred because a map drag would need "a second entry point into [the console's `ResolutionEditor` step machine], mid-flow, carrying a partially-chosen resolution — a real feature ('start an event-card resolution from the board') that deserves its own scoping, not a rider on this one." Iteration 11 built exactly that second entry point (the event-card tray), which dissolved half the original objection; the other half — `RelocateUnitsChoice.units`' ORDER being load-bearing for the engine's silent overflow-destruction rule — is the reason this table's `Retreat` row (above) also stays honest rather than computing a count. **Iteration 12, M7 ships the drag anyway**, by not trying to express an order at all: `matchRelocateUnitsDrop` (`src/live/commandBridge.ts`) rewrites an offered candidate's `units` WHOLESALE to exactly the dragged group, the identical "membership, not identity" move `matchRetreatDrop` already made for `Retreat.units` — the player names units by dragging them, the server still adjudicates capacity and still destroys any excess in the order the composed list happens to carry (the dragged group's own order), and the UI makes no claim about priority either way, which is the same honesty this row's Retreat sibling already practices. **What is genuinely NOT built, and the plan itself only sketched rather than committed to**: the drag does not *accumulate* across multiple drops. `RelocatesUpToNUnitsToAnyPlanet` allows up to 2 units, but one drag names the WHOLE dragged group in one submit — there is no "drag one unit, then drag a second, then Confirm" composition, and a third unit dragged separately is not refused so much as simply never accumulated with the first two. The plan's own text called this "≤2 across multiple drops, third refused" without marking it required, and it was not built | `src/live/commandBridge.ts` (`matchRelocateUnitsDrop`), `src/live/liveGestures.ts` (`UNIT_DROP_MATCHERS`, fourth/last entry), `src/console/ResolutionEditor.tsx`, `src/live/commandsArea.ts` (`PlayEventCard`'s `EXCLUDED_COMMAND_TYPES` entry, iteration 11) |
| The starting transport cannot be dropped on a z-axis route's **minor** end (Iteration 7) — **deliberately deferred, not an oversight** | Symptom: during Setup, dragging the starting transport onto a z-axis connector never highlights and the drop always misses at a route's MINOR end; the same route's MAJOR end works fine. Root cause: `src/live/projection/galaxyLayout.ts:229-243` populates `routeIdByUiRoute`/`uiRouteByRouteId` for a z-axis route only via the MAJOR end's snap id (`zAxisSnapId(majorUi, SIDE_TO_DIR[route.majorEnd.side])`) — the minor end's snap id is never added to either map. Meanwhile `src/scene/map/routes.ts`'s `zAxisSnappoints` renders a ring and registers a `DropTarget` for BOTH ends, so the minor end looks droppable but its ui snap id resolves to nothing. `src/live/setupForces.ts`'s `routeAcceptsTransport` does `index.routeIdByUiRoute.get(uiRouteId)` and returns `false` when that lookup misses, so no legal `PlaceStartingForces` candidate is ever found for the minor end even though the server offers one. **This is the identical root cause as GitHub issue #36** (`7676370`, "fix(mobilize): a z-axis route's MINOR end rejected every unit drop"), which fixed the analogous problem on the unit-drag/retreat path by having `commandBridge.ts`'s `routeTouchesPlanet` consult `index.layout.zAxisRoutes` — the field that carries BOTH ends (`galaxyLayout.ts:250-253`) — instead of the major-only `routeIdByUiRoute`/`uiRouteByRouteId` maps. `layout.zAxisRoutes` is still consulted only inside `commandBridge.ts`; the Setup starting-transport path was never brought in line with that fix. **Deliberately deferred by the maintainer** as one instance of a broader z-axis route-identity issue to be addressed together, not patched piecemeal at this one call site — a future pass should not "helpfully" fix just `routeAcceptsTransport` without revisiting that decision, and should re-audit every `routeIdByUiRoute`/`uiRouteByRouteId` consumer (not just this one) for the same blind spot while it's at it | `src/live/setupForces.ts` (`routeAcceptsTransport`), `src/live/liveGestures.ts` (`liveAcceptsSetupTransportDrop`/`commitSetupTransportDrop`), `src/live/projection/galaxyLayout.ts` (`routeIdByUiRoute`/`uiRouteByRouteId` population, lines 229-243), `src/scene/map/routes.ts` (`zAxisSnappoints`) |

**Resolved in Iteration 2 — planet label bleed**: the Iteration 1 limitation here (world-space
drei `<Text>` planet-name labels bleeding past the disc edge / under the bottom bar at close zoom)
is now moot — the client no longer draws a name label at all; the name is baked into the planet's
face art (§4.2 item 4). The old screenshots that showed the bleed
([`04-menu-open.png`](../../agents/verification/04-menu-open.png),
[`05-hand-open.png`](../../agents/verification/05-hand-open.png)) are stale and predate Iteration 2.

**Resolved in Iteration 2.1**: the "Per-area unit occupancy" seam listed above in Iteration 2's
version of this table is gone — `UnitGroup.areaIndex` is now real data, seeded per fixture group
and updated by `gameStore.moveUnitGroup` on every area-targeted drop (§4.4/§4.6). The order-marker
row in §4.4's token table is no longer an owner-tinted placeholder color but the real, textured
`hexagon.obj` model. The z-axis marker rotation bug flagged below (arc pointing at the planet
instead of away from it) is fixed — `ORDER_HEX_LOCAL`/`Z_AXIS_STUB_FRAC`/`Z_AXIS_TEX_INSET` still
haven't had a live-render check, but the rotation formula itself is now correct, not just
uncalibrated. The hand's screen-centered MTG-Arena overlay and its reachability-invariant
hover-lift machinery are gone entirely, replaced by the compact inline hand described in §5.

**Resolved in Iteration 3**: several items this table used to flag are gone —

- The **stray `BaseMarker` square** (the small owner-tinted block poking out of every planet's
  bottom edge) is deleted entirely — component, render call, and its two constants
  (`BASE_MARKER_SIZE`/`BASE_MARKER_NEUTRAL`) are all gone from the tree (Stream A1).
- **Z-axis marker "black-key" approach is a UV crop, not a real chroma-key** (flagged below under
  "New Iteration 2 items") is superseded: Stream B replaced the symmetric `repeat`/`offset` trim
  with **authored UVs** (`zAxisHalfDiscUVs`) that map the half-disc's vertices straight onto the
  texture's painted semicircle, so the marker fully fills its geometry with no black margin — this
  is still a UV-space technique (not a luminance/alpha shader), so the note about a differently
  bordered future asset needing recalibration still applies in spirit, just to a different constant
  (`Z_AXIS_TEX_INSET`, now an inset on the authored-UV semicircle radius rather than a repeat/offset
  trim).
- **Z-axis marker placement was a hand-tuned tip fraction** (`Z_AXIS_STUB_FRAC = 0.82`, flagged
  below as needing a live-render check) is gone — `Z_AXIS_STUB_FRAC` was deleted outright. The
  marker's flat edge is now derived geometrically to land exactly at the stub seam (`STUB_REACH`),
  not tuned by inspection (Stream B2).
- **Multiple unit groups sharing an area used a 1-D `rowOffsets` row** that could overflow the wedge
  is gone — `UnitGroupTokens` now uses the pure `clusterOffsets` die-pip layout, centered on the
  area centroid regardless of count (Stream A4.2); `rowOffsets`/`layout.test.ts`'s coverage of it
  were deleted along with it.
- **Resource cards were read-only** (no worker placement, no detail view) is gone — the compact
  `ResourceSummaryPanel` opens a reusable `Modal` hosting `ResourceModal`, where worker tokens can
  be dragged from the pool onto per-card snappoints (`gameStore.placeWorkerOnResource`), optimistic
  and TODO-marked like every other prototype mutation (Stream C).

**Resolved in Iteration 3.1**: a short fix pass addressing six numbered defects that Iteration 3's
own live-render sign-off (flagged as pending, just below) turned up — maintainer feedback plus two
fresh screenshots (`iteration3/current-2.png`, `iteration3/cards.png`) showed several Iteration
3 fixes hadn't actually landed as intended once viewed live:

- **Item 1 — resource panel floated over the map**: `<ResourceSummaryPanel>` no longer renders as a
  fixed top-of-play-area overlay sitting over the top-left of the map; it's mounted INLINE inside
  `<BottomBar>`, next to `<EventCardsInPlay>`, in the normal bottom play-area row (§3).
  **Item 1 also removed the duplicate `[PLACEHOLDER]` "MODULES" stub** the panel used to render
  beside its four fields (the real `<ModuleSlots>` already exists elsewhere in the bar) — gone
  entirely, not just relabeled.
- **Item 2 / 6A — worker icon too small**: the worker-symbol icon is doubled in size everywhere it
  renders (compact panel and modal), via new `--worker-icon-size`/`--worker-icon-size-detail` CSS
  custom properties rather than scattered inline literals (§7).
- **Item 3 — worker-pool number heights matched when the art doesn't**: the compact panel's
  "Unavailable Workers" number is now nudged lower than "Worker Pool," via
  `unavailableWorkerYOffsetPx`, matching the `workerpool.png` art's two differently-inset halves
  (§3).
- **Item 4 — z-axis marker too small and detached**: `Z_AXIS_MARKER_RADIUS` is retuned to a new
  `STUB_BRIDGE_HALF_WIDTH = 1.0` derived from the World OBJ stub geometry, so the half-disc's
  diameter equals the stub bridge's own width and caps it flush, screenshot-matched against
  `main-screen-figma.png` (§4) — this is the fix the "Calibration constants tuned by inspection...
  not by comparing a fresh render" caveat below was specifically warning would be needed.
- **Item 5 — enlarged cards didn't actually move up**: Iteration 3's `ENLARGED_LIFT_FRACTION`
  (relative to the enlarged card's own height) was visibly ineffective for a preview near the
  bottom of the screen; replaced by a viewport-height-scaled top anchor
  (`ENLARGED_TOP_ANCHOR_FRACTION = 1`) that reliably pins every enlarged card to the top margin, so
  the bottom-bar cards underneath stay visible/clickable (§5).
- **Item 6 — resource modal detail**: per-planet cards no longer show a duplicate blue/green value
  overlay in the modal (6B); default-resource crystal/gas column headers now render above each
  column, wiring the already-piped-but-previously-unused `catalog.resourceHeaders` assets (6B);
  each card's DnD snappoint and worker badge moved to a top-left anchor so stacked/covered cards
  stay reachable, not just the topmost card in a stack (6C); and the modal's worker icons got the
  same 2× fix as item 2 (6A) (§3).

**Resolved in a post-hookup-Phase-3 live-testing bug-fix pass** (two bugs reported from real play
against the server, not the mock fixtures):

- **Z-axis markers removed entirely, pending a real design.** Live Setup planet placement showed a
  yellow half-disc marker on EVERY printed connector with no route yet — the live projection's
  `zAxisStubs` derivation is (correctly) "printed connectors carrying no NormalRoute yet," which
  during Setup is every still-open connector, not just the ones meant to carry a real z-axis route.
  Rather than patch the derivation (there is no wire signal yet distinguishing "a permanently
  dangling stub" from "not connected yet"), the entire `<ZAxisMarker>` render path is deleted:
  the component (`src/scene/map/tokens/ZAxisMarker.tsx`), its Planet.tsx mount, the now-dead
  `src/scene/map/zAxis.ts` helpers (`zAxisMarkerTransform`/`zAxisHalfDiscUVs`/`zAxisSnappoints`/
  `zAxisSnapId`) and its test, the four `sceneConstants.ts` constants they used
  (`Z_AXIS_MARKER_RADIUS`/`Z_AXIS_MARKER_SEGMENTS`/`Z_AXIS_TEX_INSET`/`STUB_BRIDGE_HALF_WIDTH`), the
  `z-axis/yellow.jpg` asset + its `prep-assets.mjs` copy step, and its `assetDimensions.test.ts`
  check. `PlanetState.zAxisStubs?`/`GalaxyLayout.PlanetPlacement.zAxisStubs` stay in the
  types/derivation (deprecated — mock fixtures still seed the field) but `projectView.ts` now
  always projects `zAxisStubs: []`, and nothing renders from it in either mode. A transport whose
  route happens to resolve to a z-axis snap id degrades honestly (no marker), not a crash — see
  [`12-live-map.md`](./12-live-map.md)'s live-mode-policies section. Every prior iteration's z-axis
  tuning notes above (rotation formula, authored UVs, `STUB_BRIDGE_HALF_WIDTH` retuning, etc.) are
  left as historical record of work now superseded by this removal, not rewritten.
  - **UPDATE — z-axis markers restored, properly this time.** The removal above was the right call
    for the *`zAxisStubs`*-driven marker (every open connector). The marker is now back, driven by
    **real wire z-axis routes** instead: `deriveGalaxyLayout` exposes `zAxisRoutes` (both endpoints),
    `projectView` assigns one palette color per route (**one pair, one color**) onto a new
    `PlanetState.zAxisRouteMarkers` field, and `ZAxisMarkers.tsx` renders a `square.obj` tile at the
    connector, textured with the pair's `z-axis/<color>.jpg` and luminance-alpha-keyed so only the
    **half-disc silhouette** shows (not a filled square). The arrow points **onto the planet**
    (inward), so it reads as connected. So a marker now appears only on connectors that carry a real
    z-axis route — exactly the "real design" this limitation was waiting on. See
    [`12-live-map.md`](./12-live-map.md)'s galaxy-layout / z-axis-rendering section.
- **Order markers are now per-LEADER real art, not always Arcturus Mengsk's.** Every order marker
  used to render Arcturus Mengsk's `build`/`mobilize`/`research`/`specialorder` JPGs regardless of
  the order's actual owner (only his leader folder had ever been copied). `scripts/prep-assets.mjs`
  now copies all six base-game leaders' `build`/`mobilize`/`research` order-marker JPGs into
  `public/assets/markers/orders/<leaderSlug>/` (verified with `cmp` that leaders of the SAME race
  do NOT share art — e.g. Mengsk's and Raynor's `build.jpg` differ — so this is keyed by leader,
  not race); `OrderSlots.tsx` picks the texture set per slot by that slot's own owner
  (`src/scene/map/tokens/orderMarkerAssets.ts`'s `orderMarkerLeaderSlug`, resolved off
  `PlayerSummary.heroArt`). Gold/upgraded-order variants (`buildgold.jpg` etc.) exist per leader on
  disk too but are not copied — the ui `OrderSlot` type has no field for that state yet,
  deliberately out of scope for this pass.
  **Regression #1, reported from real play and fixed in the very next pass**: this same change
  re-keyed face-down orders (`kind: 'unknown'` — ALL orders in live mode) to a new per-leader
  `defend.jpg`, reasoned at the time to be "the one generic file every leader has". That broke
  every order marker's texture mapping, in BOTH modes (mock leaders carry real `heroArt` too, so
  mock silently picked up the same broken per-leader `defend` set). Actually viewing the files
  showed why: `hexagon.obj`'s authored UVs expect a SQUARE 2048x2048 canvas holding two
  hexagon-shaped caps stacked vertically (confirmed true of every leader's `build`/`mobilize`/
  `research`) — but `defend.jpg` is a completely different token's art, 672x280, two ROUND faces
  side by side (the same layout as the unrelated `marker/special/{conquest,hero,transport}.jpg`
  set), which slices into nonsense on this model's UVs.
  **Regression #2, reported from real play and fixed in the pass right after that**: the first
  fix for Regression #1 fell back to the single shared `arcturusmengsk/specialorder.jpg` for
  EVERY leader's face-down orders. That un-broke the texture slicing but broke ownership again —
  since ALL orders are face-down in live mode, every marker on the map rendered Mengsk's red art,
  the exact bug this whole feature exists to fix. The actual fix: viewing every leader's own
  `build.jpg` shows it ALREADY packs a SECOND icon on `hexagon.obj`'s other cap — a generic,
  leader-colored emblem, confirmed pixel-identical (via `magick compare`, RMSE ~0-400/65535 = pure
  JPEG re-encode noise) across that leader's own `build`/`mobilize`/`research`, but visually
  distinct in color + art ACROSS leaders (Mengsk red/yellow swirl, Jim Raynor blue skull-and-wings,
  Aldaris orange circular glyph, The Overmind green creature face, Queen of Blades magenta face,
  Tassadar — same file byte-for-byte across kinds, `cmp` confirmed). So face-down orders now load
  that SAME leader's own `build.jpg` (`orderMarkerArt(leader, 'unknown')` in
  `orderMarkerAssets.ts` — no new asset, no separate copy step) and `OrderSlots.tsx` rotates that
  marker's mesh 180° about Z so the OTHER (generic) cap faces the camera instead of the type-icon
  cap — valid because `hexagon.obj`'s 12 vertices are exactly mirror-symmetric under `x -> -x`
  (its long axis), so the rotation maps the vertex set onto itself (footprint unchanged, no
  stretching/culling surprises); the one accepted cosmetic trade-off is that the generic emblem
  itself renders left/right-mirrored on face-down markers (a first attempt rotated about X
  instead — that flips Y and Z, and this scene's camera treats world Z as screen-vertical, not
  depth, rendering the back upside-down, caught from real play and corrected to the Z-axis
  rotation before shipping). Neither `defend.jpg` nor the shared `specialorder.jpg` is copied or
  referenced anywhere anymore.
  **Regression #3, reported from real play and fixed in the pass right after that**: Regression
  #2's fix rotated face-down orders and left revealed orders unrotated, on the UNVERIFIED
  assumption that hexagon.obj's default pose shows the type-icon cap. That was backwards, and
  produced exactly the opposite of the intended fix — every REVEALED order showed the generic
  back, and every FACE-DOWN order showed the (hardcoded, since `ORDER_MARKER_BACK_SOURCE_KIND`
  is `'build'`) build icon, regardless of true type — matching the reports "tokens are now always
  revealed when placed" / "always shows the build icon". This was caught the same way the wrong
  UV-hypothesis for Regression #1 was: not by re-deriving UV math a third time, but by actually
  looking — a real headless-Chromium screenshot of the running mock app (a temporary Playwright
  driver against system Chromium, `npm run dev` + `chromium.launch`) showed Tarsonis's revealed
  `research` order (unrotated) rendering Aldaris's generic back glyph, and Vyctor V's face-down
  `unknown` order (rotated) rendering Aldaris's build icon. Direct parsing of `hexagon.obj`
  explains why: the model's default-facing +Y cap has UV `v` in the LOW half, and three.js's
  default `Texture.flipY = true` (no override anywhere in this codebase) makes low `v` sample the
  source JPG's BOTTOM raster rows — where the generic-back art lives, not the icon (confirmed
  separately by cropping the raw JPGs). So the mapping was exactly inverted: revealed kinds need
  the ROTATED pose to show the icon; `'unknown'` needs the UNROTATED pose to show the back.
  `src/scene/map/tokens/orderMarkerAssets.ts`'s new `orderMarkerRotationZ(kind)` now encodes this
  screenshot-verified mapping directly (replacing the previous `FACE_UP_ROTATION`/
  `FACE_DOWN_ROTATION`-by-kind pair, whose names baked in the wrong direction). Re-screenshotted
  after the fix: Vyctor V's face-down order now shows Aldaris's generic back, Tarsonis's revealed
  `research` now shows its icon, and Bhekar Ro's revealed `build` shows Queen of Blades's build
  icon in her own color — all as intended. The X-vs-Z rotation-axis choice from Regression #2 is
  unaffected; only which kind gets rotated changed.
  Separately verified and found CORRECT (no bug, no fix needed): the order-stack bottom→top
  ordering end to end — `src/live/projection/projectView.ts` preserves the wire array's order
  into `PlanetState.orderSlots` with no reverse/sort, `src/scene/map/tokens/layout.ts`'s
  `orderStackY(index, ...)` is monotonically increasing in `index` (last array element = highest
  Y = visually on top), and `OrderSlots.tsx`'s `topIndex = slots.length - 1` /
  `src/live/commandBridge.ts`'s reveal-order matching both target that same last element
  consistently. A user report of a newly placed order appearing "below" an existing one is fully
  explained by Regression #3 above (a face-down order rendering the wrong, icon-revealing cap
  could read as "the wrong marker is showing"), not by a stacking-order bug.

**Resolved in a second live-testing bug-fix pass** (three art-coverage bugs reported from real play
— planets rendered untextured, combat cards showed only placeholder faces, resource cards showed
only the blank crystal/gas card):

- **Bug A — placed planets now render textured for all 12 live-mode planets, not just 3.**
  `projectCatalog.ts` already emitted a `faceArt` path for every catalog planet — the gap was
  purely that `scripts/prep-assets.mjs`'s `PLANET_IDS` list only copied the 4 mock-fixture planets
  (a leftover from the pre-live-mode prototype). It now also copies all 12 real live-mode galaxy
  tiles (`src/live/projection/planetIdMap.ts`'s `PLANET_ID_MAPPING.uiIds`) — `public/assets/planets/`
  now has 13 files (12 live + the mock-only `erebusstation`). **Related asset fix**: the World OBJ
  model variants needed by EVERY direction set in `PLANET_MANIFEST` (not just the 4 mock-fixture
  ones) are now copied by `scripts/prep-assets.mjs` — `MODEL_FILES` expanded from 4 to 8 files
  (WorldLR, WorldLRD, WorldUD, WorldUL, WorldULD, WorldULR, WorldULRD, WorldUR), derived by mapping
  each manifest entry's direction set through `worldModelUrl()` (`src/scene/constants.ts`), and
  guarded by a regression test in `src/scene/constants.test.ts`.
- **Bug B — hand combat cards now show real per-leader art for Standard/Reinforcement cards.** A
  new hand-verified manifest, `src/live/projection/cardArtManifest.ts` (mirrors `planetManifest.ts`'s
  precedent: a hand-authored table + `cardArtManifest.test.ts`'s on-disk cross-check), records that
  a combat card's file ordinal (`1.jpg`..`18.jpg` per leader) IS its printed card number — verified
  by opening real card images and cross-checking the printed attack/health values against
  `rulesEngine`'s `CatalogFixtures.java` `*_COMBAT_CARD_VALUES` tables (see that file's header for
  the full pass). Same-race leaders (Mengsk/Raynor, Aldaris/Tassadar, Overmind/Queen of Blades)
  share the identical 18-card design, verified by opening a same-numbered pair from each race and
  comparing values/matching-units/flavor-text — only the border color differs, so `cmp` correctly
  reports the files as NOT byte-identical, but this is a palette swap, not a different design.
  Source folders carry 20 files per leader; files 19-20 depict content absent from the engine's
  18-card catalog entirely (an apparent bonus/variant scan) and are never referenced.
  `projectCatalog.ts` resolves a combat `CardDef`'s `art` by finding its owning `Faction` in
  `catalog.raw.factionCardPool`, mapping that to a leader slug, then looking up the card's
  `printedName` in the manifest — a Technology/Event card sharing the same faction pool never
  matches (its printed name doesn't fit the `"<Race> Combat <n>"` pattern), so it correctly stays
  placeholder-faced. `scripts/prep-assets.mjs` copies all 6 leaders × 18 ordinals (108 files) to
  `public/assets/cards/combat/<leaderSlug>/<n>.jpg` — a new namespace alongside (not replacing) the
  mock catalog's pre-existing flat `public/assets/cards/combat/{0-6}.jpg`.
- **Bug C — the resource-card detail modal now shows real per-planet art for all 12 live-mode
  planets' 26 real resource cards** (up from 6 legacy allowlisted keys, `RESOURCE_ART_KEYS`, now
  deleted). A new hand-verified manifest, `src/live/projection/resourceArtManifest.ts`, records
  each `(planetId, areaIndex)` pair's source file, verified by opening every real planet's resource
  card image(s) and cross-checking the printed resource TYPE ("MINERAL DEPOSIT" vs. "VESPENE GAS
  POCKET") and CAPACITY number against `CatalogFixtures.resourceCards()`. **Important finding**:
  the file-ordinal-to-areaIndex correspondence is NOT a derivable rule (it follows neither
  ascending nor descending area index, nor ascending/descending capacity value — an initial
  ascending-by-value hypothesis from Bhekar Ro/Pridewater was refuted by Chau Sara, whose file 1 is
  MINERAL/2 and file 2 is GAS/1, descending); every entry was resolved by direct (type, capacity)
  matching per planet, not a formula — likely an artifact of the physical component set's own print
  order. Two planets (Dylar IV, Torus) have a benign tie between two areas of identical type+capacity,
  where the specific file assignment is arbitrary but visually/functionally inconsequential.
  Single-resource planets' files carry no numeric suffix (matches on-disk exactly). `projectView.ts`
  now honors the `depleted` flag for the first time — a depleted card resolves its manifest entry's
  `_depleted` variant, never the normal one (previously modeled but unused, per `types.ts`'s old
  comment). `scripts/prep-assets.mjs` copies all 26 cards × 2 variants (52 files) to a new,
  slugified `public/assets/resources/cards/<slug>.jpg`/`<slug>-depleted.jpg` namespace, alongside
  (not replacing) the mock catalog's pre-existing flat `public/assets/resources/<slug>.jpg` files.
  The synthetic `default-crystal`/`default-gas` header cards are untouched (still
  `catalog.resourceHeaders`, the same processed header PNGs).

Suite: 57 files / 789 tests (up from 55/697); build/lint clean.

**Resolved in hookup Phase 3**: the map/HUD went from a pure `MockEngineClient` prototype to a
live-mode consumer of the real game — see [`12-live-map.md`](./12-live-map.md) for the full detail.
Summarized here because it resolves several rows in the table above and in the Iteration-3/3.1
notes: real command dispatch and event reconciliation now exist **once a seat is active** (the
"Command dispatch"/"Event reconciliation" rows above); the "Unit tile → map drag" and part of the
"Cross-boundary DOM→Canvas drop" rows are implemented (the `BuildableUnits` → planet-area build
drop). Every one of these is additive — the pre-existing mock-mode rows in this table describe
`MockEngineClient` behavior exactly as they did before Phase 3, and stay true whenever there is no
active seat or the "map: live" toggle is off.

**Hookup Phase 3 open items** (carried in from the plan's own decided-deferrals list —
`docs/agents/tasks/hookup1-plan/hookup1-phase3/05-milestones-testing-acceptance.md` §5.5 — verified
against the landed code):

- ~~**Combat/battle UI stays console-only.** No skirmish pairing, support, or card-placement gesture
  exists on the map; the prompt's own scope qualifier ("where the UI already supports it") rules it
  out for this phase. The console's existing battle screen/menu covers it fully.~~ **Resolved in
  Iteration 8.** A full-screen combat viewport (`src/hud/combat/`, opened from a battle marker on the
  map) now hooks to a real `BattleFrame`: skirmish pairing, support assignment, card placement,
  resolving, three of the four step-7/8 pending decisions, and the step-9 retreat all submit real
  commands selected from the server's own `legal` list. See
  [`15-combat-viewport.md`](./15-combat-viewport.md). A small, named set of battle commands still
  routes through the console by deliberate design (a payment/card-set choice the console's editor
  owns, or `WithdrawCloakedUnit`'s destination-not-unit shape) — §15.9/§15.13 of that doc list them.
  **That set has shrunk twice since:** the cloak-withdrawal pair grew its own map-pick surface, and
  step 2's four card-bearing ability commands (`UseStartOfBattleAbility`, `UseConsume`,
  `UseEventCardStartOfBattleAbility`, `UseRetreatEventCard`) moved to a viewport card surface —
  §15.16. Before that surface existed the viewport offered **no** way to use a start-of-battle
  ability at all, and did not even name one: the stall banner is suppressed whenever a driveable
  command is also legal, and `PassStartOfBattleAbilities` always is at step 2.
- **The BW2 payment wire break went unnoticed for a whole engine milestone, because the alarms that
  should have caught it were all pointed somewhere else.** `PaymentWire` stayed
  `MapEntry<ResourceCardId, number>[]` after the engine replaced every command's bare
  `Map<ResourceCardId,Integer>` with `Payment(workers, tokens)` — a shape the server's codec refuses
  outright, so no build or purchase would have submitted. Fixed here and in `ui-console`. Note what
  did NOT stop it: `server/.engine-ref` pinned the engine 87 commits behind `main`, so the break was
  not live yet and CI stayed green; `ui-console`'s `wireManifest.test.ts` reads the sibling engine
  checkout by LOCATION and `skipIf`s when absent, which it always is in CI; and its own drift alarm
  therefore only ever ran on developer machines, against whatever they happened to have.
- **A cross-repo drift alarm here tells you about your checkout before it tells you about the
  contract.** `server`'s composite build uses whatever sits in a sibling `rulesEngine/` directory
  while `.engine-ref` is read only by its Gitea workflow, so with a stale pin the local build and CI
  verify against *different engines* and neither reports which. In this session that produced a
  confident wrong report in both directions — first "the clients are broken", then "no they were
  fine" — before the pin turned out to be the stale thing. Check the sibling's SHA against
  `server/.engine-ref` first, and unshallow the clone before trusting `git merge-base`: a shallow
  checkout will call a genuine ancestor "divergent".
- **No test in this suite can catch an unreachable scroll container.** jsdom implements no layout, so
  `scrollHeight` and every `getBoundingClientRect` are zeroes — a surface whose content overflows out
  of reach passes every unit test. This is not hypothetical: the step-2 card surface shipped its
  first cut with `justify-content: center` on a scroll container, which put the first row
  permanently above `scrollTop: 0` in 18 of 32 viewport/offer-count combinations, desktop included.
  It was found by driving real Chromium
  (`docs/agents/tasks/start-of-battle-abilities/verify-overflow.mjs`), and the in-suite guards that
  remain are CSS *text* assertions — they stop that specific mistake recurring, not the class. Any
  new scroll container in this repo needs the same by-hand check.
- **Observers — the one priced start-of-battle ability — is always paid with workers, never tokens.**
  Exactly one ability in the catalogue costs anything: Observers (Protoss play-area technology, *"You
  may pay 1 gas"*, the sole `Ability.GrantsBattleWideDetectorForCost` in `TechCardFixtures.java`).
  Under Brood War, a player holding a gas resource token is offered it twice —
  `LegalCommandGenerator.paymentOptions`' canonical worker payment and its token-assisted sibling
  (`RES-BW-105`) — and `labelCommand` renders both identically, so the card surface keeps the first
  rather than showing two tiles a player cannot tell apart. **Paying that gas with a token stays a
  console-panel action.** Scope: one card, Brood War only, only while a gas token is held.
- **Three step-2 commands cannot be reached from anywhere in this repo.** `UseGuardToken`,
  `UseHeroStartOfBattleAbility` (both Brood War) and `ChooseStartOfBattleForcedDestroyTarget` are
  absent from `ui-console`'s wire model entirely — no `Command` variant, no `COMMAND_SPECS` entry,
  no `commandsArea.ts` exclusion — so neither the console nor the viewport can compose, label or
  even classify one. They surface as an unrecognised type in `undrivenBattleCommands`' arm 4, which
  is the honest degrade, but a Brood War game that reaches one has no way to answer it. Closing this
  starts upstream, in `ui-console`'s command model.
- **Setup's `PlacePlanet`/`PlaceZAxisRoute`/`PlaceStartingForces` stay console-only.** The map
  *renders* the growing galaxy live as the console places tiles (`src/live/projection/
  galaxyLayout.ts`), but placing a planet, a z-axis route, or starting forces has no map gesture —
  only Setup's base-placement decision (`PlaceBase`/`DeclineBasePlacement`) reached a map affordance
  (an area click), per [`12-live-map.md`](./12-live-map.md) §12.1/§12.4.
- ~~**Hand-verified combat/event card-art manifest is outstanding.**~~ **Resolved for combat cards**
  in a second live-testing bug-fix pass (Bug B) — see below. **Also resolved for Event cards**
  (event-card-art-mapping task, `src/live/projection/eventCardArtManifest.ts` — this row was stale
  and had not been updated when that landed). ~~**The Technology-card art itself is now also
  verified** … but it is not yet wired into `projectCatalog.ts`'s `art` resolution~~ **Also now
  wired in** (Iteration 6, Stream H3, doc `.../iteration6/10-technology-purchase.md` §8.0/§9): a
  `technologyCardArtById(catalog)` sibling to `combatCardArtById`, merged into the same `art`
  lookup. Technology cards render their real card art wherever `<Card>` is used for one — the
  Technology page's tiles and the staging canvas's parked model both picked it up with no further
  changes, exactly as doc 10 §8.0 predicted. The `projectCatalog.test.ts` case that used to pin "a
  Technology card never resolves art via this path" was updated (not dropped) — see
  `ui-design/05-card-display-model.md`'s Technology-card art section for exactly what changed and
  what still doesn't (the original Bug B guarantee, re-pinned independently).
- ~~**Planet face art covers only 3 of the 12 live-mode planets.**~~ **Resolved** in the same pass
  (Bug A) — all 12 live-mode planets now have real face art — see below.
- **Multi-unit drag batching is deferred — narrowed in Iteration 6, Stream A1.** Before Iteration
  6, one unit-group drag was itself group-granular (it matched every member's legal move, so a
  3-unit stack opened a 3-row chooser) — batching a "move the whole stack" gesture on top of that
  would have meant building it on a broken primitive. **A1 fixed the primitive**: a drag now names
  the one dragged unit (`DragState.memberIndex` → `commandBridge.ts`'s `matchUnitDrop`,
  [`12-live-map.md`](./12-live-map.md) §12.4.1) and submits its `MoveUnit`/`TransportUnit` alone —
  moving a whole group is still N individual drags, but each one is now correct rather than
  ambiguous. The reason batching stays deferred has therefore **changed**: it is no longer "the
  gesture is group-granular," it is that a modifier/gesture repeating the submit until illegal
  needs a **sequenced submit loop** with legality re-fetched between iterations (each accepted
  `MoveUnit` changes `movedThisOrder` and the destination area's remaining capacity — firing N
  moves from one `legal` snapshot would send moves the server may since have stopped offering) plus
  a partial-failure story the current fire-and-forget toast path has no shape for. Revisit only
  after A1's single-unit drag has been used in a real game — `src/live/commandBridge.ts`.
- **Technology-card art verification result (Iteration 6, Stream H4) — the explicit list.**
  `technologyArtManifest.ts` verifies all **36 of 36** base-game Technology designs (11 protoss /
  12 terran / 13 zerg — `rulesEngine`'s `TechCardFixtures.techCards(Race)`'s exact per-race
  counts). **Unverified technologies: none** — every base-game design has a real, hand-opened,
  correctly-named source file. Two entries carry a documented imperfection worth listing
  explicitly rather than folding into a "some art is imperfect" sentence, since both still render
  real, correctly-titled art (not a placeholder) and both were a considered choice, not an
  oversight:

  | Technology | Race | Source file used | Imperfection |
  |---|---|---|---|
  | Summon Archon | protoss | `Summon Archon and Dark Archon.jpg` | Depicts BOTH the base-game Archon unlock this catalog implements and a Brood War Dark Archon unlock it does not. No base-game-only file exists in the source pack; the base-game ability text is a verbatim subset of the printed card |
  | Guardian Aspect | zerg | `Guardian and Devourer Aspect.jpg` | Same shape: depicts BOTH the base-game Guardian unlock and a Brood War Devourer unlock. No base-game-only file exists; the base-game ability text is a verbatim subset of the printed card |

  Both were opened and read in full to confirm the base-game text is genuinely present, not
  merely implied by the title. A future Brood War expansion (out of this engine's scope per
  `CLAUDE.md`) would need its own art pass regardless, so this is not expected to need revisiting
  for the base game.
- **The resource modal as a live `PaymentEditor` front-end is deferred.** No standalone
  worker-placement command exists server-side, so `<ResourceModal>` is read-only in live mode
  (`src/hud/bottom/resourceModalPolicy.ts`) rather than becoming a visual driver for an open
  `PaymentEditor`'s state — that needs the editor's state lifted out of its component scope; the
  confirm-handoff mailbox (§12.5) leaves room for it later.
- **Per-event animation / client-side event folding is explicitly deferred**, inherited wholesale
  from `ui-console`'s FR-3.3 decision: the map re-renders from re-fetched, re-projected views
  (`src/live/liveWiring.ts`), never by folding/animating individual events client-side.
- **`resourceSummary` is computed in the projection**, not the server — a documented deviation from
  "the UI never computes aggregates" (`src/live/projection/projectView.ts`), kept until the wire
  view grows a real server-side summary.
- **`DoMenu`'s legal-command cache and `liveStore.legal` are two separate caches**, not unified — a
  noted, cheap, deliberately-deferred cleanup (`src/live/liveStore.ts`'s header comment): `DoMenu`
  must keep working with the map in mock mode, so it keeps its own fetch.
- **Production identity/token issuance — RESOLVED, interim fix.** This row used to say "unchanged,
  still the same `TODO(phase-prod)` upstream dependency §11.3 already describes." That dependency
  is now closed: the manager's `/join` connection handoff (`src/join/`, see
  [`11-console-panel.md`](./11-console-panel.md) §11.14) hands the browser its seat token via a URL
  fragment, and the same interim work resolved the matching "same-origin proxy is permanent"
  framing at §11.3 — cross-origin is now the primary transport, since the server implements CORS
  and each game gets its own Route. Manual token entry remains only for a locally-run server with
  no manager in front of it.

**New Iteration 2 items** (still relevant post-2.1/3/3.1 except where noted):

- ~~**Z-axis marker "black-key" approach is a UV crop, not a real chroma-key**~~ — superseded by
  Iteration 3's authored-UV fix, see immediately above.
- **Live-browser visual sign-off still pending for Iteration 2 / 2.1 / 3 / 3.1**: this doc, the
  fixture/unit tests, and `npm run build`/`lint`/`test` are all green, but no fresh screenshots of
  the running app with the new areas/z-axis markers/order-marker art/hand/resource panel/hero art
  (or, as of Iteration 3, the retuned order-hexagon/unit-token/3-area-snappoint positions, the
  z-axis orientation+seam fix, or the resource summary panel/modal; or, as of Iteration 3.1, the
  relocated resource panel, doubled worker icons, resized z-axis marker, or top-anchored enlarged
  cards) exist yet in [`../agents/verification/`](../../agents/verification/) — the ones there
  predate Iteration 2, 2.1, 3, and 3.1, and no longer reflect the current layout (see the
  resolved-label-bleed note above). Iteration 3.1 itself was driven by two ad hoc defect
  screenshots (`iteration3/current-2.png`, `iteration3/cards.png`) and a figma comparison for
  the z-axis marker, not a full fresh capture of `../agents/verification/` — that directory itself
  is still stale. Calibration constants tuned by inspection (`AREA_SNAP_RADIUS_FRAC`,
  `ORDER_HEX_LOCAL`, `ORDER_MARKER_SCALE`, `UNIT_TOKEN_SIZE`, `CENTROIDS[3]`, `Z_AXIS_TEX_INSET`)
  should still be re-checked against a live render before treating them as final — Iteration 2.1
  and Iteration 3 both landed their z-axis/order-marker/unit-token fixes by inspection/math against
  defect screenshots, not by comparing a fresh render of the running app pixel-for-pixel; that
  final screenshot-calibration pass has not been re-run since (Iteration 3.1's B2 re-tuning of
  `Z_AXIS_MARKER_RADIUS` is a partial exception — it was screenshot-matched against the figma
  specifically).

**New Iteration 3 items** (Resolved in 3.1 where noted):

- **`markers/special/worker.png` source asset is oversized — still relevant post-3.1**: the copied
  worker-symbol art measures **6000×9000px / ~17MB** (`scripts/assetDimensions.test.ts`'s
  `worker/resource blanks` describe block asserts this dimension explicitly, so it's a known,
  intentional-for-now state, not an unnoticed regression) even though it is only ever drawn at icon
  size (the compact summary panel's worker cluster, the modal's draggable worker token) —
  **Iteration 3.1 (items 2/6A) doubled that on-screen icon size** (`--worker-icon-size: 52px`,
  `--worker-icon-size-detail: 60px`), which makes the icon read correctly but doesn't touch the
  source file at all, so the waste this note flags is unchanged (arguably more pronounced, now that
  more of the asset's resolution is actually being displayed). `prep-assets.mjs` still copies it
  byte-for-byte with no resize/re-encode step, unlike the rest of the asset pipeline's
  already-processed sources. A future pass should downscale/re-encode it at copy time (the same
  treatment other oversized sources have gotten historically) rather than shipping a 17MB PNG for a
  small on-screen icon.
  - **Its worst cost was not the download, and that half is now fixed at runtime.** As a WebGL
    texture (`WorkerMarker`, the parking canvas and every staging tile that shows a worker) this
    asset cost `6000 x 9000 x 4` = **~216 MB of GPU memory** on upload — more than a phone has for
    the whole tab, and enough on its own to make the browser start killing WebGL contexts, which it
    does oldest-first: the map. Every texture in the app now loads through
    `src/scene/lib/cappedTexture.ts`, which downscales anything over 1024px on its longest edge
    before upload, bringing this one to ~2.8 MB. See [§18 · The GPU budget](./18-gpu-budget.md).
    **The note above still stands for the other half**: the 17 MB download and the byte-for-byte
    copy in `prep-assets.mjs` are unchanged, and a build-time resize remains the right fix for
    those.
  - **Iteration 14, post-testing fix: the ~22%-content-coverage problem this asset has is now
    understood precisely, and fixed for exactly one of its three on-screen contexts.** The scan's
    non-transparent pixels are confined to x:[867,5133], y:[2513,6633] — roughly 22% of the full
    6000×9000 canvas — which is fine at a large enough box but becomes a real rendering defect at a
    small one: the new (Iteration 14) 22px worker-summary-row icon, fitted with `object-fit:
    contain` against the FULL canvas, drew its actual pictogram at roughly 10×10 CSS px, reported as
    "no worker icon at all." The fix (`ResourceSummaryPanel.tsx`/`ResourceSummary.css`) is a plain
    `background-image` div whose `background-size`/`background-position` scale and centre the
    measured CONTENT box instead of the full canvas — see [§3 · Screen
    areas](./03-screen-areas.md)'s resource-summary-panel section for the full account. **This fixed
    only the new 22px context.** The two pre-existing, larger contexts —
    `--worker-icon-size` (52px, the crystal/gas fields' placed-worker badge, `ResourceSummary.css`)
    and `--worker-icon-size-detail` (60px, the resource detail modal, `ResourceModal.css`) — still
    use a plain `<img>`/`object-fit: contain` against the raw, uncropped scan, and so still render
    their pictogram at roughly 22% of the badge's own size (~11–13px of effective content inside a
    52–60px box). Not reported broken at those two sizes (the badge itself is visibly present, just
    with more surrounding padding than intended, rather than invisible), so this was recorded rather
    than fixed in the same pass — a future pass should apply the same content-box crop to those two
    `<img>` call sites, or extract the crop math into a shared helper both the `background-image` and
    `<img>` paths can use.
- **Route-marker placeholder has no real art**: `RouteMarkerToken` is explicitly `[PLACEHOLDER]`
  geometry (a neutral thin hex prism, `ROUTE_MARKER_COLOR = '#c9d1dc'`) — the ask was "a snappable
  placeholder," not final art, so this is by design for the prototype, not an oversight.

**Resolved in Iteration 4, by a live end-to-end run against a real server — the lesson that matters
most this iteration.** Iterations 3 and 3.1's running theme (immediately above and throughout this
document) is that a fix can ship with a fully green suite and still not have actually landed, because
nobody looked at the running app. Iteration 4's own milestone plan (`docs/agents/tasks/iteration4/
05-milestones-testing-acceptance.md` §4) required exactly that look for item 5 — not a screenshot
this time, but a live end-to-end run against a real server, walking the acceptance list including
the REJECTION path. **This is the case where looking actually paid off, one level deeper than
before**: the screenshots (M0/M1/M4) passed, all 96 files / 1614 tests passed, and item 5 still
silently did not work against a real server — two real defects, invisible to every unit test and
every screenshot, only surfaced by that live run:

1. **`topFrame`/`findFrame` read the wrong end of `flow.stack`.** `rulesEngine/docs/api-reference.md`
   §8.2 documents the stack's HEAD as the frame currently being resolved; the accessors this feature
   depends on (`matchBuildUnitDrop`'s `topFrame(wireView)` gate — the gate that IS this brief's
   "only during an actual building command" restriction) returned the TAIL instead. It was invisible
   to every unit test and every screenshot because a single-frame stack has head === tail — it only
   bites on a NESTED stack like `[BuildFrame, ExecutionFrame]`, which is exactly what item 5's
   gesture depends on to know a `BuildFrame` is actually open. It made the whole feature silently
   dead against a real server despite a fully green suite. **The trap that plausibly produced the
   inversion**: the SAME api-reference document describes `GameState.orderStacks` with the OPPOSITE
   convention (list order IS stack order, bottom→top) — a document that is internally consistent
   about two different structures using two different conventions is exactly the kind of trap that
   survives code review and unit tests alike, because a test author who "knows" the convention writes
   fixtures that encode the same mistake. **Fixed in the sibling repo, `sc-console/core`, commit
   `512b40c`** — a **cross-repo dependency of this iteration**, not a code change in `ui-browser`
   itself; this repo's own merge commit (`b8ae652`) only had to correct two fixtures in
   `src/console/screenSelection.test.ts` that had encoded the inverted convention (harmlessly, until
   this iteration's nested-stack gesture depended on the difference).
2. **An id-space split** between `projectCatalog`'s build-track units (a race-stripped bare id,
   `marine`) and `buildableUnits`/`Catalog.units`/the whole live gate (the raw wire id,
   `terran_marine`) — made a unit parked via the Building modal permanently undraggable to the map
   (its draggable gate was unconditionally false), in the committed code, while every unit test
   passed. Two `projectCatalog.test.ts` assertions had encoded the stripped-id expectation as though
   it were intentional, and doc comments in `engine/types.ts` baked the wrong contract in as fact —
   which is precisely why nothing caught it before a live run. Fixed in this repo's own merge commit
   (`b8ae652`) by making the wire id canonical everywhere in the data path, stripping only at the
   single point of model lookup (`hud/build/buildModels.tsx`'s `ModelView`); a new
   `unitDefSpaces.test.ts` now pins the two spaces can't drift apart again. Full account:
   [`08-deviations.md`](./08-deviations.md), [`06-data-contracts.md`](./06-data-contracts.md).

**The engineering lesson to carry into the next iteration**: Iterations 3 and 3.1 established that a
green suite is not proof a *visual* fix landed — only a screenshot is. Iteration 4 establishes the
complementary lesson for a *server-coupled* feature: a green suite **plus** a passing screenshot is
still not proof it works end-to-end — only a live run against a real server, exercising the actual
nested frame-stack/id shapes the server produces, is. Both defects here were structurally invisible
to mock fixtures and hand-built test data, which never happened to encode the specific shape (a
nested `flow.stack`; a wire-vs-model id divergence) that only a real server's real data exposes.
Budget for a live run on any future item whose correctness depends on real server-shaped data, not
just on the shapes this repo's own fixtures happen to construct.

**Resolved in Iteration 5, Stream 6** (four defects reported from live play against a running
server — see `docs/agents/tasks/iteration5/07-live-defects.md`):

- **B1 — 4- and 3-area planet `areaIndex` transposition, fixed.** `src/scene/map/areas.ts`'s
  `CENTROIDS[4]` had indices 2/3 transposed (the file's own doc comment described reading order,
  Z-order; the printed board — and the engine's own `areaIndex` — reads **clockwise from
  top-left**). Verified against `rulesEngine`'s `docs/data/planets.csv` (`conquest_points`/
  `mineral`/`gas`, index-aligned to `areaIndex`) cross-checked by eye against the real printed tile
  art. `CENTROIDS[3]`'s own doc comment ("1 = bottom-left, 2 = bottom-right") turned out to be
  wrong in the same (anticlockwise) direction and is fixed in the same commit. This was a *drop*
  fix, not just a render fix — `AreaMarkers.tsx` builds its per-area `DropTarget`s from the same
  `areaSnappoints()`, so every area-targeted command (`MoveUnit`/`TransportUnit`'s
  `destAreaIndex`, `BuildUnit`/`BuildBase`'s `areaIndex`, Setup's `PlaceBase`, parking→map
  placement, `GainUnitsChoice`) inherited the transposition and is fixed by the one table.
- **B2 — the order-stack click now means what it looks like: RESOLVED.** Clicking a face-down
  order stack used to open a chooser listing every revealable order across every planet the viewer
  owns — picking the wrong row revealed a *different* planet's order, irreversibly. **This was an
  engine contract limit, not a client bug**: `Command.RevealOrder(player, order: OrderId)` named
  the order by `OrderId`, which bakes in the order's type, and a face-down order's type is hidden
  from every viewer, including its own owner (`PLAN-BG-060`) — so no client could ever construct
  the join between a planet and the `OrderId` sitting on it. Two heuristic client-side
  reconstructions were tried and reverted before Iteration 5, Stream 6 landed an honest-but-still-
  unscoped interim fix: a `title`/`explanation` on the chooser popover saying plainly "reveal one
  of your face-down orders — the game hides which planet each face-down order sits on, this list is
  all of yours," rather than let a plain row list read as though it were planet-scoped.
  **Engine commit `bf6039b`** (this iteration's follow-up, tracked in
  `docs/agents/tasks/iteration5/07-live-defects.md` §B2) landed the recommended fix: `RevealOrder`
  now names only the (public) `planet`, and the engine resolves the top-of-stack order itself
  (`EXEC-BG-020` — always unambiguous). `matchRevealOrder`
  (`src/live/commandBridge.ts`) now filters the legal set structurally on `planet`, exactly like
  `matchPlaceOrder`/`matchPlaceBase` — a click on one planet's stack submits THAT planet's own
  `RevealOrder` directly, with no chooser in the common case. The honest-warning popover is gone:
  the `title`/`explanation` mechanism it introduced on `ChooserRequest` had exactly one caller, so
  it was reverted along with it rather than kept as unused generality (see `12-live-map.md` §12.4
  for the as-built detail and §12.10 for that call). `PLAN-BG-060` is untouched — a face-down
  order's TYPE is still hidden until it flips; only the *planet* it sits on was ever public, and
  that's all this fix exposes.
- **B4 — the console now refreshes itself.** Three parts, `src/console/DoMenu.tsx`/
  `ConsolePanel.tsx`: (a) the "Nothing to do" screen used to ignore every incoming event (the
  staleness effect returned early for every screen except the open menu) — it now re-opens itself
  from the root the moment the game moves on, via a new pure `shouldAutoRefresh` guard
  (`src/console/refreshPolicy.ts`); (b) after the player's OWN accepted command, the menu used to
  stay on whatever sub-level had been drilled into (the path-preserving rebuild is correct for
  someone *else's* action, wrong for your own) — it now resets to the root; (c) opening the panel
  after a quiet period used to show a stale (or undefined) view, since nothing refetched at the
  moment of opening (`sessionWiring.ts`'s refresh gate only reacts to incoming events) — fixed with
  a one-line refetch on the panel's closed→open transition.
- **B5 — the parking modal's `×` no longer overlaps `Clear`.** CSS-only: `Modal.css` now publishes
  its close-button geometry as `--hud-modal-close-size`/`--hud-modal-close-inset` custom
  properties, and `BuildOverlay.css`'s `.parking-modal__header` reserves that same width via
  `padding-right: calc(...)` instead of guessing a hard-coded pixel offset. `Modal.tsx` itself
  stays feature-free (no `headerActions` slot) — see doc 07 §B5 for why that slot was rejected.

**Flagged in Iteration 5, Stream 8 part A (doc 09 §3.4) — module/base marker art needs its own crop
pass — RESOLVED (part C resolved the 3D case; a later follow-up resolved the flat-tile case too).**
Module and base marker jpgs (`marker/modules/*.jpg`) are confirmed two-sided, like the building
markers `buildArtCrop.mjs` already crops — but their seam is the leader's own colour-bar hue rather
than the buildings' near-black gap, so the existing seam-detector doesn't fire on them, and an
experimental higher-threshold retry produced unreliable, wildly different band heights per leader
(76-314px, and two leaders with no detected seam at all). Part C investigated further and found
this only mattered for a FLAT tile: `square.obj`/`Trapezoid.obj` are AUTHORED with a packed UV
that already maps their two real geometric faces onto exactly this two-sided layout (the same
technique `BaseMarker.tsx`/`useBaseMarkerModel.ts` already use, correctly, for `base.jpg`) — so the
PARKING-CANVAS 3D MODEL for buildings/modules/base (`hud/build/buildModels.tsx`'s `PackedMarker`)
correctly paints the RAW scan, no crop needed. **The flat modal tile (`<ImageTile>`, doc 09 §11.1's
picker) is now resolved too.** A follow-up pass hand-measured all 22 real module/base files
(`rowLuminanceMeans`, the same pure tool `buildArtCrop.mjs` exports, used only to MEASURE, not as a
shipped detector) and found — somewhat surprisingly, given the failed threshold retry above — that
this family's border-band seam is in fact very reliably locatable: every file has a pair of flat,
matching-luminance row-runs (within 0.02-0.15 luminance units of each other) bounding the front
face, visually confirmed for one file per race plus the one resolution outlier
(`jimraynor/airsupportmodule.jpg`, 2048×2048 not 1024×1024). The result is a hand-verified,
checked-in crop table — `src/hud/build/moduleBaseFrontCrop.ts`, mirroring
`BUILDING_FRONT_OVERRIDE`'s precedent, with a colocated test (`moduleBaseFrontCrop.test.ts`) that
re-derives each entry's border-luminance match from the real source scans whenever `../assets` is
checked out, so the table can't silently drift from what's actually on disk. `buildAssets.ts`'s
`moduleMarkerFrontArt` / `baseMarkerAssets.ts`'s `baseMarkerFrontArt` are the new processed-icon
path resolvers (same recipe as `buildingMarkerFrontArt`: crop, trim, alpha-key, resize),
wired into `scripts/prep-assets.mjs`'s "Module/base front-face icons" step, and
`BuildingModal.tsx`'s `BuildingsModulesPage`/`BasePage` now render those instead of the raw
two-sided scan (degrading to the raw scan only for a hypothetical future file added without a
fresh measurement pass — none exists today; all 22 real files are covered). See
`src/hud/build/moduleMarkerIcons.ts`'s trailing doc comment and `moduleBaseFrontCrop.ts`'s own
header for the full account, and [`13-build-modal.md`](./13-build-modal.md) §13.12. Before/after
crop comparison (4 files spanning all three races plus the 2048 resolution outlier):
[`09b-module-base-flat-tile-crop-before-after.png`](../../agents/tasks/iteration5/09b-module-base-flat-tile-crop-before-after.png).

**Iteration 5, Stream 8 part C — no inert/warning tint for parked buildings/modules/base.** Every
OTHER parked kind (unit/worker/transport) dims to a warning opacity when no matching legal command
currently exists (`useBuildableNow`/`useBuildableWorkersNow`/`useBuildableTransportNow`,
`parkingUnitDraggability`'s "always allow, but show it's illegal" rule). Buildings/modules/base
don't get an equivalent presence-check — a deliberate scope trim (purely cosmetic; the drag is
allowed either way, and the server is still the sole legality authority at submit time), not
implemented for this pass. See `src/hud/build/ParkingCanvas.tsx`'s `ParkedItem`.

**Iteration 5, Stream 8 part C — `isSubmitRelease` is a deliberate, strictly-safer behaviour change
to two SHIPPED paths (doc 09 §6).** The maintainer's decision for the new building/module gestures
("only a release over the map submits; over another modal snaps back") was stricter than the
shipped worker/transport release rule, which fired on ANY release outside the parking rect,
INCLUDING one over the Resources or Building modal. Per doc 09 §6's own recommendation, this was
aligned rather than left as two rules in one overlay: `worker` and `transport` (a NEW gate for
transport — its raycast previously ran on every release unconditionally, and a ground raycast
doesn't consult the DOM, so a release visually over another modal could still hit whatever scene
target happened to sit underneath it) now share the same `isSubmitRelease` predicate as
`building`/`module`. This is STRICTLY SAFER (some releases that used to fire now snap back instead;
none that used to snap back now fire) but is a real, user-visible behaviour change to two paths that
already shipped — flagged here explicitly per doc 09 §6's own instruction, not silently folded in.
See [`13-build-modal.md`](./13-build-modal.md) §13.12 and `src/hud/build/buildComposition.ts`'s
`isSubmitRelease`.

**Resolved by [sc-boardgame/ui-browser#9](https://github.com/sc-boardgame/ui-browser/issues/9)'s
fix — two real defects reported from live play, both rooted in the sibling `rulesEngine`.** "The
special build order does not allow to build something with one less resources": `rulesEngine`'s
`LegalCommandGenerator` hardcoded `useSpecialDiscount=false` on every construction command, so
`SPO-BG-060`'s discount was structurally unreachable by any client even though `BuildDecider`
implemented it correctly all along (`rulesEngine` PR #5); this repo's own half,
`src/live/buildPayment.ts`'s `selectConstructionPayment`, is what a client now needs to choose
between the discounted/non-discounted candidate pair `legal-commands` can carry once that lands —
see [`08-deviations.md`](./08-deviations.md) for the full account, including two bugs found while
verifying it (a lone discounted candidate, and a `placementDrag.ts` `consume()` recompute bug that
could permanently strand a spent worker as staged). "Resource depletion is not yet implemented /
doesn't work on console or ui side — it doesn't give the option to build things": `canonicalPayment`
never offered a force-mining payment, so no player could force-mine through any offered candidate
(`rulesEngine` PR #6); and depletion itself was collapsed to a boolean client-side with no indicator
anywhere. Now: `ResourceCardState.depletionState` (the fine-grained `NONE`/`PARTIALLY_DEPLETED`/
`FULLY_DEPLETED`), a persistent per-card depletion badge in `ResourceModal`, a per-type worst-state
badge in `ResourceSummaryPanel`, and a staging-mode force-mine consequence line
(`live/paymentClassification.ts`'s `classifyStaging`, bridging the sibling `ui-console`'s new
`classifyPayment`). **All three sibling-repo PRs this depends on (`rulesEngine` #5, #6; `ui-console`
#3) have since merged**, ahead of this repo's own fix — see
[`06-data-contracts.md`](./06-data-contracts.md)'s Issue #9 section. No client-side capacity clamp
was added — deliberate, per this repo's standing "the client never enforces legality" policy; only
the previous silence (no indication a staged assignment was about to force-mine or destroy a card)
was closed, not the underlying permissiveness.

**Iteration 6, Stream I-b — the card-funded technology purchase: three recorded gaps.** The
purchase itself is complete on the map (tiles → Staging → worker payment → drag out → a real
`PlayEventCard` submitted; see [`13-build-modal.md`](./13-build-modal.md) §13.19). Three things were
deliberately **not** built, each with what still depends on the console:

1. **The overlay does not auto-open for this page.** ~~Every other page opens itself on an
   `OverlayPage` transition (§13.14), but this page is selected from `legal` rather than from the
   wire view — the Regrouping `PLAY_EVENT_CARDS` step is open for every player every round and
   carries no roster saying who holds a technology-granting card, so the view alone cannot derive
   it. Widening `overlayPageForFrame` to read `legal` is a change to a shared, contended derivation
   (docs 10 §2 / 11 §4 / 12 §1.2 all key off it) that this milestone chose not to make on its own.
   **Consequence:** the player must open the Build overlay themselves; nothing else about the flow
   differs, and no command is unreachable. *Not console-dependent.*~~ **CLOSED — iteration 11, M5**
   (`.../iteration11/03-resolution-kinds/10-purchaseTechnology.md`, `13-build-modal.md` §13.19's
   "Not built here"). `overlayPageForFrame` is still not widened — the change above was rejected on
   purpose and stays rejected. Instead, selecting the card in the event-card tray gives a genuinely
   new, user-initiated trigger: `eventCardPlay.ts` classifies Technological Advance/Breakthrough as
   `{kind:'handoff', target:'overlayTechnology'}`, and the options row's button opens the overlay
   through a small `state/`-bridge (`uiStore.buildOverlayOpenRequest`, read by
   `hud/build/BuildOverlay.tsx`'s own effect) — strictly better than the auto-open that was
   deferred, since it cannot fire for a player who never selected the card.
2. **`addOneToHand` is console-only. RE-DATED, not closed — iteration 11 designated this its M8
   cut** (`.../iteration11/04-milestones.md` §2 M8, `06-open-questions.md` Q4). The engine offers
   each design twice, with and without *"also move one gained copy into the Combat hand"*
   (`SPO-BG-110`). A drag out of the Staging area expresses no such intent, so the map gesture
   always names the `addOneToHand: false` branch. **A player who wants the card in hand still uses
   the console's `ResolutionEditor`** — the one thing about this flow that genuinely still routes
   through the panel. The event-card tray ([`16-event-cards.md`](./16-event-cards.md)) finally gives
   the flag a home to be built into, but doing so means deciding it *before* the drag and carrying it
   on a shared drag shape (`PlacementDrag`) for the benefit of two designs — real enough work that
   it was cut rather than folded in, not free enough that "the tray exists now" closes this row on
   its own.
3. **The one-resource discount is claimed only when the server already claimed it.** The discount is
   implicit — there is no flag on the wire — and the engine expresses it by pre-filling the offered
   resolution's payment: full price when the player can afford it, one resource short when he
   cannot. This surface pays *that payment*. So a player who can afford full price pays full price
   here, where `ui-console`'s `discountPayment()` would have claimed the discount for him. That is a
   real UX shortfall and it is taken on purpose: claiming it means computing a reduced price
   client-side, which is the one thing this repo does not do (`13-build-modal.md` §13.19, and the
   hookup guide's no-client-side-rulebook rule). **A player who wants the discount on an affordable
   purchase uses the console's `ResolutionEditor`.** If this is to be closed later, the honest fix
   is upstream — have `LegalCommandGenerator` offer the discounted candidate *alongside* the full
   one, exactly as `SPO-BG-060`'s construction commands already do (`rulesEngine` PR #5's shape) —
   not a subtraction added here.

**New Iteration 7 items** (Setup-phase UI hookup — the six-card faction picker, the Setup staging
area, and drag-placement of planets/base/z-axis route/starting forces; two items the integration
audit found and deliberately left, distinct from the two live-only ship-blockers the same audit
found and fixed before merge — a store selector minting a fresh array per `getSnapshot` and
crashing every load, and the faction picker gating on `SetupFrame.step` alone so it never appeared
on a new game. A third item, the faction-picker `DETERMINE_FIRST_PLAYER` residual, was left here as
well at the time but is now RESOLVED — see its own entry below rather than the two live ones):

- **Latent drop-target id collision between the z-axis layer and route markers — unproven, not
  observed.** `src/scene/map/SetupPlacementLayer.tsx` registers a z-axis drag's endpoint drop
  targets under `zAxisSnapId(uiPlanetId, direction)`; `src/scene/map/RouteMarkers.tsx` already
  registers a drop target under that SAME id for a printed stub that already carries a route
  marker (doc 04 §3 explicitly blesses reusing the id — the two were designed to never be legal
  endpoints at once). `state/uiStore.ts`'s drop-target registry is id-keyed and its cleanup path
  unregisters unconditionally, with no ownership check. If a z-axis drag were ever offered a
  stub as a legal endpoint that ALSO already carries a `RouteMarkers` target, registering the
  z-axis target would silently overwrite the registry entry, and the z-axis layer's cleanup on
  drag-end would then unregister it — permanently deleting `RouteMarkers`' own drop target, not
  just for the duration of the drag. The auditor could not construct a legal case that offers an
  already-occupied stub as a z-axis endpoint (the two are supposed to be mutually exclusive by
  construction), so this is recorded as **plausible but unobserved**, not a confirmed defect.
  Closing it needs either changing the "reuse the id" convention doc 04 §3 establishes or adding
  ownership/reference-counting to the shared registry — both bigger than a spot fix.
- **No error boundary anywhere in `src/`.** `src/main.tsx` renders `<App/>` with nothing catching a
  render-time throw. This is why this iteration's store-selector ship-blocker (an unstable
  `getSnapshot` snapshot crashing `useSyncExternalStore`) took the ENTIRE app to a blank page
  rather than degrading locally to just the Setup staging area failing to render — the same shape
  of bug elsewhere in the tree has the same blast radius today. Standing architectural
  recommendation, not scoped to this iteration's own work: at least one boundary around the HUD
  root (or around individual unconditionally-mounted panels, `BuildOverlay`/`SetupStaging`/
  `FactionPicker`'s own pattern) would contain a future instance of this class of defect instead of
  losing the whole client.
- **The Setup picker's mount gate is display-only, by design.** `useFactionPickerActive()`
  (`src/live/liveReact.ts`) keeps the surface up for every seat from a new game's first frame
  (`DETERMINE_FIRST_PLAYER`) through `CHOOSE_STAGE_I_LEADERSHIP_CARDS` using the step's position in
  `SetupStep`'s declaration order, an open Stage I roster, or a legal `ChooseFaction`/
  `ChooseLeadershipCard` offer — never by inferring whose turn it is. Which faction or card is
  *clickable* is always the legal set's call (decision D1); the gate only decides visibility. The
  step-order table is hand-copied from the engine and would need a second edit if the engine ever
  inserted a step ahead of the Stage I choice — the roster and legal-offer branches keep the surface
  correct even then.

**New Iteration 11 items (M3/M4 — playing an Event card from the board).** M3 makes **24 of the
38 event-card designs / 44 of the 70 physical cards** playable at Regrouping Step 8 without the
console: bucket A (no resolution at all — one confirmation button) and bucket B
(`needsResolutionEditor` is `false`, so each candidate the engine enumerated is already a complete
answer — one button per candidate, submitted verbatim). M4 adds Accelerated Progress's
`ResolveDrawnEventCard` round trip. Three things are deliberately **not** built, and each degrades
honestly rather than silently:

1. **The 14 "form" designs (26 copies) have no board surface yet, and say so.** A card whose
   resolution is a genuine cross product of independently-chosen components renders a plain line in
   the Commands bar — *"this card's options aren't playable from the board yet — use the console for
   now"* — plus an "open in console ▸" row that opens the panel (never `openConfirmFor`'s
   pre-navigated confirm screen). The card **stays in the tray, visible and selectable**; nothing
   disappears and no partial answer is offered. This is a typed contract —
   `EventCardPlayPlan`'s `{kind:'unsupported', reason}` in `src/live/eventCardPlay.ts` — not a
   convention. Five of the fourteen (Emergency Rerouting, Navigation Error, Surprise Assault,
   Refinery Sabotage, Materials Shortage — 9 copies) are expected to stay here past iteration 11;
   the other nine are M5/M6b/M7's, which replace the `unsupported` branch with a `handoff` one.
2. **The two multi-area `DepleteAreas` designs get a DIFFERENT, more specific line, on purpose.**
   Refinery Sabotage (`2, true`) and Materials Shortage (`3, true`) say *"this card lets you choose
   a combination the server doesn't pre-list; use the console for now"*, because
   `LegalCommandGenerator.depleteAreasChoices` builds a **deliberately non-exhaustive sample** of the
   answer space (the empty set when optional, every single eligible area, and exactly one
   `maxAreas`-sized combination — 14 of the 79 possible ≤2-subsets on a 12-area board). Rendering
   those 14 as "your options" would be a lie by omission, so they are not rendered as options at all.
   Closing this needs a board multi-select composer, not more buttons — **this is iteration 11's
   second M8 cut** (`.../iteration11/04-milestones.md` §2 M8), a scope decision recorded here rather
   than a quality gap: honest degradation is already correct for these two designs without it.
3. **Nested resolutions (The End Draws Near, Informant) are the engine's and `sc-console/core`'s to
   close, not this surface's.** Both classify as bucket B and get ordinary buttons — but the buttons
   are **exactly the candidates `legal` carries and nothing more**. If `LegalCommandGenerator` does
   not enumerate a nested `PlayEventCard.resolutions` entry for some target, that target simply is
   not on offer and no button claims otherwise. The honest upstream fix is
   `ResolutionSelection.endDrawsNear` gaining a nested-resolution field in `sc-console/core` plus
   `endDrawsNearModel` gating on `needsResolutionEditor` rather than the broader `needsResolution`;
   neither is a `ui-browser` change (iteration 11 doc 02 §7.2, Q5).

**New Iteration 12 items — the event-card targeting layer (`.../iteration12/README.md` et seq).**
Iteration 12 moved bucket B's button lists and four of bucket C's five console-only designs onto the
board, closing most of what the list above named as "expected to stay past iteration 11." Re-dating
each item this section's own numbers referred to, rather than leaving them to imply unchanged
coverage:

1. **Of the five bucket-C designs item 1 above named, all five now have real board surfaces.** Refinery Sabotage and Materials Shortage are closed by item 2's
   own predicted fix (see below). Surprise Assault is closed, with a stated gap, by the table row
   above. Emergency Rerouting is complete end to end: its *gain* branch is closed (M8's branch step + M9's
   generalized staging area); its *move* branch (M10) shipped as a **relocate-existing-transports** drag,
   route→route up to `model.max`, with **M10b adding the Confirm affordance** (`ConfirmTransportRelocateRow` in
   `EventCardOptionsRow.tsx`, reusing `LABEL_CONFIRM_COMPOSE`). **Navigation Error is CLOSED too** (M11, added after the
   plan's own Q3 default had cut it) — click one z-axis route end, click another on a different
   route, Confirm; see its own table row above and [`12-live-map.md`](./12-live-map.md) §12.12.6.
   So all five bucket-C designs item 1 named now have real board surfaces.
2. **CLOSED, exactly the way this item's own text predicted.** *"Closing this needs a board
   multi-select composer, not more buttons"* — M4 is that composer. Refinery Sabotage (≤2 areas)
   and Materials Shortage (≤3 areas) now click areas onto a board composition and Confirm in the
   button area; the composer never enumerates the non-exhaustive candidate list `legal` carries
   (`depleteAreasChoices` samples 14 of 79 possible ≤2-subsets), so the "lie by omission" objection
   that kept these console-only in iteration 11 never applied to a composer that only ever claims
   "the player picked these areas," never "here are all the player's options."
3. **STILL OPEN, STILL UNRAISED — for the THIRD iteration running, re-dated rather than deleted.**
   M5's opponents'-play-area picker (Saboteur, Informant, The End Draws Near) inherits this gap
   exactly as this item already predicted: a nested-resolution target simply is not in `legal`, so
   the picker never claims it exists, which is honest and is also still a real hole in "the console
   should not be required anymore in a finished game." Nothing in iteration 12 closes it, and
   raising it upstream still needs the maintainer's authorisation, not a documentation pass's.

**Other known gaps, consistent with the plan's explicit out-of-scope list**
([`08-open-questions-and-risks.md`](../../agents/tasks/implementation-init/08-open-questions-and-risks.md) §4):
~~no responsive/mobile layout (desktop-landscape only, target minimum ~1280×720)~~ — **retired by
Iteration 13, see below**; no accessibility investment beyond basic `aria-label`s/roles; no
animations tied to real server events (there are none yet to animate); the production build emits
one ~1.2MB JS chunk with no code-splitting (flagged by Vite's own build warning, not yet addressed).

### Mobile support after Iteration 13 — what is and is not true

The "desktop-landscape only, target minimum ~1280×720" claim above is **no longer accurate as a
statement of intent**, and is struck through rather than deleted so its history stays readable.
Iteration 13 made the app work on a phone under one rule: *a phone gets the same UI, smaller; when
smaller is not enough it scrolls; it is never a different UI.* There is **no breakpoint, no
`isMobile` flag, and no device branch anywhere** — every mechanism is capability-gated (`env()`,
`pointerType`, `@media (hover: …)`, a finger count) and is therefore also correct on a hybrid
touchscreen laptop.

**What is true now:**

- Every layout token scales by `--ui-scale` (`1` at ≥1280×720, floored at `0.5`), so the main
  screen — map plus all four areas — fits at 393×852 and 852×393 with no scrolling and no clipping.
- Every drag runs through `beginPointerSession`: pointer capture, `pointercancel` handling, and a
  `pointerId` filter. Before this, a browser-cancelled gesture left the map unresponsive until
  reload, and a second finger anywhere ended any drag.
- Pinch zooms, two-finger twist rotates, two-finger double-tap resets the view — each mapped onto
  the camera call its mouse equivalent already made.
- Surfaces that cannot shrink far enough scroll instead of truncating (the BottomBar, the Inventory
  grid, combat bands 2 and 4, the event-card tray).
- Safe-area insets are consumed additively, so notches and home indicators are cleared.
- Setup planet rotation, which had no touch spelling, has left/right buttons — rendered on desktop
  too, beside the still-working wheel.

**What is NOT verified, and this is the honest gap:**

> **No run on real hardware has happened.** Milestone M12 — the device script in
> [`05-testing.md`](../../agents/tasks/iteration13/05-testing.md) §5, on at least one real iOS and
> one real Android handset in both orientations — **was deferred for lack of devices** and remains
> outstanding.

That distinction is load-bearing, because jsdom implements **no** `touch-action`, no pointer
capture, no visual viewport, no rubber-band scrolling, and no Safari. The 6300-test suite proves the
pure geometry and the listener bookkeeping are right; **it cannot prove a drag works with a finger.**
Specifically still unproven:

| Claim | Why no test can close it |
|---|---|
| Every scroll container still scrolls under a finger | `touch-action` is unimplemented in jsdom; the assertions are CSS-text only |
| A drag completes on a phone | No real touch input, no browser gesture arbitration |
| iOS does not purge a `ModelTile`'s WebGL context | The worst case (11 contexts on the Terran Inventory page, 16 in combat staging) is a **static count of the code**, not a device measurement. The `IntersectionObserver` gate that bounds it is untested against real iOS purge behaviour |
| Unit models do not clip at the feet at a portrait aspect | Proven aspect-*independent* arithmetically, but iteration 8's one live run found exactly this defect at a different aspect |
| The `--ui-scale` floor of `0.5` is comfortable rather than merely fitting | A judgement that needs eyes on a device |
| Android raises no long-press menu over the app | jsdom has no Blink and cannot long-press. The `contextmenu` handler and its carve-outs are proven; that Blink's menu is *this* event on *this* device is a statement about the engine ([§17.1](./17-platform-input.md)) |
| One tap on a planet no longer picks an order for you | The tap's compatibility `click` is synthesised by the engine. The tests replay the sequence Blink would produce and pin the app's answer to it; nothing here can show Blink producing it ([§17.3](./17-platform-input.md)) |
| The map's WebGL context survives opening the Inventory | jsdom implements no WebGL: no test can create a context, lose one, or measure GPU memory. The budget's bookkeeping, the texture arithmetic and the loss handling are each pinned; that the device's ceiling is now cleared is not ([§18](./18-gpu-budget.md)) |
| The rotate buttons are comfortable to press mid-drag | 52px is above the platform minimum, which is a specification, not a measurement. Whether it is comfortable *while a second finger is dragging a planet* needs a thumb on a device |

Until M12 runs, treat mobile support as **implemented and unit-tested, not field-verified.**

> **This gap has already cashed out once, and it is worth reading as evidence rather than as a
> caveat.** "jsdom implements no pointer capture" is listed above as a reason a *test* is weak; it
> was also, on its own, a reason a *shipped feature* was broken. Because `setPointerCapture` does not
> exist in jsdom, every M2 test ran `beginPointerSession`'s capture-**failed** fallback, and the
> defect lived entirely in the capture-**succeeded** path: `lostpointercapture` bubbles, the fallback
> bound it on `window`, and one session's disposer releasing its own capture therefore cancelled
> every other live drag. Dragging anything out of the Build overlay's staging area did nothing at
> all — reported from real use, with 6450 tests green. The fix (only a capturing session listens for
> losing capture, and only on the element it captured) is in `scene/dnd/pointerSession.ts`; the
> regression test in `hud/build/stagingDragHandover.test.tsx` had to **model the missing platform
> behaviour itself** — a real capture map, and a release whose `lostpointercapture` is queued and
> flushed before the next pointer event — which is the general shape any future test of this area
> needs. The lesson generalises past pointer capture: where jsdom implements nothing, a green suite
> is not evidence of anything, and the table above should be read as a list of *unknowns*, not of
> acceptable risks.

### Three touch defects found by a maintainer on a real phone — and the first browser-measured fix pass

**The gap above cashed out a second time, and this time all three reports came from a real
handset.** They are worth reading together, because the three causes are different and only one of
them is the kind a reader would guess:

> 1. *"The area above the inventory / resource overview does not accept touch input for moving the
>    map. Above the card hand it's the same thing."*
> 2. *"In the inventory on the technology page, scrolling is very difficult — if the swipe starts on
>    a card, drag and drop is automatically activated which prevents scrolling. Maybe hold for a bit
>    longer to enable drag and drop?"*
> 3. *"On android devices, the drag and drop FROM the staging area onto the map does not work (drag
>    and drop does not start)."*

**(1) was not a touch bug at all — it was a hit area, and it was equally broken with a mouse.**
`.hud-bottom-hud__cluster` was `pointer-events: auto`, and the CENTRE cluster's box spans the whole
gap between the outer two clusters, because `centreClusterInsets` sets both its `left` and its
`right` so `.hud-event-cards` has a bounded horizontal-scroll viewport. Measured at 393×852: a
393×53px band whose two children occupied **16px** of it. The other ~377px sat directly above the
left cluster and the right cluster and swallowed every map drag starting there. It reads as
touch-specific only because a phone's screen is small enough that the bottom third of it is where
you naturally put your thumb. Fixed by making a cluster `pointer-events: none` and its direct
children `auto` — the same container/child inversion `.hud-overlay` and `.hud-bottom-hud` already
use one level up; `bottomHudLayout.test.ts`'s assertion was inverted with it, since the old
assertion is precisely what pinned the bug in place.

**(2) was two co-operating causes, and fixing either alone would not have helped.** The technology
tile carried `touch-action: none` (as `touchAction.test.ts`'s Table 1 requires of every drag source)
*and* `TechnologyTile` called `startDrag` straight out of `onPointerDown` — so touching a card *was*
dragging it, and the browser was forbidden from scrolling instead. On a 393px phone the Inventory
panel is ~86px wide and these cards fill it, so there was no gesture left that could mean "scroll".
The fix is new `hud/common/dnd/useHoldToDragPress.ts`, and it has **three** phases rather than two,
because a first cut with two produced a second report:

> drag and drop should only begin after moving the finger away from the card it was holding on —
> otherwise it conflicts with the "hold for prominent preview"

`<Card>` opens its prominent preview on its own `LONG_PRESS_MS` hold. When the hold *was* the drag,
that preview appeared and was destroyed ~100 ms later by the tile's own `setEnlargedCardId(null)` —
a flash, not an affordance. So a `'touch'`/`'pen'` press now **arms** on a hold (`LONG_PRESS_MS +
100`, an offset rather than a literal so the two timers cannot drift into racing) and **begins** only
once the finger then travels past the same jitter slop the hold phase uses. Each gesture gets an
unambiguous ending: *hold and keep still* is the preview, *hold and then move* is the drag, and the
preview collapses exactly when the drag that competes with it actually starts. The scroll suppressor
is installed at ARM time, not at begin time — the very movement that starts the drag would otherwise
be the browser's to claim. A mouse calls straight through, unchanged.

**A third report followed, and its cause was in the fix rather than in the original code**, which
is worth recording because the mechanism is one this repo will meet again:

> the press & hold for prominent preview works inconsistently in the "upper" area of the technology
> card page. There it seems to only update the prominent view after letting go (and then the
> prominent displayed card stays there until I click somewhere else) … it could be that it only
> happens after pressing and holding some cards after one another

The hook's watch session opened with `beginPointerSession(document.body, …)`, which **takes pointer
capture**. Capture retargets every subsequent event for that pointer to the captured element, and
the spec fires boundary events to keep that consistent — so the card under the finger got a
`pointerleave` and never got its own `pointerup`. `<Card>`'s enlarge timer is cancelled by exactly
that `pointerleave`, so the preview could not open while the finger was down; and the missing
`pointerup` left the card's press bookkeeping half-open, which is the *"after pressing several cards
after one another"* half. Measured trace on the card, before the fix: `pointerenter → pointerdown →
pointerleave`; after: `pointerenter → pointerdown → gotpointercapture → pointerup →
lostpointercapture → pointerleave`.

**Why it read as positional, and why that was the most misleading part of the report.** Chrome
processes a *pending* pointer capture before the next pointer event — so with a perfectly stationary
finger the retarget never happens and the preview works. Any movement at all triggers it. The
reproduction needed **1px of jitter**, far under every threshold in the code (`HOLD_TRAVEL_PX` 10,
`DRAG_THRESHOLD_PX` 4): stationary holds passed in all four cards, jittered holds failed in all
four. Whether a hold jitters depends on grip and where on the screen the thumb is reaching, not on
the page — so "the upper area" was a real and honest observation of a cause that was not positional
at all. `beginPointerSession` gained an explicit `capture: false` option for this, documented at the
call site: **a session that only WATCHES a press must not capture; only one that owns the gesture
may.**

**Which Inventory pages use this gate is a live decision, and the current answer is in
[§17.5](./17-platform-input.md#175-the-inventorys-drag-versus-scroll-rule)** — that section is the
system description; this one is the report that produced the mechanism. It was scoped to the
Technology page when it landed and now also covers the Buildings / Modules / Base page, after a
second report that the positional rule there was unusable (*"sometimes drag and drop just isn't
enabled and it always falls back to scroll"*). The Units page is still on the positional rule: **a
swipe that starts on one of its tiles cannot scroll the panel.** Three facts have to move together
for any page that is ever added or removed — the relaxed selector, the plain `.build-model-tile`
still resolving `none`, and which tiles press through the hook — and `touchAction.test.ts`'s
exception block pins all three for that reason.

**(3) was a bookkeeping gap in the very table that exists to prevent it.** Table 1's rule is that a
drag source which is an R3F mesh inside a `<Canvas>` "is covered by the canvas row" — and it lists
the map canvas and the combat canvas, but **never the Staging canvas**. Worse, its
`.build-model-tile` row was annotated as covering "systems 3.3/3.4 — Build overlay tile drag /
Staging → map placement", so the table read as complete while system 3.4's real source had no row
at all. `.staging-modal__drop canvas` therefore resolved `touch-action: auto`, Chrome took a finger
drag there as a pan, and `useStagingItemPress` was cancelled around its 4px threshold. A mouse is
not subject to `touch-action` at all, which is exactly why it worked on every desktop it was built
on. The canvas now declares `none` and has its own row; the misleading annotation is corrected.

**What was used to find and confirm all three, and what that is worth.** Headless Chromium at
393×852 with `Emulation.setTouchEmulationEnabled` and real `Input.dispatchTouchEvent` sequences,
driven over CDP — `document.elementFromPoint` for the hit areas, the observed pointer-event stream
for the gesture arbitration. That is genuinely stronger evidence than this repo has had for any
touch claim so far: it is Blink's own input pipeline, so `touch-action`, gesture arbitration and
`pointercancel` are the real implementations rather than jsdom's absent ones. Before/after, measured
rather than reasoned:

| | before | after |
|---|---|---|
| finger in the band above the inventory/hand | `elementFromPoint` → the cluster div; camera does not move | → the map canvas; the camera pans |
| finger swipe starting on a technology card | `scrollTop` stays 0, a drag ghost appears | `scrollTop` 0 → 125, no ghost |
| finger hold on a technology card, held still 1.6 s | (indistinguishable from a swipe) | no ghost at all — the preview window |
| finger hold on a technology card, then moved | (indistinguishable from a swipe) | ghost appears on the move and tracks the finger, `scrollTop` stays 0 |
| finger drag on the Staging canvas | `pointerdown → pointermove ×2 → pointercancel` | `pointerdown → pointermove ×10 → pointerup` |
| mouse press on a technology card | drag starts immediately | unchanged — drag starts immediately |

**It is still not M12.** Headless Chromium on Linux is not an Android handset and is not Safari: it
does not exercise iOS's aggressive cancellation, rubber-band scrolling, the visual viewport, WebGL
context purging, or any real touch digitiser. Two of the three reports above came from hardware this
pass could not run on. Treat these three as **fixed and browser-measured**, the rest of the mobile
surface as **implemented and unit-tested**, and M12 as still outstanding.

**One thing was observed during that pass and deliberately NOT fixed, because nobody reported it:**
at 393×852 the bottom HUD's left cluster spans x 74–178 and its right cluster x 152–389, i.e. **they
overlap by ~26px**, so the hand's box covers part of the resource summary. `centreClusterInsets`
computes the centre cluster's position from the outer two's widths but nothing constrains the outer
two against each other at that width. It is recorded here rather than silently repaired: it is a
layout question with a visible answer (which of the two should give way), not a mechanical fix.

### Iteration 13 is NOT mobile-only — what changed on desktop

This is the most likely wrong assumption a reader can take from the section above, so it is stated
plainly. **There is no `isMobile` flag, no device branch, and no breakpoint in this iteration** —
that was a deliberate design choice (it keeps a hybrid touchscreen laptop correct). Everything keys
off **viewport size** or **device capability**, both of which a desktop browser also has.

**The precise guarantee that is tested** is: at a viewport **≥ 1280×720**, every layout token,
modal width and Build-overlay panel rect resolves byte-identically to pre-iteration-13, asserted
with `toBe` in `tokenBudget.test.ts`, `modalWidths.test.ts` and `buildLayout.test.ts`. That is a
statement about *resolved geometry at that size*, **not** a claim that desktop behaviour is
unchanged. The following are real desktop-visible effects, all reviewed and deliberately kept:

| Effect | When a desktop user sees it |
|---|---|
| **The whole UI scales** | `--ui-scale` is viewport-driven. A windowed or small-screen desktop below 1280×720 now shrinks proportionally instead of getting the full-size layout clipped: 1152×700 → `0.900`, 1024×768 → `0.800`, 800×600 → `0.625` |
| **Camera dollies back on windows narrower than 16:9** | `framingDistance` reads the live canvas aspect. 1920×1080 and ultrawide are unchanged (the function is the identity at ≥ 16:9), but **1440×900 and 1280×800 — common MacBook sizes — go from distance 15 to 16.67 (+11%)**, and 1280×1024 to 21.33. More of the board is visible than before. Kept: one consistent rule (the same world extent framed at any aspect) beats two rules keyed off viewport size |
| **Tile canvases mount/unmount while scrolling** | M11's `IntersectionObserver` gate is not touch-gated, so Inventory and staging tiles release their WebGL context when scrolled out of view on desktop too. Desktop benefits from the lower context count as well |
| **No trackpad overscroll / swipe-navigation over the app** | `overscroll-behavior: none` on `html`/`body` |
| **Drag sources are no longer text-selectable** | `user-select: none` on buildable-unit tiles, combat hand cards, and the resource-modal worker. **Console log and bug-report text is deliberately excluded** and stays selectable — that is the app's one copy/paste workflow |
| **Right-click over the app opens no browser menu** | `contextmenu` is cancelled everywhere inside `#app-root`. The event is not touch-specific, so the handler that removes Android's long-press menu removes desktop right-click with it. **The console panel and every editable field are carved out** and keep their menu, for the same copy/paste reason the row above names. See [§17.2](./17-platform-input.md) |
| **Images cannot be dragged as images** | `-webkit-user-drag: none` on `#app-root img`. Removes the native HTML5 image drag, which could otherwise start a ghost image and take the pointer stream away from `useDomDrag`'s own session mid-drag |
| **macOS Safari trackpad pinch no longer page-zooms over the map** | `gesturestart`/`gesturechange` are suppressed on the canvas unconditionally, and Safari fires them for trackpad gestures, not only touch |
| **Two new Setup rotate buttons** | Rendered on desktop by design (R-1) — a control both platforms get, beside the still-working wheel-cycle |
| **The common play area moved right** | It sat *under* the LeftRail at every viewport including desktop; `left` is now `calc(var(--rail-w) + var(--space-2))`. A pre-existing overlap this iteration fixed, not one it introduced |
| **The BottomBar scrolls rather than truncating** | Only reachable if the window is narrow enough to overflow — but then the hidden segments become reachable instead of silently lost |

**Genuinely unchanged on desktop:** every mouse input path (wheel zoom, right-drag rotate,
double-right-click reset), all authored `:hover` rules (the `@media (hover: hover)` guards match on
any mouse device), `dvh` (identical to `vh` where there is no dynamic toolbar), and the viewport
meta (desktop browsers ignore it). `contextmenu` suppression used to sit in this list as a
map-canvas-only behaviour; it is now app-wide and appears in the table above instead.

---

[← 9 · Testing](./09-testing.md) · [Overview](../ui-design.md)
