# 04 — Main Viewport (Area 3): the 3D map

This is the heart of the prototype and the only part that uses R3F/three meaningfully. It is a
full-screen `<Canvas>` rendering a board of connected planets, viewed from a fixed angled top-down
camera, with pan/zoom in all directions and pointer-driven drag-and-drop of tokens.

## 1. Scene graph

```
<Canvas>                      // dpr={[1,2]}, shadows optional-off for prototype
  <color attach="background"/> // dark space color (or subtle star texture)
  <CameraRig/>                 // fixed-angle camera + pan/zoom controller (§2, §4)
  <ambientLight/> <directionalLight/>   // soft, so block sides read (§3)
  <MapRoot>                    // a group at world origin; everything below is in map/world space
    <PlanetsLayer/>            // one <Planet/> per planet; routes are part of each World*.obj (§6.3)
      <Planet/> = World*.obj model (by directions) + planet face texture + attachments:
        <OrderSlots/> <UnitGroupTokens/> <BaseMarker/> <PlanetLabel/>
    <DragLayer/>              // active dragged token + drop-target highlights (§5)
    <PlayBoundary/>           // green play-boundary frame — in scope (§6.6)
  <GroundPlane/>              // invisible y=0 plane used as raycast target for pan & drop (§4,§5)
```

## 2. Camera: fixed shallow top-down tilt

