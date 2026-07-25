*Part of [UI Design — As-Built](../ui-design.md).*


## 13. The build modal (3D build prototype)

A client-only prototype of a "compose a Build order" UI: a bottom-bar **Build** button opens two
coordinated modals — a right-side **Building modal** (browse/drag buildable things) and a
center-top **Parking-space modal** (a free-drop staging area with a live cost total). Nothing here
sends a command to the server; it exists to prove out the interaction and 3D-model plumbing ahead
of a real `BuildUnit`/`BuildWorkers`/`BuildTransport` wiring. All source lives under
`src/hud/build/`.

### 13.1 Data model — live build data in the catalog

The UI `Catalog` (`src/engine/types.ts`) gained two fields feeding this modal (and, incidentally,
the map's unit hover tooltip — see [§4.4](./04-map-viewport.md)):

```ts
interface ResourceCost { crystal: number; gas: number }

interface BuildableUnitDef {   // one unit a building track can build — SELF-CONTAINED
  unitDefId: UnitDefId         // bare model-registry id, e.g. 'siegetank' (not the wire id)
  name: string                 // printed name, e.g. 'Siege Tank'
  cost: ResourceCost
}

interface BuildingTrack {      // one of a race's three Build-order tabs
  track: 'FIRST' | 'SECOND' | 'THIRD'
  buildingName: string         // the track's own building's printed name, e.g. 'Barracks'
  units: BuildableUnitDef[]    // ordered by the unlocking building's level (BLG-BG-050)
}

interface RaceBuildCosts { worker: ResourceCost; transport: ResourceCost; base: ResourceCost }

interface Catalog {
  // ...existing fields (§6)...
  buildTracks: Record<Race, BuildingTrack[]>
  raceBuildCosts: Record<Race, RaceBuildCosts>
}
```

`BuildingTrack`/`BuildableUnitDef` are deliberately **self-contained** (name + cost live on the
unit entry itself, not just an id to cross-look-up) because the two id spaces disagree: live
mode's `Catalog.units` is keyed by the raw wire unit id (`'terran_siege_tank'`), while
`BuildableUnitDef.unitDefId` is the bare model-registry id (`'siegetank'`) — the same id space
`src/scene/map/tokens/unitModels.ts`'s `UNIT_MODEL_DEFS` keys on, so the modal can resolve a 3D
model directly with no reconciliation step.

**Live projection** (`src/live/projection/projectCatalog.ts`):
- `projectBuildTracks(catalog)` groups `catalog.raw.buildings` by race, then by track, sorted by
  building `level`; each building's `unlocksUnit` resolves to a `BuildableUnitDef` via
  `wireUnitTypeToDefId` + the unit's printed name/cost. A track's own tab label is its
  lowest-level building's printed name (e.g. Terran FIRST is always "Barracks" regardless of how
  many levels are actually built). Degrades gracefully: an unresolvable `unlocksUnit` is skipped,
  a race with nothing on a track omits that track — never throws.
- `projectRaceBuildCosts(catalog)` reads each race's worker/transport/base cost straight off the
  catalog's `RaceDefJson` accessors.
- Both funnel wire `{mineral, gas}` costs through `toResourceCost` — **`mineral` → `crystal`**,
  the same rename used everywhere else in the projection — degrading a missing cost to `{0, 0}`
  rather than throwing.

**Mock fixture** (`src/engine/fixtures/catalog.ts`) mirrors the same shape by hand, so mock mode
exercises the identical modal code path with hand-authored data instead of a live catalog.

### 13.2 Opening the modal — the bottom-bar Build button

`src/hud/bottom/BuildableUnits.tsx` (§3) gained a dedicated **Build** button, sitting alongside
its existing tile grid rather than repurposing a background click — this keeps the per-tile
live-mode drag (`useUnitBuildDrag`, unrelated hookup-Phase-3 functionality) from ever being
intercepted. The button calls `buildStore.openOverlay()`; `<BuildOverlay>` is mounted as a sibling
of the tile grid and renders nothing while `buildStore.open` is `false`.

### 13.3 The two modals

