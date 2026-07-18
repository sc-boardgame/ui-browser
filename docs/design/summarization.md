# `ui-browser` — Quick-Start Summary (for AI agents)

Fast-start reference. For full detail, see [`ui-design.md`](./ui-design.md) (as-built design doc)
and the original plan in [`../agents/tasks/implementation-init/`](../agents/tasks/implementation-init/README.md) (superseded by `ui-design.md` where they disagree —
see its §8 for the deviation list).

## What this project is

`ui-browser` is a **visual + interaction prototype of the main screen** of a digital
*StarCraft: The Board Game* client: one full-screen React-Three-Fiber map + a DOM HUD overlay,
driven entirely by hard-coded mock data. No real gameplay, no real backend — it's the shell,
built against the shape of contracts two sibling projects will eventually expose:
`../rulesEngine/` (a pure Java rules engine — `reduce`/`viewFor`/`legalCommands`) and `../server/`
(a design-draft HTTP/SSE server wrapping it; **no server code exists yet**). This repo talks to
neither — it renders from a typed `EngineClient` seam backed by a local mock, shaped so swapping in
the real transport later touches one file.

## How to run / verify

```bash
npm install
npm run dev          # Vite dev server
npm run build         # tsc -b && vite build — must be clean (no type errors)
npm run lint           # oxlint — should print nothing on success
npm test                # vitest run — 14 files, 97 tests, all should pass
```

Toolchain (from `package.json`, `"version": "0.0.0"`, no `engines` pin): React 19.2, `three` 0.185,
`@react-three/fiber` 9.6, `@react-three/drei` 10.7, `zustand` 5.0, TypeScript ~6.0, Vite 8.1,
Vitest 4.1, oxlint 1.71. "Green" = `npm run build` exits 0, `npm run lint` prints nothing, `npm test`
reports all passing.

## Folder map

```
src/
  App.tsx                 — composes EngineProvider → MapViewport + HudOverlay. The whole tree.
  main.tsx, index.css      — entry + global layout/chrome CSS custom properties (--rail-w etc.)

  engine/                 — [ENGINE SEAM] contract layer; the only thing the rest of the app
                             should treat as "the server"
    types.ts                — hand-authored PlayerView/Catalog subset, branded ids
    engineClient.ts          — EngineClient interface (getView/getCatalog/subscribeEvents/
                                getLegalCommands/sendCommand)
    mockClient.ts             — MockEngineClient, the only impl; reads fixtures/
    EngineProvider.tsx         — the ONE place MockEngineClient is constructed + seeds gameStore
    EngineContext.ts, useEngine.ts — plumbing to read the client elsewhere
    eventCardGrid.ts          — sprite-sheet cell math for the event-card sheet
    fixtures/                 — hand-authored mock PlayerView (playerView.ts) + Catalog (catalog.ts)

  state/                  — [STATE] two zustand stores, no middleware
    gameStore.ts             — server-owned snapshot (players/planets/hand/etc); seed() + moveUnitGroup()
    uiStore.ts                — client-local interaction state (focus, hover, drag, drop registry)
    palette.ts                 — PLAYER_COLORS + playerColor()/raceColor() — the one color source

  scene/                  — [SCENE] everything inside the one <Canvas>
    MapViewport.tsx           — the <Canvas>; Scene.tsx — camera/lights/layers
    constants.ts               — FROZEN: world scale, direction→OBJ map, camera, chrome colors
    sceneConstants.ts           — scene-local: pan/zoom feel, thresholds, token sizes, debug flags
    camera/                    — CameraRig (mounts PerspectiveCamera), cameraController.ts
                                  (imperative pan/zoom/focus, refs not state), CameraControlProvider
    controls/                   — usePanZoom.ts (drag-pan/wheel-zoom), useDragToken.ts (token DnD)
    map/                        — PlanetsLayer/Planet (OBJ load+texture), useWorldModel.ts (split+cache),
                                   ownerColor.ts, DragLayer.tsx, ConnectionsLayer.tsx (debug, off)
    map/tokens/                  — OrderSlots, UnitGroupTokens/UnitChip, BaseMarker, ConquestChip, layout.ts
    dnd/                          — registry.ts, hitTest.ts, types.ts — the DropTarget abstraction
    lib/                          — pure, three-independent math: ground.ts, mapBounds.ts, panZoom.ts
    PlayBoundary.tsx              — in-scene frame, present but DISABLED (see hud/PlayBoundary.tsx)
    GroundPlane.tsx                — invisible y=0 raycast target for pan + drop

  hud/                    — [HUD] the DOM overlay (pointer-events:none container; panels opt back in)
    HudOverlay.tsx            — composes PlayBoundary + PopLayerProvider + TopBar/LeftRail/BottomBar
    PlayBoundary.tsx           — ACTIVE: CSS-fixed green frame
    top/TopBar.tsx              — phase strip + menu (no-op popover)
    left/LeftRail.tsx, PlayerOverviewCard.tsx — opponent cards (excludes local player)
    bottom/                       — BottomBar + 7 segments: FactionPanel, BuildableUnits, ModuleSlots,
                                     ResourceCards, EventCardsInPlay, CardHand, DrawDiscardPiles
    common/                        — Card.tsx + useCardImage.ts (THE card model — preview/enlarge/
                                      load, reused everywhere), CardBack, cardGeometry.ts (aspect
                                      ratio), cardPosition.ts, handLayout.ts, loadQueue.ts,
                                      PopLayer.tsx (shared z-40 portal target), FactionBadge,
                                      TokenChip, SlotBox, IconStub, opponents.ts, initials.ts
```

