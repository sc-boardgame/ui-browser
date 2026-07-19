# UI Design — As-Built (`ui-browser` main screen)

**Status:** the prototype described here is complete and committed, through **Iteration 2.1**
(a follow-up fix pass on top of Iteration 2: real per-area unit membership replacing round-robin
display, the order marker switched to the textured `hexagon.obj` model, a corrected z-axis marker
rotation, and the hand reworked from a screen-centered MTG-Arena fan into a compact inline slot in
the bottom bar — see the Iteration 2.1 note at the top of §8). Iteration 2 itself added per-area
snappoints, a real resource-card panel, and real hero/faction art. Iteration 1 landed at `main`
tip `6aaa215` ("Wave 3: Phase 7 — top bar polish, play boundary, integration pass"); Iteration 2
(and its 2.1 follow-up) build on top of it per
[`../agents/tasks/iteration2/README.md`](../agents/tasks/iteration2/README.md).
This document describes what actually exists in `src/`, verified by reading the code — not the
original plan. For the Iteration-0 plan this was originally built from, see
[`../agents/tasks/implementation-init/`](../agents/tasks/implementation-init/README.md) (superseded
by this document where the two disagree — §8 below lists the differences). For a fast-start
contributor guide, see [`summarization.md`](./summarization.md).

Reference design: [`main-screen-figma.png`](./main-screen-figma.png).
Running-app screenshots: [`../agents/verification/`](../agents/verification/) (`01-initial-load.png`,
`02-after-pan.png`, `03-after-zoom.png`, `04-menu-open.png`, `05-hand-open.png`,
`06-card-enlarged.png`) — **these predate Iteration 2 / 2.1** (taken against the Iteration-1
collapsed hand and pre-area planet rendering, and don't reflect the Iteration 2.1 hand rework or
scene fixes either); no fresh screenshots against the current build exist yet, see §10.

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
     │               │    (per planet: <AreaMarkers/>, <OrderMarkerStack/>,
     │               │     <UnitGroupTokens/>, <BaseMarker/>, <ZAxisMarker/> — iter. 2)
     │               ├─ <RouteMarkers/> (iter. 2)         src/scene/map/RouteMarkers.tsx
     │               ├─ <DragLayer/>                     src/scene/map/DragLayer.tsx
     │               ├─ <ConnectionsLayer/> (debug, off) src/scene/map/ConnectionsLayer.tsx
     │               └─ <PlayBoundary/> (in-scene, off)  src/scene/PlayBoundary.tsx
     └─ <HudOverlay>                               src/hud/HudOverlay.tsx
         ├─ <PlayBoundary/> (CSS overlay, ACTIVE)    src/hud/PlayBoundary.tsx
         └─ <PopLayerProvider>                        src/hud/common/PopLayer.tsx
             ├─ <TopBar/>                              src/hud/top/TopBar.tsx
             ├─ <LeftRail/>                             src/hud/left/LeftRail.tsx → <PlayerOverviewCard/>
             ├─ <BottomBar/>                            src/hud/bottom/BottomBar.tsx → 6 segments,
             │    incl. <CardHand/> inline (iter. 2.1 — back in the right cluster)
             └─ <ResourceCards/> (iter. 2, own overlay)  src/hud/bottom/ResourceCards.tsx
```

Iteration 2 moved both `<CardHand>` and `<ResourceCards>` out of `<BottomBar>`'s flex row into
fixed-position overlays mounted directly by `<HudOverlay>`. **Iteration 2.1 moved `<CardHand>`
back inline** — it's now a compact slot in `<BottomBar>`'s right cluster again (between
`<EventCardsInPlay>` and `<DrawDiscardPiles>`), no longer a `<HudOverlay>` sibling; it's still
inside `<PopLayerProvider>` (via `<BottomBar>`), so its cards keep working with the shared card
model. `<ResourceCards>` is unaffected and remains its own fixed overlay. See §3 Area 2 below for
why.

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
| `gameStore` | `src/state/gameStore.ts` | The `PlayerView`-shaped snapshot: `phase`, `round`, `localPlayerId`, `players`, `planets`, `connections`, `localPlayer`, `catalog`, `ready` | Server-owned. Seeded once by `EngineProvider` via `seed(view, catalog)`. The only other mutator is `moveUnitGroup(unitGroupId, fromPlanetId, toPlanetId, toAreaIndex)` (iter. 2.1 — gained `toAreaIndex`, plus a dedicated same-planet area→area branch so a group's `areaIndex` can change without a planet-to-planet move), called by the drop-target's `onDrop`, with an explicit `// TODO: reconcile with server events` comment marking it as a prototype-only optimistic update. |
| `uiStore` | `src/state/uiStore.ts` | Local view/interaction state: `focusTarget` (pending camera focus), `hoveredCardId`/`enlargedCardId`, `selectedEntityId`, `drag`, `dropTargets` (registry) | Client-local. Never touches game rules. |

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
  `[FactionPanel][BuildableUnits][ModuleSlots]` (left cluster) → flex spacer → `[EventCardsInPlay]`
  → `[CardHand][DrawDiscardPiles]` (right cluster). **Iteration 2** pulled `ResourceCards` and
  `CardHand` out of this row entirely (see the overlay below) — the bar shrank and lost the
  divider that used to separate `ResourceCards` from `ModuleSlots`. **Iteration 2.1 moved
  `CardHand` back into this row** — a compact inline slot in the right cluster, between
  `EventCardsInPlay` and `DrawDiscardPiles` (see "The hand" below and §5) — after it had briefly
  been its own screen-centered overlay in Iteration 2. `ResourceCards` is unaffected.
