# 01 — Current state

Everything below is measured from `main` at `5e16dcb`, not quoted from a doc. Line references are
that commit's.

---

## 1. What the bottom bar is today

`src/hud/HudOverlay.tsx:117` mounts `<BottomBar />` as one of fourteen siblings inside
`<PopLayerProvider>`. `src/hud/bottom/BottomBar.tsx` is a single flex row:

```
[FactionPanel] | [BuildableUnits] | [ModuleSlots]   [ResourceSummaryPanel] | [EventCardsInPlay] | [TechnologiesInPlay]   [ | CardHand | DrawDiscardPiles ]
└──────────── left-cluster ─────────────┘                                   └── flex-grow:1 ──┘                        └────── right-cluster ──────┘
```

`BottomBar.css` gives the row its identity:

| Property | Value | Item 1's effect |
|---|---|---|
| `position` | `fixed; left: 0; bottom: 0; width: 100vw` | kept |
| `height` | `calc(var(--bottom-h) + var(--safe-bottom))` | **deleted** — the row is `height: auto`, anchored bottom |
| `background` | `linear-gradient(0deg, var(--chrome-bg), rgba(11,14,20,.92))` | **deleted** |
| `border-top` | `1px solid rgba(58,208,176,.25)` | **deleted** |
| `pointer-events` | `auto` | **inverted** — `none` on the container, `auto` per cluster |
| `overflow-x` | `auto` + `touch-action: pan-x` | **moved** to the in-play strip ([`02`](./02-architecture.md) §3.3) |
| `padding-bottom` | `var(--safe-bottom)` | kept, moved onto each cluster |

### 1.1 The nine components in the bar

| Component | Files | Fate |
|---|---|---|
| `FactionPanel` | `.tsx` `.css` | **kept as-is.** Badge `scaledPx(56)` + leader name. |
| `BuildableUnits` | `.tsx` `.css` `buildableUnitsLayout.ts` + 3 test files | **deleted**, except its Inventory button (`BuildableUnits.tsx:122-143`) → new `InventoryButton.tsx`. See §3. |
| `ModuleSlots` | `.tsx` `.css` | **deleted outright.** 19 lines, `SlotBox` grid, `[PLACEHOLDER]`, non-interactive. |
| `ResourceSummaryPanel` | `.tsx`, `ResourceSummary.css`, `resourceLayout.ts` | **rebuilt** — [`03`](./03-resource-overview.md). |
| `EventCardsInPlay` | `.tsx` `.css` | **reworked** — item 5. Currently `flex: 1 1 auto; min-width: 0`, `<Card width={scaledPx(72)}>` with default hover-enlarge. |
| `TechnologiesInPlay` | `.tsx` `.css` | **reworked** — item 5. Identical shape to the above, `flex: 0 0 auto`. |
| `CardHand` | `.tsx` `.css`, `hud/common/handLayout.ts` | **rebuilt** — [`04`](./04-cards-piles-hand.md) §4. |
| `DrawDiscardPiles` | `.tsx` `.css` | **rebuilt** — [`04`](./04-cards-piles-hand.md) §3. |
| `<Modal><ResourceModal/></Modal>` | rendered by `ResourceSummaryPanel` | **untouched.** The detail modal and its worker DnD are out of scope. |

### 1.2 The card-rendering primitives these share

- `hud/common/Card.tsx` — the ONE preview + enlarge + on-demand-load path. `enlargeOnHover`
  (default `true`), `forceEnlarged`, `enlargeAnchor: 'preview' | 'stagingBelow'`. Already carries
  `useLongPressHover` for touch (iteration 13 M5).
