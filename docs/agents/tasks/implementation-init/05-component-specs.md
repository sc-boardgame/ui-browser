# 05 — Component Specifications

Per-area, per-component specs. Every component reads from the store ([`02`](./02-tech-architecture.md) §3) and
uses only placeholder visuals except where a permitted asset is explicitly noted
([`06`](./06-assets-and-data.md)). Props shown are sketches, not final signatures.

Legend: **[PLACEHOLDER]** = CSS/geometry/text stand-in, no real art. **[ASSET]** = uses one of the two
permitted asset sets.

---

## 1. Area 1 — Left Rail (opponent overview cards)

### 1.1 `<LeftRail>`

- Container pinned to the left edge, `--rail-w` wide, spanning down from below the top bar to above the
  bottom bar (~4/5 height). `overflow-y: auto` if cards exceed height. `pointer-events: auto`.
- Renders one `<PlayerOverviewCard>` per **opponent** (exclude the local player) from
  `gameStore.players`. Vertical stack with small gaps.

### 1.2 `<PlayerOverviewCard>` props: `{ player: PlayerSummary }`

Small, dense card (mockup: ~3 stacked cards, each with a badge, a strip, a number, a color chip). Layout:

- **Faction badge** — **[PLACEHOLDER]** circular badge: faction color fill + faction/leader initials (e.g.
  "AM", "AL", "QB"). No real logo. Top-left.
- **Player name** — text (small).
- **Faction / leader name** — text (e.g. "Arcturus Mengsk", "Aldaris", "Queen of Blades").
- **Conquest points** — the large number (mockup shows `5`/`6`/`7`) with a small **[PLACEHOLDER]** faction-
  color chip beside it. _(Maintainer: use "Conquest", not "siege".)_
- **Unit strip** — **[PLACEHOLDER]** a thin row of small colored rectangles standing in for the
  faction's unit roster thumbnail. Static.
- **Active indicator** — **[PLACEHOLDER]** a small red square in a corner when `player.isActive` (mockup
  shows this on the first card), signalling whose turn / who has priority.
- **Hover state** — subtle highlight only. **Clicking an opponent card does nothing this iteration**
  (maintainer: out of scope). Camera focus is driven by clicking a **planet**, not a player card
  ([`04`](./04-main-viewport.md) §6.5).

Keep it compact; readability at small size matters more than detail.

---

## 2. Area 2 — Bottom Bar (local player's play area)

`<BottomBar>` spans full width, `--bottom-h` tall, `pointer-events: auto`, dark chrome. It is a horizontal
flex row of segments, left→right matching the mockup:

```
[FactionPanel] [BuildableUnits] [ModuleSlots] [ResourceCards] │ …flex spacer / EventCardsInPlay… │ [CardHand] [DrawDiscardPiles]
└───────────────── left cluster (to ~mid-screen) ─────────────┘                                   └──── right cluster ────┘
```

### 2.1 `<FactionPanel>` props: `{ player: LocalPlayer }`

- **[PLACEHOLDER]** large circular faction badge (faction color + leader initials/emblem shape) — mockup
  shows the Mengsk emblem; we use a placeholder disc.
- Leader/player name beneath (e.g. "Arcturus Mengsk").
- Leftmost segment.

### 2.2 `<BuildableUnits>` props: `{ units: UnitDef[] }`

- **[PLACEHOLDER]** a grid (mockup ≈ 3×4) of small unit tiles, each a colored square + unit name label
  (Marine, Firebat, Medic, Ghost, Vulture, Goliath, Siege Tank, Wraith, Science Vessel, Valkyrie,
  Battlecruiser…). No real unit art. Data from the mock catalog (`06`).
- Tiles are non-interactive this iteration (future: drag a unit onto the map to build). Optionally make
  them the _source_ of a future drag — leave a TODO.

### 2.3 `<ModuleSlots>` props: `{ slots: ModuleSlot[] }`