## The frozen contracts (know these before touching anything)

**`EngineClient`** (`src/engine/engineClient.ts`) — the only server-shaped seam. Never import
`mockClient.ts` outside `EngineProvider.tsx`.
```ts
interface EngineClient {
  getView(): Promise<PlayerView>
  getCatalog(): Promise<Catalog>
  subscribeEvents(cb: (event: Event) => void): () => void
  getLegalCommands(): Promise<Command[]>
  sendCommand(cmd: Command): Promise<void>
}
```

**`gameStore`** (`src/state/gameStore.ts`) — server-owned. Read via narrow selectors
(`useGameStore(s => s.players)`), never destructure the whole store.
```ts
{ phase, round, localPlayerId, players, planets, connections, localPlayer, catalog, ready }
seed(view: PlayerView, catalog: Catalog): void        // called once, by EngineProvider only
moveUnitGroup(unitGroupId, fromPlanetId, toPlanetId): void   // optimistic, TODO: reconcile w/ events
```

**`uiStore`** (`src/state/uiStore.ts`) — client-local, three-independent (no `THREE.Vector3` in its
types — plain `{x,y,z}`). Continuous per-frame values (drag position, camera damping) live in
`refs`/the imperative `CameraController`, **not** in this store.
```ts
{ focusTarget, hoveredCardId, enlargedCardId, handOpen, selectedEntityId, drag, dropTargets }
```

**`palette`** (`src/state/palette.ts`): `PLAYER_COLORS` (6 fixed colors), `playerColor(colorIndex)`,
`raceColor(race)` — the only place a player/race color is decided.

**`scene/constants.ts`** (frozen — do not add scene-local numbers here; use `sceneConstants.ts`):
world scale (`PLANET_DISC_RADIUS = 1.7`, `STUB_REACH = 2.5`), `DIRECTION_AXIS` (`U→-Z, D→+Z, L→-X, R→+X`),
`gridToWorld(col, row)`, `worldModelUrl(directions)` (`['L','R'] → /assets/models/WorldLR.obj`),
camera constants (`CAMERA_FOV_DEG=40`, `CAMERA_TILT_DEG=60`, min/max distance `4`/`22`).

## Conventions & guardrails

- **TS strict-ish**: `noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax` (use
  `import type` for type-only imports). Keep `npm run build` green.
- **No `setState` in `useFrame`.** Continuous values (camera position, drag position) live in refs
  or the imperative `CameraController`; only discrete, low-frequency changes go through zustand/React
  state. See `CameraRig.tsx`/`cameraController.ts` and `DragLayer.tsx`/`useDragToken.ts` as the
  reference pattern.
- **Narrow zustand selectors** everywhere — `useGameStore(s => s.players)`, not
  `const store = useGameStore()`.
- **Only-permitted-assets policy**: real art is limited to combat cards, the card back, planet
  marker textures, `World*.obj` models, and 2 sliced event-card cells (all under `public/assets/`).
  Everything else is a `[PLACEHOLDER]` (CSS/geometry/text) — check the header comment of any HUD
  component before assuming an icon/badge/chip is real art.
- **Terminology: "conquest", never "siege"** (per-player victory counter). This is called out
  explicitly in `types.ts` and fixture comments.
- **Central constants over magic numbers.** World/camera/chrome numbers go in `scene/constants.ts`
  (frozen, cross-cutting); scene-implementation-only numbers (pan/zoom feel, token sizes, debug
  flags) go in `scene/sceneConstants.ts`. Layout/chrome CSS values are `:root` custom properties in
  `src/index.css`.