- `hud/common/CardEnlargedOverlay.tsx` — the portal into the shared pop layer. Owns
  `ENLARGED_WIDTH_FRACTION = 0.24`, `ENLARGED_MAX_WIDTH = 340`, `ENLARGED_MIN_WIDTH = 220`,
  `ENLARGED_TOP_ANCHOR_FRACTION = 1`. Takes `previewRect`, `anchor`, or an explicit `rect` (the
  combat viewport's escape hatch, added iteration 8 wave 2).
- `hud/common/cardPosition.ts` — `computeEnlargedPosition(previewRect, viewport, size, margin,
  liftPx)`. **This is the function that makes the prominent display position preview-relative:**
  `idealLeft = previewRect.centerX - width/2`, then clamped. The vertical axis is already
  effectively fixed (`liftPx = window.innerHeight` drives every ideal top below `margin`, so the
  clamp pins it to the top). **Only the horizontal axis actually varies** — which is exactly what
  *"slightly relative to the cards position in the hand"* describes. See
  [`05`](./05-prominent-display-and-touch.md) §2.1.
- `hud/common/cardEnlargeAnchor.ts` — `stagingBelowEnlargedRect`, already phone-branched via
  `isPhoneSizedViewport`. The precedent this iteration's new anchor follows exactly.
- `hud/common/cardSizes.ts` — `CARD_W_INPLAY = 72`, `CARD_W_DRAW_DISCARD = 68`,
  `CARD_W_EVENT_TRAY = 150`, `CARD_W_COMMON_PLAY = CARD_W_INPLAY`.
- `hud/common/cardGeometry.ts` — `CARD_ASPECT = 2089/1354 = 1.54284`. Every height in this plan is
  `width × CARD_ASPECT`.
- `hud/common/handLayout.ts` — pure. `DEFAULT_HAND_CONFIG = { cardWidth: 84, maxFanWidthPx: 102.4,
  restOverlap: 0.85, hoverOverlap: 0.68, maxRotateDeg: 6 }`, `HAND_MAX_WIDTH_VW_FRACTION = 0.08`,
  `handRestStep`, `handHoverStep`, `computeHandLayout`, `handCardHeight`, `handContainerWidth`.
- `hud/common/useLongPressHover.ts` → re-export of `scene/dnd/longPressHover.ts`.
  `LONG_PRESS_MS = 400`. Mouse is a complete no-op path; a drag past `CLICK_TRAVEL_THRESHOLD_PX`
  cancels the timer; one pointer owns the press; retraction is unconditional.

---

## 2. The one thing that is already true, and is easy to get wrong

**`.map-viewport` is already full-bleed.** `src/index.css`:

```css
.map-viewport { position: fixed; inset: 0; z-index: var(--z-canvas); }
```

The 3D canvas has always covered the whole screen, bottom edge included. *"The map viewport should
be extended to the bottom of the screen"* is therefore **not a canvas change**. It is:

1. deleting the opaque gradient that currently covers the bottom `--bottom-h` of it (§1), and
2. moving `.hud-play-boundary`'s bottom edge down (`hud/PlayBoundary.css:32`, currently
   `calc(var(--bottom-h) + var(--safe-bottom) + var(--hud-gap))`).

Nothing in `scene/**` needs to change for item 1. **One thing in `scene/**` must NOT change**: the
camera's bottom framing inset — see §4.1.

---

## 3. Item 2's deletion, precisely

### 3.1 What comes out

`BuildableUnits.tsx` is 8.2 KB and does three things. Two die, one survives.

| Part | Fate |
|---|---|
| The tile grid (`buildableUnits` × `buildableColumns`), and its per-tile drag | **deleted** |
| `useUnitBuildDrag` — pointerdown → `beginPointerSession` → `handleBuildUnitDrop` | **deleted** |
| The **Inventory** button (`BuildableUnits.tsx:122-143`) | **extracted** to `hud/bottom/InventoryButton.tsx`, behaviour byte-identical |

`ModuleSlots.tsx` + `ModuleSlots.css` delete outright. **`SlotBox` survives** —
`hud/common/CardPlaceholderFace.tsx` is its other consumer, verified by grep. Do not delete it.

