*Part of [UI Design — As-Built](../ui-design.md).*


## 10. Known limitations / future work & TODO seams

Every deliberate seam is marked in source with a `TODO` comment; the significant ones:

| Seam | What's stubbed | Where |
|---|---|---|
| Command dispatch | `EngineClient.sendCommand` logs and no-ops; token drops mutate `gameStore` directly instead of going through a command | `src/engine/mockClient.ts`, `src/scene/map/Planet.tsx` (`onDrop`), `src/scene/controls/useDragToken.ts` |
| Event reconciliation | `subscribeEvents` yields nothing; `gameStore.moveUnitGroup` is explicitly commented as a prototype-only optimistic mutation pending real event-driven reconciliation | `src/engine/EngineProvider.tsx`, `src/state/gameStore.ts` |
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

**New Iteration 2 items** (still relevant post-2.1 except where noted):

- **Z-axis marker "black-key" approach is a UV crop, not a real chroma-key**: like the planet face
  texture (§4.2 item 3), the yellow z-axis marker avoids sampling its source JPG's black background
  by cropping via UV `repeat`/`offset` (`Z_AXIS_TEX_INSET`) rather than a luminance/alpha shader.
  This works because the current art (`yellow.jpg`) is a single fixed asset with a known, centered
  half-circle; a future marker color/art with a different border margin would need the inset
  recalibrated (or a real shader key) rather than working automatically.
- **Live-browser visual sign-off still pending for Iteration 2 / 2.1**: this doc, the fixture/unit
  tests, and `npm run build`/`lint`/`test` are all green, but no fresh screenshots of the running
  app with the new areas/z-axis markers/order-marker art/hand/resource panel/hero art exist yet in
  [`../agents/verification/`](../../agents/verification/) — the ones there predate both Iteration 2
  and Iteration 2.1's further changes, and no longer reflect the current layout (see the
  resolved-label-bleed note above). Calibration constants tuned by inspection
  (`AREA_SNAP_RADIUS_FRAC`, `ORDER_HEX_LOCAL`, `ORDER_MARKER_SCALE`, `Z_AXIS_STUB_FRAC`,
  `Z_AXIS_TEX_INSET`) should be re-checked against a live render before treating them as final —
  Iteration 2.1 fixed the z-axis rotation's *formula* by inspection/math, not by comparing against
  a live render either.

**Other known gaps, consistent with the plan's explicit out-of-scope list**
([`08-open-questions-and-risks.md`](../../agents/tasks/implementation-init/08-open-questions-and-risks.md) §4): no responsive/mobile layout (desktop-landscape only,
target minimum ~1280×720); no accessibility investment beyond basic `aria-label`s/roles; no
animations tied to real server events (there are none yet to animate); the production build emits
one ~1.2MB JS chunk with no code-splitting (flagged by Vite's own build warning, not yet addressed).

---

[← 9 · Testing](./09-testing.md) · [Overview](../ui-design.md)