- **Segments and files**:

  | Segment | File | Renders |
  |---|---|---|
  | Faction panel | `src/hud/bottom/FactionPanel.tsx` | 56px `<FactionBadge>` showing the local player's real `heroArt` (iter. 2; falls back to the `[PLACEHOLDER]` initials fill when `imageSrc` is absent) + leader name |
  | Buildable units | `src/hud/bottom/BuildableUnits.tsx` | `[PLACEHOLDER]` tiles, one per `localPlayer.buildableUnits`, resolved through `catalog.units`; non-interactive |
  | Module slots | `src/hud/bottom/ModuleSlots.tsx` | `[PLACEHOLDER]` `<SlotBox filled?>` grid from `localPlayer.moduleSlots` |
  | Event cards in play | `src/hud/bottom/EventCardsInPlay.tsx` | `<Card>` (real card model) per `localPlayer.eventCardsInPlay`, width `CARD_W_INPLAY = 72`px (iter. 2 bump, was 56) |
  | Hand | `src/hud/bottom/CardHand.tsx` | (iter. 2.1, back inline) compact, heavily-overlapped fan of `<Card>`s for `localPlayer.hand`, capped to ~8vw wide at rest; click a card to persistently enlarge it — see §5 "The hand" |
  | Draw/discard piles | `src/hud/bottom/DrawDiscardPiles.tsx` | `<CardBack count={drawCount}>`; discard is `<Card>` if `discardTopId` is set, else `<CardBack count={discardCount}>`; width `CARD_W_DRAW_DISCARD = 68`px (iter. 2 bump, was 54) |

- **File**: `src/hud/bottom/BottomBar.tsx` + `BottomBar.css`.

**Iteration 2 — one fixed overlay, no longer part of the bar's flex flow** (mounted by
`<HudOverlay>`, a sibling of `<BottomBar>`, see §2.2):

- **Resource-card panel** (`src/hud/bottom/ResourceCards.tsx` + `.css`) — replaces the old
  `[PLACEHOLDER]` `<TokenChip>`-per-card row. Anchored top-left of the play area:
  `position: fixed; top: calc(var(--topbar-h) + var(--hud-gap) * 2); left: calc(var(--rail-w) +
  var(--hud-gap) * 2)`, `pointer-events: auto`. Renders the two default resource-field headers
  (`catalog.resourceHeaders.crystal`/`.gas`) side by side, then one row per planet (first-appearance
  order in `localPlayer.resourceCards`) with a crystal column and a gas column, each holding that
  planet's real resource-card art (`ResourceCardState.art`). Same-planet, same-type cards
  overlap-stack (see §6/§7 for the layout math). Read-only, no interaction.

**The hand — inline again as of Iteration 2.1** (`src/hud/bottom/CardHand.tsx` + `.css`): Iteration
2 briefly made the hand its own fixed, horizontally-centered, screen-protruding MTG-Arena overlay
(`position: fixed; left: 50%; bottom: 0`, protruding past the viewport at rest, full-reveal on
hover). **Iteration 2.1 retired that model entirely** and moved the hand back inline into
`<BottomBar>`'s right cluster (see the segments table above) — compact, heavily overlapped, and
not meant to be readable except when a card is explicitly clicked. See §5 "The hand" for the full
current interaction model.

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

Most planet attachments are primitive `three` meshes, but two use real models/textures instead of
a flat color: the z-axis marker (Iteration 2 — a **textured** `CircleGeometry` half-disc with a
real JPG mapped onto it) and, **as of Iteration 2.1, the order marker** — no longer a flat-colored
primitive prism, it's now the real `hexagon.obj` model (the plan's optional asset set F, unused
until this fix) textured with the real Terran order-marker art (see the table below).
`public/assets/models/` contains the four `World*.obj` variants the current fixtures reference
(`WorldLR.obj`, `WorldLRD.obj`, `WorldULD.obj`, `WorldUD.obj` — see §4.2 item 1) plus `hexagon.obj`.
Sizes are derived from `PLANET_DISC_RADIUS` in `src/scene/sceneConstants.ts` (the order marker's
uniform scale, `ORDER_MARKER_SCALE`, is likewise derived from it — see below). Iteration 2
subdivides each planet's face into `areaCount` (2/3/4)
areas — the dividers are baked into the art, never drawn by the client — and lays out attachments
against per-area centroids and other calibrated art-space points rather than the old fixed Z-bands:

| Token | Component | Shape | Draggable |
|---|---|---|---|
| Area anchor + drop target | `src/scene/map/AreaMarkers.tsx` | Subtle ring at each area's centroid (`src/scene/map/areas.ts`'s `areaSnappoints`); registers one `DropTarget` per area | N/A (drop surface) |
| Route marker | `src/scene/map/RouteMarkers.tsx` | Hex ring at the world-space midpoint of every real connection (`src/scene/map/routes.ts`'s `routeSnappoints`) | No |
| Order marker (stacked) | `src/scene/map/tokens/OrderSlots.tsx`'s `OrderMarkerStack` | **Iter. 2.1**: the real `hexagon.obj` model (a thin hexagonal prism), textured with the real Terran order-marker art (build/mobilize/research/special-order JPGs keyed by `OrderSlot.kind`), scaled up by `ORDER_MARKER_SCALE`; no longer owner-tinted — the art itself conveys the order type. All of a planet's order markers still pile at ONE exact planet-local point (no radial spread), differing only in `+Y` per `orderStackY` | No (static placeholder) |
| Unit group | `src/scene/map/tokens/UnitGroupTokens.tsx` + `UnitChip.tsx` | Owner-colored box + count `<Text>`, positioned at its own area's centroid — **iter. 2.1**: real per-area membership via `UnitGroup.areaIndex` (see below), not round-robin display | **Yes** — the one draggable token type |
| Base marker | `src/scene/map/tokens/BaseMarker.tsx` | Small owner-colored box | No |
| Z-axis route marker | `src/scene/map/tokens/ZAxisMarker.tsx` | **Textured** half-disc (`/assets/z-axis/yellow.jpg`), one per flagged dangling stub — **replaces the old `ConquestChip.tsx`, which is deleted** | No |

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
  different areas).