- Use a **PerspectiveCamera** with a small-ish FOV (~35–45°) positioned above and slightly toward the
  front, tilted down. A perspective camera gives the extruded planet blocks visible depth/side faces
  (the "3D block" look the brief wants). *(An OrthographicCamera is the alternative — no perspective
  distortion, cleaner for a board — but flattens block depth. Perspective is the recommended default for
  the "slightly angled boardgame view"; keep the choice isolated in `CameraRig` so it's swappable.)*
- **Tilt is fixed and never changes.** Suggested pitch ≈ 55–65° down from horizontal (i.e. looking
  steeply but not straight down). Tune against the mockup — the planets there are near-top-down with a
  small vertical foreshortening and short visible block sides at the bottom edges.
- The camera has a **look-at target on the ground plane**. Panning moves camera *and* target together by
  the same XZ delta (the rig translates a parent group or both vectors), so the view slides across the
  board with the tilt preserved and no rotation.
- Do **not** use drei `<OrbitControls>` (the scaffold's demo does). Orbit/rotate is explicitly unwanted —
  the camera angle is static. Build a constrained pan/zoom controller instead (§4). Remove the demo
  `OrbitControls`.

Put camera constants (position offset, tilt, FOV, min/max zoom) in `src/scene/constants.ts`.

## 3. Lighting

- Soft, flat, mostly ambient so textures read at full color, plus one directional light to give the block
  side-faces a subtle shading cue (so the extrusion is legible). No shadows needed for the prototype
  (keep `shadows` off for perf/simplicity). Avoid strong speculars — the planet art is the star.

## 4. Pan & zoom controller (`usePanZoom`)

The map "must be scrollable in all directions" and zoomable. Implement a dedicated controller (hook or a
small component using R3F pointer/wheel events, optionally `@use-gesture/react`):

- **Pan**:
  - *Drag-pan*: pointer down on empty map (not on a token) + move → translate the camera/target across
    XZ. Convert screen delta to world delta by raycasting the pointer against the `y=0` ground plane at
    drag start and current position, and moving the camera by the difference (this makes the point under
    the cursor stay under the cursor — the correct "grab the board" feel).
  - Optional: wheel/trackpad two-finger pan, and keyboard/edge-pan later. Not required for the prototype;
    drag-pan is the minimum.
- **Zoom**:
  - Wheel → dolly the camera along its view direction (perspective) or change zoom (ortho), clamped to
    `[minZoom, maxZoom]`. Zoom **toward the cursor** (keep the world point under the cursor fixed) for good
    feel — again via ground-plane raycast.
- **Bounds**: clamp panning to the map's bounding box plus a margin so the user can't lose the board.
  Compute bounds from planet positions at load.
- **Damping** (optional polish): lerp the camera toward a target each frame in `useFrame` for smooth
  motion. Keep it in a ref, not React state.

**Important interaction contract:** a drag that starts **on a token** is a token-drag (§5), not a pan.
A drag on **empty map** is a pan. Decide this on pointer-down by what was hit (R3F gives you the mesh via
`event.object` / the intersection). Document the precedence: token-drag > pan.

## 5. Drag-and-drop of tokens (`useDragToken`)

The brief: "It should be possible to drag and drop elements inside of that area", and (future) "elements
can be dropped INTO the area from other screens / popups". Build the intra-map case now, with a seam for
the cross-boundary case.

### 5.1 What is draggable (prototype)

A small set of **placeholder tokens** attached to planets — e.g. a **unit-group token** (a colored chip
with a count) and/or an **order token**. Dragging one from planet A and dropping it on planet B (or a slot)
moves it in local `gameStore`. This demonstrates the mechanic; it is **not** rules-validated (no engine).

### 5.2 Mechanic (pointer-driven, no physics engine)

1. **Pointer down** on a draggable mesh → set `uiStore.drag = { entityId, from }`, capture the pointer,
   and stop the event from starting a pan.
2. **Pointer move** → raycast against the `y=0` ground plane; position the dragged token (rendered in the
   `<DragLayer/>`, lifted slightly in `+Y` so it floats above the board) at the hit point. Update via a
   **ref each frame**, not React state, to avoid re-render churn.
3. **Hover highlighting** → while dragging, raycast for valid **drop targets** (planets / slots) under the
   cursor and highlight the nearest valid one (emissive tint / ring). Keep a small `DropTarget` registry.
4. **Pointer up** →
   - over a valid target: commit the move to `gameStore` (optimistic), clear drag state, and leave a
     `// TODO: engineClient.sendCommand(<the corresponding command>)` marker (no real dispatch this
     iteration).
   - otherwise: snap the token back to its origin (simple lerp-back or instant reset).

Snapping: tokens snap to a target's anchor position (planet center / slot anchor), not free-floating,
so the board stays tidy. No inertia, collision, or gravity — hence **no physics library**.

### 5.3 Drop-target abstraction (design for the future)

Define a minimal, source-agnostic drop system so cross-boundary drops slot in later:

```ts
// src/scene/dnd/types.ts
type DragPayload = { kind: 'unitGroup' | 'order' | /* future */ 'card'; id: string; from?: DropTargetId }
type DropTargetId = string
interface DropTarget {
  id: DropTargetId
  kind: 'planet' | 'slot'
  worldAnchor: THREE.Vector3
  accepts(payload: DragPayload): boolean   // prototype: always true for compatible kinds
  onDrop(payload: DragPayload): void       // mutate gameStore (+ future: dispatch command)
}
```

- Targets **register/unregister** themselves (planets/slots on mount) into a registry in `uiStore` or a
  context. The drag controller only knows about `DropTarget`s, not who created the payload.
- This is the seam that lets a **future** popup/card drag feed the *same* `onDrop` path (§5.4).

### 5.4 Cross-boundary drop (DOM → Canvas) — SEAM ONLY, not built now

Document (do not implement) the intended approach so it isn't designed into a corner:

- A future draggable DOM element (a card in a popup) starts an HTML pointer drag. A top-level **DnD
  context** tracks the active payload globally (DOM + Canvas share it).
- On pointer-move over the Canvas, the same ground-plane raycast + drop-target highlight logic runs; on
  drop over a valid target, `onDrop(payload)` fires — identical to intra-map drops.
- The only new piece then is bridging the DOM pointer stream into the Canvas coordinate space (screen →
  NDC → raycast), which the intra-map raycast helper already encapsulates. Keep that helper reusable and
  not baked into a mesh's own `onPointerMove`.

**For this iteration: implement 5.1–5.3 (intra-map). Leave 5.4 as documented seams + TODOs.**

## 6. Planets, connections, attachments

### 6.1 Planet marker — map the 2D art onto the World `.obj` models

The planet markers (`assets/main/shared/marker/planetary/planets/*.jpg`, **1024×1024 squares with a black
background**, disc inscribed) are TableTop-Simulator-style exports meant to be **textured onto the World
`.obj` models** in `assets/main/shared/models/`. This is the intended "give the marker 3D depth" mechanism
and the primary approach — **not** a hand-built cylinder.

**Model selection by direction.** The models are named by their route directions —
`WorldUL/UR/UD/LR/ULR/ULD/URD/ULRD/…` — where each letter is a side (U/D/L/R) that has a route "trapezoid"
stub. A planet's `directions` ([`06`](./06-assets-and-data.md) §3) picks the variant via a
`directions → 'World….obj'` map in `constants.ts` (e.g. `['U','L','R','D'] → WorldULRD.obj`). So **the
routes are part of the planet model**, not separately drawn (see §6.3). Verified model facts to build
against (from `WorldULRD.obj`): a Blender `Cylinder`, Y-up, height `0.2`, disc radius ≈ `1.7`, route stubs
reaching ≈ `2.5` on connected sides; it has UVs (`vt`) but references a missing `.mtl` (`usemtl None`) — so
**we supply our own material** with the planet texture.

**Loading & texturing.**
- Load OBJs with `useLoader(OBJLoader, url)` (three examples loader) or drei's loader helpers; cache/clone
  per planet (share the parsed geometry across planets that use the same variant — don't re-parse).
- Apply a `MeshStandardMaterial` (or the keyed material below) with the planet `map` to the **disc top
  face**. Inspect the model's UVs first: if the top face UVs map the full `0..1` square, the disc art lands
  correctly and the **black corners fall on the route stubs / outside the visible disc**; if the UVs need
  adjustment, prefer fixing them in a one-off preprocessing pass over editing at runtime. Give the route
  stubs / sides a neutral dark or player-tinted material.
- `texture.colorSpace = SRGBColorSpace`, modest `anisotropy`, dispose on unmount.

**Dealing with the black background ("extraction").** Because the art sits on the shaped model, the disc
region is what reads; still, if black shows at the disc edge, remove it with one of these (in order of
preference for the prototype):

1. **Geometry/UV crop (preferred, free):** rely on the model's disc face + UVs so only the disc samples —
   often enough on its own. Confirm visually per model.
2. **Luminance/chroma-key in the material:** a small `onBeforeCompile`/`ShaderMaterial` tweak that sets
   `alpha` from the texel's luminance — near-black → transparent, with a soft threshold — then render the
   planet `transparent`. This is the shader analogue of TTS's "transparent background" toggle. **Caveat:**
   planet art contains dark space/detail, so a naive global key can punch holes; scope it to a **radial
   mask** (only key pixels *outside* a disc radius in UV space) or a tight threshold. Keep the threshold in
   `constants.ts`.
3. **Preprocess to alpha (most control, one-time):** a build-time step that flood-fills transparency inward
   **from the image corners** (magic-wand style) so only the connected black border is removed and interior
   dark detail is preserved — output RGBA PNG/WebP. Do this only if 1–2 look bad; it's the "auto background
   extraction" technique but as an offline step. Out of scope unless needed.

> Aspect note: planet markers are square (1:1) — ideal for the disc face. Combat cards are portrait
> (1354×2089 ≈ 0.65:1) and are **not** used on the map; they live in the bottom bar.

### 6.2 Planet size, spacing, layout

- **Adopt the model's native scale as the world scale** (disc radius ≈ 1.7, stub reach ≈ 2.5 world units;
  define `R` and `STUB` in `constants.ts` from the actual loaded model, don't guess).
- Planets sit on a **coarse grid** so route stubs of neighbors meet ([`02`](./02-tech-architecture.md) §4): grid
  step ≈ `2 · STUB` along the connected axis. `gridToWorld(col,row)` places them. Positions/directions come
  from mock data ([`06`](./06-assets-and-data.md) §3), arranged to echo the mockup's cluster.
- The map is intentionally **larger than the screen** (brief: "this map can become big"): place at least
  one planet off the initial view to prove panning reaches it.

### 6.3 Connections (routes)

- **Routes are rendered by the planet models themselves** — the trapezoid stubs on each `World*.obj`
  variant. When two neighbors' stubs meet on the grid, the route reads as continuous. There is **no
  separate route mesh to draw** for the prototype (this replaces the earlier "draw a rectangle" approach).
- The `connections` adjacency list ([`06`](./06-assets-and-data.md) §3) is still authored — it (a) must agree
  with each planet's `directions`, and (b) is the logical graph a future "move along a route" / drop-on-
  route feature would use. Optionally add a thin debug line per connection while tuning alignment.

### 6.4 Planet attachments (all placeholder meshes/labels)

Matching the mockup, each planet shows small markers. For the prototype these are **simple placeholder
meshes / drei `<Html>` labels / `<Text>`**, driven by mock data, **not** real art:

- **Order slots** — a small row of hex/disc placeholders at the planet's top edge (the mockup shows
  hexagonal order tokens). 1–3 per planet from mock data. Can be draggable order tokens (§5) or static.
- **Unit-group tokens** — small colored squares/chips with a number (unit count), colored by owning
  player. These are the primary **draggable** tokens for the DnD demo.
- **Base marker** — a small placeholder shape indicating a player's base/build presence.
- **Conquest markers** — the mockup shows yellow half-circle "5" markers above/below some planets; render
  as a small placeholder chip if present in mock data. *(Maintainer terminology: "conquest".)*
- **Planet name label** — the planet's name under the disc. Use drei `<Text>` (in-scene) or a drei
  `<Html>` label. `<Html>` is simplest for crisp text but watch occlusion/perf; `<Text>` (SDF) stays in
  the 3D space and scales with zoom. Recommend drei `<Text>` for names so they live in world space and
  pan/zoom with the board.

Keep all attachments as small composable components under `src/scene/map/tokens/`, each reading its data
from the planet's mock record.

### 6.5 Planet click → camera focus (IN SCOPE — maintainer)

Clicking a **planet** centers/eases the camera onto it (maintainer: this is in scope; clicking a *player
card* is **not** — [`05`](./05-component-specs.md) §1.2). Implement as:

- A planet's mesh has an `onClick` (R3F pointer event) that, distinguishing a click from a drag-pan (no/low
  pointer travel between down and up), sets `uiStore.focusTarget = planet.worldCenter`.
- `usePanZoom`/`CameraRig` eases the camera's look-at target toward `focusTarget` (lerp in `useFrame`),
  respecting the visible-region insets ([`03`](./03-layout-system.md) §3) so the planet lands in the visible map
  area, not under a panel. Zoom level may stay as-is or ease to a comfortable default.
- Optional: a subtle selected-highlight ring on the focused planet.

### 6.6 Play boundary frame (IN SCOPE — maintainer)

Render the **green rectangular boundary** from the mockup (maintainer: yes, include it). It marks the map's
play area. Two viable implementations — pick per look:

- **In-scene:** a thin emissive line loop / frame mesh on the ground plane at the map's logical bounds,
  panning/zooming with the board (reads as part of the board). Preferred if it should track the world.
- **Overlay:** a fixed CSS border inset in the HUD layer (like the mockup's screen-fixed frame). Simpler if
  it should stay put relative to the screen.

Keep its bounds/color in `constants.ts`/tokens. The mockup's frame is screen-fixed, so the overlay
approach matches it most directly; choose deliberately and note which.

## 7. Interaction summary (what the prototype must demonstrate)

- [ ] Pan the board in all directions by dragging empty space (grab-the-board feel).
- [ ] Zoom in/out toward the cursor with the wheel, clamped.
- [ ] Planets render as the planet marker textured onto the `World*.obj` marker under a fixed angled
      camera; no black background is visible.
- [ ] Route stubs of connected planets visually meet (routes come from the models, §6.3).
- [ ] Clicking a planet eases the camera to center on it (§6.5).
- [ ] At least one token type is draggable from one planet and drops onto another (or a slot), updating
      local state and snapping to the target; invalid drops snap back.
- [ ] Hover highlight on valid drop targets during a drag.
- [ ] The green play-boundary frame is drawn (§6.6).
- [ ] Panels overlay the map without stealing map interaction in the visible region.
