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