- **Route markers** (`src/scene/map/routes.ts`, unit-tested in `routes.test.ts`): `routeSnappoints`
  places one marker at the world-space midpoint between each connected pair's centers (exactly
  where their stubs meet, since `GRID_SPACING = 2·STUB_REACH`); an endpoint not present in
  `planets` (e.g. the excluded `moria`/`typhon`) yields no marker. `RouteMarkers.tsx` is a sibling
  of `<PlanetsLayer>` in `Scene.tsx` (a route spans two planets, so it isn't a planet child).
- **Order-marker pile** (`src/scene/sceneConstants.ts`'s `ORDER_HEX_LOCAL = {u: -0.58, v: -0.6}`,
  calibrated in art space against the painted lower-left hexagon graphic, mapped to planet-local via
  `artToLocal`): every order marker on a planet shares that one `(x, z)`, stacked upward by
  `ORDER_MARKER_STACK_DY = 0.06` per marker (`src/scene/map/tokens/layout.ts`'s `orderStackY`) —
  an exact pile, not a spread row. **Iteration 2.1**: each marker is now the real `hexagon.obj`
  model (`public/assets/models/hexagon.obj`, its first mesh geometry cached module-level, the same
  pattern as `useWorldModel`'s split-geometry cache) uniformly scaled by `ORDER_MARKER_SCALE`
  (`src/scene/sceneConstants.ts`, derived from `PLANET_DISC_RADIUS` — noticeably larger than the
  old primitive) and textured with the real Terran order art
  (`public/assets/markers/orders/{build,mobilize,research,specialorder}.jpg`, copied by
  `scripts/prep-assets.mjs`) keyed by `OrderSlot.kind` (an unrecognized/missing kind falls back to
  the neutral `specialorder.jpg`). The model's authored UVs pack both faces of the token onto the
  JPG, so the marker is no longer owner-tinted — the art conveys the order type.
- **Z-axis markers** (`src/scene/map/zAxis.ts`, unit-tested in `z-axis.test.ts`): the mockup's
  yellow half-circles are re-interpreted this iteration as z-axis **route** markers (not conquest
  chips — see the terminology note in §8's Iteration 2 summary) placed on `PlanetState.zAxisStubs`
  (a subset of `directions` with no connected neighbor). `zAxisMarkerTransform(d)` computes the
  planet-local offset (`STUB_REACH * Z_AXIS_STUB_FRAC` along the stub, `Z_AXIS_STUB_FRAC = 0.82`)
  and a `rotationY` so the textured half-disc's **round arc faces AWAY from the planet** (outward
  along the stub) and its flat edge faces the planet — matching the mockup. **Corrected in
  Iteration 2.1**: the base half-disc's round arc bulges toward local −Z (not +Z, as Iteration 2
  had assumed), so the correct rotation is `rotationY = atan2(dx, dz) + π` — the extra half-turn is
  the fix (Iteration 2 shipped every marker's arc turned 180° the wrong way, pointing at the planet
  instead of outward). The visual behavior this doc describes ("arc faces away from the planet")
  is unchanged — it just wasn't actually true until this fix landed.
  `ZAxisMarker.tsx` renders a `CircleGeometry(radius, 48, thetaStart=π, thetaLength=π)` textured with
  `/assets/z-axis/yellow.jpg` (1024², no alpha, the half-circle painted on the bottom half against a
  black background); a small UV `repeat`/`offset` (`Z_AXIS_TEX_INSET = 0.06`) zooms slightly into
  the art so the black border is trimmed — **no luminance/chroma-key shader**, the same "geometry/UV
  crop" approach used for planet faces (§4.2 item 3), carried over rather than reinvented.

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

## 5. The card display model

One component owns preview, hover-enlarge, and on-demand loading for **every** card anywhere in the
app — the hand, event cards in play, and the discard pile all reuse it.

**Iteration 2 — larger playfield cards**: in-play and draw/discard cards were bumped ~25% wider,
centralized in `src/hud/common/cardSizes.ts` (`CARD_W_INPLAY = 72` for `EventCardsInPlay`,
`CARD_W_DRAW_DISCARD = 68` for `DrawDiscardPiles` — both were previously 56/54px), mirrored as
`--card-w-inplay`/`--card-w-draw-discard` custom properties in `src/index.css` for visibility (the
CSS vars are documentation only — components pass plain TS numbers as the `width` prop). Resource
cards (§7 below) are explicitly exempt — they keep their own, smaller sizing.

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

### The hand (`src/hud/bottom/CardHand.tsx`) — reworked again in Iteration 2.1

Iteration 2 rebuilt the Iteration-1 collapsed-stack-that-opens-on-hover hand as an **always
revealed face-up**, MTG-Arena-style fan: a fixed, horizontally-centered overlay that protruded past
the bottom of the viewport at rest, with a reachability-invariant hover-lift model for enlarging a
card. **Iteration 2.1 retired that model entirely** in favor of a much smaller, quieter hand that
behaves like an ordinary bar segment rather than a floating overlay:

- **Mounting**: `<CardHand>` is back inline — a compact slot in `<BottomBar>`'s right cluster,
  between `<EventCardsInPlay>` and `<DrawDiscardPiles>` (see §2.2/§3) — no longer its own
  `<HudOverlay>`-mounted fixed overlay. `uiStore.handOpen` had already been retired in Iteration 2
  and stays retired; the hand's own hover state (`handHovered`) is still local component state.
- **Rest state**: the whole fan is capped to a total width of ~8vw
  (`handMaxFanWidthPx(viewportWidth)`, `HAND_MAX_WIDTH_VW_FRACTION = 0.08`, in
  `src/hud/common/handLayout.ts`) with heavy overlap (`DEFAULT_HAND_CONFIG.restOverlap = 0.85`,
  `cardWidth: 84`) — only a thin sliver of each card shows; the hand is explicitly not meant to be
  readable at rest.
- **Hover**: hovering anywhere in the hand's hit-area (`.hud-hand`) produces only a **slight**
  overlap-preserving spread (`hoverOverlap = 0.68`, still `< 1` so cards keep overlapping) — cards
  remain not readable from hover alone. This replaces Iteration 2's full-reveal hover-lift.
- **Click-to-enlarge, not hover-to-enlarge**: clicking a card sets `uiStore.selectedCardId`
  (`src/state/uiStore.ts` — a new field, distinct from the pre-existing hover-driven
  `enlargedCardId`; see "The shared pop layer" below) via `CardHand`'s `clickCard`, which toggles
  it (clicking the already-selected card clears it). `<CardHand>` passes
  `forceEnlarged={isSelected}` to that card's `<Card>` (`enlargeOnHover={false}` still suppresses
  the hover path on every hand card, as in Iteration 2). The enlarge is **persistent** — it stays
  open until another card is clicked, or the user clicks away — via a `document`-level
  `pointerdown` listener in `CardHand` that clears `selectedCardId` when the click target is
  outside both the hand's own container and the portaled `.hud-card-enlarged` overlay (so clicking
  the enlarged card itself, which is portaled elsewhere in the DOM, doesn't dismiss it).
- **`<Card forceEnlarged>`** (`src/hud/common/Card.tsx`, an additive prop): drives `isEnlarged =
  forceEnlarged || enlargedCardId === id`, independent of hover/focus timers and of the shared
  `enlargedCardId` field, so a clicked hand card reuses `<Card>`'s existing preview/enlarge/portal
  machinery — the same shared-pop-layer presentation used by a hovered event-in-play or discard
  card — just triggered by click and held open rather than timing out on `pointerleave`.
- **What was retired**: the old whole-hand-lift, per-card focus-lift, `focusedCardScale`, arc-droop
  (`arcCurvePx`), and the **reachability invariant** (`handHoverLift`/`focusedCardLift`, derived so
  a focused card's enlarge could never block a neighbor's hover target) are all gone — that
  machinery existed only to make a large hover-driven overlay usable, and the hand no longer has
  one.

All remaining layout math is pure and lives in `src/hud/common/handLayout.ts` (rewritten again,
unit-tested in `handLayout.test.ts`): `handRestStep(count, cfg)` / `handHoverStep(count, cfg)`
derive the per-card center-to-center step for the two states — rest is constrained by both a
heavy-overlap floor (`cardWidth * (1 - restOverlap)`) and the ~8vw budget spread across the gaps,
whichever is smaller; hover uses a fixed, smaller overlap and is allowed to exceed the rest budget
a little. `computeHandLayout(count, index, cfg, step, selectedIndex)` returns each card's
`translateX`, `rotateDeg` (a small fanned tilt, `maxRotateDeg: 6` — much less than Iteration 2's
`16`), and `zIndex` (base per-card stacking, with the selected card boosted to
`SELECTED_Z_INDEX = 5000`). There is no `translateYRest`/protrusion/arc-droop math anymore — the
hand renders inline in normal flex flow, not as a floating/clipped overlay, so none of that is
needed.

### The shared pop layer (`src/hud/common/PopLayer.tsx` / `popLayerContext.ts`)

A single DOM node (`.hud-pop-layer`, `z-index: var(--z-hud-pop)` = 40) is created once by
`<PopLayerProvider>` (wrapping `TopBar`/`LeftRail`/`BottomBar`/`ResourceCards` inside
`<HudOverlay>` — `<CardHand>` is inside this tree too, iter. 2.1, as a child of `<BottomBar>`) and
exposed via `usePopLayer()`. `<Card>`'s built-in enlarge overlay portals into this one node, so
expanded content renders above the bottom bar without shifting page layout. Consumers must
tolerate `null` on the very first render (the ref hasn't committed yet) and simply skip portaling
until it appears. **Iteration 2** briefly took `<CardHand>` out of this mechanism entirely (its own
fixed overlay, each hand card's focused-enlarge rendered in place rather than portaling).
**Iteration 2.1 reverses that**: hand cards go back through the same shared portal as every other
`<Card>` — a click sets `uiStore.selectedCardId`, `<CardHand>` passes `forceEnlarged={isSelected}`
to that card's `<Card>`, and `<Card>`'s existing `isEnlarged`/portal-into-`popLayer` logic (already
used for hover) does the rest; `forceEnlarged` is just a second trigger for the one presentation
path, independent of hover's `enlargedCardId`.

### Event-card art — Iteration 2 retired the sprite-sheet slicing pipeline

Iteration 1 shipped 2 event cards sliced at runtime-adjacent build time from a 5000×4900 sprite
sheet (`eventcardsfront.jpg`, 10 columns × 45 cells) via `src/engine/eventCardGrid.ts`'s
`EVENT_GRID`/`eventCardRect(index)`. **Iteration 2 switched to individual, high-quality,
phase-sorted source files** instead — the upstream `assets/main/shared/cards/event/` sprite sheet
was replaced by per-card files (e.g. `.../event/1/Aggressive Strategy x2.jpg`), copied by
`scripts/prep-assets.mjs` straight to `public/assets/cards/event/{101,102,103}.jpg` (ids in the
100+ range, distinct from combat-card ids 0–20 in the same `Catalog.cards` map) and treated by
`<Card>` exactly like any other card. **`eventCardGrid.ts` and its test are left in the tree but are
now unused/dead code** — the plan only asked to "wire the new high-quality event-card files," but
the source sprite sheet it depended on was actually removed upstream, so the slicing module has no
live caller (see §8's Iteration 2 note and §10).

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
  resourceHeaders: { crystal: string; gas: string }  // iter. 2 — the two default resource-field header images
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
  heroArt: string                          // iter. 2 — real hero/leader logo, e.g. '/assets/heroes/arcturusmengsk.png'
}

// iter. 2 — which units may occupy a planet area; prototype shape only.
type UnitCategory = 'flying' | 'nonflying' | 'all'

// iter. 2 — one subdivided area of a planet's face (a planet has `areaCount` of these).
interface PlanetArea {
  id: string; index: number; capacity: number; unitCategory: UnitCategory
}

interface PlanetState {
  id: PlanetId; pos: { x: number; z: number }
  directions: Direction[]                  // 'U'|'D'|'L'|'R' — selects the World*.obj variant
  rotationY?: number
  orderSlots: OrderSlot[]; unitGroups: UnitGroup[]
  base?: { ownerId: PlayerId }
  conquestMarker?: number                  // DEPRECATED iter. 2 — re-cast as a z-axis route marker (see zAxisStubs); field kept, no fixture populates it, old render path removed
  areaCount: 2 | 3 | 4                     // iter. 2 — from planetManifest.ts
  areas: PlanetArea[]                      // iter. 2 — length === areaCount
  zAxisStubs?: Direction[]                 // iter. 2 — dangling directions (⊆ directions) carrying a z-axis marker
}

// iter. 2 — crystal | gas
type ResourceType = 'crystal' | 'gas'

// iter. 2 — replaces the old bare `{ id, value }` resource placeholder.
interface ResourceCardState {
  id: string; planetId: PlanetId; areaIndex: number
  type: ResourceType; value: number; art: string; depleted?: boolean
}

interface LocalPlayerState {
  buildableUnits: UnitDefId[]
  moduleSlots: { id: string; filled: boolean }[]
  resourceCards: ResourceCardState[]        // iter. 2 — was `{ id: string; value: number }[]`
  hand: CardId[]; eventCardsInPlay: CardId[]
  drawCount: number; discardCount: number
  discardTopId?: CardId                    // optional — added post-plan, see §8
}
```

Thin, deliberately non-sealed `Command`/`Event`/`Rejection` envelopes (`{ type: string; payload?: unknown }`
shape) exist so `EngineClient`'s method signatures match the future transport shape, without
attempting to model the real sealed hierarchies.

### `src/engine/fixtures/planetManifest.ts` — the planet directions/areaCount source of truth (Iteration 2)

A hand-authored, typed table (`PLANET_MANIFEST` / `PLANET_MANIFEST_BY_ID`) verified against the
on-disk planet-marker filenames under `assets/main/shared/marker/planetary/planets/`, which encode
both `directions` and `areaCount` in the filename itself (`<name><DIRS>-<AREACOUNT>.<ext>`, e.g.
`bhekarro-UD-3.jpg` → `directions: ['U','D'], areaCount: 3`; dash-before-`DIRS` is inconsistent on
disk, e.g. `dylarivULRD-4.jpg`). `parsePlanetFilename` exists **only** to cross-check this table
against the real directory in `planetManifest.test.ts` (build-time/test-only — never imported at
runtime); the manifest itself is the thing fixtures and `scripts/prep-assets.mjs` actually consume.
`moria` (`moria-special-5.jpg`) and `typhon` (`typhon-L-2.png`) are both excluded entirely this
iteration (special/out-of-scope) and do not appear in the manifest.

### Fixture content actually authored (`src/engine/fixtures/`)

- **`catalog.ts`**: 11 buildable unit names (Marine → Battlecruiser, name-only); 7 combat cards
  (ids `0`–`6`, art `/assets/cards/combat/{id}.jpg`); 3 event cards (ids `101`–`103`, individual
  high-quality files — **not** sliced sheet art, see §5's event-card note); 4 planets' meta (name +
  `faceArt`); `resourceHeaders` (crystal/gas default header images).
- **`playerView.ts`**: local player **Arcturus Mengsk** (terran, red) + 3 opponents — **Aldaris**
  (protoss, blue, `isActive: true`), **Queen of Blades** (zerg, green), **Jim Raynor** (terran,
  yellow) — conquest points 4/5/6/7, each with a real `heroArt` logo. **The fixture cluster shrank
  to exactly 4 planets in Iteration 2**: `erebusstation, vyctorv, tarsonis, bhekarro` (the mockup's
  Erebus Station–Vyctor V–Tarsonis–Bhekar Ro cluster) — the 3 extra off-screen panning-demo planets
  from Iteration 1 (`antigaprime, chausara, paladinobelt`) were dropped because their old hand-picked
  `directions` conflicted with the new filename-encoded manifest, and the plan's recommended cluster
  didn't require them (see §8's Iteration 2 note). Every planet's `directions`/`areaCount` comes
  directly from `planetManifest.ts`; `areas[]` are placeholder-capacity (`capacity: 2,
  unitCategory: 'all'`) since real per-area capacity/category is rules-engine-owned, later work.
  `resourceCards` covers bhekarro (2 crystal + 1 gas, deliberately exercising the same-planet
  same-type stacking rule) + vyctorv (1 gas) + tarsonis (1 crystal + 1 gas). Local hand = 7 combat
  cards (ids `0`–`6`); `drawCount: 9`, `discardCount: 3`, `discardTopId: 4`.

### `directions` ↔ `connections` invariant (extended in Iteration 2)

Every planet's `directions` array is hand-verified (in code comments) to agree with the
`connections` adjacency list — e.g. `tarsonis: ['U','L','D']` because it connects `L`→`vyctorv`,
`D`→`bhekarro` (`U` dangles, flagged in `zAxisStubs`). This invariant is **not enforced by types**,
only by fixture-author discipline and comments; `fixtures.test.ts` is the automated check — see §9.
**Iteration 2 added two more invariants to the same file**: every planet's `areas.length ===
areaCount`, and every `zAxisStubs` entry is a member of that planet's `directions` (a dangling stub
can only be flagged as a z-axis marker if it's actually a direction the planet has, per
`zAxisStubs ⊆ directions`).

### The palette (`src/state/palette.ts`)

```ts
PLAYER_COLORS = ['#d64545' /*red*/, '#3f78c9' /*blue*/, '#4caf6b' /*green*/,
                 '#e0b53a' /*yellow*/, '#d98336' /*orange*/, '#8b5cc9' /*purple*/]
playerColor(colorIndex: number): string   // double-modulo wrap, handles negative indices
RACE_DEFAULT_COLOR_INDEX: Record<Race, number> = { terran: 0, protoss: 1, zerg: 2 }
raceColor(race: Race): string
```
Single source of truth for every player color — badges, unit-group tokens, base markers,
`BuildableUnits`' race-tinted swatches all resolve through this file. Two markers are exceptions,
both textured with fixed real art instead of an owner tint: the Iteration 2 z-axis marker (a
fixed textured half-disc) and, **as of Iteration 2.1, the order marker** (real `hexagon.obj` +
order-kind JPGs — order markers used to be owner-tinted primitives; see §4.4).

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
| C — Planet markers | **Real** | `public/assets/planets/{erebusstation,vyctorv,tarsonis,bhekarro}.jpg` — the 4-planet Iteration 2 cluster (down from 7 in Iteration 1, see §6); source filenames encode direction/areaCount (`planetManifest.ts`) but are copied to these stable public names |
| D — World models | **Real** | `public/assets/models/{WorldLR,WorldLRD,WorldULD,WorldUD}.obj` — the 4 direction-combos the current fixtures resolve to (Iteration 2 dropped `WorldUR.obj`, added `WorldULD.obj`/`WorldUD.obj`), not the full permitted set |
| E — Event cards | **Real (individual files, iter. 2)** | `public/assets/cards/event/{101,102,103}.jpg` — 3 high-quality phase-sorted cards, copied as-is; **the old sprite-sheet-slicing pipeline (set E in Iteration 1) is retired** — see §5's event-card note. `eventCardGrid.ts` remains in the tree, unused |
| F — Token OBJs | **Not used** | No files copied; every planet attachment is a primitive mesh (see §4.4) |
| Z-axis markers (iter. 2) | **Real (textured)** | `public/assets/z-axis/yellow.jpg` (1024², no alpha) — the only color shipped; see §4.4 |
| Resource cards + headers (iter. 2) | **Real** | `public/assets/resources/{header-crystal.png, header-gas.png, bhekarro-{1,2,3}.jpg, vyctorv-1.jpg, tarsonis-{1,2}.jpg}` — renamed on copy from spaced source filenames (e.g. `Bhekar Ro 1.jpg` → `bhekarro-1.jpg`) |
| Hero/faction logos (iter. 2) | **Real** | `public/assets/heroes/{arcturusmengsk,aldaris,queenofblades,jimraynor}.png` — near-square but wildly different native resolutions (382²–1126² px); rendered via `<FactionBadge imageSrc>` (`object-fit: contain`) |
| Everything else | **`[PLACEHOLDER]`** | Unit tiles, module slots, active-player indicator, menu popover, icon stubs — still CSS/geometry/text, explicitly commented `[PLACEHOLDER]` at each component. (Faction badges and resource cards moved from this row to real-asset rows above in Iteration 2; the old conquest-chip placeholder is gone, replaced by the real textured z-axis marker.) |

---

## 8. Deviations from the original plan

The plan lives in [`../agents/tasks/implementation-init/`](../agents/tasks/implementation-init/README.md). Where the as-built code differs, the code is authoritative; differences found by
reading the source (not the plan) are:

### Iteration 2 summary

A second plan, [`../agents/tasks/iteration2/README.md`](../agents/tasks/iteration2/README.md),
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

## 9. Testing

- **Runner**: Vitest, configured in `vite.config.ts` (same file configures Vite + Vitest — no
  separate `vitest.config.ts`). Default environment is `'node'` (most logic is DOM-independent);
  a file would opt into `jsdom` per-file with a `// @vitest-environment jsdom` docblock if ever
  needed — none currently is. `globals: false`, so every test file imports `describe`/`it`/`expect`
  from `'vitest'` explicitly.
- **Run**: `npm test` (→ `vitest run`) or `npm run test:watch`.
- **Current status** (verified by running the suite, post-Iteration-2.1): **21 test files, 201
  tests, all passing.** (Iteration 1 was 14 files / 97 tests — Iteration 2 added 7 files: 6 new
  pure-logic suites plus `scripts/assetDimensions.test.ts`, which lives outside `src/` since it
  checks copied `public/assets/` files rather than app logic. Iteration 2.1 is a fix pass on
  existing files — no new test files, but `gameStore.test.ts`, `z-axis.test.ts`, and
  `handLayout.test.ts` gained/changed cases, netting 187 → 201 tests.)

| File | Covers |
|---|---|
| `src/engine/eventCardGrid.test.ts` | `eventCardRect` sprite-sheet cell math — tests a module that is now unused dead code (§5, §8) |
| `src/engine/fixtures/fixtures.test.ts` | The `directions` ↔ `connections` invariant across every fixture planet, plus (Iteration 2) `areas.length === areaCount` and `zAxisStubs ⊆ directions`, plus other fixture-shape sanity checks |
| `src/engine/fixtures/planetManifest.test.ts` | (Iter. 2) `parsePlanetFilename` filename-parsing rules; cross-checks `PLANET_MANIFEST` against the real on-disk planet-marker directory |
| `src/hud/bottom/resourceLayout.test.ts` | (Iter. 2) `groupResources` (per-planet crystal/gas grouping), `stackOffset`, `STRIP_HEIGHT_PX` derivation |
| `src/hud/common/cardPosition.test.ts` | Enlarged-card overlay clamping/centering |
| `src/hud/common/handLayout.test.ts` | (Rewritten Iter. 2, rewritten again Iter. 2.1) `handRestStep`/`handHoverStep`/`computeHandLayout` count-driven spacing for the compact inline hand; the Iter. 2 reachability-invariant derivations (`handHoverLift`/`focusedCardLift`/`focusedCardScale`) are gone along with the model they supported |
| `src/hud/common/initials.test.ts` | Leader-name → 2-letter initials rule (stop-word handling) |
| `src/hud/common/loadQueue.test.ts` | Concurrency-capped task queue |
| `src/hud/common/opponents.test.ts` | `selectOpponents` (excludes local player) |
| `src/scene/constants.test.ts` | `worldModelUrl` direction→filename mapping, `gridToWorld` |
| `src/scene/dnd/hitTest.test.ts` | `nearestValidTarget` drop hit-testing |
| `src/scene/lib/ground.test.ts` | `screenToNdc`, `rayGroundIntersection` |
| `src/scene/lib/mapBounds.test.ts` | `computeMapBounds`, `clampTarget`, `boundsCenter` |
| `src/scene/lib/panZoom.test.ts` | `panDelta`, `zoomedDistance`, `zoomTargetShift` |
| `src/scene/map/areas.test.ts` | (Iter. 2) `artToLocal` transform, `areaSnappoints` for 2/3/4-area layouts |
| `src/scene/map/routes.test.ts` | (Iter. 2) `routeSnappoints` midpoints + axis, excluded-endpoint handling |
| `src/scene/map/z-axis.test.ts` | (Iter. 2) `zAxisMarkerTransform` (arc-faces-away-from-planet), `zAxisSnappoints` |
| `src/scene/map/tokens/layout.test.ts` | `rowOffsets`; (Iter. 2) `orderStackY` exact-pile math |
| `src/state/gameStore.test.ts` | `seed`, `moveUnitGroup` |
| `src/state/palette.test.ts` | `playerColor` wraparound (including negative indices), `raceColor` |
| `scripts/assetDimensions.test.ts` | (Iter. 2, outside `src/`) asserts copied `public/assets/` files (planet markers, z-axis marker, resource headers/cards, hero logos, event cards) actually have the measured pixel dimensions/aspect the layout math assumes — the guardrail against a re-export silently changing a size |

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
| Dead code: event-card sprite-sheet slicing (iter. 2) | `eventCardGrid.ts`/`eventCardGrid.test.ts` are no longer called from anywhere (the sprite sheet they sliced was removed upstream) — a candidate for deletion rather than a seam to build on | `src/engine/eventCardGrid.ts` |

**Resolved in Iteration 2 — planet label bleed**: the Iteration 1 limitation here (world-space
drei `<Text>` planet-name labels bleeding past the disc edge / under the bottom bar at close zoom)
is now moot — the client no longer draws a name label at all; the name is baked into the planet's
face art (§4.2 item 4). The old screenshots that showed the bleed
([`04-menu-open.png`](../agents/verification/04-menu-open.png),
[`05-hand-open.png`](../agents/verification/05-hand-open.png)) are stale and predate Iteration 2.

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
  [`../agents/verification/`](../agents/verification/) — the ones there predate both Iteration 2
  and Iteration 2.1's further changes, and no longer reflect the current layout (see the
  resolved-label-bleed note above). Calibration constants tuned by inspection
  (`AREA_SNAP_RADIUS_FRAC`, `ORDER_HEX_LOCAL`, `ORDER_MARKER_SCALE`, `Z_AXIS_STUB_FRAC`,
  `Z_AXIS_TEX_INSET`) should be re-checked against a live render before treating them as final —
  Iteration 2.1 fixed the z-axis rotation's *formula* by inspection/math, not by comparing against
  a live render either.

**Other known gaps, consistent with the plan's explicit out-of-scope list**
([`08-open-questions-and-risks.md`](../agents/tasks/implementation-init/08-open-questions-and-risks.md) §4): no responsive/mobile layout (desktop-landscape only,
target minimum ~1280×720); no accessibility investment beyond basic `aria-label`s/roles; no
animations tied to real server events (there are none yet to animate); the production build emits
one ~1.2MB JS chunk with no code-splitting (flagged by Vite's own build warning, not yet addressed).
