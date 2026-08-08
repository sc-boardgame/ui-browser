*Part of [UI Design — As-Built](../ui-design.md).*


## 4. The 3D map viewport

### 4.1 Camera

`src/scene/camera/CameraRig.tsx` mounts a drei `<PerspectiveCamera makeDefault>` with:

| Constant | Value | Meaning |
|---|---|---|
| `CAMERA_FOV_DEG` | `40` | Vertical FOV |
| `CAMERA_TILT_DEG` | `60` | Fixed downward tilt from horizontal — **never changes**, no tilt/pitch control exists |
| `CAMERA_OFFSET` | `{ y: 9, z: 5.2 }` | Base eye offset direction from the look-at target at azimuth 0 (normalized in the controller; encodes the tilt) |
| `CAMERA_MIN_DISTANCE` / `CAMERA_MAX_DISTANCE` | `4` / `22` | Dolly clamp |
| `CAMERA_DEFAULT_FOCUS_DISTANCE` | `15` | Both the bootstrap distance and the distance eased to on planet-click focus (tuned during Phase 7 — see §8) |

All camera math is imperative, in `src/scene/camera/cameraController.ts`'s
`createCameraController(initialTarget, bounds)`, which returns a `CameraController` object holding
`target: THREE.Vector3`, `distance: number`, and `azimuth: number` as mutable fields (not React
state). `CameraRig` computes the `<PerspectiveCamera>`'s `position` prop directly from
`ctrl.target + ctrl.offsetDir * ctrl.distance` every render, and re-applies it imperatively every
frame via `useFrame(() => ctrl.update())`. `distance` (zoom) and `target` (pan) change as before;
`offsetDir` is no longer a fixed unit vector — see **right-drag rotation** below.

