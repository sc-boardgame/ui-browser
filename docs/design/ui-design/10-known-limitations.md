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

**New Iteration 2 items** (still relevant post-2.1/3 except where noted):

- ~~**Z-axis marker "black-key" approach is a UV crop, not a real chroma-key**~~ — superseded by
  Iteration 3's authored-UV fix, see immediately above.
- **Live-browser visual sign-off still pending for Iteration 2 / 2.1 / 3**: this doc, the
  fixture/unit tests, and `npm run build`/`lint`/`test` are all green, but no fresh screenshots of
  the running app with the new areas/z-axis markers/order-marker art/hand/resource panel/hero art
  (or, as of Iteration 3, the retuned order-hexagon/unit-token/3-area-snappoint positions, the
  z-axis orientation+seam fix, or the resource summary panel/modal) exist yet in
  [`../agents/verification/`](../../agents/verification/) — the ones there predate Iteration 2,
  2.1, and 3, and no longer reflect the current layout (see the resolved-label-bleed note above).
  Calibration constants tuned by inspection (`AREA_SNAP_RADIUS_FRAC`, `ORDER_HEX_LOCAL`,
  `ORDER_MARKER_SCALE`, `UNIT_TOKEN_SIZE`, `CENTROIDS[3]`, `Z_AXIS_TEX_INSET`) should be re-checked
  against a live render before treating them as final — Iteration 2.1 and Iteration 3 both landed
  their z-axis/order-marker/unit-token fixes by inspection/math against the defect screenshots
  (`current-looks.png`/`resource-overview.png`), not by comparing a fresh render of the running app
  pixel-for-pixel; that final screenshot-calibration pass has not been re-run since.

**New Iteration 3 items**:

- **`markers/special/worker.png` source asset is oversized**: the copied worker-symbol art measures
  **6000×9000px / ~17MB** (`scripts/assetDimensions.test.ts`'s `worker/resource blanks` describe
  block asserts this dimension explicitly, so it's a known, intentional-for-now state, not an
  unnoticed regression) even though it is only ever drawn at icon size (the compact summary panel's
  worker cluster, the modal's draggable worker token). `prep-assets.mjs` copies it byte-for-byte
  with no resize/re-encode step, unlike the rest of the asset pipeline's already-processed sources.
  A future pass should downscale/re-encode it at copy time (the same treatment other oversized
  sources have gotten historically) rather than shipping a 17MB PNG for a small on-screen icon.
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
