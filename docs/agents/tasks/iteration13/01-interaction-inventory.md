# 01 — The complete UI interaction inventory, with a touch verdict for each

*Part of [Iteration 13](./README.md).*

This is the "get a good overview of all UI interactions" half of the ask, discharged as a table
rather than prose. Every row is a real interaction in the shipped app, read out of the source rather
than out of the design docs (the docs are accurate but describe intent; this describes wiring).

**Verdict legend**

| | Meaning |
|---|---|
| ✅ | Works on touch today, unchanged. No milestone needed. |
| ⚠️ | Fires, but is unreliable, stuck-prone, or fights the browser. Needs plumbing, not redesign. |
| ❌ | Cannot be performed with a finger at all. Needs a touch spelling of the same command. |
| 📐 | Works, but the target/panel is off-screen, clipped, or unreachable at phone size. A *fit* problem, not an *input* problem. |

---

## 1. The composition

```
#app-root  (100vw × 100vh, overflow:hidden)          ← src/index.css
├── .map-viewport   position:fixed inset:0 z:0       ← the ONE map <Canvas>, full screen
└── .hud-overlay    position:fixed inset:0 z:10 pointer-events:none
    ├── PlayBoundary        (decorative frame, pointer-events:none)
    ├── TopBar              fixed top, 100vw × --topbar-h, pointer-events:none (children opt in)
    ├── LeftRail            fixed left, --rail-w × calc(100vh - topbar - bottom), overflow-y:auto
    ├── BottomBar           fixed bottom, 100vw × --bottom-h, overflow:hidden ← clips, never scrolls
    ├── PopLayer            z:40 portal target — Resources / Staging / Inventory modals, card enlarge
    ├── ConsolePanel        fixed top-right, --console-panel-w × --console-panel-h, z:46
    ├── SetupStaging · FactionPicker · EventCardTray · CommonPlayArea · EventCardStaging
    ├── CombatViewport      full-screen modal, own <Canvas>, five stacked bands
    └── LiveHud             fixed inset:0 z:60 — chooser popover, retreat picker, toasts
```

Four layout tokens govern all of it (`src/index.css`), and all three of the sizing ones have a
**desktop floor** that is the root cause of most of §5:

```css
--rail-w:   clamp(140px, 12.5vw, 220px);
--bottom-h: clamp(120px, 16.5vh, 200px);
--topbar-h: clamp(40px,  6vh,    56px);
--hud-gap:  8px;
```

---

## 2. Camera gestures on the map (`src/scene/controls/usePanZoom.ts`)

