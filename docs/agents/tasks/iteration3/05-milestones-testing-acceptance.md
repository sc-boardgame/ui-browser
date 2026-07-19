# Milestones, testing & acceptance — Iteration 3

Phasing, the shared decisions the parallel streams must agree on up front, per-stream acceptance
criteria, and the mandatory test list.

---

## 1 — Phasing & dependency order

```
Phase 0  (shared, do first — tiny)
  └─ C§2 engine-contract extension (types.ts + fixtures) — the ONLY shared contract edit.
     Land this on its own small commit so A/B/D can rebase cleanly. A/B/D need NO new fields.

Phase 1  (parallel — the four streams)
  A  Scene markers & snappoints ─┐
  B  Z-axis rework               ├─ independent; share only the 'routeMarker' DnD contract (§2 below)
  D  Card display & hand polish ─┘
  C  Resources / worker pool / modal (C§1 assets → C§3 panel → C§4 modal+DnD)

Phase 2  (integration)
  └─ Run prep-assets, full build/lint/test, screenshot pass against current-looks.png /
     resource-overview.png / main-screen-figma.png, update ui-design.md (+ split files).
```

A, B, and D can be four separate agents in parallel. C is one larger agent (or two: one for §1–§3
data+panel, one for §4 modal+DnD, sequenced). Nothing in A/B/D blocks C and vice versa once Phase 0
lands.

## 2 — Shared decisions A & B must agree on (the `routeMarker` contract)

A5 and B3 both introduce the snappable route-marker placeholder. Fix these **before** either starts:

- **Drag kind:** add `'routeMarker'` to `DragKind` (`src/scene/dnd/types.ts`) and mirror in
  `uiStore.ts`'s drag payload type.
- **Token component:** `src/scene/map/tokens/RouteMarkerToken.tsx` — owned by A5, consumed by B3.
  Agree its props (`{ routeId, onPointerDown }` or similar) and that it is a neutral `[PLACEHOLDER]`
  mesh sized ~`ROUTE_MARKER_RADIUS`.
- **Drop-target shape:** `kind: 'slot'`, `accepts: p => p.kind === 'routeMarker'`, `onDrop` does an
  optimistic placeholder move with a `// TODO: reconcile with server events` marker.
- **Placeholder state:** decide ONE of —
  (a) client-local `uiStore` map of route→placeholder (simplest; flag prototype/TODO), or
  (b) a new optional fixture field on `PlayerView` (`routeMarkers?: {...}[]`) seeded in
  `playerView.ts` so the data path matches the eventual server shape.
  **Recommendation: (b)** — it keeps the "data comes from the engine" discipline the rest of the app
  follows, and is a one-line fixture add. Whichever is picked, A5 (normal routes) and B3 (z-axis
  routes) must use the **same** mechanism.
- **`DragLayer` branch:** `DragLayer.tsx` currently hard-looks-up a `unitGroup` by `drag.entityId`
  and renders a `UnitChip`. Add a `switch (drag.kind)` so a `'routeMarker'` drag renders a floating
  `RouteMarkerToken` instead (today it would `return null` and show no floating token). Owned by A5.

## 3 — Assets (Stream C, Phase 0/1 boundary)

- Add the four worker/resource assets to `scripts/prep-assets.mjs` and run `npm run prep-assets`
  before building — the app only ever points at `public/assets/`.
- **Measure real pixel dimensions** of each new asset and encode them in
  `scripts/assetDimensions.test.ts` (do not assume). This is the guardrail against stretched art and
  against a re-export silently changing a size the layout math depends on.

## 4 — Mandatory unit tests (per the repo's "logic gets a colocated test" rule)