- **All game logic is stubbed behind `engineClient`.** No client-side rulebook — affordances are
  placeholders or (eventually) driven by `getLegalCommands()`. Token drops mutate `gameStore`
  directly for now (`// TODO: reconcile with server events` marks every such spot) — don't build
  more of this pattern without a TODO marker matching the existing ones.
- **StrictMode idempotency + texture disposal.** Effects that create listeners/textures/clients must
  tear down cleanly (see `Planet.tsx`'s texture-load `useEffect` with its `disposed` guard, and
  `EngineProvider.tsx`'s `useRef` holding the single `MockEngineClient` instance).

## Where to look for X

| I want to... | Look at |
|---|---|
| Change the map camera (FOV, tilt, zoom limits, focus distance) | `src/scene/constants.ts` (values) + `src/scene/camera/cameraController.ts` (behavior) |
| Add/change a HUD panel | `src/hud/{top,left,bottom}/` — follow an existing sibling's file for the pointer-events pattern |
| Change mock data (planets, players, hand, catalog) | `src/engine/fixtures/{playerView.ts,catalog.ts}` — keep `directions` ↔ `connections` consistent (see `fixtures.test.ts`) |
| Add a new card-bearing UI spot | Reuse `<Card id width />` from `src/hud/common/Card.tsx` — do not build a second preview/enlarge/load path |
| Change how cards load (concurrency, prefetch) | `src/hud/common/useCardImage.ts` + `loadQueue.ts` |
| Add a new draggable token type | `src/scene/dnd/types.ts` (`DragKind`), `src/scene/controls/useDragToken.ts`, register a `DropTarget` via `src/scene/dnd/registry.ts` |
| Change planet model/texture logic | `src/scene/map/Planet.tsx` (texturing) + `useWorldModel.ts` (OBJ split/cache) + `constants.ts` (`worldModelUrl`) |
| Change pan/zoom feel | `src/scene/sceneConstants.ts` (sensitivity/margins) + `src/scene/lib/panZoom.ts` (pure math, tested) |
| Toggle the in-scene vs. CSS play boundary | `SHOW_IN_SCENE_PLAY_BOUNDARY` in `src/scene/sceneConstants.ts` (CSS version in `src/hud/PlayBoundary.tsx` is active by default) |
| Add a test | Prefer a pure module + `*.test.ts` next to it (see `src/scene/lib/*.test.ts` for the pattern) over a component/DOM test |

## Current state & TODO seams

**Done**: all four screen areas (top/left/bottom/map), pan+zoom+planet-click-focus, unit-group
drag-and-drop with a drop-target registry, the full card display model (preview→enlarge, on-demand
load, concurrency cap), the MTG-style collapsible hand, `EngineClient`/`MockEngineClient` seam, 97
passing tests. See [`ui-design.md`](./ui-design.md) §1–7 for the full breakdown.

**TODO seams** (each marked with a `TODO` comment in source — grep for `TODO` in `src/`):

| Seam | File(s) |
|---|---|
| Real command dispatch (currently no-op/log) | `src/engine/mockClient.ts`, `src/scene/controls/useDragToken.ts`, `src/scene/map/Planet.tsx` |
| Event-driven reconciliation (currently optimistic local mutation only) | `src/engine/EngineProvider.tsx`, `src/state/gameStore.ts` |
| Card → map drag (playing a card) | `src/hud/bottom/CardHand.tsx` header comment; `DragKind = 'card'` exists in `uiStore.ts` but unused |
| Unit tile → map drag (building) | `src/hud/bottom/BuildableUnits.tsx` |
| Cross-boundary DOM→Canvas drop | `src/scene/dnd/types.ts`, `src/scene/lib/ground.ts` (reusable raycast helpers, documented not implemented) |
| Real menu/settings panel | `src/hud/top/TopBar.tsx` |

**Known minor polish item**: planet name labels (world-space, zoom-scaled `<Text>`) can visually
bleed past the disc edge / under the bottom bar at close zoom — see
[`ui-design.md`](./ui-design.md) §10 for detail and screenshots.

## Deeper docs

- [`ui-design.md`](./ui-design.md) — the full as-built design document (architecture, all four
  areas, the 3D pipeline, the card model, data contracts, design tokens, plan deviations, testing,
  and known limitations).
- [`../agents/tasks/implementation-init/`](../agents/tasks/implementation-init/README.md) — the
  **original plan** this was built from (01–08). Read it for rationale/alternatives-considered;
  where it disagrees with the code, `ui-design.md` §8 documents the difference and the code wins.
- [`main-screen-figma.png`](./main-screen-figma.png) — the reference mockup.
- [`../agents/verification/`](../agents/verification/) — screenshots of the running app.