- **[PLACEHOLDER]** a small grid of empty slot outlines (mockup shows a red-bordered empty grid). Render
  empty vs. filled from mock data. Static.

### 2.4 `<ResourceCards>` props: `{ resources: ResourceCard[] }`

- **[PLACEHOLDER]** a few small card-back rectangles / resource chips representing the player's resource
  cards. The mockup shows small tokens with numbers (e.g. `4`, `2`, `3`) — render as **[PLACEHOLDER]**
  chips with numbers. This segment stretches the left cluster to roughly mid-screen.

### 2.5 `<EventCardsInPlay>` props: `{ cards: CardRef[] }`

- The middle region (flex spacer) holds **event cards currently in play**, as small **previews** that
  **enlarge to full quality on hover** (the card display model, §4.1). The mockup shows a couple of small
  cards here.
- **[ASSET]** renders **sliced event cards** from the event sprite sheet ([`06`](./06-assets-and-data.md) §1.3,
  set E). Maintainer scope: **only one or two example event cards** need to be shown — so slicing just those
  1–2 indices is sufficient (no need to slice all 45).
- Read-only (display + hover-enlarge only) this iteration.

### 2.6 `<CardHand>` props: `{ cards: CardRef[] }` (right cluster)

The local player's **hand**, MTG-Arena-style. Two states (maintainer spec):

- **Collapsed (default):** a tight overlapping stack/fan peeking up from the bottom edge, as in the design
  mockup — compact, showing card backs / thin slivers, not readable. Uses the card back
  (`genericcardbg`, [`06`](./06-assets-and-data.md) set B) and/or narrow face slivers.
- **Open (on hover, and on click):** the hand fans out and lifts into the `z-40` pop layer
  (see [`03`](./03-layout-system.md) §2), spreading **all** cards in a readable arc **without reflowing the
  bottom bar**. Hovering the hand region opens it (like MTG Arena); clicking may also open/pin it (a click
  can bring a small peek of ~3 cards forward — treat click-open as an enhancement over hover-open).
- **Per-card hover-enlarge:** within the open hand, hovering an individual card enlarges _that_ card to a
  full-quality readable view (§4.1), so the player can read it before acting.
- **[ASSET]** card faces are the full-quality combat-card images, **loaded on demand** — a card's full-res
  asset is fetched when it first becomes visible/enlarged, never all at once ([`06`](./06-assets-and-data.md) §1.2).
- **Interaction:** hover/click-open + per-card hover-enlarge only. Clicking/dragging a card _onto the map_
  is **future** (the DnD seam in [`04`](./04-main-viewport.md) §5.4) — leave TODOs; do not build card→map drag.
- **Animation:** CSS transition or a lightweight spring (hand-rolled or `@use-gesture` companion). Smooth
  but simple; keep the open/close and enlarge transitions snappy.

### 2.7 `<DrawDiscardPiles>` props: `{ drawCount: number; discardCount: number }`

- Two stacked-card piles at the far right (mockup shows a "9" pile + a reference card). Draw pile shows the
  **[ASSET]** card back (`genericcardbg`, [`06`](./06-assets-and-data.md) set B) with a count (`9`); discard shows
  the top card via `<Card>` (preview + hover-enlarge, §4.1). Static counts from mock.

---

## 3. Area 4 — Top Bar (phase indicator + menu)

### 3.1 `<TopBar>`

- Thin full-width strip, mostly transparent, `pointer-events: auto` only on its interactive children.

### 3.2 `<PhaseIndicator>` props: `{ phase: 'PLANNING' | 'EXECUTION' | 'REGROUPING' }`

- **[PLACEHOLDER]** three segments labeled PLANNING / EXECUTION / REGROUPING with the active one
  highlighted (mockup highlights EXECUTION). Presentational only — no phase changing this iteration.
  Data from `gameStore.phase` (fed by the mocked `/api/status`).

### 3.3 `<MenuButton>`

- **[PLACEHOLDER]** a hamburger button top-right (mockup). Opens nothing meaningful yet — a stub
  menu/panel or a `console.log`/no-op with a TODO. Do not build a settings system.