**`localPlayer.moduleSlots` stays in the data model.** `engine/types.ts:694`,
`projectView.ts:800-815`, `gameStore.ts:41` and the fixtures are untouched: the field is projected
and pinned by exact-shape tests, and this iteration removes a *renderer*, not a wire field. Deleting
the field would break `projectView`'s pinned shape tests for no gain.

### 3.2 The live gesture that dies with it — read this before deleting

The buildable tile was a real drag source in live mode: tile → map area → `BuildUnit` via the
console's confirm/payment flow. Deleting the component deletes that gesture. **This is accepted**
(the Build overlay's Staging→map placement drag, `hud/build/placementDrag.ts`, is the richer path
that supersedes it, and the Inventory button still opens the overlay), but the cleanup is
narrower than it looks. Verified by grep on `5e16dcb`:

| Symbol | Other consumers | Fate |
|---|---|---|
| `live/buildDrop.ts` → `handleBuildUnitDrop` | **none** — `BuildableUnits.tsx` only | **delete**, with its `describe` block in `buildDrop.test.ts` |
| `live/buildDrop.ts` → `resolveBuildPlacementTarget`, `findBuildDropTarget` | `hud/build/placementDrag.ts` | **keep** |
| `live/buildDragStore.ts` | `hud/build/placementDrag.ts` (3 sites), `live/liveReact.ts` (`useBuildDropHighlight`) | **keep** |
| `live/liveReact.ts` → `useBuildableNow` | `hud/build/StagingCanvas.tsx`, `stagingDraggability.ts` | **keep** |
| `scene/map/AreaMarkers.tsx`'s `p.kind === 'buildUnit'` branches (`:125`, `:144`) | reached via `placementDrag`'s own release path | **keep, but verify** — see the done-when in [`06`](./06-milestones.md) M2 |
| `uiStore.ts`/`scene/dnd/types.ts`'s `'buildUnit'` `DragKind` | the same `AreaMarkers` branches | **keep** |

Tests deleted with the component: `BuildableUnits.pointerSession.test.tsx` (6.3 KB),
`buildableUnitsLayout.test.ts`, and `buildableUnitsLayout.ts` itself.
`hud/bottom/BuildableUnits.css` is also on `hoverMediaQuery.test.ts`'s hand-maintained allowlist —
remove its row there too, or that test fails on a missing file.

---

## 4. ⚠ The six out-of-area consumers of the bar's geometry

**This is the section to read before writing any code.** Nothing here is in `hud/bottom/**`, and
four of the six assert exact pixel numbers in tests.

### 4.1 `scene/camera/cameraController.ts:228` — `insetAdjustedTarget`

```ts
const bottomInset = readInset('--bottom-h')
```

Used to keep a click-focused planet inside the *visible* map region rather than centred behind a
panel. **Must keep a non-zero bottom inset.** The bar's background is gone, but the hand, the piles,
the resource overview and the in-play strips still sit there — focusing a planet behind the hand is
exactly the defect this line prevents. This is the single strongest argument for keeping `--bottom-h`
alive as a token; see [`02`](./02-architecture.md) §2.

### 4.2 `hud/PlayBoundary.css:32` — the green frame

```css
bottom: calc(var(--bottom-h) + var(--safe-bottom) + var(--hud-gap));
```

**This one DOES move down** (item 1). `PlayBoundary.test.ts:107` asserts the string verbatim and
`:177` asserts `after.bottom ≈ 90.867` at a notched-landscape fixture — both must be updated, not
deleted. The frame is `pointer-events: none` and decorative; the floating clusters are allowed to
overlap it.

### 4.3 `hud/left/LeftRail.css:14` — the rail's height

```css
height: calc(100dvh - var(--topbar-h) - var(--safe-top) - var(--bottom-h) - var(--safe-bottom));
```

**Unchanged**, deliberately. Item 3 moves the resource overview *further left*, toward the rail. The
rail stopping at `--bottom-h` is what keeps the two from colliding, and the left cluster is anchored
at `left: calc(var(--rail-w) + var(--hud-gap))` for the same reason
([`02`](./02-architecture.md) §3.1).

