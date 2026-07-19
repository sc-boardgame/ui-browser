*Part of [UI Design — As-Built](../ui-design.md).*


## 10. Known limitations / future work & TODO seams

Every deliberate seam is marked in source with a `TODO` comment; the significant ones:

| Seam | What's stubbed | Where |
|---|---|---|
| Command dispatch | `EngineClient.sendCommand` logs and no-ops; token drops mutate `gameStore` directly instead of going through a command | `src/engine/mockClient.ts`, `src/scene/map/Planet.tsx` (`onDrop`), `src/scene/controls/useDragToken.ts` |
| Event reconciliation | `subscribeEvents` yields nothing; `gameStore.moveUnitGroup` is explicitly commented as a prototype-only optimistic mutation pending real event-driven reconciliation. **(Iteration 3)** `moveRouteMarker` (route-marker drag) and `placeWorkerOnResource` (modal worker drag) are the same pattern — both `// TODO: reconcile with server events` | `src/engine/EngineProvider.tsx`, `src/state/gameStore.ts` |
| Card → map drag | Dragging a hand card onto the map (to play it) is not built; the `DragKind = 'card'` variant exists in the type but no card ever initiates a drag | `src/state/uiStore.ts` `DragKind`, `src/hud/bottom/CardHand.tsx` header comment |
| Unit tile → map drag | `<BuildableUnits>` tiles are display-only; dragging one onto the map to issue a build command is future work | `src/hud/bottom/BuildableUnits.tsx` |
| Cross-boundary DOM→Canvas drop | The drop-target registry (`uiStore.dropTargets`) is deliberately source-agnostic so a future DOM-originated drag (a card from a popup) could feed the same `onDrop` path, bridging via the same `screenToNdc`/ground-raycast helpers already used for intra-map drag — documented but not implemented | `src/scene/dnd/types.ts`, `src/scene/lib/ground.ts` header comments |
| Real menu/settings | Menu button opens a static "not implemented" popover only | `src/hud/top/TopBar.tsx` |
| Opponent-card interaction | Clicking a `<PlayerOverviewCard>` does nothing (by design — out of scope per the plan's maintainer answer, not a bug) | `src/hud/left/PlayerOverviewCard.tsx` |
| Dead code: event-card sprite-sheet slicing (iter. 2) | `eventCardGrid.ts`/`eventCardGrid.test.ts` are no longer called from anywhere (the sprite sheet they sliced was removed upstream) — a candidate for deletion rather than a seam to build on | `src/engine/eventCardGrid.ts` |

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
- **Route-marker placeholder has no real art**: `RouteMarkerToken` is explicitly `[PLACEHOLDER]`
  geometry (a neutral thin hex prism, `ROUTE_MARKER_COLOR = '#c9d1dc'`) — the ask was "a snappable
  placeholder," not final art, so this is by design for the prototype, not an oversight.

**Other known gaps, consistent with the plan's explicit out-of-scope list**
([`08-open-questions-and-risks.md`](../../agents/tasks/implementation-init/08-open-questions-and-risks.md) §4): no responsive/mobile layout (desktop-landscape only,
target minimum ~1280×720); no accessibility investment beyond basic `aria-label`s/roles; no
animations tied to real server events (there are none yet to animate); the production build emits
one ~1.2MB JS chunk with no code-splitting (flagged by Vite's own build warning, not yet addressed).

---

[← 9 · Testing](./09-testing.md) · [Overview](../ui-design.md)
