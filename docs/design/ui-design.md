# UI Design — As-Built (`ui-browser` main screen)

**Status:** the prototype described here is complete and committed (`main` branch, `git log` tip
`6aaa215`, "Wave 3: Phase 7 — top bar polish, play boundary, integration pass"). This document
describes what actually exists in `src/`, verified by reading the code — not the original plan.
For the plan this was built from, see
[`../agents/tasks/implementation-init/`](../agents/tasks/implementation-init/README.md) (superseded
by this document where the two disagree — §8 below lists the differences). For a fast-start
contributor guide, see [`summarization.md`](./summarization.md).

Reference design: [`main-screen-figma.png`](./main-screen-figma.png).
Running-app screenshots: [`../agents/verification/`](../agents/verification/) (`01-initial-load.png`,
`02-after-pan.png`, `03-after-zoom.png`, `04-menu-open.png`, `05-hand-open.png`,
`06-card-enlarged.png`).

---

## 1. Overview & scope

`ui-browser` is a **visual + interaction prototype of the main screen** of a digital *StarCraft:
The Board Game* client. It renders one full-screen scene: a pannable/zoomable 3D map of connected
planets, framed by four HUD chrome areas (top phase strip, left opponent rail, bottom play area,
and a screen-fixed "play boundary" frame). There is no game logic — every affordance is either
driven by hard-coded mock data or is a labeled no-op.

**What's real:**
- The rendering architecture: one R3F `<Canvas>` + a DOM overlay, wired together through two
  zustand stores.
- Pan, zoom, planet-click-to-focus-camera, and unit-group token drag-and-drop between planets
  (all pointer-driven, no physics engine).
- The card display model (preview → hover-enlarge, on-demand loading, concurrency cap) used
  identically by the hand, event cards in play, and the discard pile.
- A typed `EngineClient` seam with a `MockEngineClient` reading from hand-authored fixtures,
  shaped like the future server's `PlayerView`/`Catalog` contracts.
- Five permitted, real asset sets: combat cards, the card back, planet marker textures, the
  `World*.obj` planet models, and two sliced event-card cells.

**What's mocked / stubbed:**
- All game state (`src/engine/fixtures/`) — one hand-authored `PlayerView` snapshot, no server.
- `EngineClient.sendCommand`/`getLegalCommands`/`subscribeEvents` — typed, callable, and wired at
  the app root, but they no-op / return `[]` / yield nothing. Token drops mutate `gameStore`
  directly (optimistic, prototype-only), not through a command.
- Every non-permitted visual (faction logos, unit portraits, module/resource icons, conquest
  chips, badges) — CSS/geometry/text placeholders, explicitly marked `[PLACEHOLDER]` in source
  comments.

**Hard "prototype-only" boundaries** (see [`08-open-questions-and-risks.md`](../agents/tasks/implementation-init/08-open-questions-and-risks.md) §4 for the original list, honored as-built):
no command/event loop, no cross-boundary (DOM→Canvas) drag, no building units or playing cards
onto the map, no real transport, no responsive/mobile layout, no client-side rules logic.

---

## 2. Architecture

### 2.1 One Canvas + DOM overlay hybrid

A single full-screen `<Canvas>` (`src/scene/MapViewport.tsx`) renders the 3D map and sits at
`z-index: 0`. A DOM overlay (`src/hud/HudOverlay.tsx`) sits on top at `z-index: 10`, is
`position: fixed; inset: 0; pointer-events: none` by default, and each panel re-enables
`pointer-events: auto` on itself — so empty screen regions click/drag/wheel straight through to
the Canvas underneath. This is deliberate (not incidental): the map needs real 3D (raycasting,
camera tilt, extruded geometry); the panels are text/image-heavy 2D UI, which is cheaper and more
accessible as plain DOM than as `drei <Html>`/`<Text>` inside the Canvas.

### 2.2 Component tree from `App.tsx`

```
<App>                                            src/App.tsx
 └─ <EngineProvider>                              src/engine/EngineProvider.tsx
     ├─ <MapViewport>                              src/scene/MapViewport.tsx  (the ONE <Canvas>)
     │   └─ <CameraControlProvider>                 src/scene/camera/CameraControlProvider.tsx
     │       └─ <Scene>                              src/scene/Scene.tsx
     │           ├─ <CameraRig/>                      src/scene/camera/CameraRig.tsx
     │           ├─ lights
     │           ├─ <GroundPlane/>                     src/scene/GroundPlane.tsx
     │           └─ <Suspense><group name="map-root">
     │               ├─ <PlanetsLayer/>                 src/scene/map/PlanetsLayer.tsx → <Planet/>
     │               ├─ <DragLayer/>                     src/scene/map/DragLayer.tsx
     │               ├─ <ConnectionsLayer/> (debug, off) src/scene/map/ConnectionsLayer.tsx
     │               └─ <PlayBoundary/> (in-scene, off)  src/scene/PlayBoundary.tsx
     └─ <HudOverlay>                               src/hud/HudOverlay.tsx
         ├─ <PlayBoundary/> (CSS overlay, ACTIVE)    src/hud/PlayBoundary.tsx
         └─ <PopLayerProvider>                        src/hud/common/PopLayer.tsx
             ├─ <TopBar/>                              src/hud/top/TopBar.tsx
             ├─ <LeftRail/>                             src/hud/left/LeftRail.tsx → <PlayerOverviewCard/>
             └─ <BottomBar/>                            src/hud/bottom/BottomBar.tsx → 7 segments
```