### 4.4 `src/index.css:119` — `--hud-safe-bottom`

```css
--hud-safe-bottom: calc(var(--bottom-h) + var(--safe-bottom) + 8px);
```

The one line six bar-clearing surfaces anchor to: `buildLayout.ts`'s `RESOURCE_BUILD_PLACEMENT` /
`INVENTORY_PLACEMENT`, `--modal-h`, `--console-panel-h`, `live/hud/CommandsArea.css`,
`hud/setup/SetupRotateButtons.css`, `hud/event/EventCardTray.css`. **Unchanged.** Those surfaces
must still clear the floating HUD, and `--bottom-h` still measures how tall it is.
`uiScale.test.ts:202` asserts this declaration verbatim.

### 4.5 `hud/build/buildLayout.ts:516` — `bottomBarHeightPx(viewportH, scale)`

A pure TS mirror of `--bottom-h`'s `clamp()`, feeding `mapDropBandPx`'s bottom edge — the free band
the Staging→map drop and the `'stagingBelow'` card anchor both aim at. **Unchanged in value**; its
doc comment and the function name need a note (the band's bottom edge is now "the top of the
floating HUD band", which is the same number for the same reason). `buildLayout.test.ts:768` pins
the mirror; `:395`/`:475`/`:825` pin derived numbers. Hazard **H1** in that file's own header — a
mirror that drifts from the CSS — applies unchanged.

### 4.6 `hud/bottom/bottomBarScaling.test.ts` — 29 KB of fit arithmetic

Asserts, at 1280×720 / 393×852 / 852×393, that `ResourceSummaryPanel`, `FactionPanel` and
`BuildableUnits` each fit inside `--bottom-h`'s content box. Two of those three components are being
deleted or rebuilt, and the invariant itself is being replaced. See [`07`](./07-testing.md) §3.1 —
this file is **rewritten, not deleted**.

Also in the blast radius, smaller: `hud/bottom/BottomBar.test.ts` (13 KB — asserts the bar's
`height`/`background`/`overflow-x` CSS strings and the child order),
`hud/bottom/resourceLayout.test.ts` (the worker-pool helpers item 3 deletes),
`hud/common/handLayout.test.ts`, `hud/common/cardSizes.test.ts`,
`hud/common/cardPosition.test.ts`, `hud/common/cardEnlargeAnchor.test.ts`,
`hud/common/CardEnlargedOverlay.test.tsx`, `hud/common/cardEnlargeStacking.test.tsx`.

---

## 5. Conventions this iteration inherits and must not break

- **`@media (hover: hover)` guards every `:hover` rule.** `hud/common/hoverMediaQuery.test.ts` is a
  grep test over a hand-maintained 20-stylesheet allowlist. Any NEW stylesheet with a `:hover` rule
  must be added to that list, and `BuildableUnits.css` must be removed from it (§3.2).
- **`touch-action` is a grepped policy table** — `hud/common/dnd/touchAction.test.ts`. Moving
  `touch-action: pan-x` off the bar and onto the in-play strip is a table edit, not a silent move.
- **Fixed px constants are authored at `--ui-scale: 1` and scaled at the point of use**
  (`scaledPx(N, uiScale)`), leaving the constant documenting "what it is at 1×". Hazard **H8**:
  `scaledPx(N, 1) === N`, so desktop must be byte-identical wherever this plan does not say
  otherwise.
- **Text has a gentler floor:** `--ui-font-scale: max(0.85, var(--ui-scale))`. Font sizes ≤ ~16px
  are left unscaled entirely.
- **No `setState` in `useFrame`**; narrow zustand selectors; `import type` for type-only imports.
- **`live/** ↛ hud/**`** is absolute, and `scene/** ↛ hud/**` likewise. Anything that needs
  `<Card>`'s portal-enlarge must live in `hud/**` (iteration 11's M2 correction).