---

## 4. Shared / common primitives (`src/hud/common/`)

Build these small reusable pieces so all placeholder visuals stay consistent:

- `<FactionBadge size initials color />` — circular placeholder emblem (used by 1.1 and 2.1).
- `<TokenChip color label />` — small colored chip with text (conquest points, resource numbers, counts).
- `<Card id />` — the general card component (see §4.1): renders a small **preview** and enlarges to a
  full-quality readable view on hover. Used by the hand, event-cards-in-play, and discard.
- `<CardBack count? />` — the **[ASSET]** shared card back (`genericcardbg`) with an optional count badge,
  for piles/collapsed hand.
- `<SlotBox filled? />` — **[PLACEHOLDER]** module/resource slot outline.
- `<IconStub name />` — generic labeled placeholder box for any not-yet-arted icon.

All accept a color/size prop and pull from the design tokens in [`03`](./03-layout-system.md) §5.

### 4.1 Card display model (general — applies everywhere a card appears)

Maintainer principle: **a card in play/hand/pile is shown small as a _preview_; hovering it enlarges the
card to a full-quality, fully-readable view.** This is the single, consistent way all cards behave. Build
it once and reuse:

- **`<Card id />`** resolves the id via the catalog to its art source (combat-card file [`06`](./06-assets-and-data.md)
  set A, sliced event card set E, or the back set B) and renders:
  - a **preview**: the card at its small in-context size (in the hand, the in-play row, the discard slot).
    Kept lightweight — see loading below.
  - an **enlarged overlay on hover**: the card scaled up (e.g. into the `z-40` pop layer, positioned to
    stay on-screen) at **full quality** so the text/art is readable. Enlarge on `pointerenter`, collapse on
    `pointerleave`, with a short delay + smooth transition. Keyboard/focus can trigger the same for a11y.
- **Loading strategy** ([`06`](./06-assets-and-data.md) §1.2): the preview may show a lighter representation
  (a modest-size copy, or the full image displayed small with `decoding="async"`), and the **full-quality
  asset is fetched on demand** — when the card scrolls into view and/or on hover-enlarge. Never batch-load
  all card images. Cap concurrent fetches/decodes; use a blurred low-res placeholder to avoid flashes.
- **One place owns this.** All the preview/enlarge/load logic lives in `<Card>` (+ a `useCardImage(id)`
  hook), so the hand, in-play row, and piles get identical behavior for free.

---

## 5. Scene components (inside the Canvas) — cross-reference

Specced in [`04`](./04-main-viewport.md); listed here for completeness:
`<MapViewport>`, `<Scene>`, `<CameraRig>`, `<PlanetsLayer>`/`<Planet>` (loads the `World*.obj` by
`directions` and textures the disc face; routes are part of the model), an **optional** debug
`<ConnectionsLayer>`, token attachments (`<OrderSlots>`, `<UnitGroupTokens>`, `<BaseMarker>`,
`<PlanetLabel>`), `<DragLayer>`, `<PlayBoundary>`, `<GroundPlane>`.

> The planet **attachments** (order slots, unit-group tokens, conquest marker) may use the generic token
> OBJs (`hexagon.obj`, `square.obj`, `Conquest.obj`, … — [`06`](./06-assets-and-data.md) set F) for a more
> cohesive 3D look, or stay as primitive meshes. Either is fine; both are placeholders (no faction art).

---

## 6. Accessibility & input notes (lightweight for a prototype)

- DOM panels: use semantic elements and `alt`/`aria-label` on placeholder badges and card images. Don't
  invest heavily, but don't render bare unlabeled `<div>` soup.
- Canvas is inherently non-semantic; that's acceptable for the prototype. Ensure keyboard focus isn't
  trapped and the page doesn't scroll-jack outside the Canvas (the Canvas handles wheel; `touch-action`/
  `overscroll-behavior` set to avoid page bounce).
