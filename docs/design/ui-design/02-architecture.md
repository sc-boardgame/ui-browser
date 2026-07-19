*Part of [UI Design — As-Built](../ui-design.md).*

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
     │               │     <UnitGroupTokens/>, <ZAxisMarker/> — iter. 2, no more <BaseMarker/>
     │               │     as of iter. 3, deleted entirely)
     │               ├─ <RouteMarkers/> (iter. 2, draggable route markers as of iter. 3)
     │               │                                     src/scene/map/RouteMarkers.tsx
     │               ├─ <DragLayer/>                     src/scene/map/DragLayer.tsx (renders a
     │               │    floating <UnitChip> OR <RouteMarkerToken>, iter. 3 — switch(drag.kind))
     │               ├─ <ConnectionsLayer/> (debug, off) src/scene/map/ConnectionsLayer.tsx
     │               └─ <PlayBoundary/> (in-scene, off)  src/scene/PlayBoundary.tsx
     └─ <HudOverlay>                               src/hud/HudOverlay.tsx
         ├─ <PlayBoundary/> (CSS overlay, ACTIVE)    src/hud/PlayBoundary.tsx
         └─ <PopLayerProvider>                        src/hud/common/PopLayer.tsx
             ├─ <TopBar/>                              src/hud/top/TopBar.tsx
             ├─ <LeftRail/>                             src/hud/left/LeftRail.tsx → <PlayerOverviewCard/>
             ├─ <BottomBar/>                            src/hud/bottom/BottomBar.tsx → 6 segments,
             │    incl. <CardHand/> inline (iter. 2.1 — back in the right cluster)
             └─ <ResourceSummaryPanel/> (iter. 3,        src/hud/bottom/ResourceSummaryPanel.tsx
                  own overlay, renamed from                (renders <Modal><ResourceModal/></Modal>
                  <ResourceCards/>)                         on click — see §5/§6)
```

Iteration 2 moved both `<CardHand>` and `<ResourceCards>` out of `<BottomBar>`'s flex row into
fixed-position overlays mounted directly by `<HudOverlay>`. **Iteration 2.1 moved `<CardHand>`
back inline** — it's now a compact slot in `<BottomBar>`'s right cluster again (between
`<EventCardsInPlay>` and `<DrawDiscardPiles>`), no longer a `<HudOverlay>` sibling; it's still
inside `<PopLayerProvider>` (via `<BottomBar>`), so its cards keep working with the shared card
model. **Iteration 3 renamed `<ResourceCards>` to `<ResourceSummaryPanel>`** and rewrote its
content (§4-field compact summary instead of the full per-planet card strip) but it stays the same
kind of thing architecturally — its own fixed top-of-play-area overlay, `<HudOverlay>`'s direct
child, unaffected by the `<CardHand>` back-and-forth. The panel's click handler renders a
`<Modal>` (`src/hud/common/Modal.tsx`, new in Iteration 3, a **generic** reusable overlay with zero
resource-specific code) containing `<ResourceModal>` (the resource cards in detail + worker
drag-and-drop) — the modal portals into the same shared pop layer `<Card>`'s enlarge overlay uses,
so it isn't a new DOM-mount root. See §3 Area 2 and §4/§5 below for why/detail.

`EngineProvider` blocks rendering of its children (`if (!seeded) return null`) until
`getView()`/`getCatalog()` resolve and `gameStore.seed()` has run, so the rest of the tree can
assume `gameStore` is populated.

### 2.3 Why R3F for the map, DOM for panels

Documented rationale (unchanged from the plan, [`02-tech-architecture.md`](../../agents/tasks/implementation-init/02-tech-architecture.md) §1), confirmed by the
built code: the map needs an angled fixed camera, extruded-block geometry, and raycast-based
drag/drop/pan/zoom — genuinely 3D. The panels are dense 2D text/image layouts with hover
expansion and scrolling; building that with WebGL primitives would be markedly harder to style and
keep accessible. There is exactly one `<Canvas>` in the app (`MapViewport.tsx`); cards are DOM
`<img>` elements, never GPU textures.

### 2.4 State topology: `gameStore` vs `uiStore`

Two zustand stores (`create<T>(...)`, no middleware):

| Store | File | Owns | Treat as |
|---|---|---|---|
| `gameStore` | `src/state/gameStore.ts` | The `PlayerView`-shaped snapshot: `phase`, `round`, `localPlayerId`, `players`, `planets`, `connections`, `localPlayer`, `catalog`, `ready`, plus (iter. 3) `routeMarkers: RouteMarkerState[]` | Server-owned. Seeded once by `EngineProvider` via `seed(view, catalog)`. Mutators: `moveUnitGroup(unitGroupId, fromPlanetId, toPlanetId, toAreaIndex)` (iter. 2.1 — gained `toAreaIndex`, plus a dedicated same-planet area→area branch so a group's `areaIndex` can change without a planet-to-planet move); **(iter. 3)** `moveRouteMarker(markerId, toRouteId)` (moves a placeholder route marker onto a different route/z-axis snappoint, called by Stream A/B's shared `'routeMarker'` drop-target `onDrop`) and `placeWorkerOnResource(resourceId, delta)` (moves `delta` workers between the pool and a resource card, adjusting `workersPlaced`/`workers.available`/`workers.unavailable`/`resourceSummary[type].workers` together, clamped so nothing goes negative — called by the resource modal's worker DnD). All three carry an explicit `// TODO: reconcile with server events` comment marking them as prototype-only optimistic updates. |
| `uiStore` | `src/state/uiStore.ts` | Local view/interaction state: `focusTarget` (pending camera focus), `hoveredCardId`/`enlargedCardId`, `selectedCardId`, `selectedEntityId`, `drag` (iter. 3 — `DragKind` gained `'routeMarker'`, `DragState` gained an optional `fromRoute?: string | null` alongside `fromPlanet`), `dropTargets` (registry) | Client-local. Never touches game rules. |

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

[Overview](../ui-design.md) · [3 · The four screen areas →](./03-screen-areas.md)
