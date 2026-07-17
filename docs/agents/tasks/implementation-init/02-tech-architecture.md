# 02 — Technical Architecture

## 1. The central decision: one Canvas + DOM overlays (hybrid)

**Recommendation: a single full-screen React Three Fiber `<Canvas>` renders the map viewport (Area 3),
and Areas 1, 2, and 4 are 2D HTML/CSS panels absolutely positioned on top of it as an overlay layer.**

The brief explicitly invites this ("consider the entire screen our viewport and map the other areas as
2D UI elements on top"). It is the right call:

- **The map genuinely needs 3D**: an angled fixed camera, planet discs on extruded blocks, raycast-based
  drag-and-drop, pan/zoom. R3F/three is the correct tool.
- **The panels are text- and image-heavy 2D UI** with hover expansion, scrolling, and many small labels
  (player names, conquest numbers, unit names, card counts). Rendering that in WebGL (e.g. drei `<Html>` or
  `<Text>`) is far more costly to build, style, and make accessible than plain DOM. Use DOM.
- **"Entire screen is the viewport"**: the Canvas fills `100vw × 100vh` and sits at the bottom of the
  z-stack; the map is full-bleed *behind* the panels (matching the mockup, where planets are visible up
  to the panel edges). Panels are drawn on top with their own backgrounds.

### Pointer routing (the one subtlety)

The overlay must not swallow map interaction. Structure it so:

- The overlay **container** is `position: fixed; inset: 0; pointer-events: none;` — clicks pass through to
  the Canvas by default.
- Each **panel** (Left, Bottom, Top) re-enables `pointer-events: auto;` on itself, so the panels are
  interactive but the transparent gaps between them are not, and the map beneath the gaps receives
  pan/zoom/drag.
- The Canvas is a normal sibling underneath (`z-index: 0`); panels are `z-index: 10+`.

This is a well-trodden pattern and avoids an invisible full-screen div stealing wheel/drag events from
the map.

### Alternatives considered (and rejected for this iteration)

- **Everything in the Canvas** (panels via drei `<Html>`/`<Text>`): heavier to build, worse text/scroll/
  a11y, no real upside for static 2D panels. Rejected.
- **Two Canvases** (one for map, one for card 3D): unnecessary; cards in the bottom bar are 2D `<img>`
  in the prototype. Rejected — keep one Canvas.
- **`react-three-offscreen` / worker canvas**: premature optimization. Rejected.

## 2. Rendering & state topology

```
<App>
 ├─ <EngineProvider>            // wires MockEngineClient, exposes it + bootstraps the store
 │   ├─ <MapViewport>           // the ONLY <Canvas>; fills the screen (Area 3)
 │   │    └─ <Scene> …          // camera, lights, <PlanetsLayer>, <ConnectionsLayer>, controls
 │   └─ <HudOverlay>            // pointer-events:none container (Areas 1,2,4)
 │        ├─ <TopBar>           // Area 4: phase strip + menu
 │        ├─ <LeftRail>         // Area 1: opponent cards
 │        └─ <BottomBar>        // Area 2: player play area
```

- **State lives outside the component tree**, in a store, so both the Canvas subtree and the DOM overlay
  read the same game/UI state without prop-drilling across the R3F reconciler boundary (R3F runs its own
  reconciler; sharing via a store/context is the clean bridge).
- **`useFrame` never calls `setState` for high-frequency values** (camera pos, drag position). Those are
  written to refs / the store's non-reactive fields and applied imperatively, to avoid React re-renders
  every frame. Discrete changes (selection, hover target, phase) go through normal reactive state.

## 3. State management: add `zustand`

Add **`zustand`** (tiny, R3F-idiomatic, avoids context re-render storms; it is the de-facto store for R3F
apps). Two stores:

```
src/state/
  gameStore.ts   // the PlayerView-shaped snapshot we render from (planets, players, hand, piles, phase).
                 // Seeded by engineClient.getView() at bootstrap. Would later be updated by events.
  uiStore.ts     // camera target/zoom, focusTarget (planet-click focus), hovered/enlarged card,
                 // selected entity, drag state, handOpen flag.
```

Guidelines:

- `gameStore` mirrors the mock `PlayerView` + catalog-resolved data. Treat it as **server-owned**: the UI
  reads it and (for the prototype) may optimistically mutate it on drag, with a `// TODO: reconcile with
  server events` note. Do not scatter game state into component `useState`.
- `uiStore` holds **local view/interaction state** only. Transient per-frame drag coordinates may live in a
  ref instead of the store to avoid churn; commit to the store on drag end.
- Selectors are narrow (`useGameStore(s => s.players)`) so panels re-render only on relevant changes.

## 4. Coordinate systems (define once, document in code)

- **World plane = XZ, Y up.** The map lies on the ground plane `y = 0`. `+X` right, `+Z` toward
  camera/front, `+Y` up. Planet models extrude upward in `+Y`. **This matches the World `.obj` models**,
  which are Blender exports authored Y-up with the disc on XZ and a height of ~0.2 (verified in
  `WorldULRD.obj`: verts span `y ∈ [0, 0.2]`). So the models drop in without axis remapping.
- **World scale is set by the models.** The World OBJs use a disc radius ≈ 1.7 world units with route
  "trapezoids" extending to ≈ 2.5 in each connected direction (measured bbox `x,z ∈ [-2.5, 2.5]` for the
  4-way variant). **Pick the model's native scale as the world scale** and derive everything else (grid
  spacing, token sizes, camera height) from it, in `src/scene/constants.ts`. Do not fight the model scale.