**Right-drag rotation** (iteration5 doc 08): press-and-hold the **right** mouse button and drag
horizontally to orbit the camera around the map — azimuth (compass direction) only, **tilt stays
fixed**. `src/scene/controls/usePanZoom.ts` installs a `pointerdown` listener (filtered to
`e.button === 2`) directly on `gl.domElement` — not an R3F prop on `<GroundPlane>` — because some
meshes above it (`OrderSlots.tsx`) call `stopPropagation()` on pointerdown for any button; `window`
`pointermove`/`pointerup` drive the drag itself, mirroring the left-button pan. Horizontal travel
only: `dx * ROTATE_DRAG_SENSITIVITY` (`sceneConstants.ts`) becomes an azimuth delta
(`scene/lib/orbit.ts`'s `azimuthDelta`); vertical travel is ignored (that would be tilt). The
canvas's native `contextmenu` is suppressed so right-click doesn't pop the browser menu (scoped to
the canvas element — the DOM HUD keeps its normal right-click). `cameraController.ts`'s
`rotateBy(deltaRadians)` adds to `azimuth` (wrapped into `[-π, π)` via `orbit.ts`'s `wrapAzimuth`)
and re-derives `offsetDir` by rotating the frozen base direction about world Y
(`orbit.ts`'s `rotateOffsetDir`, Y component invariant by construction — the actual code-level
statement that tilt never changes). A double-right-click on (near-)empty travel calls
`resetView()`, snapping azimuth back to 0 — not persisted (a page reload always starts square-on;
see doc 08 §5.2). Pan, zoom-toward-cursor, and click-to-focus all keep working at any azimuth
unchanged (they raycast through the LIVE camera, no screen-axis assumption); planet face art and
map tokens rotate WITH the board, which is intended — see `cameraController.ts`'s header for the
full "fixed-angle contract" as it stands after this change.

**Focus easing**: setting `uiStore.focusTarget = { x, z }` drives a camera pan-to-point.
`CameraRig` consumes it in a `useEffect`, calls `ctrl.focusOn(point)`, and clears the store field
immediately (so re-triggering on the same point re-fires). `focusOn` first adjusts the raw point
via `insetAdjustedTarget` (see below), then `ctrl.update()` lerps `ctrl.target` toward it every
frame at `CAMERA_FOCUS_LERP = 0.12` until within `FOCUS_ARRIVED_EPS_SQ = 0.0004` (squared world
units), at which point it snaps exactly and clears `ctrl.focus`. **Planet-click-to-focus was removed**: it conflicted with
click-to-place-order (a planet click is now exclusively for order placement — see
[`12-live-map.md`](./12-live-map.md) §12.4.5 and `src/live/liveGestures.ts`'s `handlePlanetClick`,
which no longer passes a "Focus planet" chooser row either), so nothing currently sets
`focusTarget`. `Planet.tsx` still discriminates a click from a drag-pan via the same
pointerdown/pointerup travel-distance check as before (`CLICK_TRAVEL_THRESHOLD_PX`) — only what a
resolved click *does* changed. The focus mechanism itself (`uiStore.focusTarget`/`CameraRig`'s
consumer effect) is kept in place, unused, as infrastructure for a future non-planet-click focus
trigger.

**Inset-adjusted focus**: `insetAdjustedTarget` (in `cameraController.ts`) reads `--rail-w`,
`--topbar-h`, `--bottom-h` straight off `getComputedStyle(document.documentElement)` and computes
where the *visible* map region's center is in screen space, then works backward (via the same
`panDelta` helper used for board dragging) to find the world-space target that puts the clicked
planet at that visible center rather than the raw viewport center — so focusing a planet doesn't
put it under the left rail or bottom bar.

### 4.2 Planet model pipeline

1. **Direction → model selection** (`src/scene/constants.ts`'s `worldModelUrl(directions)`): each
   planet's `PlanetState.directions: Direction[]` (`'U'|'D'|'L'|'R'`) is filtered/ordered against a
   fixed `['U','L','R','D']` order and joined into a filename, e.g. `['L','R'] → /assets/models/WorldLR.obj`.
   Only combos with a real `.obj` file exist (`LR, UD, UL, UR, ULD, ULR, LRD, ULRD`); there is no
   single-direction dead-end variant, so a planet with one real route needs a 2/3-way model with one
   or more unconnected "dead" stubs — **every one of the current (Iteration 2) fixture planets does
   this**: `erebusstation` (`WorldLR.obj`, only `R` is a real connection), `vyctorv` (`WorldLRD.obj`,
   `L`/`R` real, `D` dangling), `tarsonis` (`WorldULD.obj`, `L`/`D` real, `U` dangling), `bhekarro`
   (`WorldUD.obj`, only `U` real). Dangling stubs are exactly where a z-axis marker can be flagged
   (§4.4). `PlanetMeta.modelOverride` exists in the type for pinning a specific model (e.g. a moon
   variant) but **is not used by any fixture** — every planet's model is derived from `directions`.
2. **Loading + splitting** (`src/scene/map/useWorldModel.ts`): `useLoader(OBJLoader, url)` parses
   the OBJ (R3F caches by URL). `getSplitModel` then splits the single parsed geometry into
   `topGeo` (triangles whose face normal has `y > 0.5`, i.e. the disc top + stub tops) and `restGeo`
   (the block sides/bottom), and **memoizes the split result in a module-level `Map<url, SplitModel>`**
   — every planet using the same direction-combo shares one pair of `BufferGeometry`s; the split
   happens once per distinct URL, not once per planet.
3. **Texturing + black-background handling** (`src/scene/map/Planet.tsx`): the planet's 2D face art
   (`catalog.planetsMeta[id].faceArt`, a 1024² JPG with the disc inscribed in a black square) is
   loaded once per `<Planet>` with a raw `THREE.TextureLoader` inside a `useEffect` (StrictMode-safe:
   a `disposed` flag guards a late-arriving load after unmount, and the texture is disposed on
   cleanup). It's applied only to `topGeo` via a shared `MeshStandardMaterial`; `restGeo` gets a flat
   `STUB_MATERIAL_COLOR` (`#0a0d13`) material. Because the model's own top-face UVs map the disc art
   onto the disc and push the black corners onto the stub tips / off the visible disc, **no
   luminance/chroma-key shader is used** — this is "option 1" (geometry/UV crop) from the plan,
   confirmed sufficient by inspection; `BLACK_KEY_LUMINANCE_THRESHOLD` exists in `constants.ts` as an
   unused fallback constant for a shader-key approach that was never needed.
4. **No client-drawn name label (Iteration 2)**: the planet's name is now baked directly into the
   `faceArt` JPG (e.g. "Bhekar Ro" is painted on `bhekarro.jpg`), so `<Planet>` no longer renders a
   drei `<Text>` label at all — `name` is still passed into the component and set as the `<group>`'s
   `name` (for three.js object identification / cursor affordance), but nothing draws it. This
   removes the label-bleed-at-zoom issue the Iteration-1 doc used to flag (see §10). The planet's
   own **art→planet-local transform** — needed for every per-area/order-marker snappoint computed
   against the art (§4.4) — was calibrated as `x = u, z = −v` (`src/scene/map/areas.ts`'s
   `artToLocal(u, v, scale)`; art space `u` = image-right, `v` = image-up; planet-local `+Z` is
   toward the camera, so image-up correctly maps to local `−Z` = "back", matching the `U → −Z`
   convention in `DIRECTION_AXIS`).

### 4.3 Coordinate system

World plane is **XZ, Y up** — matches the OBJs (Blender Y-up exports, `y ∈ [0, 0.2]`), so no axis
remapping. World scale is read from the model, not guessed: `PLANET_DISC_RADIUS = 1.7`,
`STUB_REACH = 2.5` (both in `src/scene/constants.ts`, sourced from `WorldULRD.obj`'s vertex bounds).

```ts
// src/scene/constants.ts
DIRECTION_AXIS: Record<Direction, {x,z}> = {
  U: { x: 0, z: -1 },  D: { x: 0, z: 1 },
  L: { x: -1, z: 0 },  R: { x: 1, z: 0 },
}
GRID_SPACING = 2 * STUB_REACH   // = 5, so neighbor stubs meet in the middle
gridToWorld(col, row) => { x: col * GRID_SPACING, z: row * GRID_SPACING }
```

Fixtures store planets in integer grid coordinates (`PlanetState.pos`); `gridToWorld` is the only
place grid→world conversion happens. If a model's authored stub orientation doesn't match the
fixed `DIRECTION_AXIS` convention, `PlanetState.rotationY` corrects it per-planet rather than
editing geometry — none of the current fixtures need this (`rotationY` is unset everywhere).

### 4.4 Tokens & attachments

Most planet attachments are primitive `three` meshes, but several use real models/textures instead
of a flat color: the z-axis marker (Iteration 2 — a **textured** `CircleGeometry` half-disc with a
real JPG mapped onto it), **as of Iteration 2.1, the order marker** — no longer a flat-colored
primitive prism, it's now the real `hexagon.obj` model (the plan's optional asset set F, unused
until this fix) textured with the real Terran order-marker art (see the table below), the **unit
group** token (a real per-race `.obj` model painted the owner's faction color, no texture — see the
table row below), and, as of the building-modal task, the **base marker** — a real `square.obj`
slab textured with the owning player's per-leader `base.jpg` (see the table row below).
`public/assets/models/` contains the four `World*.obj` variants the current fixtures reference
(`WorldLR.obj`, `WorldLRD.obj`, `WorldULD.obj`, `WorldUD.obj` — see §4.2 item 1) plus `hexagon.obj`
and `square.obj`; `public/assets/models/units/` holds the 35 per-race unit `.obj` models (see the
table row below).
Sizes are derived from `PLANET_DISC_RADIUS` in `src/scene/sceneConstants.ts` (the order marker's
uniform scale, `ORDER_MARKER_SCALE`, is likewise derived from it — see below). Iteration 2
subdivides each planet's face into `areaCount` (2/3/4)
areas — the dividers are baked into the art, never drawn by the client — and lays out attachments
against per-area centroids and other calibrated art-space points rather than the old fixed Z-bands:

| Token | Component | Shape | Draggable |
|---|---|---|---|
| Area anchor + drop target | `src/scene/map/AreaMarkers.tsx` | Subtle ring at each area's centroid (`src/scene/map/areas.ts`'s `areaSnappoints`); registers one `DropTarget` per area | N/A (drop surface) |
| Route marker anchor + placeholder token | `src/scene/map/RouteMarkers.tsx` | Hex ring at the world-space midpoint of every real connection (`src/scene/map/routes.ts`'s `routeSnappoints`); registers one `DropTarget` per snappoint (**iter. 3, A5** — `kind: 'slot'`, accepts `'routeMarker'`) and renders a `RouteMarkerToken` for every `gameStore.routeMarkers` entry currently pointing at it | **Yes, as of iter. 3** — the placeholder token dragged onto/off a route snappoint |
| Order marker (stacked) | `src/scene/map/tokens/OrderSlots.tsx`'s `OrderMarkerStack` | **Iter. 2.1**: the real `hexagon.obj` model (a thin hexagonal prism), textured with the real Terran order-marker art (build/mobilize/research/special-order JPGs keyed by `OrderSlot.kind`), scaled up by `ORDER_MARKER_SCALE`; no longer owner-tinted — the art itself conveys the order type. All of a planet's order markers still pile at ONE exact planet-local point (no radial spread), differing only in `+Y` per `orderStackY`. **Iter. 3, A2**: `ORDER_MARKER_SCALE` trimmed slightly (`disc·0.30 → disc·0.27`) and `ORDER_HEX_LOCAL` nudged right + slightly down (`{u:-0.58,v:-0.6} → {u:-0.5,v:-0.64}`). **Reveal flip + leader-aware orientation** (see §4.4.1 below): revealing an order now animates a physical flip instead of an instant texture swap, and a face-down marker's rest pose is leader-aware | No (static placeholder) |
| Unit group | `src/scene/map/tokens/UnitGroupTokens.tsx` + `UnitModel.tsx` | **Real per-race `.obj` model, one per UNIT** (replaces the deleted `UnitChip.tsx` box+count chip): `useUnitModel.ts` loads the OBJ (`useLoader(OBJLoader)`), merges its mesh geometries, and bakes `unitModelGeometry.ts`'s `unitModelTransform(bounds, UNIT_MODEL_HEIGHT)` — scaled to `UNIT_MODEL_HEIGHT` tall, centered on X/Z, base at y=0 — caching the final geometry per-url in a module `Map` (same pattern as `useWorldModel.ts`). `UnitModel.tsx` renders that geometry with a solid `meshStandardMaterial` painted the owner's FACTION color (from `ownerColor.ts`'s `makeOwnerVisuals`, not the old seat-based tint — the OBJs ship no usable textures). **[D1] No count label**: a `UnitGroup` with `count: N` is expanded by `tokens/unitInstances.ts`'s `expandUnitInstances` into N individual unit instances (one per `<UnitModel>`), so a group of 3 marines renders three separate marine models rather than one model plus a "3" — the unit count is now conveyed purely by how many models are on the ground. The specific model per instance comes from `UnitGroup.unitDefId` through `tokens/unitModels.ts`'s `unitModelUrl(unitDefId, race)` (35 known def ids → `/assets/models/units/<id>.obj`; an absent/unrecognized id — e.g. live mode, which doesn't send one yet — falls back to the owner's race-representative model: marine/zealot/zergling). Positioned at its own area's centroid — **iter. 2.1**: real per-area membership via `UnitGroup.areaIndex` (see below), not round-robin display. **Iter. 3, A4** / **[D1]**: ALL unit instances sharing an area (across possibly multiple groups) cluster together in one die-pip pattern (`clusterOffsets(totalInstances, UNIT_MODEL_SPACING)`, see below) instead of spreading in a single overflowing row; `UNIT_MODEL_SPACING = UNIT_MODEL_HEIGHT * 0.9` (`sceneConstants.ts`) replaces the old `UNIT_TOKEN_SIZE`-derived spacing so adjacent standing models don't overlap. Dragging stays at GROUP granularity (gameStore has no per-unit model): a pointer-down on any instance starts the drag for its group, and all of that group's instances hide (the floating copy in `<DragLayer/>` shows one representative model, no count) until the drag resolves. **Hover name tooltip** (see §4.4.2 below): hovering one instance shows its resolved unit name in a small pill above it | **Yes** — the one draggable in-area token type |
| Base marker | `src/scene/map/tokens/BaseMarker.tsx` | **Real `square.obj` slab** (see §4.4.3 below), rendered when `PlanetState.base` is set: a 2-sided textured token snapped to the base's own area centroid exactly like a unit token, sized `PLANET_DISC_RADIUS * 0.26` (`BASE_MARKER_SIZE`). Textured with the owning player's per-leader `base.jpg` (`baseMarkerAssets.ts`); falls back to a solid faction-color material (`FACTION_COLOR_BY_SLUG`) before the texture loads or if it never decodes | No (static) |
| Z-axis route marker + snappoint | `src/scene/map/tokens/ZAxisMarker.tsx` | **Textured** half-disc (`/assets/z-axis/yellow.jpg`), one per flagged dangling stub — **replaces the old `ConquestChip.tsx`, which is deleted**. **Iter. 3, B**: re-textured with authored UVs (no more black margin), repositioned so its flat edge caps the stub seam, and now also renders an anchor ring + registers a `'slot'`/`'routeMarker'` `DropTarget` + an initial `RouteMarkerToken`, exactly like a normal route snappoint (see below) | The half-disc itself: No. **Iter. 3**: its snappoint carries a draggable `RouteMarkerToken`, same as a real route |

- **Area subdivision & snappoints** (`src/scene/map/areas.ts`, unit-tested in `areas.test.ts`):
  `areaSnappoints(areaCount, discRadius)` returns one centroid per area in ART SPACE, scaled by
  `AREA_SNAP_RADIUS_FRAC = 0.44` and converted to planet-local via `artToLocal` (§4.2 item 4). Fixed
  per-count layouts: 2 areas = vertical split (index 0 left, 1 right); 3 areas = a "Y" with the stem
  down (index 0 = one big top wedge, 1/2 = bottom-left/right); 4 areas = quadrants (0=TL, 1=TR,
  2=BL, 3=BR). `AreaMarkers.tsx` renders one ring + registers one `DropTarget` (`kind: 'planet'`,
  id `` `${planetId}#area${index}` ``) per area — **this replaces the old single per-planet drop
  target**. **Iteration 2.1 — per-area unit membership is now a real data model, not a display
  trick**: `UnitGroup` gained an `areaIndex: number` field (`src/engine/types.ts`), and
  `UnitGroupTokens.tsx` renders each group at its own `areaIndex`'s centroid (an out-of-range value
  clamps defensively into range, but groups are never reassigned round-robin). This closes the
  Iteration 2 gap where area assignment was purely presentational while the store still only
  tracked planet-level membership — see §4.6 below and the fixtures in §6, which now seed
  `areaIndex` per group (two planets — `tarsonis` and `bhekarro` — have groups split across
  different areas). **Iteration 3, A3**: on **3-area planets only**, `CENTROIDS[3]` was pushed up
  (`{u:0,v:1},{u:-1,v:-1},{u:1,v:-1} → {u:0,v:1.25},{u:-1,v:-0.55},{u:1,v:-0.55}`) so the three
  markers (and the unit tokens riding them) sit higher on the face instead of crowding the area
  dividers; `CENTROIDS[2]`/`CENTROIDS[4]` are untouched.
- **Unit-token cluster layout** (`src/scene/map/tokens/clusterLayout.ts`, unit-tested in
  `clusterLayout.test.ts`, new in **Iteration 3, A4.2**): when multiple `UnitGroup`s share one
  area, `UnitGroupTokens.tsx` no longer spreads them in a single horizontal `rowOffsets` row (which
  could overflow the wedge) — it calls `clusterOffsets(n, step)`, a pure helper that lays out `n`
  tokens in a die-pip pattern **centered on the area centroid** (mean offset ≈ `(0,0)` for every
  `n`): 1 = center, 2 = side-by-side, 3 = a triangle (one above two), 4 = a 2×2 square (no center
  point), 5 = four corners + center, 6 = a 2×3 grid; `n ≥ 7` falls back to a row-major
  `ceil(sqrt(n))`-column grid, re-centered on its own actual mean so a partial last row still comes
  out symmetric. `step = UNIT_TOKEN_SIZE * 1.25`. The old `rowOffsets` helper (and its test
  coverage) was deleted along with the row layout it drove.
- **Route markers, now draggable** (`src/scene/map/routes.ts`, unit-tested in `routes.test.ts`):
  `routeSnappoints` places one marker anchor at the world-space midpoint between each connected
  pair's centers (exactly where their stubs meet, since `GRID_SPACING = 2·STUB_REACH`); an endpoint
  not present in `planets` (e.g. the excluded `moria`/`typhon`) yields no marker. `RouteMarkers.tsx`
  is a sibling of `<PlanetsLayer>` in `Scene.tsx` (a route spans two planets, so it isn't a planet
  child). **Iteration 3, A5**: every route snappoint now also registers a `DropTarget`
  (`kind: 'slot'`, `accepts: p => p.kind === 'routeMarker'`, mirroring `AreaMarkers`' pattern
  exactly, id == the snap's own id rather than a compound `planetId#area` id) and renders a small
  neutral `RouteMarkerToken` (a thin hex-prism placeholder mesh, `[PLACEHOLDER]` geometry/color —
  no real art this iteration) for every `gameStore.routeMarkers` entry currently pointing at it.
  Dragging one (`onPointerDown` → `setDrag({ kind: 'routeMarker', entityId, fromRoute })`) and
  dropping it near another route (or z-axis, see below) snappoint calls
  `gameStore.moveRouteMarker(markerId, toRouteId)` — same optimistic/TODO pattern as
  `moveUnitGroup`, same `DROP_SNAP_RADIUS` hit-test, no new hit-test logic. Placeholder markers are
  seeded via the optional `PlayerView.routeMarkers` field (§6) — one per real connection, plus one
  per `zAxisStubs` entry (see below) — so there's something to drag from the start.
- **Order-marker pile** (`src/scene/sceneConstants.ts`'s `ORDER_HEX_LOCAL`, calibrated in art space
  against the painted lower-left hexagon graphic, mapped to planet-local via `artToLocal`): every
  order marker on a planet shares that one `(x, z)`, stacked upward by
  `ORDER_MARKER_STACK_DY = 0.06` per marker (`src/scene/map/tokens/layout.ts`'s `orderStackY`) —
  an exact pile, not a spread row. **Iteration 2.1**: each marker is now the real `hexagon.obj`
  model (`public/assets/models/hexagon.obj`, its first mesh geometry cached module-level, the same
  pattern as `useWorldModel`'s split-geometry cache) uniformly scaled by `ORDER_MARKER_SCALE`
  (`src/scene/sceneConstants.ts`, derived from `PLANET_DISC_RADIUS`) and textured with the real
  Terran order art
  (`public/assets/markers/orders/{build,mobilize,research,specialorder}.jpg`, copied by
  `scripts/prep-assets.mjs`) keyed by `OrderSlot.kind` (an unrecognized/missing kind falls back to
  the neutral `specialorder.jpg`). The model's authored UVs pack both faces of the token onto the
  JPG, so the marker is no longer owner-tinted — the art conveys the order type. **Iteration 3,
  A2**: both calibration constants were nudged from the defect screenshot
  (`current-looks.png`) — `ORDER_HEX_LOCAL` moved right and slightly down
  (`{u:-0.58,v:-0.6} → {u:-0.5,v:-0.64}`, magnitudes still `< ~0.7` so the pile stays over the
  painted hexagon and inside the disc) and `ORDER_MARKER_SCALE`'s underlying half-width factor
  shrank slightly (`disc·0.30 → disc·0.27`).
- **Z-axis markers — orientation, seam placement, and route snappoints** (`src/scene/map/zAxis.ts`,
  unit-tested in `z-axis.test.ts`): the mockup's yellow half-circles are re-interpreted this
  iteration as z-axis **route** markers (not conquest chips — see the terminology note in §8's
  Iteration 2 summary) placed on `PlanetState.zAxisStubs` (a subset of `directions` with no
  connected neighbor). `zAxisMarkerTransform(d)` computes the planet-local offset and a
  `rotationY` so the textured half-disc's **round arc faces AWAY from the planet** (outward along
  the stub) and its flat edge faces the planet — matching the mockup. The yaw math itself
  (`rotationY = atan2(dx, dz) + π`, corrected in Iteration 2.1 to account for the base half-disc's
  arc bulging toward local −Z) is unchanged by Iteration 3 and remains unit-tested via `arcFacing()
  === DIRECTION_AXIS[d]`.

  **Iteration 3, Stream B** fixed the two remaining defects the Iteration-2.1 rotation fix didn't
  touch:
  - **B1 — texture/geometry alignment**: the old symmetric UV `repeat`/`offset` trim
    (`Z_AXIS_TEX_INSET`) sampled the WRONG half of `yellow.jpg` for a `thetaStart=π` half-disc's
    default UVs, so the geometry showed the image's solid-black top half instead of the painted
    bottom-half semicircle — "the black background showing" defect. The fix is **authored UVs**
    (`zAxisHalfDiscUVs(segments, inset)`, pure + unit-tested to land entirely inside the painted
    region): the half-disc's own vertices are mapped straight onto the image's painted semicircle
    (verified by opening the JPG — inscribed in the BOTTOM half, flat edge on the vertical midline,
    ~0.05 UV-unit black border), so the yellow fully fills the geometry with **no black margin**,
    independent of the JPG's border. `Z_AXIS_TEX_INSET = 0.06` still exists, now as the inset of the
    authored-UV semicircle's radius rather than a repeat/offset trim.
  - **B2 — seam placement**: the marker used to float near the stub tip at a hand-tuned fraction
    (`Z_AXIS_STUB_FRAC = 0.82` of `STUB_REACH`) rather than reading as a route endpoint. The fix
    treats the dangling stub as half of a real route: since `CircleGeometry(thetaStart=π,
    thetaLength=π)`'s diameter edge passes through its own centre vertex, the marker's **centre**
    (== its flat-edge midpoint) is placed exactly at `STUB_REACH` — the same seam a normal
    two-planet route's midpoint sits at (`GRID_SPACING = 2·STUB_REACH`) — with the arc bulging the
    remaining `Z_AXIS_MARKER_RADIUS` outward past the tip, capping the route the way a neighboring
    planet's disc edge would. `Z_AXIS_STUB_FRAC` was removed entirely (not retuned) as a result;
    unit-tested as "the flat edge lands at world `STUB_REACH` along `DIRECTION_AXIS[d]`".
  - **Iteration 3.1, Stream B2 — sized to actually cap the stub**: the seam-placement fix above got
    the marker's flat edge to the right *position*, but its *size* was still a guess
    (`PLANET_DISC_RADIUS * 0.36 ≈ 0.61`, diameter ≈ 1.22) — comparing a fresh screenshot
    (`iteration3/current-2.png`) against the figma target (`main-screen-figma.png`) showed the
    half-disc reading too small and detached from the stub, not like a route continuation. The fix
    derives the radius from the stub bridge's own geometry instead of tuning by eye: the World OBJ
    stub cross-section (`WorldUD.obj` etc.) spans `x ∈ [−1, 1]` at the `z = ±STUB_REACH` seam, i.e.
    the bridge is `2.0` world units wide where it terminates. A new constant,
    `STUB_BRIDGE_HALF_WIDTH = 1.0`, captures that half-width, and `Z_AXIS_MARKER_RADIUS` is now set
    to it directly (`Z_AXIS_MARKER_RADIUS = STUB_BRIDGE_HALF_WIDTH`) — so the half-disc's
    **diameter** (`2 · radius = 2.0`) exactly equals the bridge width. Combined with B2's
    already-flush seam placement (`k = 0`, unchanged), the half-disc now caps the stub bridge flush,
    reading as a neighboring planet's rounded edge rather than a small floating disc — screenshot-
    matched against the figma, and unit-tested in `z-axis.test.ts` (`Z_AXIS_MARKER_RADIUS` equals
    `STUB_BRIDGE_HALF_WIDTH`; the new diameter is asserted `> 1.6`, well past the old ~1.22 value, as
    a regression guard).
  - **B3 — route snappoints on z-axis stubs**: `zAxisSnappoints(planetId, stubs, world,
    rotationY)` now returns one **WORLD-space** snap per flagged stub, composed from the same
    `zAxisMarkerTransform` offset (single source of truth, shared with B2) via `world +
    rotateY(local, rotationY)` — the same local→world composition `AreaMarkers` uses. `ZAxisMarker`
    (a `<Planet>` child) registers one `DropTarget` per snap (`kind: 'slot'`, accepts
    `'routeMarker'`) plus an anchor ring and an initial `RouteMarkerToken`, reusing Stream A5's
    contract **verbatim** — the same placeholder route marker that snaps onto a normal route can be
    dragged onto a z-axis stub's snappoint and back.

  `ZAxisMarker.tsx` renders a `CircleGeometry(radius, 48, thetaStart=π, thetaLength=π)` with the
  authored UVs above, textured with `/assets/z-axis/yellow.jpg` (1024², no alpha) — still a
  **UV-space crop, not a luminance/chroma-key shader**, the same family of technique used for
  planet faces (§4.2 item 3), just retargeted from a repeat/offset trim to authored per-vertex UVs.

Owner colors now resolve through **faction**, not seat: `src/scene/map/ownerColor.ts`'s
`makeColorOf(players)` builds a `Map<PlayerId, heroArt>` once and returns a lookup closure calling
`factionColorFromHeroArt()` from `src/state/factions.ts` (identity is the LEADER SLUG — the basename
of `PlayerSummary.heroArt` — not `colorIndex`, so two players on the same faction render the same
color regardless of seating order; see §6). The same module also exports `makeOwnerVisuals(players)
=> (ownerId) => { color, unitModelUrl, race }`, used wherever a token needs the owner's race and
race-representative model url alongside their color (`UnitGroupTokens.tsx`, `DragLayer.tsx`) — see
the unit-group row above. (`palette.ts`'s `playerColor`/`raceColor` still exist and are used
elsewhere; the base marker's own fallback tint resolves through the faction registry too —
`FACTION_COLOR_BY_SLUG` — not `playerColor`/`raceColor`, see §4.4.3 below.)

#### 4.4.1 Order markers — reveal flip and leader-aware face-down orientation

Revealing an order (a slot transitioning from `kind: 'unknown'` to a revealed kind) no longer
instantly swaps texture and pose — it now animates a physical flip. `OrderSlots.tsx`'s
`OrderMarkerStack` gives each marker its own `<OrderMarker>` component that detects the
face-down→revealed transition per slot (comparing the current `kind` against the previous render's
via a ref) and, on that transition, runs a ~0.4s (`ORDER_FLIP_DURATION`) flip: a `useFrame` loop
slerps the mesh quaternion from the face-down rest pose to the revealed rest pose (both from
`orderMarkerAssets.ts`'s `orderMarkerPose`), swapping the texture at the ~90°, edge-on midpoint of
the interpolation (`t >= 0.5`) so the back→icon change is hidden inside the flip, the same way a
real card flip hides its face change. All interpolation state lives in refs advanced from
`useFrame`, never per-frame React state (the repo's continuous-values-in-refs rule — the same
idiom `DragLayer.tsx`/`CameraRig.tsx` use). Static (non-revealing) and already-revealed markers
render at their rest pose with no animation, unchanged from before.

The face-down rest pose is now **leader-aware**: `orderMarkerPose`/`orderMarkerFaceDownSpinY`
(`orderMarkerAssets.ts`) apply an extra in-plane 180° spin (about the cap's own normal, mesh-local
+Y) to leaders whose face-down back cap is asymmetric art that would otherwise read upside-down —
`ORDER_MARKER_FACEDOWN_INVERTED_BACK_LEADERS` currently lists every leader except Arcturus Mengsk,
whose back art is a near-rotationally-symmetric swirl the correction is invisible on (established
empirically from headless-Chromium screenshots of every leader's face-down marker side by side —
see that file's own doc comment for the full trail). The flip's two endpoints both read from
`orderMarkerPose`, so the animation and the static face-down orientation can never drift apart.

#### 4.4.2 Unit hover name tooltip

Hovering a unit-group token's 3D model shows its resolved unit name in a small pill anchored just
above it. `UnitModel.tsx` owns a per-instance `hovered` boolean (a discrete, presentation-only
concern — not lifted into `UnitGroupTokens`, which stays occupied with drag/layout only) and, when
hovered, renders the name via a drei `<Html>` positioned in already-scaled world units above the
model. The pointer handlers sit on the model's own scaled inner group and `stopPropagation`, so
hovering a unit doesn't also register as hovering the planet disc beneath it. The affordance is
opt-in per call site: passing no `name` prop (e.g. `DebugUnitTokens`' fixture tokens) skips the
handlers entirely, so tokens that never want a tooltip carry no dead hover state.

The display name itself is resolved by `tokens/unitDisplayName.ts`'s `unitDisplayName`, called with
a name map built once per catalog (`buildUnitNameMap`, keyed on `Catalog.buildTracks` — see
[§6](./06-data-contracts.md) and [§13](./13-build-modal.md)) — **not** `Catalog.units`, which is
keyed by a different id space in live mode (the raw wire id) than `UnitGroup.unitDefId` (the bare
model-registry id), so a lookup there missed for most units in both modes. Resolution order:
`buildTracks`' name map → `Catalog.units` as a secondary source → a prettified version of the bare
`unitDefId` itself (capitalized) → the neutral `'Unit'` only when `unitDefId` is genuinely absent
(e.g. a live-mode group that hasn't been given one yet). Never a generic race label (a prior
version's fallback the user explicitly didn't want).

#### 4.4.3 Base markers

A base is rendered on its planet as a real `square.obj` slab (`src/scene/map/tokens/BaseMarker.tsx`
+ `useBaseMarkerModel.ts`/`baseMarkerGeometry.ts`/`baseMarkerOwner.ts`/`baseMarkerAssets.ts`),
mounted by `Planet.tsx` whenever `PlanetState.base` is set. Placement: like a unit token, it snaps
to its own area's centroid — `Planet.tsx` looks the centroid up from the same `areaSnappoints`
array `UnitGroupTokens`/`AreaMarkers` already share, using `base.areaIndex ?? 0` (mock fixtures
don't carry a real area yet, so they land in area 0 rather than a planet-level float) clamped
defensively into the current area count. Sizing: `BASE_MARKER_SIZE = PLANET_DISC_RADIUS * 0.26` —
comfortably inside one area wedge, a touch larger than a single unit figure so it reads as "a base"
without covering the wedge.

**Geometry / two-sided texturing**: `square.obj`'s real `base.jpg` art is a front/back-PACKED
asset — one "landed" face stacked on a second "flipped" face in the same image, the same packed-
atlas shape `hexagon.obj`/the order markers already use. `useBaseMarkerModel.ts` trusts the model's
own authored UVs verbatim (centering + scaling the geometry only, a matrix transform that never
touches `uv`), so the slab's real top (+Y) and bottom (−Y) faces each naturally show their own
packed half — the "2 sides" requirement is met by real geometry, not a `DoubleSide` material trick
(the material is plain `THREE.FrontSide`; `DoubleSide` would render each face mirrored from behind
instead of letting the other, correctly-UV'd face show through the underside).

**Color fallback**: the material's base `color` starts at the owning player's FACTION color
(`FACTION_COLOR_BY_SLUG[leaderSlug]`, resolved from the base's `ownerId` via
`baseMarkerOwner.ts`'s `resolveBaseMarkerLeaderSlug` → `heroArt` → `leaderSlugFromHeroArt`) rather
than `MeshStandardMaterial`'s default white — while the texture is still loading (or on any
load failure), this reads as "a colored base token for this faction" instead of a jarring white
square. `base.jpg` is real art (a full-quality JPEG, per-leader — see
[`13-build-modal.md`](./13-build-modal.md) §13.5 for the sibling correction to the same false
"git-lfs placeholder" belief, which this asset never actually was), so in practice the fallback is
visible only for one frame while the texture loads. Once it loads, `color` resets to white so the
art shows its own true colors un-tinted.

### 4.5 Pan & zoom

`src/scene/controls/usePanZoom.ts` returns pointer handlers spread onto the invisible
`<GroundPlane>` (`src/scene/GroundPlane.tsx`, a 400×400 `y=0` mesh, `opacity: 0` but raycastable —
`visible={false}` would remove it from the raycast set, so transparency is used instead):

- **Drag-pan**: pointer-down on the ground grabs the ground-plane hit point; each `pointermove`
  (window-level listeners, not React events, so the drag continues even if the pointer leaves the
  canvas) recomputes the current hit and calls `ctrl.panGrab(grab, x, y)`, which translates
  `ctrl.target` by `panDelta(grab, cur)` — the point under the cursor stays under the cursor. Bails
  early if `uiStore.getState().drag` is set (a token drag owns the pointer — precedence documented
  in code as "token-drag > pan").
- **Wheel zoom**: a native (non-R3F) `wheel` listener on `gl.domElement`, `{ passive: false }` so
  `preventDefault()` can stop page scroll. `ctrl.zoomAt(x, y, deltaY)` computes
  `zoomedDistance(...)` (exponential, `ZOOM_WHEEL_SENSITIVITY = 0.0015`, clamped to
  `[CAMERA_MIN_DISTANCE, CAMERA_MAX_DISTANCE]`) and shifts `ctrl.target` via
  `zoomTargetShift(...)` so the world point under the cursor stays fixed (zoom-toward-cursor).
- **Bounds**: `src/scene/lib/mapBounds.ts`'s `computeMapBounds(planetPositions, MAP_BOUNDS_MARGIN)`
  (margin `6` world units, `src/scene/sceneConstants.ts`) gives an axis-aligned box; every pan/zoom
  target is clamped into it via `clampTarget`. `CameraControlProvider` recomputes bounds whenever
  `planetPositions` changes (keyed by a joined string of all `x,z` pairs) and re-centers the camera
  **only the first time** real planet data arrives, so a later fixture edit won't yank the view.

All of this math (`panDelta`, `zoomedDistance`, `zoomTargetShift`, `computeMapBounds`, `clampTarget`,
`screenToNdc`, `rayGroundIntersection`) lives in `src/scene/lib/` as pure, `three`-independent
functions, unit-tested directly (`ground.test.ts`, `mapBounds.test.ts`, `panZoom.test.ts`).

#### 4.5.1 Touch gestures (Iteration 13)

Every camera gesture above was mouse-only. Iteration 13 added touch spellings — and **each one maps
onto an existing camera call**, so the touch layer adds no capability the desktop lacks and removes
none. A gesture with no desktop equivalent would have been a redesign, which the iteration ruled
out.

| Fingers | Gesture | Translates to | Same call made by |
|---|---|---|---|
| 1 | drag | the existing `GroundPlane` pan path, unchanged | mouse drag |
| 2 | change in distance | `ctrl.zoomAt(midX, midY, syntheticDeltaY)` | the `wheel` listener |
| 2 | change in angle | `ctrl.rotateBy(...)` | the right-drag |
| 2 | double-tap | `ctrl.resetView()` | double-right-click |

`src/scene/lib/pinch.ts` is the pure recognizer (`pinchScale`, `pinchAngleDelta`, `pinchCentroid`,
`pinchScaleToWheelDelta`), DOM-free and unit-tested, mirroring `orbit.ts`'s discipline.
`src/scene/controls/useTouchGestures.ts` is the thin DOM layer, mounted by `MapViewport.tsx`.

`pinchScaleToWheelDelta` is the piece most likely to be wrong and is therefore extracted and pinned:
it converts a *multiplicative* pinch scale into the *additive* `deltaY` that `zoomAt` expects, as
the algebraic inverse of `zoomedDistance`'s exponential map (`deltaY = -ln(scale) /
ZOOM_WHEEL_SENSITIVITY`), so a pinch and a wheel notch of equal magnitude produce equal camera
distance change. Asserted against `ZOOM_WHEEL_SENSITIVITY` directly.

**`cameraController.ts` was not modified.** The gesture layer only calls its existing methods, so
the fixed-angle contract (tilt and dolly are not user-controlled) — load-bearing for
`stagingGroundPoint`, `combatSceneLayout` and every screen→world inverse in the app — is preserved
exactly.

Three constraints that are easy to lose and are each pinned by test:

- **A second pointer arriving while `uiStore.drag` or `placementStore.drag` is set starts no camera
  gesture.** Otherwise a second finger during a token drag zooms the map out from under the drag.
  This extends the existing "token-drag > pan" precedence to the touch path.
- **A second finger must not also drive the one-finger pan.** `usePanZoom`'s pan `onPointerDown` has
  no notion of another pointer already panning, and touch reports the same `button === 0` shape, so
  without a guard a genuine pinch would drive the stale pan *and* the new pinch/rotate transform
  from the same finger motion — visible jitter on every two-finger gesture. `useTouchGestures`
  exposes `isTwoFingerTouchActive()`, which the pan's move handler consults. This was found during
  implementation; it is not in the iteration plan.
- **iOS Safari fires `gesturestart`/`gesturechange`/`gestureend`** for two-finger gestures
  independently of Pointer Events, and would page-zoom on top of the map zoom. They are suppressed
  on the canvas.

Mouse behaviour is byte-identical: the `wheel` listener, the `button === 2` drag and the
`contextmenu` suppression are untouched. The touch layer *adds* a path; it replaces none.

`OrbitControls` from drei was considered and rejected — it would replace the whole hand-built
controller, whose fixed-angle contract and pan-bounds clamping are load-bearing.

### 4.6 Drag-and-drop + the drop-target registry

**Draggable**: `UnitGroup` tokens (`kind: 'unitGroup'`) and, **as of Iteration 3**, the placeholder
route-marker token (`kind: 'routeMarker'`, see §4.4's route-marker/z-axis bullets above). A token's
own `onPointerDown` calls `e.stopPropagation()` (so it doesn't also start a pan) and sets
`uiStore.drag`: `UnitGroupTokens.tsx` sets `{ entityId, kind: 'unitGroup', fromPlanet }`;
`RouteMarkers.tsx`/`ZAxisMarker.tsx` set `{ entityId, kind: 'routeMarker', fromPlanet: null,
fromRoute: marker.routeId }` — a route-marker drag originates at a route snappoint, not a planet,
hence the separate `fromRoute` field (`uiStore.ts`'s `DragState`, mirrored from
`src/scene/dnd/types.ts`'s `DragKind` union, which also gained `'routeMarker'`).
`DragLayer.tsx` picks which floating token to render via `switch (drag.kind)` — `'unitGroup'`
resolves the dragged group's owner visuals via `makeOwnerVisuals` and renders a floating `UnitModel`
(the same real per-race model component the on-planet token uses, per the unit-group row above —
still drags the same way, only the rendered token changed from the old box chip); `'routeMarker'`
looks up the marker in `gameStore.routeMarkers` and renders a floating `RouteMarkerToken` look-alike
instead (previously this branch didn't exist, so a `'routeMarker'` drag would have rendered
nothing).

**Orchestration** (`src/scene/controls/useDragToken.ts`, mounted once by `<DragLayer>`): a `useEffect`
keyed on `drag` installs `window` `pointermove`/`pointerup` listeners for the duration of the drag.
On each move it raycasts the ground (via the shared `ctrl.groundHitFromClient`), writes the hit to a
ref (`groundRef`, consumed imperatively in `DragLayer`'s `useFrame`), and hit-tests the registry
(`src/scene/dnd/hitTest.ts`'s `nearestValidTarget`) for the closest target that `accepts()` the
payload and is within `DROP_SNAP_RADIUS` (= `STUB_REACH`, half a grid step). The nearest valid
target id is the only piece of this that becomes React state (`highlightId`), since it only changes
when the drag crosses a target boundary. On `pointerup`, a valid target's `onDrop` commits
(`gameStore.moveUnitGroup`, with a `// TODO: engineClient.sendCommand(...)` marker); no valid target
means the drag state just clears — the on-planet chip re-renders at its unchanged position, which
*is* the "snap back," achieved by normal declarative re-render rather than an explicit animation.
**Iteration 3, A5**: resolving the drag's *origin* anchor (where the floating token starts, and
where it snaps back to on a miss) is now kind-dependent — a `'unitGroup'`/`'order'` drag originates
at `drag.fromPlanet` (a compound `<planetId>#area<i>` target, resolved via a `startsWith` fallback
since the exact planet id isn't itself a target id), while a `'routeMarker'` drag originates at
`drag.fromRoute` (a route/z-axis snap's **own** id, resolved by a direct registry lookup, no
fallback needed) — computed once per drag so the rest of the hook stays kind-agnostic.

**Drop-target registry**: `DropTarget`s (`{ id, kind: 'planet'|'slot', worldAnchor, accepts, onDrop }`)
register/unregister themselves on mount/unmount into `uiStore.dropTargets` via
`src/scene/dnd/registry.ts`'s `useRegisterDropTarget`. **Iteration 2**: each `<Planet>`'s
`<AreaMarkers>` now registers **one `kind: 'planet'` target per area** (id `` `${planetId}#area${index}` ``,
`accepts` = `p.kind === 'unitGroup'`, `onDrop` calls `moveUnitGroup`) — replacing the old single
per-planet target. **Iteration 2.1**: the store now tracks real per-area membership — each area's
`onDrop` calls `moveUnitGroup(unitGroupId, fromPlanetId, toPlanetId, area.index)`, and
`gameStore.moveUnitGroup` sets the moved group's `areaIndex = toAreaIndex`, including a dedicated
same-planet area→area branch (`fromPlanetId === toPlanetId`) that updates `areaIndex` in place
without ever dropping the group from the planet's `unitGroups` array. This closes the Iteration 2
gap where area assignment was presentational-only (§4.4) — the `// TODO: reconcile with server
events` comment remains (a real client would dispatch a command instead of mutating `gameStore`
directly), but it no longer also has to cover "record the target areaIndex," since that's now
real. This registry is the seam a future card→map or unit→map drag would reuse — see §10.

### 4.7 Play boundary — which approach was chosen

Two implementations exist in the codebase; **only one is active**:

- `src/hud/PlayBoundary.tsx` (**active**) — a pure-CSS, screen-fixed `position: fixed` frame in the
  HUD overlay (see §3). Chosen because the mockup's frame doesn't pan/zoom with the board — it
  stays put relative to the screen edges — so a CSS overlay matches the design intent with no
  scene geometry, texture, or per-frame update.
- `src/scene/PlayBoundary.tsx` (**present but disabled**) — an in-scene `THREE.LineLoop` around
  `computeMapBounds(...)`, gated behind `SHOW_IN_SCENE_PLAY_BOUNDARY = false` in
  `src/scene/sceneConstants.ts`. Kept as a documented, flippable alternative for a future
  world-anchored variant, not dead code slated for removal.

### 4.8 Where the map bounds come from

`MapViewport.tsx` computes `planetPositions` (via `gridToWorld` over every `gameStore.planets`
entry) and passes them into `<CameraControlProvider>`, which derives `MapBounds` via
`computeMapBounds(positions, MAP_BOUNDS_MARGIN)`. The same function, with a tighter margin
(`MAP_BOUNDS_MARGIN * 0.5`), sizes the disabled in-scene `PlayBoundary`. There is exactly one
bounds algorithm; pan clamping and the (inactive) in-scene frame both derive from it.

---

[← 3 · The four screen areas](./03-screen-areas.md) · [Overview](../ui-design.md) · [5 · The card display model →](./05-card-display-model.md)
