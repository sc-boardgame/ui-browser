# 02 — Platform foundations: the input layer

*Part of [Iteration 13](./README.md).*

Everything here is invisible on desktop. No pixel moves, no element changes, no test that asserts a
desktop behaviour should break. That is the acceptance bar for this whole document: **a desktop
screenshot before and after Wave 0 + Wave 1 must be identical.**

---

## 1. The document shell (M1)

### 1.1 Viewport meta — `index.html`

Today:

```html
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
```

Becomes:

```html
<meta name="viewport"
      content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
```

- **`viewport-fit=cover`** — required for `env(safe-area-inset-*)` to return anything but `0px` on
  a notched iPhone. Without it, §1.3 is dead code.
- **`user-scalable=no` / `maximum-scale=1.0`** — stops the browser's own pinch-to-zoom from
  competing with the map's pinch-zoom (§5.1). **iOS Safari has ignored both since iOS 10**; they are
  honoured on Android Chrome, and on iOS the same protection comes from `touch-action` (§3) plus the
  `gesturestart` suppression in §5.1. Both belts are needed because neither works everywhere.
- Deliberately **not** added: `shrink-to-fit=no` (obsolete), `interactive-widget=…` (default
  `resizes-visual` is what we want — the keyboard must not resize the layout viewport out from under
  a fixed-position HUD; this app has no text input outside the console panel and `/join`).

### 1.2 `dvh`, not `vh` — `src/index.css` and four consumers

On mobile browsers `100vh` is the **large** viewport height (address bar hidden). While the address
bar is visible the page is taller than the visible area, so a `position:fixed; bottom:0` bar sits
below the fold — the BottomBar and everything anchored to it disappear until the user scrolls, which
`overflow:hidden` prevents them from doing.

`100dvh` is the *dynamic* viewport height and tracks the address bar. Baseline in Safari 15.4+ and
Chrome 108+, i.e. everything this iteration targets.

Replace, with a `vh` fallback line first for very old browsers:

| File | Today | Becomes |
|---|---|---|
| `src/index.css` `#app-root` | `height: 100vh` | `height: 100vh; height: 100dvh` |
| `src/index.css` `--modal-h` | `calc(100vh - …)` | `calc(100dvh - …)` |
| `hud/left/LeftRail.css` | `calc(100vh - var(--topbar-h) - var(--bottom-h))` | `calc(100dvh - …)` |
| `console/ConsolePanel.css` `.console-toggle` `top` | `calc(--topbar-h + (100vh - …)/2)` | `100dvh` |
| `hud/combat/combatLayout.ts` `COMBAT_PLACEMENT.height` | `'100vh'` | `'100dvh'` |

**`vh` in *sizing* clamps stays `vh` deliberately** — `--bottom-h: clamp(120px, 16.5vh, 200px)` and
the combat band heights are proportions, not fills. Making them `dvh` would make every band resize
as the address bar slides, which re-derives the combat camera's projection **mid-drag** — exactly
the failure `combatLayout.ts`'s own header warns about for band resizes. The rule:

> **`dvh` for anything that must reach the bottom edge. `vh` for anything that is a proportion.**

Pinned by a grep test ([`05`](./05-testing.md) §3.1).

### 1.3 Safe-area insets

```css
:root {
  --safe-top:    env(safe-area-inset-top, 0px);
  --safe-bottom: env(safe-area-inset-bottom, 0px);
  --safe-left:   env(safe-area-inset-left, 0px);
  --safe-right:  env(safe-area-inset-right, 0px);
}
```

Consumed additively by the four edge-anchored surfaces, so the value is `0px` and byte-identical on
desktop:

| Surface | Change |
|---|---|
| `TopBar` | `height: calc(var(--topbar-h) + var(--safe-top)); padding-top: var(--safe-top)` |
| `BottomBar` | `height: calc(var(--bottom-h) + var(--safe-bottom)); padding-bottom: var(--safe-bottom)` |
| `LeftRail` | `padding-left: calc(var(--space-2) + var(--safe-left))`; `top` accounts for the taller TopBar |
| `--hud-safe-bottom` | `calc(var(--bottom-h) + var(--safe-bottom) + 8px)` |

`--hud-safe-bottom` is already the shared token every bar-clearing modal anchors to, so that one
line propagates to `BUILDING_PLACEMENT`, `RESOURCE_BUILD_PLACEMENT`, `--modal-h` and `CommandsArea`
for free. **This is the reason to change the token rather than each consumer** — the same argument
its own comment in `index.css` already makes.