`BuildOverlay.tsx` is the single mount point: when open, it renders **both** modals together
(they open/close as a pair) inside one `<BuildDragProvider>` (§13.4), each hosted in its own
`<Modal>` (§3's reusable modal) with an explicit placement override:

| Modal | Placement | Content |
|---|---|---|
| Building modal (`BuildingModal.tsx`) | far-right, `top: 7vh; right: 1.5vw; width: 26vw; height: 85vh` | Two flat-purchase tiles (Worker, Transport) up top, then a Units section: a three-way track-tab selector (one tab per building type) with the selected track's units below as draggable 3D tiles |
| Parking-space modal (`ParkingSpaceModal.tsx`) | center-top, `top: 2.5vh; left: 31vw; width: 38vw; height: 42vh` | A free-drop area (`<ParkingCanvas>`) where dragged tiles land at their exact release position, plus a live crystal/gas cost strip below it |

Both `<Modal>`s pass `dismissOnClickAway={false}` and `dismissOnEscape={false}` (§3's new opt-out
props, §13.6) — clicking the map behind them, or clicking one modal while the other is open, never
closes either; only each modal's own `×` (which calls the same `buildStore.closeOverlay`) does.

**Building modal** (`BuildingModal.tsx`): the local player's race (`RACE_BY_SLUG[leaderSlug]`,
resolved from their own `heroArt`) selects which of `catalog.buildTracks[race]`'s three tracks are
shown. `buildStore.selectedTrackIndex` (reset to `0` on every open) picks the active tab; the
other two tracks' tabs render smaller and greyed, each clickable to switch. A track tab shows its
building's marker jpg (`buildingMarkerArt(leaderSlug, file)`, resolved via
`buildTrackIcons.ts`'s `buildingMarkerFile(buildingName)`) alongside a text label — the label is
always shown regardless of whether the art decodes, since `base.jpg`/marker jpgs are git-lfs
placeholders in this dev environment (§13.7). Every buildable thing — the two flat tiles and each
track's units — renders as a `<ModelTile>` (§13.5).

**Parking-space modal** (`ParkingSpaceModal.tsx`): `<ParkingCanvas>` is the one shared `<Canvas>`
rendering every `buildStore.items` entry as its real 3D model at its exact normalized `(x, y)`
drop position (no snapping) — `x` maps across world X, `y` (screen-vertical) maps onto world Z
depth so drops read as laid out on a receding ground plane. Clicking a placed model removes it
(`buildStore.removeItem`); the modal's own **Clear** button empties the whole cart
(`buildStore.clearItems`, disabled when empty). Below the canvas, a cost strip shows the shared
`resourcemarkers.jpg` art plus the live `crystal`/`gas` totals from `buildCost.totalCost` — see
§13.4.

### 13.4 State, composition, and cost — the pure/reactive split

Mirrors the resource-modal precedent (`resourceLayout.ts` + component): the reactive zustand store
is a thin wrapper around pure, unit-tested functions.

- **`buildStore.ts`** (zustand): `open`, `selectedTrackIndex`, and `items: PlacedItem[]` (the
  cart). `openOverlay` always resets the tab to track 0 for a predictable initial view but
  deliberately does **not** clear `items`, so reopening keeps whatever was composed.
- **`buildComposition.ts`** (pure, unit-tested): `PlacedItem { id; kind: 'worker'|'transport'|
  'unit'; unitDefId?; x; y }` with `x`/`y` normalized `0..1` within the parking area (resolution-
  independent). Immutable mutators (`addPlacedItem`/`removePlacedItem`/`movePlacedItem`, each
  returning a new array), a monotonic module-counter id generator (`nextPlacedItemId`, no RNG),
  `dropPositionInRect` (hit-tests a release against a drop rect, normalizing the hit or returning
  `null` for a miss/snap-back), and `placedItemsToBuildItems` (projects the cart onto the
  `BuildItem[]` shape `buildCost.ts` sums).
- **`buildCost.ts`** (pure, unit-tested): `unitCostFromTracks` looks a unit's cost up across every
  track (an unrecognized id degrades to `{0, 0}`, never throws); `itemCost`/`totalCost` resolve and
  sum a cart's cost against `RaceBuildCosts`/`BuildingTrack[]` — agnostic to whether that data came
  from the live projection or the mock fixture.

### 13.5 3D model resolution

`buildModels.tsx`'s `ModelView` is the single place a "thing to build" (`worker` / `transport` /
a specific unit) maps onto a rendered mesh, shared by both the draggable source tiles
(`ModelTile.tsx`, one tile = one mini `<Canvas>`) and the parking-space pieces
(`ParkingCanvas.tsx`) — so the same model renders for the same thing in both places:

- **Units**: the per-unit `.obj` via `unitModelUrl`/`unitModelScale` (the exact resolver the map's
  unit tokens use, §4.4), painted the owner's faction color by the shared `<UnitModel>` component.
- **Workers**: rendered as the race's own builder unit (`scv`/`probe`/`drone`) via the same
  `<UnitModel>` path, with a corrective `WORKER_MODEL_SCALE = 0.074` — the worker `.obj`s are flat
  marker discs (~1.9 wide × 0.1 tall), not standing figures, so `useUnitModel`'s height
  normalization would otherwise inflate their width ~19×; the correction brings a worker back to a
  unit-token-sized flat coin on the ground.
- **Transport**: the shared `coin8.obj` transport coin (`useTransportModel`), painted a **solid**
  faction-color material rather than textured — the per-leader `transport.jpg` is a git-lfs
  placeholder in this environment and a solid coin needs no texture load. Stood upright (on its
  edge) rather than lying flat, since flat it would read as an indistinguishable sliver next to the
  flat worker marker.