| # | Gesture | Wiring | Touch verdict |
|---|---|---|---|
| 2.1 | **Pan** — left-drag on empty map | `onPointerDown` on `GroundPlane` → `ctrl.groundHitFromClient` grabs a world point, `window` `pointermove` calls `ctrl.panGrab` | ⚠️ Fires on touch, but the canvas has no `touch-action`, so the browser also scrolls/zooms the page and issues `pointercancel` — which **nothing listens for**, leaving `grab.current` set and window listeners attached. **M2 + M3.** |
| 2.2 | **Zoom** — mouse wheel | `wheel` listener on `gl.domElement`, `passive:false`, `preventDefault()`, → `ctrl.zoomAt(clientX, clientY, deltaY)` | ❌ No wheel on touch. Needs pinch → the same `zoomAt` call. **M4.** |
| 2.3 | **Rotate azimuth** — right-button drag | `pointerdown` with `e.button === 2` on `gl.domElement` → `ctrl.rotateBy(azimuthDelta(dx, …))` | ❌ No right button on touch. Needs two-finger twist → the same `rotateBy`. **M4.** |
| 2.4 | **Reset view** — double right-click (both presses under `CLICK_TRAVEL_THRESHOLD_PX`, within `DOUBLE_RIGHT_CLICK_MS` = 400 ms) | same handler's `up` | ❌ Needs two-finger double-tap → the same `ctrl.resetView()`. **M4.** |
| 2.5 | **Context-menu suppression** on the canvas | `contextmenu` → `preventDefault` | ⚠️ iOS Safari's long-press callout is a *separate* mechanism (`-webkit-touch-callout`). **M3.** |
| 2.6 | **Wheel-rotates-a-dragged-Setup-planet** — wheel during a Setup planet drag cycles the offered candidate (a *selection* among the server's candidates, never a computed angle) | `handleSetupPlacementWheel(e.deltaY)` intercepts before `zoomAt` | ❌ as a wheel gesture. **Answered by maintainer ruling: two small left/right rotate buttons, bottom left, during Setup — one finger drags, the other presses.** Rendered on desktop too, so it is a feature rather than a mobile branch. **M14**; see [`02`](./02-platform-foundations.md) §5.3. |

**The precedence contract that must survive M4.** Today: a `pointerdown` on a *token* calls
`stopPropagation()`, so `GroundPlane`'s handler never sees it and no pan starts; a `pointerdown` on
empty map starts a pan; `usePanZoom` additionally bails if `uiStore.drag` or `placementStore.drag`
is set. A multi-touch layer must not break this — a second finger landing during a token drag must
**not** start a camera gesture. Pinned by test in [`05`](./05-testing.md) §3.2.

---

## 3. The eight drag systems

This is where the iteration's weight sits. All eight follow the same shape — `pointerdown` on a
source, `window` `pointermove`/`pointerup` listeners, continuous position written to a **ref**
(never per-frame `setState`, the repo's standing rule), discrete highlight in React state — and all
eight share the same three touch defects.

| # | System | File | Drags what → where |
|---|---|---|---|
| 3.1 | **Map token drag** | `scene/controls/useDragToken.ts` | Unit groups / order markers / route markers / bases → planet areas, routes. Raycasts y=0 each move; resolves nearest valid `uiStore.dropTargets` entry within `DROP_SNAP_RADIUS`. Four `UNIT_DROP_MATCHERS` (`MoveUnit`, Retreat, Recall, `RelocateUnitsChoice`) plus base drags. |
| 3.2 | **DOM snap drag** | `hud/common/dnd/useDomDrag.ts` + `snapRegistry.ts` | Worker tokens in `ResourceModal` → resource-card snap anchors (and back to the pool). Writes `style.transform` on a floating element imperatively. |
| 3.3 | **Build overlay tile drag** | `hud/build/BuildDragContext.tsx` | Inventory tiles (units / buildings / modules / technology) → the Staging canvas. |
| 3.4 | **Staging → map placement** | `hud/build/placementDrag.ts` + `state/placementStore.ts` | A staged piece dragged out of Staging, across the panel/map portal boundary, onto the board — submits a real `BuildUnit`/`PurchaseTechnology`/… Panels fade to `opacity:.18` mid-drag so the 3D model shows through. |
| 3.5 | **Buildable-unit drag** | `hud/bottom/BuildableUnits.tsx` | A bottom-bar tile → the map (live mode). |
| 3.6 | **Setup staging drag** | `hud/setup/SetupStaging.tsx` | Planet / base / transport / starting-forces tiles → map areas and routes. Wheel cycles candidates mid-drag (see 2.6). |
| 3.7 | **Event-card granted-unit drag** | `hud/event/EventCardStaging.tsx` | Granted-unit tiles → map areas. |
| 3.8 | **Combat drag** | `hud/combat/CombatDragContext.tsx` | Staging units → skirmish slots; hand cards → card slots; unassign/return by dragging back. Own inverse projection (`combatSceneLayout.ts`), joins neither `cameraRegistry` nor `uiStore.dropTargets`. |

### The three shared defects

| | Defect | Consequence on a phone | Fix |
|---|---|---|---|
| **D1** | **No `touch-action: none` on most drag sources.** Only six files set it: `CombatPanRail.css`, `EventCardStaging.css`, `staging/StagingTile.css`, `BuildOverlay.css`, `SetupStaging.css`, `ResourceModal.css`. Nothing on the map canvas, nothing on `BuildableUnits`, nothing on `CardHand`, nothing on the combat DOM slots. | The browser claims the gesture as a scroll/zoom. The drag either never starts or dies one frame in. | **M3** |
| **D2** | **No `pointercancel` handling** anywhere except `CombatPanRail.tsx`. Every other system removes its listeners only in `pointerup`. | When the browser *does* claim the gesture (D1), or a phone call / notification interrupts, `pointerup` never fires: window listeners stay attached, `uiStore.drag` stays set, the token stays lifted, and **the app is wedged until reload**. This is the single highest-severity item in the iteration. | **M2** |
| **D3** | **No pointer capture, and no `pointerId` filtering.** Every system listens on `window` and accepts *any* `pointermove`/`pointerup`, whatever pointer produced it. | Two consequences. On iOS a touch crossing into a scrollable ancestor can be stolen mid-gesture. And — the one that blocks M14 — **a second finger touching anything ends the drag**, because its `pointerup` is indistinguishable from the drag's own. | **M2** |

**These are one fix repeated eight times, not eight fixes.** M2 introduces one shared helper
(`src/hud/common/dnd/pointerSession.ts`, new — pure listener bookkeeping, no React) that every
system routes its `window.addEventListener` triple through; M3 is a CSS sweep. Doing them as one
mechanical pass per system is the plan ([`04`](./04-milestones.md) §2, M2/M3).

### Drag-specific fit problems

| | Problem | Fix |
|---|---|---|
| 📐 | **3.4's drop band vanishes.** `hud/build/buildLayout.ts`'s `mapDropBandPx()` computes the guaranteed-free map region between Staging's bottom edge and the bottom bar's top edge. At phone width the three panels overlap (§5.3), so the band is negative — there is nowhere to drop. | **M8** |
| 📐 | **3.1's `DROP_SNAP_RADIUS` is a world-space constant** (`= STUB_REACH = 2.5`), so it does not shrink — but at phone zoom the *screen* distance between two areas collapses, making adjacent areas hard to distinguish by finger. Deliberately **not** changed (that would be "more user friendly"). Recorded as Q3. | — |
| 📐 | **3.8's combat slots** are laid out by `combatSceneLayout.ts` against the canvas aspect; a portrait phone (0.46 aspect) is far outside anything it was fit against. | **M9** |

---

## 4. Hover-driven affordances

Nothing here is a *command* — every one is presentation or a preview. That matters: per the ask,
none of them may be redesigned. The plan is a single shared long-press-emits-hover shim
([`02`](./02-platform-foundations.md) §5.2), so the same code paths fire.

| # | Affordance | File | Touch verdict |
|---|---|---|---|
| 4.1 | **Card enlarge on hover/focus** — a `<Card>` portals a full-quality enlarged copy into the pop layer | `hud/common/Card.tsx` (`onPointerEnter`/`onPointerLeave` → `uiStore.hoveredCardId`/`enlargedCardId`) | ❌ Touch emits a synthetic `pointerenter` that never retracts, so a card can enlarge and stay enlarged. **M5.** |
| 4.2 | **Hand hover-spread** — hovering `.hud-hand` spreads the fan a little (`restOverlap .85` → `hoverOverlap .68`) | `hud/bottom/CardHand.tsx` | ❌ Same. Note the **click** path (`forceEnlarged`, a persistent enlarge on tap) already works — 4.2 is the cosmetic half. **M5.** |
| 4.3 | **Unit name tooltip** — hovering an on-map unit model shows its name | `scene/map/tokens/UnitModel.tsx` (R3F `onPointerOver`) | ❌ **M5.** |
| 4.4 | **Staged-technology card preview** — hovering a parked technology mesh opens the enlarge overlay at `enlargeAnchor="stagingBelow"` | `hud/build/StagingModal.tsx` → `hud/common/CardEnlargedOverlay.tsx` | ❌ Explicitly gated to vanish on `placementStore.drag` (the mesh unmounts mid-gesture and may never emit `pointerout`) — the same hazard applies doubled on touch. **M5.** |
| 4.5 | **Combat card preview** — hover or click a face-up card opens a pinned preview | `hud/combat/CombatCardSlots.tsx`, `combatCardPreviewStore.ts` | ⚠️ The **click** half already works. Hover half: **M5.** |
| 4.6 | **Planet / retreat / battle-marker hovers** | `scene/map/Planet.tsx`, `RetreatDestinationMarkers.tsx`, `BattleAreaMarker.tsx`, `CloakWithdrawalDestinationMarkers.tsx` | ⚠️ Cosmetic highlights only; a stuck highlight is ugly, not broken. **M5** clears them on `pointercancel`. |
| 4.7 | **CSS `:hover`** in 20 stylesheets (buttons, rows, tiles) | — | ⚠️ On touch, `:hover` sticks after a tap until the next tap elsewhere. Cosmetic. Fixed globally by one `@media (hover: hover)` guard, **M5**. |

---

## 5. The four screen areas — the fit half

### 5.1 TopBar (`hud/top/TopBar.tsx`)

Phase strip (centred pill, `PLANNING`/`EXECUTION`/`REGROUPING`, 11px text, presentational) + a
top-right hamburger (34×30px) toggling a `min-width:160px` popover. `pointer-events:none` on the
strip itself; children opt in.

- ✅ Both children are plain clicks and work on touch.
- 📐 `--topbar-h` floor is 40px; at 6vh a landscape phone (390px tall) gets exactly the floor. The
  centred pill and the right-hand menu never collide at any width they can reach. **Lowest-risk area
  in the app** — M6 scales it and nothing else.
- ⚠️ On iOS with `viewport-fit=cover`, the top bar sits under the notch/status bar. **M1** adds
  `env(safe-area-inset-top)`.

### 5.2 LeftRail (`hud/left/LeftRail.tsx`)

One `PlayerOverviewCard` per opponent. `overflow-y: auto` already.

- ✅ Vertical overflow already scrolls. Clicking a card does nothing, by design.
- 📐 **`--rail-w`'s 140px floor is 36% of a 390px portrait viewport.** This is the single largest
  fit offender on the main screen. **M6** lowers the floor via `--ui-scale`.
- 📐 `height: calc(100vh - topbar - bottom)` — `100vh` on mobile is the *large* viewport height, so
  the rail is taller than the visible area while the address bar is showing. **M1** (`dvh`).

### 5.3 BottomBar (`hud/bottom/BottomBar.tsx`) — the worst fit offender

A single flex row, `overflow: hidden`, **no wrap, no scroll**:

```
[FactionPanel][BuildableUnits][ModuleSlots] ⟶spacer⟶ [ResourceSummary]│[EventCardsInPlay]│[TechnologiesInPlay] [CardHand][DrawDiscardPiles]
```

Approximate intrinsic widths at today's constants: FactionPanel ~140px (56px badge + ≤76px label),
BuildableUnits ~200–350px (a Build button plus one 40px tile per buildable unit), ModuleSlots
~100px, ResourceSummary ~200px, EventCardsInPlay *n* × 72px, TechnologiesInPlay *n* × 72px, CardHand
8vw + 28px `--hand-shift-left`, DrawDiscardPiles ~160px (2 × 68px).

**Floor of roughly 900–1100px** before any event card or technology is in play. A landscape phone is
844px wide; a portrait phone is 390px. Today the excess is **silently truncated** by
`overflow:hidden` — the draw/discard piles and the hand simply are not there, with no indication.

- ❌ Not a scroll problem today — a **data-loss** problem. **M7** makes it `overflow-x: auto` and
  scales its contents.
- 📐 `--bottom-h`'s 120px floor is 31% of a landscape phone's height. **M6.**
- ✅ Every segment's own interaction (tap a resource panel to open the modal, tap a hand card to
  enlarge, tap a buildable tile) is a plain click and works.

### 5.4 The map (Area 3)

- ✅ Renders. `<Canvas dpr={[1,2]}>` already caps device-pixel-ratio, which is the one thing that
  would otherwise make a 3× phone screen unusable.
- 📐 Framing: `CAMERA_DEFAULT_FOCUS_DISTANCE = 15` was tuned so "~4 planets are comfortably visible
  on a 1280+ wide viewport". At 390px wide with the same FOV, roughly one planet fills the frame.
  **M6** derives the initial distance from the live canvas aspect rather than a constant — a framing
  change, not a UI change.

---

## 6. Overlays and modals

| # | Surface | Current geometry | Verdict |
|---|---|---|---|
| 6.1 | **Resource modal (standalone)** | `Modal.css` default: `--modal-w: 25vw`, `--modal-h: calc(100vh - 16px - --hud-safe-bottom)`, anchored far-left/far-top. Dismissible **only** via `×` (opts out of click-away and Escape) | 📐 25vw = 98px on a phone — unusably narrow for two `DETAIL_CARD_WIDTH_PX` columns. Content overflows. **M10.** ⚠️ No Escape key on a phone, so the `×` is the *only* exit — it must stay reachable. |
| 6.2 | **Build overlay** — three coordinated panels | `hud/build/buildLayout.ts`. Resources `left:1vw, width:calc(234px + 3×8px)` = 258px. Staging `left:calc(1vw + 234px + 4×8px)`, `width:38vw`, `height:30vh`. Inventory `left:calc(39vw + 234px + 5×8px)`, `right:1.5vw`, `width:auto` | 📐 **Breaks in portrait phone only — measured thresholds, not estimated.** Inventory has positive width only above **460.5px** of viewport width; Staging is fully on screen only above **436.1px**. At 393×852: Resources takes 65.6% of the width, Staging overhangs the right edge by 26.3px, Inventory computes to −40.2px (CSS clamps to 0 — it mounts and shows nothing), and `mapDropBandPx` reports 149.3px of drop surface where 123.1px exists. **Intact at 852×393 and above.** **M8**; full figures in [`03`](./03-scaling-and-fit.md) §5.1. |
| 6.3 | **Inventory `ModelTile`s** | one mini `<Canvas>` **per tile**, with a ~300px intrinsic min-width (per `ImageTile.tsx`'s own header) | 📐 300px min-width per tile at 390px screen width. ⚠️ **And each is a separate WebGL context.** iOS Safari purges the oldest context past a low limit (commonly ~8–16); a full Inventory page can exceed it and blank tiles. **M11** — real, device-only, and invisible to every test. |
| 6.4 | **Combat viewport** | full-screen modal, five stacked bands: header `clamp(44px,7vh,64px)` + staging `21vh` + battlefield (remainder, `min-height:120px`) + modules `10vh` + hands `15vh` | 📐 Vertically the bands are fine even at 390px tall (fixed bands ≈ 224px, leaving ≈167px > the 120px floor). **Horizontally in portrait** the staging rows, modules strip and two hands are laid out against a landscape aspect. `CombatPanRail` already exists for an overlong row and already sets `touch-action:none` — the one place in the repo that got it right. **M9.** |
| 6.5 | **Console panel** | `--console-panel-w: min(480px, 34vw)`, `--console-panel-h: min(70vh, 620px)`, plus a 26×120px right-edge toggle | 📐 34vw = 133px on a phone. Monospace log output at 133px is unreadable and horizontally clipped. **M10.** Note it is z-46, above the combat modal, deliberately. |
| 6.6 | **Event-card tray** | `.event-card-tray__row`: `flex-wrap: wrap; max-width: 90vw`, cards `CARD_W_EVENT_TRAY = 150px`, `gap: 20px` | 📐 Wraps (good) but the stack is `top:50%; transform:translateY(-50%)` with **no** `max-height` and no scroll — six wrapped cards on a short viewport overflow past both edges with no way to reach them. **M10.** |
| 6.7 | **Opponents' play-area picker** | `max-width:90vw; max-height:80vh` | ✅ Already viewport-relative and capped. Verify only. |
| 6.8 | **Setup staging / event-card staging** | both `width: min(760px, 82vw)`, `top: var(--hud-safe-top)`, `height:auto` | ✅ Already viewport-relative. 📐 Their `StagingTile`s carry the §6.3 mini-`<Canvas>` cost. **M11.** |
| 6.9 | **FactionPicker** | full-bleed `z:35`; six cards `flex:1 1 0` capped at `max-width:360px`; text sized in `cqw` container-query clamps | ✅ **Already the most responsive surface in the repo** — cards divide the available width and the text scales with the card. At 390px each card is ~60px, squeezed but on screen. Verify only. |
| 6.10 | **ConfirmModal** | `width: min(440px, 34vw)`, centred | 📐 34vw = 133px. Same `min()`-inversion bug as 6.5: the *smaller* term wins on a phone, which is backwards. **M10.** |
| 6.11 | **Live chooser popover** | `min-width:200px; max-width:320px`, anchored at the press point and **already clamped** to the viewport (`CommandChooser.tsx:62–63`) | ✅ Correct today. The one popover that got it right. |
| 6.12 | **Retreat picker** | centred, `max-width: min(420px, 90vw)`, list `max-height:40vh; overflow-y:auto` | ✅ Correct today. |
| 6.13 | **Commands area** | `bottom: var(--hud-safe-bottom); left:50%`, grows upward | ✅ Correct today; inherits M6's token scaling for free. |
| 6.14 | **Common play area** | `top: var(--hud-safe-top); left: var(--space-2)`, `CARD_W_COMMON_PLAY = 72px` | 📐 Sits **under the LeftRail already, on desktop** — a pre-existing overlap this iteration happens to surface. **M10.** |

---

## 7. Clicks, taps, and keyboard

| # | Interaction | Verdict |
|---|---|---|
| 7.1 | Planet click → camera focus (a low-travel tap, `CLICK_TRAVEL_THRESHOLD_PX = 5`) | ⚠️ 5px of travel is tight for a finger; a touch that moves 6px becomes a pan and the focus never fires. Recorded as Q3 — the default is to leave it, since raising it is "more user friendly", not "works". |
| 7.2 | Unit/base/transport click → destroy chooser (`classifyUnitDragRelease` → `isClickNotDrag`) | ⚠️ Same threshold, same reasoning. |
| 7.3 | Order-stack click, area click, route click, route-end click (event-card targeting) | ✅ Plain taps. |
| 7.4 | Resource panel → modal; Build button → overlay; hand card → persistent enlarge; Commands-area buttons; console tabs; faction cards | ✅ Plain taps. |
| 7.5 | **Escape** closes most modals (`modalDismissPolicy.ts`); the combat viewport takes Escape as its exit | ⚠️ No physical Escape on a phone. Every such surface **also** has a `×`/toggle — verified per surface in [`05`](./05-testing.md) §4, and it is an acceptance row, not an assumption. |
| 7.6 | `Enter`/`Space` on `role="button"` elements | ✅ Irrelevant on touch; harmless. |
| 7.7 | Click-away dismissal (`shouldDismissOnClickAway`) | ✅ A tap is a click. |

---

## 8. Rollup — what the iteration actually has to do

| Class | Count | Milestones |
|---|---|---|
| ❌ Impossible with a finger | 5 (wheel-zoom, right-drag-rotate, double-right-click reset, Setup wheel-cycle, 4 hover affordances) | M4, M5, **M14** |
| ⚠️ Fires but stuck-prone | all 8 drag systems + canvas pan + hover leaks | M2, M3, M5 |
| ⚠️ Multi-touch unsafe | no drag system filters `pointermove`/`pointerup` by `pointerId`, so a **second finger anywhere ends the drag** — the blocker under M14's "one finger drags, one presses" | M2 |
| 📐 Off-screen / clipped / truncated | LeftRail width, BottomBar (truncates content), Build overlay (arithmetically broken), Console panel, Resource modal, ConfirmModal, event-card tray, common play area, combat portrait, `ModelTile` min-width, map framing | M1, M6, M7, M8, M9, M10 |
| ⚠️ Device-only risk | WebGL context count from per-tile mini-`<Canvas>`es | M11 |
| ✅ Already correct | chooser popover, retreat picker, commands area, opponents' picker, FactionPicker, Setup/event staging placements, `dpr={[1,2]}`, LeftRail vertical scroll, every plain tap | — |

The last row is worth stating explicitly: **a substantial part of this app is already fine.** The
iteration is narrower than "make it responsive" — it is one input-plumbing sweep, one scale token,
and six surfaces whose geometry was written against 1280px.

---

[Overview](./README.md) · [02 · Platform foundations →](./02-platform-foundations.md)