Landscape on iPhone puts a ~44px inset on the notch side, which is exactly where `LeftRail` lives in
one of the two landscape orientations. Not hypothetical.

### 1.4 Global touch behaviour — `src/index.css`

```css
html, body {
  overscroll-behavior: none;      /* kills Android pull-to-refresh and iOS rubber-band */
  -webkit-text-size-adjust: 100%; /* stops iOS auto-inflating text in landscape */
}

#app-root {
  touch-action: none;                    /* see §3 — the app owns every gesture */
  -webkit-tap-highlight-color: transparent;
  -webkit-touch-callout: none;           /* no iOS long-press callout over the map/cards */
  overscroll-behavior: none;
}
```

⚠️ **`user-select: none` is deliberately NOT set globally.** The console panel's log output and the
bug-report tab are text the user must be able to select and copy. Scope any `user-select:none` to
drag sources only (§3).

---

## 2. Why Pointer Events save this iteration

Every interaction in the app is `pointerdown`/`pointermove`/`pointerup` (verified: zero
`TouchEvent`, zero `ontouchstart`, zero `mousedown` in `src/`). A finger already produces those
events with `pointerType === 'touch'`. **No handler needs rewriting.** The three things that break
are all environmental, and each has exactly one fix:

| Break | Fix | §|
|---|---|---|
| The browser claims the gesture as a scroll/zoom | `touch-action: none` | 3 |
| A claimed gesture fires `pointercancel`, not `pointerup` | handle `pointercancel` | 4 |
| A multi-finger gesture (pinch/twist) has no mouse equivalent | a gesture recognizer that translates to existing calls | 5 |

---

## 3. `touch-action` discipline (M3)

`touch-action: none` on an element means "this element's gestures belong to the page, not the
browser". Without it, the browser waits ~100–300ms, decides the movement is a scroll, and fires
`pointercancel`.

**The policy, stated once:**

| Selector class | Value | Rationale |
|---|---|---|
| `#app-root` | `none` | The app is a fixed full-screen surface; nothing at the root ever scrolls. |
| The map `<canvas>` (`.map-viewport canvas`) | `none` | Owns pan/pinch/twist. |
| The combat `<canvas>` | `none` | Same. |
| Every drag source | `none` | The eight systems in [`01`](./01-interaction-inventory.md) §3. |
| **Scroll containers** — `.hud-left-rail`, `.hud-bottom-bar` (after M7), `.hud-modal__content`, `.console-*` log/screen views, `.live-retreat__list`, `.combat-pan-rail`, any `overflow:auto` box | `pan-x` / `pan-y` / `auto` as appropriate | Must permit **only axes the element's own `overflow` really scrolls** — see the correction below. |