- **The map is a direction-based grid, not free-form.** Each planet's routes exit in **cardinal directions
  U/D/L/R**, baked into the model geometry (the variant `World<UDLR…>.obj` has a route stub on exactly
  those sides — e.g. `WorldLR.obj` has left+right stubs only). For routes to visually connect, adjacent
  planets must be placed so a planet's `R` stub faces a neighbor whose `L` stub faces back. Practical
  consequences the layout code must honor:
  - Keep planet positions on a **coarse grid**: neighbors are one grid step apart along X (L/R) or Z (U/D),
    spaced so the ~2.5-unit route stubs of both planets meet in the middle. `gridToWorld(col,row)` is the
    `mapToWorld` helper; store planets in grid/map coords in the fixtures ([`06`](./06-assets-and-data.md) §3).
  - A planet's `directions` set (data, [`06`](./06-assets-and-data.md) §3) must be **consistent with its
    `connections`** and selects the OBJ variant via a `directions → 'World…obj'` map in `constants.ts`.
  - **Direction ↔ world-axis convention must be fixed once** and written down (suggested:
    `U → -Z (away/back)`, `D → +Z (toward camera)`, `L → -X`, `R → +X`). If a chosen model's authored stub
    orientation doesn't match this convention, correct it with a fixed `rotationY` on the planet
    ([`06`](./06-assets-and-data.md) §3) rather than editing geometry. Verify against one model early.
  - There is **no existing planet-image ↔ OBJ ↔ direction mapping** — we author it in the fixtures. Treat
    it as data, so re-theming the board is a data edit.

- **Camera**: fixed shallow top-down tilt (see [`04`](./04-main-viewport.md) §2). Panning moves the camera +
  its look-at target together across the XZ plane; zooming dollies (or changes ortho zoom). The **tilt
  angle never changes**.
- **Screen ↔ world** for drag/drop and hit-testing goes through raycasting against the `y=0` plane
  (three `Raycaster` / R3F pointer events), never manual math.

## 5. Folder structure (target)

