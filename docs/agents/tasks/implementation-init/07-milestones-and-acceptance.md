# 07 — Milestones, Task Breakdown & Acceptance Criteria

A phased plan an agentic dev team can execute roughly in order. Each phase is independently reviewable and
leaves the app runnable (`npm run dev`) and building (`npm run build` → `tsc -b && vite build`). Phases 1–7
are the prototype; they can be parallelized where noted.

> Definition of done for the whole iteration: the app visually resembles
> [`main-screen-figma.png`](../../design/main-screen-figma.png), the map pans/zooms/drag-drops, and every
> panel renders from the mock `PlayerView`. All game logic is stubbed behind `engineClient`.

---

## Phase 0 — Foundation & cleanup

**Goal:** project scaffolding, dependencies, and the contract layer skeleton.

Tasks:

- Add `zustand` (and, if the asset script uses it, `sharp` as a devDependency).
- Remove/replace the demo scene: `src/components/TestCube.tsx` and the `OrbitControls` demo in
  `src/scenes/Scene.tsx`. Establish the `src/scene/` and `src/hud/` folders per [`02`](./02-tech-architecture.md) §5.
- Create `src/engine/{types.ts, engineClient.ts, mockClient.ts, fixtures/}` with the interface + empty
  `MockEngineClient` returning typed empties.
- Create `src/state/{gameStore.ts, uiStore.ts, palette.ts}` and `src/scene/constants.ts`.
- Add layout CSS vars ([`03`](./03-layout-system.md) §1) to `src/index.css`.

**Acceptance:** app builds and runs showing an empty dark full-screen Canvas (no cube), no console errors,
`tsc -b` clean.

---

## Phase 1 — Asset preparation

**Goal:** permitted assets available to the app, handled per their category. _(Parallel with Phase 2.)_

Tasks (write `ui-browser/scripts/prep-assets.mjs`, `sharp`/ImageMagick, copying from `../assets/…` into
`ui-browser/public/assets/…`; commit outputs — [`06`](./06-assets-and-data.md) §1):

- **Cards (high-quality, sets A+B):** copy the combat cards actually referenced by fixtures **and** the
  card back at **full quality**. Optionally re-encode to high-quality WebP/AVIF **only if visually
  lossless** (keep pixel dimensions; no noticeable downscaling). These load on demand at runtime, so file
  size is acceptable — do **not** shrink them to thumbnails.
- **Planets (set C):** copy the marker JPGs (near-native 1024², or 512² if profiling later calls for it);
  reduce or skip the oversized `typhon.png`.
- **World models (set D):** copy the needed `World*.obj` files into `public/assets/models/`.
- **Event sheet (set E):** slice **1–2 example event cards** (maintainer scope — not all 45) from
  `eventcardsfront.jpg` using a configured grid (~10 cols × ~500×615 cells — measure to confirm), or defer
  to runtime cropping via `eventCardRect(index)`. Keep the grid geometry centralized for later.

**Acceptance:** referenced card files load at full quality on demand (verify no visible degradation at the
largest on-screen card size); planet markers + required OBJs are served over HTTP from `public/assets/`;
no eager batch-load of all cards; no oversized original is shipped unnecessarily.

---

## Phase 2 — Layout shell (4 areas)

**Goal:** the static overlay + Canvas composition with correct sizing and pointer routing. _(Parallel w/ 1.)_

Tasks:

- `App.tsx`: compose `<EngineProvider>`, `<MapViewport>` (empty Canvas), `<HudOverlay>`.
- `<HudOverlay>` with `pointer-events:none`; `<TopBar>`, `<LeftRail>`, `<BottomBar>` shells with
  placeholder backgrounds and `pointer-events:auto`, sized by the CSS vars ([`03`](./03-layout-system.md)).

**Acceptance:** the four regions occupy the correct fractions of the screen at multiple window sizes;
clicking in the empty center reaches the Canvas (log a hit) while clicking panels does not; panels overlay
a placeholder-colored Canvas.

---

## Phase 3 — Map viewport core (camera + planets + pan/zoom)

**Goal:** the board renders and navigates. _(Depends on 1 for assets, 0 for structure.)_

Tasks:

- `<CameraRig>`: fixed angled perspective camera ([`04`](./04-main-viewport.md) §2); no OrbitControls.
- `<GroundPlane>` (invisible raycast target).
- `<PlanetsLayer>`/`<Planet>`: load the `World*.obj` variant selected by each planet's `directions`, texture
  the disc face with the planet marker, tint route stubs/sides; resolve the black background (geometry/UV
  crop first, luminance-key or corner-flood only if needed) — [`04`](./04-main-viewport.md) §6.1. Share parsed
  geometry per variant.
- Establish the `directions → axis` convention + `gridToWorld` layout so neighbor route stubs meet
  ([`02`](./02-tech-architecture.md) §4); confirm one model's stub orientation against the convention early.
- `usePanZoom`: drag-pan (grab-the-board), wheel-zoom-to-cursor, clamped to map bounds ([`04`](./04-main-viewport.md) §4).
- **Planet click → camera focus** (in scope): clicking a planet (distinguished from a drag-pan) eases the
  camera to center it within the visible region ([`04`](./04-main-viewport.md) §6.5).
- Planet name labels (drei `<Text>`).

**Acceptance:** planets render as the planet marker on the `World*.obj` marker under a fixed tilt with no
visible black background and route stubs of connected neighbors visually meet; dragging empty space pans in
all directions; wheel zooms toward the cursor within clamps; an off-screen planet is reachable by panning;
**clicking a planet eases the camera onto it**.