`EngineProvider` blocks rendering of its children (`if (!seeded) return null`) until
`getView()`/`getCatalog()` resolve and `gameStore.seed()` has run, so the rest of the tree can
assume `gameStore` is populated.

### 2.3 Why R3F for the map, DOM for panels

Documented rationale (unchanged from the plan, [`02-tech-architecture.md`](../agents/tasks/implementation-init/02-tech-architecture.md) §1), confirmed by the
built code: the map needs an angled fixed camera, extruded-block geometry, and raycast-based
drag/drop/pan/zoom — genuinely 3D. The panels are dense 2D text/image layouts with hover
expansion and scrolling; building that with WebGL primitives would be markedly harder to style and
keep accessible. There is exactly one `<Canvas>` in the app (`MapViewport.tsx`); cards are DOM
`<img>` elements, never GPU textures.

### 2.4 State topology: `gameStore` vs `uiStore`

Two zustand stores (`create<T>(...)`, no middleware):

| Store | File | Owns | Treat as |
|---|---|---|---|
| `gameStore` | `src/state/gameStore.ts` | The `PlayerView`-shaped snapshot: `phase`, `round`, `localPlayerId`, `players`, `planets`, `connections`, `localPlayer`, `catalog`, `ready` | Server-owned. Seeded once by `EngineProvider` via `seed(view, catalog)`. The only other mutator is `moveUnitGroup(unitGroupId, fromPlanetId, toPlanetId)`, called by the drop-target's `onDrop`, with an explicit `// TODO: reconcile with server events` comment marking it as a prototype-only optimistic update. |
| `uiStore` | `src/state/uiStore.ts` | Local view/interaction state: `focusTarget` (pending camera focus), `hoveredCardId`/`enlargedCardId`, `handOpen`, `selectedEntityId`, `drag`, `dropTargets` (registry) | Client-local. Never touches game rules. |

`uiStore` is deliberately kept **three-independent** — `focusTarget: { x, z } | null` and
`DropTarget.worldAnchor: { x, y, z }` are plain objects, not `THREE.Vector3`, so the store file has
no runtime dependency on `three`. The Scene code adapts at the boundary
(`src/scene/dnd/registry.ts`'s `useRegisterDropTarget` converts a `THREE.Vector3` anchor to a plain
object before calling `uiStore.registerDropTarget`).

### 2.5 "No `setState` in `useFrame`" rule

Enforced throughout the camera/drag code: `CameraRig.tsx`'s `useFrame(() => { ctrl.update() })`
calls into the imperative `CameraController` (`src/scene/camera/cameraController.ts`), which
mutates a `THREE.Vector3` ref (`ctrl.target`) and writes the camera transform directly
(`cam.position.copy(...)`, `cam.lookAt(...)`) — no React state per frame. Likewise
`DragLayer.tsx`'s `useFrame` reads a plain ref (`groundRef.current`) written by
`useDragToken.ts`'s `pointermove` handler and applies it to `floatRef.current.position` directly.
Discrete, low-frequency changes (a planet click, a drop committing, hover state crossing a target
boundary) go through normal zustand `set`/React `useState`.

### 2.6 The `engineClient` seam

```ts
// src/engine/engineClient.ts
interface EngineClient {
  getView(): Promise<PlayerView>
  getCatalog(): Promise<Catalog>
  subscribeEvents(cb: (event: Event) => void): () => void
  getLegalCommands(): Promise<Command[]>
  sendCommand(cmd: Command): Promise<void>
}
```