| Stream | Test file | Must assert |
|---|---|---|
| A3 | `src/scene/map/areas.test.ts` | 3-area centroids raised (each new `v` > old); 2/4-area unchanged; all inside disc |
| A4.2 | `src/scene/map/tokens/clusterLayout.test.ts` | exact pip layout for n=1..6 (2=row, 3=triangle, 4=square, 5=dice-5, 6=2×3); every set centered at ~0; linear in `step` |
| A5 | `src/scene/map/routes.test.ts` (extend) | any new pure placement helper for the route token |
| B1 | `src/scene/map/z-axis.test.ts` | (if authored UVs) `zAxisHalfDiscUVs` lands entirely in the painted region |
| B2 | `src/scene/map/z-axis.test.ts` | marker **flat edge** lands at world `STUB_REACH` along `DIRECTION_AXIS[d]`; keep `arcFacing === DIRECTION_AXIS[d]` |
| B3 | `src/scene/map/z-axis.test.ts` | one world-space snappoint per flagged stub, at the corrected seam |
| C§1 | `scripts/assetDimensions.test.ts` (extend) | 4 new assets' measured dimensions/alpha |
| C§2 | `src/engine/fixtures/fixtures.test.ts` (extend) | `localPlayer.workers` + `resourceSummary` present; each `resourceCard.workersPlaced` is a number |
| C§3 | `src/hud/bottom/resourceLayout.test.ts` (extend) | compact field-geometry helpers (worker-pool half centers, crystal/gas overlay anchors) derived from measured aspect |
| C§4.3 | `src/hud/common/dnd/snapRegistry.test.ts` | `nearestSnap` returns nearest-center-within-radius, deterministic tie-break, `null` when none in range |
| C§4.4 | `src/state/gameStore.test.ts` (if present) or a new one | `placeWorkerOnResource` moves a worker between pool and card, adjusts `workersPlaced`/`available`/`unavailable`/`summary`, clamps at 0/pool-max |
| D1 | `src/hud/common/cardPosition.test.ts` (extend) | `liftPx` shifts `top` up by exactly that; clamp still prevents off-top |
| D2 | `src/hud/common/handLayout.test.ts` (extend) | container width computed from rest step only (`hover === rest`); hover fan overflows symmetrically |

Prefer pure-module + `*.test.ts` over DOM/component tests, matching the existing suite. Keep the full
suite green (`npm test`).

## 5 — Per-stream acceptance criteria

**Stream A**
- [ ] No square marker at the bottom of any planet (`BaseMarker` fully removed).
- [ ] Order hexagons nudged right + slightly down and a touch smaller, still over the painted hexagon
      on 2/3/4-area planets.
- [ ] 3-area planets' snappoints (and their unit tokens) sit visibly higher; 2/4-area unchanged.
- [ ] Unit tokens at least half their old size.
- [ ] Multiple unit groups in one area form dice patterns (2 row, 3 triangle, 4 square, 5 dice-5,
      6 grid), centered on the area marker.
- [ ] A placeholder marker sits on route snappoints, drags, and snaps back onto a route snappoint.

**Stream B**
- [ ] Z-axis half-circle fully fills its geometry (no black margin), flat edge toward the planet, arc
      outward.
- [ ] Each z-axis marker sits flush at the stub end so the stub reads as a completed route.
- [ ] The A5 route placeholder can be dragged onto a z-axis stub snappoint and snaps there.

**Stream C**
- [ ] Compact panel next to a module placeholder shows four fields — Unavailable Workers, Worker Pool,
      Crystal, Gas — using the real worker-pool / crystal-blank / gas-blank / worker assets.
- [ ] Worker-pool numbers are centered in each half, slightly transparent but readable; crystal/gas
      show value (right, type-colored) + worker symbol & count (left); all numbers are the fixture's
      server-provided values (UI computes nothing).
- [ ] Clicking anywhere in the panel opens a reusable modal (~80vh × 25vw, far-left/far-top).
- [ ] `Modal.tsx` has zero resource-specific code (proven reusable).
- [ ] Inside the modal the resource cards show in detail with worker tokens draggable from the pool
      onto per-card snappoints, updating `workersPlaced` optimistically.

**Stream D**
- [ ] Hover-enlarged and click-enlarged cards appear higher; lower play-area cards/piles stay visible
      and clickable.
- [ ] Hovering the hand spreads cards symmetrically (both directions) without moving the event-card
      section or the draw/discard piles; the widened fan clears the piles.

**Integration**
- [ ] `npm run prep-assets` run; `npm run build` exits 0; `npm run lint` prints nothing; `npm test`
      all-pass.
- [ ] Screenshot pass: compare against `current-looks.png` (every defect resolved) and
      `resource-overview.png` (four fields match).
- [ ] `docs/design/ui-design.md` + the relevant `docs/design/ui-design/*.md` split files updated to
      describe the as-built Iteration 3 state; `summarization.md`'s "current state" note refreshed.

## 6 — Worktree / build note (from prior iterations)

If you work in a git worktree, remember the repo convention recorded in the maintainer's memory:
symlink `node_modules` and the repo-root `assets/` (or re-run `prep-assets`) into the worktree, or the
build/asset copy breaks. Run `npm run prep-assets` after adding the Stream C assets.