---

## Phase 4 — Map tokens + drag-and-drop

**Goal:** the interactive board mechanic. _(Depends on 3.)_

Tasks:

- Placeholder attachments per planet: `<OrderSlots>`, `<UnitGroupTokens>` (colored count chips),
  `<BaseMarker>`, optional conquest chip ([`04`](./04-main-viewport.md) §6.4).
- Drop-target registry + `<DragLayer>`; `useDragToken` for pointer-driven drag of a unit-group token with
  raycast positioning, valid-target highlight, snap-on-drop / snap-back, optimistic `gameStore` update
  ([`04`](./04-main-viewport.md) §5). Token-drag vs. pan precedence enforced.
- Leave documented seams + TODOs for cross-boundary (DOM→Canvas) drops and command dispatch.

**Acceptance:** a unit-group token drags from one planet, highlights valid targets, drops onto another
planet/slot (state updates, token snaps to anchor), and snaps back on invalid drop; panning still works on
empty space; no per-frame React re-render storm (verify with React DevTools/Profiler or a render counter).

---

## Phase 5 — Left rail (opponent cards)

**Goal:** Area 1 content. _(Depends on 2; parallel with 3–4.)_

Tasks:

- `<PlayerOverviewCard>` + `common/FactionBadge`, `TokenChip` per [`05`](./05-component-specs.md) §1.
- `<LeftRail>` maps opponents from `gameStore.players`. **Clicking an opponent card does nothing** (out of
  scope — camera focus is via planet click, Phase 3).

**Acceptance:** opponent cards render with placeholder faction badge, name, leader, **conquest points**,
unit strip, and an active marker on the flagged opponent; rail scrolls if overflowing; matches mockup
layout.

---

## Phase 6 — Bottom bar (play area)

**Goal:** Area 2 content, including the collapsed→open hand and the card display model. _(Depends on 2 + 1
for card art.)_

Tasks:

- Build the shared `<Card>` component + `useCardImage(id)` hook first: **preview + hover-enlarge to full
  quality, on-demand load** ([`05`](./05-component-specs.md) §4.1). Everything below reuses it.
- `<FactionPanel>`, `<BuildableUnits>`, `<ModuleSlots>`, `<ResourceCards>`, `<EventCardsInPlay>` (1–2 sliced
  example event cards), `<CardHand>`, `<DrawDiscardPiles>` per [`05`](./05-component-specs.md) §2, using the
  `common/` primitives.
- `<CardHand>` two states (MTG-Arena style): **collapsed** stack peeking from the bottom edge (card backs /
  slivers), **open on hover (and click)** — fans all cards into the `z-40` pop layer without reflowing the
  bar; per-card hover enlarges that card ([`05`](./05-component-specs.md) §2.6).

**Acceptance:** the bottom bar shows all segments left→right per the mockup; the left cluster reaches ~mid
screen; the hand is **collapsed by default and opens on hover/click** into a readable fan of all cards
without reflowing the bar; **hovering any card enlarges it to a full-quality readable view**; card assets
load on demand (no eager load of all cards); 1–2 event cards show in play; the draw pile uses the card
back; draw/discard show counts.

---

## Phase 7 — Top bar + polish + integration pass

**Goal:** finish the shell and tidy up.

Tasks:

- `<PhaseIndicator>` (highlight active phase from mock) + `<MenuButton>` stub ([`05`](./05-component-specs.md) §3).
- `<PlayBoundary>` green frame — **in scope** ([`04`](./04-main-viewport.md) §6.6 / [`03`](./03-layout-system.md) §1).
- Wire `MockEngineClient.getView()/getCatalog()` to seed `gameStore` at bootstrap (replace any direct
  fixture imports in components with store reads).
- Pass: lint (`npm run lint`), format (`npm run format`), typecheck/build green; remove dead scaffold code;
  confirm all TODO seams are labeled.

**Acceptance:** phase strip + menu present; green play-boundary frame drawn; the whole screen is driven
from the mock `PlayerView` via `engineClient`; `npm run build` and `npm run lint` pass; a short screen
recording/GIF matches the design intent (pan, zoom, click-to-focus a planet, drag a token, open the hand
and hover-enlarge a card).

---

## Suggested ownership split (if parallelizing agents)

- **Agent A — Scene/3D:** Phases 0 (scene parts), 3, 4. Strongest R3F/three focus.
- **Agent B — HUD/DOM:** Phases 2, 5, 6, 7 (DOM parts). CSS/React focus.
- **Agent C — Data/assets:** Phases 1, and the `engine/` contract layer + fixtures in Phase 0.
- Integrate at Phase 7. Shared contracts (`engine/types.ts`, `state/*`, `constants.ts`) are the interfaces
  between agents — freeze them early.

## Cross-cutting acceptance (applies to every phase)

- `npm run build` (`tsc -b && vite build`) stays green; no unused-locals/params violations.
- No console errors/warnings in dev (mind StrictMode double-invocation and texture disposal).
- No real network calls; all data via `MockEngineClient`.
- Only the permitted asset sets appear as real art; everything else is a labeled placeholder. Cards use the
  preview + hover-enlarge model, loaded on demand, with enlarged views at full quality.
- Terminology: the per-player victory counter is **"conquest"**, not "siege".
- New numbers/colors come from the central constants/palette/token files, not inline literals.