`BuildLights` (ambient fill + one key directional + a weaker fill) is a small shared light rig used
by every modal `<Canvas>` so all three model families read consistently.

### 13.6 Drag-and-drop — the cross-portal free-placement drag

The building modal's tiles and the parking modal's drop area live in **separate** `<Modal>`
portals, and the drag sources themselves are heterogeneous — the worker/transport tiles are plain
DOM, but a unit tile's model renders inside its own R3F `<Canvas>` (no DOM ghost can be a sibling
of a mesh). Rather than a per-source hook, one shared controller owns it:

- **`buildDragApi.ts`**: the `BuildDragContext`/`useBuildDrag()` context — `startDrag(payload,
  clientX, clientY)` is the whole surface every source calls (a DOM `onPointerDown` or an R3F
  mesh's).
- **`BuildDragContext.tsx`** (`<BuildDragProvider>`): owns the one floating DOM ghost and the one
  set of `window` pointermove/pointerup listeners. The continuous pointer position is written
  imperatively to the ghost's `style.transform` (never per-move React state, per the repo's
  continuous-values-in-refs rule); only the discrete `dragging` boolean is React state. On release
  it hit-tests against the parking drop area's **live** rect and, on a hit, calls
  `buildStore.addItem` with the normalized position; a miss (or no parking modal mounted) just
  snaps back — nothing is placed.
- **`parkingDropTarget.ts`**: a tiny module-singleton bridging the two portals — the parking modal
  registers its drop `<div>` on mount (`setParkingDropElement`); the drag controller reads its
  current `getBoundingClientRect()` on release (`getParkingDropRect`). A reduced, single-target
  analog of `common/dnd/snapRegistry.ts`'s live-rect-at-resolve approach — a full registry would be
  over-engineering for the one drop area this prototype needs.

### 13.7 Asset pipeline additions

`scripts/prep-assets.mjs` gained four new per-leader/shared copy steps feeding this feature (see
also [§4.4](./04-map-viewport.md) for the base-marker asset, which is the same family):

| Asset | Source | Public path | Manifest |
|---|---|---|---|
| Base marker | `main/<race>/<leader>/marker/modules/base.jpg` | `markers/bases/<leader>.jpg` | `src/scene/map/tokens/baseMarkerAssets.ts` |
| Faction worker icon | `main/<race>/<leader>/marker/special/worker.jpg` | `markers/workers/<leader>.jpg` | `src/hud/build/buildAssets.ts` |
| Building-type marker | `main/<race>/<leader>/marker/buildings/<file>.jpg` | `markers/buildings/<leader>/<file>.jpg` | `src/hud/build/buildAssets.ts` |
| Resource-cost strip | `main/shared/marker/planetary/resources/resourcemarkers.jpg` | `markers/planetary/resources/resourcemarkers.jpg` | `src/hud/build/buildAssets.ts` |

The faction-worker namespace is deliberately **new** (`markers/workers/`), distinct from the
pre-existing shared `markers/special/worker.png` the compact resource panel already uses (§3) —
the two are unrelated art, copied by separate steps. Building-marker filenames are verified
identical *within* a race (both terran leaders print the same 8 filenames, etc.) but are still
copied **per leader** rather than deduped to one shared file, so `buildingMarkerArt`'s public path
stays keyed the same way every other per-faction asset family in this codebase is
(`<leader>/<file>`).

### 13.8 Known limitations / not yet real

- **Prototype only — no server commands.** Nothing in this feature calls `EngineClient.sendCommand`
  or produces a `BuildUnit`/`BuildWorkers`/`BuildTransport`/`PurchaseBuildingOrModule` command; the
  cart lives entirely in the client-only `buildStore` and is discarded on close/reload. Wiring a
  real command is future work — see [§10](./10-known-limitations.md).
  See [§10](./10-known-limitations.md) for the standing note.
- **No per-item reposition UI.** A placed item can be removed (click) but not dragged again to a
  new position within the parking space once dropped — only the initial drop position is settable.
- **No per-track building-purchase affordance.** The modal drags *units* out of a track; there is
  no tile for purchasing the building itself (`PurchaseBuildingOrModule`) or its module slots.
- **Marker/base art needs a real LFS checkout.** In this dev environment `base.jpg` and the other
  per-leader marker jpgs referenced above are git-lfs placeholder text files that don't decode —
  every token that uses them (`BaseMarker`, `TrackTab`, the parking cost strip) has an explicit
  text/color fallback (§4.4, §13.3) so the prototype still reads correctly with placeholder art;
  real art requires an LFS-populated `prep-assets` run.

---

[← 12 · The live map](./12-live-map.md) · [Overview](../ui-design.md)