```
src/
  main.tsx                 // existing entry (unchanged)
  App.tsx                  // composes EngineProvider + MapViewport + HudOverlay
  engine/                  // contract layer — see 01-integration-context.md
    types.ts  engineClient.ts  mockClient.ts  fixtures/
  state/
    gameStore.ts  uiStore.ts
  scene/                   // everything inside the <Canvas>
    MapViewport.tsx        // the <Canvas> + <Scene>
    Scene.tsx              // camera, lights, layers, controls (replaces the scaffold demo Scene)
    camera/CameraRig.tsx   // fixed-angle camera + pan/zoom controller
    controls/usePanZoom.ts // wheel/drag pan + zoom hook
    controls/useDragToken.ts // token drag-and-drop via raycasting
    map/PlanetsLayer.tsx   Planet.tsx   // Planet loads the World*.obj by directions + textures the face
    map/useWorldModel.ts   // OBJ load/cache keyed by variant; directions -> filename
    map/ConnectionsLayer.tsx  // OPTIONAL debug-only route lines (real routes come from the OBJ stubs)
    map/tokens/…           // order slots, unit-group tokens, base marker (placeholder meshes / token OBJs)
    constants.ts           // world scale (from model), directions->obj map, camera angle, colors
  hud/                     // everything in the DOM overlay
    HudOverlay.tsx
    top/TopBar.tsx
    left/LeftRail.tsx  left/PlayerOverviewCard.tsx
    bottom/BottomBar.tsx  bottom/FactionPanel.tsx  bottom/BuildableUnits.tsx
      bottom/ModuleSlots.tsx  bottom/ResourceCards.tsx  bottom/EventCardsInPlay.tsx
      bottom/CardHand.tsx  bottom/DrawDiscardPiles.tsx
    common/               // Primitives: FactionBadge, TokenChip, Card (preview+hover-enlarge), CardBack, IconStub
    common/useCardImage.ts // on-demand full-res card loading used by <Card>
  assets/                  // local copies of permitted assets (or public/assets/): cards, planets, models
  index.css                // existing globals (extend with layout tokens)
```

The scaffold's `src/scenes/Scene.tsx` and `src/components/TestCube.tsx` are demo code — replace/remove
them (fold the real scene into `src/scene/`). Keep `main.tsx`/`index.css` and extend.

## 6. Dependencies

Already present: `react@19`, `react-dom@19`, `three@0.185`, `@react-three/fiber@9`, `@react-three/drei@10`,
TypeScript, Vite, oxlint, prettier.

**Add:**

- `zustand` — state store (required).

**Consider (only if a specific need lands; do NOT add pre-emptively):**

- `@use-gesture/react` — robust pointer/wheel gesture handling for pan/zoom and drag. Recommended if the
  hand-rolled pointer handlers get fiddly; it composes cleanly with R3F. Optional.
- `@react-three/rapier` — a physics engine. **Not needed** for the prototype's drag-and-drop (which is
  pointer-driven + snap). Add later only if true rigid-body behavior (throwing/colliding tokens, inertia)
  is wanted. Explicitly out of scope now.
- `maath` / `three` easing helpers — nice-to-have for smooth camera damping; can hand-roll a lerp instead.

Keep the dependency footprint lean, matching the engine project's stated ethos. Justify every addition.

## 7. Performance & correctness guardrails

- **Reuse geometry across planets**: parse each `World*.obj` variant once and share/clone its geometry for
  all planets using that variant; per-planet only the texture (and any tint material) differs. Instancing
  isn't required at this map size, but don't re-parse an OBJ per planet.
- **Textures**: load via drei `useTexture` / `useLoader(TextureLoader)`, set `colorSpace = SRGBColorSpace`,
  and dispose on unmount. Planet textures are moderate (1024²) — fine on the GPU. **Combat/back cards are
  DOM `<img>`, never GPU textures**, and are lazy-loaded on demand at full quality (see
  [`06`](./06-assets-and-data.md) §1.2) — do not batch-load all card images up front.
- **No `setState` in `useFrame`** for continuous values (see §2).
- **`dpr={[1, 2]}`** on the Canvas to cap devicePixelRatio; `frameloop="demand"` is an option if the scene
  is static between interactions (invalidate on interaction) — evaluate, but `"always"` is fine for the
  prototype.
- **StrictMode** is on (double-invokes effects in dev): ensure scene setup/teardown (event listeners,
  texture disposal) is idempotent.
- **TS is strict-ish** (`noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax`): use
  `import type` for type-only imports; keep the build green (`npm run build` runs `tsc -b`).