> ⚠️ **CORRECTION — the negative above was wrong, and is retracted (maintainer ruling, after the
> merged build was tested on a phone).** This section used to state, in bold, that
> `touch-action: none` at the root *"kills scrolling in every descendant unless each scroll
> container re-declares its own"*. It does not. Per CSS Touch Action / Pointer Events,
> *"a direct manipulation interaction for panning is supported if it conforms to the `touch-action`
> property of each element between the hit tested element and **its nearest inclusive ancestor that
> is a scroll container**"* — the intersection **stops at the scroller**, so a real scroll container
> (`overflow: auto`/`scroll`) re-enables its own panning underneath an ancestor's `none`, and a
> descendant of that scroller inherits the re-enabled value. Both engines implement it: Blink
> re-enables the pan bits at any element that scrolls overflow (`style_adjuster.cc`,
> `AdjustTouchActionForElement` — *"Since panning is implemented by the scroller it is re-enabled
> for scrolling elements"*), WebKit resets the used value at any element with scrollable overflow
> (`StyleAdjuster.cpp`, `computeUsedTouchAction`, quoting the same sentence). **Zooming** is the
> behaviour that really does intersect up to the document element — which is what the root
> declaration is genuinely for, since iOS Safari ignores `user-scalable=no`. No scroll container in
> this app was ever broken by the root `none`; the console defect that prompted this re-reading was
> geometry, not `touch-action`.
>
> **The rule that replaces it**, and the one M3's sweep now enforces: a scroll container's
> `touch-action` must permit **only axes its own `overflow` actually scrolls**. Blink re-enables
> panning per axis (*"Only re-enable panning along axes the user can actually scroll"*), so
> `pan-x` on a Y-only scroller intersects to nothing and is genuinely dead — that is the mistake
> that can really ship. Declaring FEWER axes than you scroll (`.hud-left-rail`'s `pan-y` on a box
> whose `overflow-x` computes to `auto`) is deliberate policy and stays correct.
> `src/hud/common/dnd/touchAction.test.ts` asserts the axis agreement for all eighteen containers.

M3's *done when* is still two-sided — drags work **and** every scroll container still scrolls
([`04`](./04-milestones.md) §2, M3) — and that is still worth verifying on a device; only the
stated mechanism was wrong.

The six files that already set `touch-action: none` (`CombatPanRail.css`, `EventCardStaging.css`,
`staging/StagingTile.css`, `BuildOverlay.css`, `SetupStaging.css`, `ResourceModal.css`) are correct
and stay; M3 adds the missing ones. `CombatPanRail.css` sets it on a rail that is itself the
horizontal-pan surface — an intentional exception where the *app* pans, not the browser. Leave it.

Alongside, on drag sources only:

```css
user-select: none;
-webkit-user-select: none;
```

Otherwise iOS starts a text selection under the finger, which cancels the drag.

---

## 4. Pointer capture and `pointercancel` (M2) — the highest-severity item

### 4.1 The failure, concretely

`hud/common/dnd/useDomDrag.ts` today:

```ts
const onUp = (ev: PointerEvent) => {
  window.removeEventListener('pointermove', onMove)
  window.removeEventListener('pointerup', onUp)
  …
}
window.addEventListener('pointermove', onMove)
window.addEventListener('pointerup', onUp)
```

If the browser cancels the gesture, `pointerup` **never fires**. The listeners stay. `dragging`
stays `true`. The floating token stays under a finger that is no longer there. On the map
(`useDragToken`), `uiStore.drag` stays set, which additionally makes `usePanZoom` bail on every
subsequent press — **the map stops responding to touch entirely, until reload.**

Seven of the eight drag systems have this shape. `CombatPanRail.tsx` is the exception and is the
correct template.

### 4.2 The fix — one shared helper

New: **`src/hud/common/dnd/pointerSession.ts`** — pure, no React, no store reads, unit-testable
against a fake target.

```ts
export interface PointerSessionHandlers {
  onMove: (e: PointerEvent) => void
  /** Committing release. */
  onUp: (e: PointerEvent) => void
  /** Aborting release — browser cancel, interruption, lost capture. MUST leave no state behind. */
  onCancel: (e: PointerEvent) => void
}

/** Captures `pointerId` on `target`, binds move/up/cancel/lostpointercapture, and returns a
 *  disposer that is idempotent and safe to call from any of them. */
export function beginPointerSession(
  target: Element,
  pointerId: number,
  handlers: PointerSessionHandlers,
): () => void
```

Bound events: `pointermove`, `pointerup`, `pointercancel`, `lostpointercapture`. The last two both
route to `onCancel`. Capture is via `target.setPointerCapture(pointerId)` inside a `try` —
capture failure is non-fatal and falls back to `window` listeners, since capture can legitimately
fail (e.g. the element unmounts in the same tick).

**With capture, listeners bind to the captured element, not `window`** — which is what makes
`pointercancel` delivery reliable and stops a gesture being stolen by a scrollable ancestor on iOS.

### 4.3 What `onCancel` must do, per system

`onCancel` is **not** `onUp` with a null target. It must abort, not commit:

| System | `onCancel` |
|---|---|
| `useDragToken` | `uiStore.setDrag(null)`, `setHighlightId(null)`, clear `groundRef`. **No** `onDrop`, **no** `reportUnitDropMiss` toast, **no** `handleUnitEntityClick`. A cancel is not a miss and must not toast. |
| `useDomDrag` | `setDragging(false)`, `setActive(null)`. **Do not call `onDrop(null)`** — a `null` drop is a *miss*, which some callers treat as "return the worker to the pool". |
| `BuildDragContext` / `placementDrag` | clear `placementStore.drag`, restore panel opacity, leave the staged piece where it was. |
| `SetupStaging` / `EventCardStaging` | clear the local drag; submit nothing. |
| `CombatDragContext` | already correct — see `CombatDragContext.test.tsx`'s "removes all three listeners on pointercancel, without a ground/candidate query". **Use it as the reference.** |
| `usePanZoom` | clear `grab.current`; the camera keeps wherever it got to (a cancelled pan is not undone — that would be a jump). |

**The distinction between cancel and miss is the load-bearing correctness claim of M2**, and it is
the one a careless implementation collapses. Pinned per system in [`05`](./05-testing.md) §3.3.

### 4.4 Scope note

M2 changes **only** listener bookkeeping. No drop resolution, no hit test, no submit path, no store
shape. Every pre-existing test for these systems must pass unmodified — this repo's own
proof-of-faithful-extraction idiom (cf. iteration 11's M6a). That is M2's acceptance criterion.

---

## 5. Touch spellings of desktop-only gestures (M4, M5)

### 5.1 The map gesture layer (M4)

**Maintainer ruling:** *"Map zoom should work by pinching."* Confirmed as the zoom spelling — the
table below was already the plan, and this settles it as decided rather than proposed.

New: **`src/scene/controls/useTouchGestures.ts`** + a pure recognizer
**`src/scene/lib/pinch.ts`** (pure math, unit-tested with no DOM — same discipline as
`scene/lib/orbit.ts`, which this deliberately mirrors).

Recognizer state, from tracked active touch pointers on the canvas:

| Fingers | Gesture | Translates to |
|---|---|---|
| 1 | drag | the **existing** `GroundPlane` pan path — unchanged, not reimplemented |
| 2 | change in distance between them | `ctrl.zoomAt(midX, midY, syntheticDeltaY)` — the **same** call `wheel` makes |
| 2 | change in angle between them | `ctrl.rotateBy(azimuthDelta(dxEquivalent, ROTATE_DRAG_SENSITIVITY))` — the **same** call right-drag makes |
| 2 | double-tap (both under `CLICK_TRAVEL_THRESHOLD_PX`, within `DOUBLE_RIGHT_CLICK_MS`) | `ctrl.resetView()` — the **same** call double-right-click makes |

**Nothing new reaches the camera controller.** `cameraController.ts` is not modified; its
fixed-angle contract (tilt and dolly are not user-controlled) is preserved exactly.

`pinch.ts` exports pure functions over two points — `pinchScale(prev, next)`,
`pinchAngleDelta(prev, next)`, `pinchCentroid(pts)` — plus the mapping
`pinchScaleToWheelDelta(scale)` that converts a multiplicative scale into the additive `deltaY`
`zoomAt` expects, so that a pinch and a wheel notch of the same magnitude produce the same zoom.
That mapping is the piece most likely to be wrong and the reason it is extracted and pinned.

**Interaction with §1.1's `user-scalable=no`:** on iOS, additionally suppress the non-standard
`gesturestart`/`gesturechange`/`gestureend` events on the canvas element (`preventDefault`), since
Safari fires them for two-finger gestures independently of Pointer Events and will page-zoom on top
of the map zoom.

**Hard constraints on M4, both testable:**

1. A second finger landing while `uiStore.drag` or `placementStore.drag` is set must be **ignored** —
   no camera gesture starts during a token drag. This preserves today's precedence contract
   ([`01`](./01-interaction-inventory.md) §2).
2. Mouse behaviour is untouched. The wheel listener, the right-drag listener and the contextmenu
   suppression all stay exactly as they are. M4 **adds** a path; it replaces none.

**Rejected alternatives**, recorded so they are not re-proposed:

- *`OrbitControls` from drei.* It would replace the whole hand-built controller, whose fixed-angle
  contract and pan-bounds clamping are load-bearing. Rejected.
- *A one-finger-drag-to-rotate mode toggle.* A mode with no desktop equivalent. Rejected under the
  one rule.
- *On-screen zoom buttons.* Explicitly listed as a non-goal in the [README](./README.md).

### 5.2 Long-press as hover (M5)

New: **`src/hud/common/useLongPressHover.ts`** — a hook returning pointer handlers that, for
`pointerType !== 'mouse'` only, emit the component's **existing** hover callbacks after
`LONG_PRESS_MS` (default 400ms, matching `DOUBLE_RIGHT_CLICK_MS`'s existing precedent for a
human-timing constant), and retract them on `pointerup`/`pointercancel`/`pointerleave`.

Applied at five call sites, each passing the handlers it already has — **no component's hover logic
is rewritten**:

| Call site | Existing callback re-used |
|---|---|
| `hud/common/Card.tsx` | `handlePointerEnter` / `handlePointerLeave` |
| `hud/bottom/CardHand.tsx` | the fan's hover state |
| `scene/map/tokens/UnitModel.tsx` | the name-tooltip `onPointerOver`/`onPointerOut` |
| `hud/build/StagingModal.tsx` | `onHoverItem` |
| `hud/combat/CombatCardSlots.tsx` | `combatCardPreviewStore` hover setter |

Plus one global stylesheet guard so CSS `:hover` states do not stick after a tap — in
`src/index.css`, and **not** by editing the 20 stylesheets that use `:hover`:

```css
@media (hover: none) {
  /* Touch: a tap must not leave a hover state painted. */
  *:hover { /* nothing — the guard is that authored :hover rules are wrapped, see below */ }
}
```

The mechanically safe form, which is what to actually build: wrap the *authored* rules. Since 20
files is a large mechanical edit, M5 does it with one added rule per file inside
`@media (hover: hover)`, and the sweep is grep-verifiable
([`05`](./05-testing.md) §3.4). No visual change on desktop, by construction.

⚠️ **Long-press must not compete with drag.** Every one of the five call sites above is either a
drag source or sits on one. The hook therefore **cancels its own timer on the first `pointermove`
beyond `CLICK_TRAVEL_THRESHOLD_PX`** — reusing the existing threshold constant rather than inventing
a second one. A press that becomes a drag never fires a hover.

### 5.3 Setup planet rotation — two buttons, bottom left (M14)

**Maintainer ruling, and it closes Q2:**

> *"For the rotation of planets, add 2 small left right rotate buttons at the bottom left during
> setup (one finger drags, one finger presses rotation button)."*

This resolves the one gesture the plan had no answer for. It is **not** a mobile-only affordance —
the buttons render on desktop too, beside the wheel, which is what keeps it inside the one rule (a
control that exists on both is a feature, not a mobile branch). The wheel is not removed.

#### What "rotate" actually is

`setupPlacementCycle.ts`'s own header is emphatic, and the buttons must inherit the same discipline:

> *"'Rotate the planet' does not mean computing a new angle — it means walking to the NEXT candidate
> that shares the hovered ghost's cell."*

The server enumerates one `PlacePlanet` command per printed side the tile could present at an
attachment; cycling **selects** among them. Nothing client-side ever computes a rotation. The
buttons are a second caller of the existing walk, not a second implementation of it.

#### The shared function

`handleSetupPlacementWheel(deltaY)` currently inlines the step:

```ts
const next = cycleCandidateIndex(store.candidates, store.hoveredIndex, deltaY > 0 ? 1 : -1)
```

Extract **`cycleSetupPlacement(direction: -1 | 1): boolean`** in `live/liveGestures.ts`; the wheel
handler and both buttons call it. One walk, three callers, which is the hookup guide §5.2 discipline
("one function, so the two can never disagree") applied to an input, not a hit test.

⚠️ **Do not fold the return values together.** `handleSetupPlacementWheel` returns `true` for the
*entire duration* of a `'setupPlanet'` drag — deliberately, so `usePanZoom` suppresses map zoom even
when nothing was cycled. `cycleSetupPlacement` returns whether a cycle actually happened. Collapsing
the two would silently re-enable zoom mid-drag, which is a regression of a shipped fix.

#### The half that is already built

The hard part of this feature exists. `trackSetupPlacementPointer` already refuses to overwrite
`hoveredIndex` when the nearest-target search lands in the **same grid cell** as the current
selection — written for wheel jitter, and it covers the button case identically. Without it, the
still-held drag finger's next `pointermove` would wipe the button's selection one frame later. Read
that function's comment before building M14; it is why this milestone is small.

#### Placement and gating

| | |
|---|---|
| **Files** | `src/hud/setup/SetupRotateButtons.tsx` + `.css` *(new)*, mounted in `HudOverlay.tsx` beside `<SetupStaging/>` |
| **Geometry** | `position: fixed; left: calc(var(--rail-w) + var(--space-2)); bottom: var(--hud-safe-bottom)` — bottom-left, clear of the LeftRail and the BottomBar, both of which are mounted during Setup. `z-index: var(--z-hud-pop)`. |
| **Mounted** | for the whole planet-placement Setup step (live mode only — same `liveModeActive()` gate as every other Setup gesture; mock mode mounts nothing) |
| **Enabled** | only while a `'setupPlanet'` drag is in flight. Otherwise rendered `disabled` + `aria-disabled`, **not** unmounted. |
| **Direction** | left = `-1`, right = `+1`. `+1` must match the wheel's `deltaY > 0` step, so the two agree. |

**Why disabled rather than unmounted:** a control that materialises under a finger *mid-gesture* is
the same family of defect this repo has already shipped twice (a faded-but-still-hit-tested panel
swallowing a release, `13-build-modal.md` §13.8.2 and the iteration-5 integration fix). Rendering
them for the step also makes the affordance discoverable before the player picks a tile up.

#### The multi-touch requirement — this is what makes or breaks it

"One finger drags, one finger presses" means two live pointers with different `pointerId`s. Today
that does not work, and the reason is one line:

```ts
// src/hud/setup/SetupStaging.tsx — the planet drag
window.addEventListener('pointermove', onMove)
window.addEventListener('pointerup', onUp)      // ← no pointerId filter
```

**A second finger's `pointerup` — anywhere, including on a rotate button — ends the planet drag.**

So M14 has a hard dependency on M2, and **M2 gains a requirement it did not have**:
`pointerSession.ts` must filter every event by the session's own `pointerId` and ignore the rest.
That requirement now serves two purposes (multi-touch correctness and stray-pointer robustness) and
is listed in M2's *done when*. `setPointerCapture` gives the same separation as a side effect, but
the explicit filter is the guarantee — capture can legitimately fail.

Four more constraints, each small and each capable of breaking the feature on its own:

1. The buttons act on **`onPointerDown`**, not `onClick`. A multi-touch sequence may never synthesize
   a click, and the player expects the step on press.
2. `e.stopPropagation()` + `e.preventDefault()`, and `touch-action: none` on each button — the press
   must not reach the canvas beneath or become a scroll.
3. The buttons must **not** live inside any container that fades or sets `pointer-events: none`
   during a drag. `SetupStaging.css` does not do this today (verified — only its mini-`<Canvas>` box
   is `pointer-events: none`), and M14 must not introduce it.
4. They must not capture the drag's pointer. A button captures its own `pointerId` or none.

#### One consequence worth stating

Once M4 lands, the wheel-suppression path is effectively desktop-only: M4's precedence rule already
forbids a camera gesture (pinch included) from starting while a drag is active, so a pinch during a
planet drag is ignored without `handleSetupPlacementWheel` being involved at all. Both suppressions
stay; they simply cover different input devices.

---

## 6. iOS vs Android — the differences that actually bite

| | iOS Safari / WKWebView | Android Chrome |
|---|---|---|
| `user-scalable=no` | **Ignored** since iOS 10 | Honoured |
| Page pinch-zoom | Blocked only by `touch-action` + `gesturestart` suppression | Blocked by `touch-action` / viewport meta |
| Pull-to-refresh | n/a | Blocked by `overscroll-behavior: none` |
| Rubber-band overscroll | Real; blocked by `overscroll-behavior: none` on `html`/`body` | Milder |
| `100vh` | Notoriously wrong with the address bar → `dvh` | Also wrong → `dvh` |
| Safe-area insets | Notch + home indicator, **including a side inset in landscape** | Rare (gesture bar only) |
| WebGL contexts | Low limit; oldest are purged, canvases go blank | Higher, but not unlimited |
| Long-press | Fires the selection callout unless `-webkit-touch-callout: none` | Fires the context menu unless `contextmenu` is prevented |
| Double-tap-to-zoom | Suppressed by `touch-action: none` | Same |
| `pointercancel` frequency | **High** — Safari cancels aggressively | Lower |

The last row is why §4 is ranked as the highest-severity item: the defect it fixes is roughly a
"sometimes" bug on Android and a "reliably" bug on iOS.

---

## 7. What this document explicitly does not do

- It does not add a device-type or platform branch to any component. There is no `isMobile` flag
  anywhere in this plan; every mechanism above is capability-gated (`pointerType`,
  `@media (hover: …)`, `env()`, a finger count) and therefore correct on a hybrid touchscreen laptop
  too.
- It does not change any drop resolution, hit test, submit path, projection, or command.
- It does not move, resize, or restyle a single element. That is [`03`](./03-scaling-and-fit.md).

---

[← 01 · Interaction inventory](./01-interaction-inventory.md) · [Overview](./README.md) · [03 · Scaling and fit →](./03-scaling-and-fit.md)