`src/engine/mockClient.ts`'s `MockEngineClient` is the only implementation this iteration: `getView`
and `getCatalog` resolve the hand-authored fixtures (`src/engine/fixtures/`);
`subscribeEvents` returns a no-op unsubscribe; `getLegalCommands` resolves `[]`;
`sendCommand` logs and resolves. `src/engine/EngineProvider.tsx` is the **one** place
`new MockEngineClient()` is called (held in a `useRef` so it survives StrictMode's double-invoke),
and it's the one place `getView()`/`getCatalog()` are awaited to call `gameStore.seed(...)`. The
client is exposed to the rest of the tree via `EngineContext` (`src/engine/EngineContext.ts`) and
`useEngine()` (`src/engine/useEngine.ts`); no other file imports `mockClient.ts` directly, so
swapping in a real HTTP/SSE client later means changing one `new` call.

---

## 3. The four screen areas

Layout tokens live on `:root` in `src/index.css` and are the single source of truth for every
panel's geometry:

| Token | Value | Used by |
|---|---|---|
| `--rail-w` | `clamp(140px, 12.5vw, 220px)` | Left rail width |
| `--bottom-h` | `clamp(120px, 16.5vh, 200px)` | Bottom bar height |
| `--topbar-h` | `clamp(40px, 6vh, 56px)` | Top bar height |
| `--hud-gap` | `8px` | Play-boundary inset from the panels |
| `--z-canvas` | `0` | `.map-viewport` |
| `--z-hud` | `10` | `.hud-overlay` |
| `--z-hud-pop` | `40` | Expanded hand / enlarged-card portal target |
| `--chrome-bg` / `--chrome-bg-alt` | `#0b0e14` / `#12151d` | Panel backgrounds |
| `--panel-accent` | `#3ad0b0` | Borders, active-phase highlight, play boundary |
| `--radius-sm` / `--radius-md` | `2px` / `6px` | Corner radii |
| `--space-1` / `--space-2` | `4px` / `8px` | Spacing steps |

`src/scene/constants.ts` re-declares the chrome colors (`CHROME_BG`, `PANEL_ACCENT`,
`PLAY_BOUNDARY_COLOR`, etc.) as TS constants for the Canvas side (JS can't read CSS custom
properties inside `three` materials), so the same visual language is expressed twice by
necessity — once in CSS, once in TS — kept in sync by convention, not by a shared build step.

### Area 1 — Left rail (opponents)

- **Geometry**: `position: fixed; left: 0; top: var(--topbar-h); width: var(--rail-w); height: calc(100vh - var(--topbar-h) - var(--bottom-h))`.
- **Renders**: one `<PlayerOverviewCard>` (`src/hud/left/PlayerOverviewCard.tsx`) per **opponent**
  (never the local player), via `src/hud/common/opponents.ts`'s `selectOpponents(players, localPlayerId)`.
  Each card: a `<FactionBadge>` (color + leader initials), name/leader text, a conquest-points
  number + `<TokenChip>`, a static 4-swatch "unit strip," and — if `player.isActive` — a red
  `.hud-player-card__active-indicator` dot.
- **Pointer routing**: `pointer-events: auto` on the whole rail (`src/hud/left/LeftRail.css`);
  `overflow-y: auto` for more opponents than fit. Clicking a card does nothing (documented,
  matches D13 in the plan — camera focus is planet-click only).
- **File**: `src/hud/left/LeftRail.tsx`.

### Area 2 — Bottom bar (local play area)

- **Geometry**: `position: fixed; left: 0; bottom: 0; width: 100vw; height: var(--bottom-h)`, `pointer-events: auto`.
- **Layout** (`src/hud/bottom/BottomBar.tsx`): a flex row —
  `[FactionPanel][BuildableUnits][ModuleSlots][ResourceCards]` (left cluster) → flex spacer holding
  `[EventCardsInPlay]` → `[CardHand][DrawDiscardPiles]` (right cluster, `align-items: flex-end`).
- **Segments and files**:

  | Segment | File | Renders |
  |---|---|---|
  | Faction panel | `src/hud/bottom/FactionPanel.tsx` | `[PLACEHOLDER]` 56px `<FactionBadge>` + local player's leader name |
  | Buildable units | `src/hud/bottom/BuildableUnits.tsx` | `[PLACEHOLDER]` tiles, one per `localPlayer.buildableUnits`, resolved through `catalog.units`; non-interactive |
  | Module slots | `src/hud/bottom/ModuleSlots.tsx` | `[PLACEHOLDER]` `<SlotBox filled?>` grid from `localPlayer.moduleSlots` |
  | Resource cards | `src/hud/bottom/ResourceCards.tsx` | `[PLACEHOLDER]` `<TokenChip>` per `localPlayer.resourceCards` |
  | Event cards in play | `src/hud/bottom/EventCardsInPlay.tsx` | `<Card>` (real card model) per `localPlayer.eventCardsInPlay`, width 56px |
  | Card hand | `src/hud/bottom/CardHand.tsx` | MTG-style collapsible hand — see §5 |
  | Draw/discard piles | `src/hud/bottom/DrawDiscardPiles.tsx` | `<CardBack count={drawCount}>`; discard is `<Card>` if `discardTopId` is set, else `<CardBack count={discardCount}>` |

- **File**: `src/hud/bottom/BottomBar.tsx` + `BottomBar.css`.

### Area 3 — Main map (3D viewport)

Covered in full in §4. Geometry: `position: fixed; inset: 0; z-index: var(--z-canvas)` — it is the
one element that fills the entire screen; the other three areas overlay its edges.

### Area 4 — Top bar (phase strip + menu)

- **Geometry**: `position: fixed; top: 0; left: 0; width: 100vw; height: var(--topbar-h)`, the
  strip itself `pointer-events: none` — only its two interactive children re-enable pointer events.
- **Renders**: a centered phase-strip (`PLANNING` / `EXECUTION` / `REGROUPING`, highlighting
  `gameStore.phase`, presentational only) and a top-right hamburger menu button that toggles a
  small popover reading "Not implemented in this prototype" (see §8 for how this evolved past the
  plan's "console.log" suggestion).
- **File**: `src/hud/top/TopBar.tsx` + `TopBar.css`.

### The play-boundary frame (not a fifth area, but cross-cutting)

The mockup's green rectangular frame is rendered as `src/hud/PlayBoundary.tsx`, a pure-CSS
`position: fixed` div inset from the panels by `--hud-gap` on all four sides (`top`/`left`/`bottom`
computed against `--topbar-h`/`--rail-w`/`--bottom-h`; `right` is a flat `--hud-gap` since there is
no right panel), `pointer-events: none`, rendered first inside `<HudOverlay>` so it paints behind
the panels. This is the **chosen** implementation — see §4.7 and §8 for the in-scene alternative
that exists but is disabled.

---

## 4. The 3D map viewport

### 4.1 Camera

`src/scene/camera/CameraRig.tsx` mounts a drei `<PerspectiveCamera makeDefault>` with:

| Constant | Value | Meaning |
|---|---|---|
| `CAMERA_FOV_DEG` | `40` | Vertical FOV |
| `CAMERA_TILT_DEG` | `60` | Fixed downward tilt from horizontal — **never changes**, no orbit/rotate control exists |
| `CAMERA_OFFSET` | `{ y: 9, z: 5.2 }` | Eye offset direction from the look-at target (normalized in the controller; encodes the tilt) |
| `CAMERA_MIN_DISTANCE` / `CAMERA_MAX_DISTANCE` | `4` / `22` | Dolly clamp |
| `CAMERA_DEFAULT_FOCUS_DISTANCE` | `15` | Both the bootstrap distance and the distance eased to on planet-click focus (tuned during Phase 7 — see §8) |

All camera math is imperative, in `src/scene/camera/cameraController.ts`'s
`createCameraController(initialTarget, bounds)`, which returns a `CameraController` object holding
`target: THREE.Vector3` and `distance: number` as mutable fields (not React state). `CameraRig`
computes the `<PerspectiveCamera>`'s `position` prop directly from `ctrl.target` + `ctrl.offsetDir * ctrl.distance`
every render, and re-applies it imperatively every frame via `useFrame(() => ctrl.update())`.
Because `offsetDir` is a fixed unit vector, only `distance` (zoom) and `target` (pan) ever change —
the orientation is structurally incapable of rotating.

**Focus easing**: a planet click sets `uiStore.focusTarget = { x, z }`. `CameraRig` consumes it in
a `useEffect`, calls `ctrl.focusOn(point)`, and clears the store field immediately (so re-clicking
the same planet re-triggers). `focusOn` first adjusts the raw point via `insetAdjustedTarget` (see
below), then `ctrl.update()` lerps `ctrl.target` toward it every frame at `CAMERA_FOCUS_LERP = 0.12`
until within `FOCUS_ARRIVED_EPS_SQ = 0.0004` (squared world units), at which point it snaps exactly
and clears `ctrl.focus`.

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
   single-direction dead-end variant, so a planet with one real route needs a 2-way model with an
   unconnected "dead" stub (the fixtures do this for `antigaprime`, `chausara`, `paladinobelt`).
   `PlanetMeta.modelOverride` exists in the type for pinning a specific model (e.g. a moon variant)
   but **is not used by any fixture** — every planet's model is derived from `directions`.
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

All planet attachments are primitive `three` meshes + drei `<Text>` — **no generic token OBJs**
(`hexagon.obj`, `Conquest.obj`, etc. — the plan's optional asset set F) are used; `public/assets/models/`
contains only the three `World*.obj` variants the fixtures actually reference
(`WorldLR.obj`, `WorldLRD.obj`, `WorldUR.obj`). Sizes are derived from `PLANET_DISC_RADIUS` in
`src/scene/sceneConstants.ts` and laid out in planet-local space via small pure helpers in
`src/scene/map/tokens/layout.ts` (`rowOffsets`, and fixed Z-bands: `ORDER_ROW_Z`, `UNIT_ROW_Z`,
`BASE_MARKER_Z`, `CONQUEST_Z`, `LABEL_Z`):

| Token | Component | Shape | Draggable |
|---|---|---|---|
| Order slot | `src/scene/map/tokens/OrderSlots.tsx` | 6-sided cylinder ("hexagon"), owner-tinted or `ORDER_SLOT_EMPTY_COLOR` | No (static placeholder) |
| Unit group | `src/scene/map/tokens/UnitGroupTokens.tsx` + `UnitChip.tsx` | Owner-colored box + count `<Text>` | **Yes** — the one draggable token type |
| Base marker | `src/scene/map/tokens/BaseMarker.tsx` | Small owner-colored box | No |
| Conquest chip | `src/scene/map/tokens/ConquestChip.tsx` | Half-disc cylinder (`0..π` thetaLength) + value `<Text>` | No |
| Planet label | inline in `Planet.tsx` | drei `<Text>`, world-space, outlined | N/A |

Owner colors resolve through `src/scene/map/ownerColor.ts`'s `makeColorOf(players)`, which builds a
`Map<PlayerId, colorIndex>` once and returns a lookup closure calling `playerColor()` from
`src/state/palette.ts`.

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

### 4.6 Drag-and-drop + the drop-target registry

**Draggable**: only `UnitGroup` tokens this iteration (`kind: 'unitGroup'`). A token's own
`onPointerDown` (`UnitGroupTokens.tsx`) calls `e.stopPropagation()` (so it doesn't also start a pan)
and sets `uiStore.drag = { entityId, kind: 'unitGroup', fromPlanet }`.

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

**Drop-target registry**: `DropTarget`s (`{ id, kind: 'planet'|'slot', worldAnchor, accepts, onDrop }`)
register/unregister themselves on mount/unmount into `uiStore.dropTargets` via
`src/scene/dnd/registry.ts`'s `useRegisterDropTarget`. Every `<Planet>` registers itself as a
`kind: 'planet'` target whose `accepts` is `p.kind === 'unitGroup'` and whose `onDrop` calls
`moveUnitGroup`. This registry is the seam a future card→map or unit→map drag would reuse — see §10.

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

## 5. The card display model

One component owns preview, hover-enlarge, and on-demand loading for **every** card anywhere in the
app — the hand, event cards in play, and the discard pile all reuse it.

### `<Card>` (`src/hud/common/Card.tsx`)

- Renders a small **preview** `<img>` (`loading="lazy"`, `decoding="async"`) inside a fixed-size
  `div` (width prop, height derived from `CARD_ASPECT`), plus a lightweight CSS placeholder shown
  until the image is `loaded`.
- On `pointerenter` (after `ENLARGE_DELAY_MS = 130`) or `focus` (immediate, for keyboard/a11y),
  portals a full-quality `<img>` into the shared pop layer (see below), positioned by
  `src/hud/common/cardPosition.ts`'s `computeEnlargedPosition` — centers on the preview's screen
  rect, then clamps so the enlarged box (24% of viewport width, clamped to `[220, 340]`px) never
  overflows the viewport (`margin = 12`px). Collapses on `pointerleave` (`COLLAPSE_DELAY_MS = 100`,
  cancelled if the pointer re-enters either the preview or the portaled overlay) or `blur`.
- Hover/enlarge state routes through `uiStore.hoveredCardId`/`enlargedCardId` — not local
  component state — so only one card is ever enlarged app-wide.

### `useCardImage` (`src/hud/common/useCardImage.ts`)

- Gates loading behind an `IntersectionObserver` (`rootMargin: '200px'`) on the preview element, so
  off-screen/collapsed-hand cards never load — **or** an explicit `prefetch()` call (which `<Card>`
  fires on `pointerenter`, so the enlarge feels instant rather than waiting on scroll-into-view).
- Every load funnels through one **module-level, shared, concurrency-capped queue**
  (`src/hud/common/loadQueue.ts`'s `createConcurrencyQueue(4)`), so many simultaneously-visible
  cards don't all decode at once. An `inFlight: Map<url, Promise>` additionally de-dupes loads of
  the same asset across multiple `<Card>` instances (e.g. a card visible in both a hand sliver and
  the open fan).
- Environments without `IntersectionObserver` fall back to loading immediately (documented as a
  deliberate "load rather than never load" choice).

### The hand (`src/hud/bottom/CardHand.tsx`)

Two states, driven by `uiStore.handOpen` plus local `pinned` component state (click-to-pin isn't in
the frozen `uiStore` contract, and doesn't need to be — it only affects this component's own
`pointerleave` handler):

- **Collapsed** (default): a tight `-30px`-overlapping stack of `<CardBack>` slivers (44px wide),
  rendered inline in the bottom bar's normal flex flow.
- **Open** (hover after `OPEN_DELAY_MS = 0`, or click-to-pin): portals every hand card into the
  shared pop layer via `createPortal`, laid out by `src/hud/common/handLayout.ts`'s
  `computeHandFanLayout(count, index, DEFAULT_FAN_CONFIG)` — a pure function computing per-card
  rotation (±28° max, 6°/card), horizontal offset (46px/card), a slight quadratic "droop" for outer
  cards, and a center-out z-index stack, so the fan reads like a physically held hand. The fan is
  **absolutely positioned above the collapsed stack's anchor rect** — it does not reflow the bottom
  bar. Each open-fan card is a full 92px-wide `<Card>`, so per-card hover-enlarge still works inside
  the open hand.

### The shared pop layer (`src/hud/common/PopLayer.tsx` / `popLayerContext.ts`)

A single DOM node (`.hud-pop-layer`, `z-index: var(--z-hud-pop)` = 40) is created once by
`<PopLayerProvider>` (wrapping `TopBar`/`LeftRail`/`BottomBar` inside `<HudOverlay>`) and exposed
via `usePopLayer()`. Both `<Card>`'s enlarge overlay and `<CardHand>`'s open fan portal into this
one node, so expanded content renders above the bottom bar without shifting page layout. Consumers
must tolerate `null` on the very first render (the ref hasn't committed yet) and simply skip
portaling until it appears.

### Event-card slicing (`src/engine/eventCardGrid.ts`)

`eventcardsfront.jpg` is a 5000×4900, 10-column sprite sheet of 45 cards (each cell 500×615px).
`EVENT_GRID` + `eventCardRect(index)` is the single source of truth for that geometry — a pure,
side-effect-free module importable from both a Node build script (`scripts/prep-assets.mjs`, which
slices the two cells the prototype actually ships) and the runtime/tests. The two sliced cells
(`0.webp`, `1.webp` in `public/assets/cards/event/`) are then treated by `<Card>` exactly like any
other card — no runtime cropping logic exists; slicing is a one-time build step.

---

## 6. Data & contracts

### `src/engine/types.ts` — the hand-authored wire-shape subset

Explicitly documented as **not** the full future server schema — only the fields this prototype
renders. Ids are opaque branded scalars (`PlayerId = string & { __brand }`, etc.) with constructor
helpers (`playerId(v)`, `planetId(v)`, `cardId(v)`, `unitDefId(v)`) so fixtures stay easy to author
without casts at every call site.

```ts
interface Catalog {
  units: Record<UnitDefId, UnitDef>       // { id, name } — no stats modeled
  cards: Record<CardId, CardDef>          // { id, name, art, attack?, defense? }
  cardBackArt: string
  planetsMeta: Record<PlanetId, PlanetMeta>  // { name, faceArt, modelOverride? }
}

interface PlayerView {
  phase: 'PLANNING' | 'EXECUTION' | 'REGROUPING'
  round: number
  localPlayerId: PlayerId
  players: PlayerSummary[]                // includes local + opponents
  planets: PlanetState[]
  connections: [PlanetId, PlanetId][]     // adjacency for routes
  localPlayer: LocalPlayerState
}

interface PlayerSummary {
  id: PlayerId; name: string; leader: string
  race: 'terran' | 'protoss' | 'zerg'
  colorIndex: number; conquestPoints: number; isActive: boolean
}

interface PlanetState {
  id: PlanetId; pos: { x: number; z: number }
  directions: Direction[]                  // 'U'|'D'|'L'|'R' — selects the World*.obj variant
  rotationY?: number
  orderSlots: OrderSlot[]; unitGroups: UnitGroup[]
  base?: { ownerId: PlayerId }; conquestMarker?: number
}

interface LocalPlayerState {
  buildableUnits: UnitDefId[]
  moduleSlots: { id: string; filled: boolean }[]
  resourceCards: { id: string; value: number }[]
  hand: CardId[]; eventCardsInPlay: CardId[]
  drawCount: number; discardCount: number
  discardTopId?: CardId                    // optional — added post-plan, see §8
}
```

Thin, deliberately non-sealed `Command`/`Event`/`Rejection` envelopes (`{ type: string; payload?: unknown }`
shape) exist so `EngineClient`'s method signatures match the future transport shape, without
attempting to model the real sealed hierarchies.

### Fixture content actually authored (`src/engine/fixtures/`)

- **`catalog.ts`**: 11 buildable unit names (Marine → Battlecruiser, name-only); 7 combat cards
  (ids `0`–`6`, art `/assets/cards/combat/{id}.jpg`); 2 event cards (ids `101`/`102`, sliced sheet
  art); 7 planets' meta (name + `faceArt`).
- **`playerView.ts`**: local player **Arcturus Mengsk** (terran, red) + 3 opponents — **Aldaris**
  (protoss, blue, `isActive: true`), **Queen of Blades** (zerg, green), **Jim Raynor** (terran,
  yellow) — conquest points 4/5/6/7. 7 planets on a coarse grid (`antigaprime, erebusstation,
  vyctorv, tarsonis, chausara, bhekarro, paladinobelt`), echoing the mockup's
  Erebus Station–Vyctor V–Tarsonis–Bhekar Ro cluster, with `antigaprime`/`chausara`/`paladinobelt`
  placed as edge/off-view planets to prove panning. Local hand = 7 combat cards (ids `0`–`6`);
  `drawCount: 9`, `discardCount: 3`, `discardTopId: 4`.

### `directions` ↔ `connections` invariant

Every planet's `directions` array is hand-verified (in code comments) to agree with the
`connections` adjacency list — e.g. `tarsonis: ['L','R','D']` because it connects `L`→`vyctorv`,
`R`→`chausara`, `D`→`bhekarro`. This invariant is **not enforced by types**, only by fixture-author
discipline and comments; `fixtures.test.ts` (15 assertions) is the automated check — see §9.

### The palette (`src/state/palette.ts`)

```ts
PLAYER_COLORS = ['#d64545' /*red*/, '#3f78c9' /*blue*/, '#4caf6b' /*green*/,
                 '#e0b53a' /*yellow*/, '#d98336' /*orange*/, '#8b5cc9' /*purple*/]
playerColor(colorIndex: number): string   // double-modulo wrap, handles negative indices
RACE_DEFAULT_COLOR_INDEX: Record<Race, number> = { terran: 0, protoss: 1, zerg: 2 }
raceColor(race: Race): string
```
Single source of truth for every player color — badges, conquest chips, unit-group tokens, base
markers, `BuildableUnits`' race-tinted swatches all resolve through this file.

---

## 7. Design tokens & visual language

| Category | Values | Source |
|---|---|---|
| Chrome background | `#0b0e14` → `#12151d` gradient/alt | `index.css` `--chrome-bg[-alt]`, `scene/constants.ts` `CHROME_BG[_ALT]` |
| Accent / play boundary | `#3ad0b0` (cyan-green) | `--panel-accent`, `PANEL_ACCENT`, `PLAY_BOUNDARY_COLOR` |
| Space background | `#05060a` | `SPACE_BACKGROUND` (Canvas clear color) |
| Player palette | red/blue/green/yellow/orange/purple, listed above | `state/palette.ts` |
| Radii | `2px` (sm), `6px` (md) | `--radius-sm/-md` |
| Spacing | `4px`, `8px` steps | `--space-1/-2` |
| Card aspect | `2089/1354 ≈ 1.543` | `hud/common/cardGeometry.ts` `CARD_ASPECT` (shared by every card size everywhere) |

### Placeholder-vs-real-asset policy, as actually built

| Set | Real asset | Files present |
|---|---|---|
| A — Combat cards | **Real** | `public/assets/cards/combat/0.jpg`…`6.jpg` (7 of the 21 available — only what fixtures reference) |
| B — Card back | **Real** | `public/assets/cards/back/genericcardbg.jpg` |
| C — Planet markers | **Real** | `public/assets/planets/{antigaprime,bhekarro,chausara,erebusstation,paladinobelt,tarsonis,vyctorv}.jpg` (all 7 fixture planets) |
| D — World models | **Real** | `public/assets/models/{WorldLR,WorldLRD,WorldUR}.obj` — only the 3 direction-combos the fixtures actually use, not the full permitted set |
| E — Event-card sheet | **Real (sliced)** | `public/assets/cards/event/{0,1}.webp` — 2 of 45 cells, converted to WebP (only the sliced set was re-encoded; A/B stayed as source JPGs) |
| F — Token OBJs | **Not used** | No files copied; every planet attachment is a primitive mesh (see §4.4) |
| Everything else | **`[PLACEHOLDER]`** | Faction badges, unit tiles, module slots, resource chips, conquest chip color/shape, active-player indicator, menu popover, icon stubs — all CSS/geometry/text, explicitly commented `[PLACEHOLDER]` at each component |

---

## 8. Deviations from the original plan

The plan lives in [`../agents/tasks/implementation-init/`](../agents/tasks/implementation-init/README.md). Where the as-built code differs, the code is authoritative; differences found by
reading the source (not the plan) are:

| Area | Plan | As-built | Where |
|---|---|---|---|
| Camera default/focus distance | Not numerically specified; tuning left to implementation | `CAMERA_DEFAULT_FOCUS_DISTANCE = 15`, explicitly tuned during the Phase 7 integration pass; code comment records the prior value (`10`) was "too tight: planets/labels clipped at the edges" on a 1280+ wide viewport | `src/scene/constants.ts` |
| Play boundary implementation | "Two viable implementations... choose deliberately" (in-scene vs. CSS overlay) | Both exist in the tree; CSS overlay (`src/hud/PlayBoundary.tsx`) is active, the in-scene `THREE.LineLoop` (`src/scene/PlayBoundary.tsx`) is kept but gated off via `SHOW_IN_SCENE_PLAY_BOUNDARY = false` | §4.7 above |
| `discardTopId` | `LocalPlayerState` sketch in `06-assets-and-data.md` §3 has no such field; discard was only a count | Added as an **optional** field so `<DrawDiscardPiles>` can show the mockup's reference-card-face discard pile via `<Card>`, falling back to `<CardBack count>` when absent (e.g. a server that only ever sends a count) | `src/engine/types.ts` `LocalPlayerState.discardTopId`; `src/hud/bottom/DrawDiscardPiles.tsx` |
| `constants.ts` vs `sceneConstants.ts` split | Plan's folder sketch (`02-tech-architecture.md` §5) lists one `scene/constants.ts` | Split into `scene/constants.ts` (frozen, world-scale/camera/chrome — shared/cross-cutting) and `scene/sceneConstants.ts` (scene-local: pan/zoom feel, click-vs-drag thresholds, drag/token sizing, debug flags) — a refinement made during implementation, not spelled out in the plan | `src/scene/constants.ts` header comment vs `src/scene/sceneConstants.ts` header comment |
| Menu button | "Opens nothing meaningful yet — a stub menu/panel or a `console.log`/no-op with a TODO" | Goes slightly further than the minimum: a small popover ("Menu" / "Not implemented in this prototype.") rather than a bare `console.log`, still functionally a no-op | `src/hud/top/TopBar.tsx` |
| `directions → axis` convention | Deferred as open question #8 ("postpone... verify against 1–2 models, then test") | Settled and codified as a fixed `DIRECTION_AXIS` map in `constants.ts`, with `rotationY` as the documented escape hatch — no longer an open question | `src/scene/constants.ts` |
| Token OBJs (asset set F) | Optional — "use it only if the core is done; otherwise primitives are fine" | Not used at all; every attachment is a primitive mesh + drei `<Text>` | §4.4 above |
| Event-card / combat-card re-encoding | "Re-encoding... to WebP/AVIF... is encouraged" (for all card categories) | Only applied to the sliced event-card cells (`.webp`); combat cards and the card back stayed as source `.jpg` (already within the "keep original pixel dimensions" allowance) | `public/assets/cards/` |
| Concurrency-capped image queue | Spec: "cap concurrent fetches/decodes" (no concrete design mandated) | Implemented as a standalone, unit-tested pure module (`createConcurrencyQueue`), shared module-wide with an `inFlight` de-dupe map | `src/hud/common/loadQueue.ts` |
| Shared pop layer | Conceptual `z-40` layer described in `03-layout-system.md` §2 | Formalized as a dedicated `<PopLayerProvider>` + context, rather than an ad hoc portal target per consumer | `src/hud/common/PopLayer.tsx` / `popLayerContext.ts` |

---

## 9. Testing

- **Runner**: Vitest, configured in `vite.config.ts` (same file configures Vite + Vitest — no
  separate `vitest.config.ts`). Default environment is `'node'` (most logic is DOM-independent);
  a file would opt into `jsdom` per-file with a `// @vitest-environment jsdom` docblock if ever
  needed — none currently is. `globals: false`, so every test file imports `describe`/`it`/`expect`
  from `'vitest'` explicitly.
- **Run**: `npm test` (→ `vitest run`) or `npm run test:watch`.
- **Current status** (verified by running the suite): **14 test files, 97 tests, all passing.**

| File | Covers |
|---|---|
| `src/engine/eventCardGrid.test.ts` | `eventCardRect` sprite-sheet cell math |
| `src/engine/fixtures/fixtures.test.ts` | The `directions` ↔ `connections` invariant across every fixture planet, plus other fixture-shape sanity checks (15 assertions — the largest suite) |
| `src/hud/common/cardPosition.test.ts` | Enlarged-card overlay clamping/centering |
| `src/hud/common/handLayout.test.ts` | Hand-fan rotation/offset/z-index math |
| `src/hud/common/initials.test.ts` | Leader-name → 2-letter initials rule (stop-word handling) |
| `src/hud/common/loadQueue.test.ts` | Concurrency-capped task queue |
| `src/hud/common/opponents.test.ts` | `selectOpponents` (excludes local player) |
| `src/scene/constants.test.ts` | `worldModelUrl` direction→filename mapping, `gridToWorld` |
| `src/scene/dnd/hitTest.test.ts` | `nearestValidTarget` drop hit-testing |
| `src/scene/lib/ground.test.ts` | `screenToNdc`, `rayGroundIntersection` |
| `src/scene/lib/mapBounds.test.ts` | `computeMapBounds`, `clampTarget`, `boundsCenter` |
| `src/scene/lib/panZoom.test.ts` | `panDelta`, `zoomedDistance`, `zoomTargetShift` (largest pure-math suite, 9 assertions) |
| `src/state/gameStore.test.ts` | `seed`, `moveUnitGroup` |
| `src/state/palette.test.ts` | `playerColor` wraparound (including negative indices), `raceColor` |

The pattern throughout: anything that can be pure (coordinate math, layout math, fixture
invariants, store reducers) is factored out of components/hooks into a plain-TS module and tested
directly, without a live `Canvas` or DOM. `npm run build` (`tsc -b && vite build`) and `npm run lint`
(`oxlint`) both pass clean as of this writing.

---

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

**Minor visual polish item — planet label bleed**: planet name labels are rendered as world-space
drei `<Text>` sized off `LABEL_SIZE = PLANET_DISC_RADIUS * 0.3` (`src/scene/sceneConstants.ts`), so
their on-screen size scales with camera zoom like any other 3D object. At the default/zoomed-in
framing, longer names ("Bhekar Ro", "Erebus Station") visibly extend past their planet's disc edge
into neighboring dark space, and — because 3D scene content is not inset-aware the way camera focus
is (§4.1) — can run under the bottom HUD bar at close zoom (visible in
[`04-menu-open.png`](../agents/verification/04-menu-open.png) and
[`05-hand-open.png`](../agents/verification/05-hand-open.png)). Not a functional bug; a follow-up
would either clamp `LABEL_SIZE` at high zoom or switch labels to a `<Html>`/screen-space label that
can be masked/inset like the panels are.

**Other known gaps, consistent with the plan's explicit out-of-scope list**
([`08-open-questions-and-risks.md`](../agents/tasks/implementation-init/08-open-questions-and-risks.md) §4): no responsive/mobile layout (desktop-landscape only,
target minimum ~1280×720); no accessibility investment beyond basic `aria-label`s/roles; no
animations tied to real server events (there are none yet to animate); the production build emits
one ~1.2MB JS chunk with no code-splitting (flagged by Vite's own build warning, not yet addressed).
