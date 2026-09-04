*Part of [UI Design — As-Built](../ui-design.md).*


## 17. Platform input: which browser built-ins the app turns off, and how a tap becomes an action

The app owns every gesture. Pan, pinch, twist, drag, tap and long press are all implemented in
`src/scene/controls/` and `src/hud/common/dnd/`, on top of Pointer Events — which means every
*browser* behaviour bound to the same physical gesture is a competitor, not a bonus. A finger drag
that the browser decides is a page scroll never reaches the drag system; a long press that the
browser decides is a text selection puts a blue marking field over a card; a tap whose synthesised
click the browser aims at a freshly-rendered popover picks an entry the player never chose.

This section is the inventory of those built-ins and of exactly what turns each one off. It is
organised by the thing that actually matters when reading it: **the two engines expose different
switches for the same behaviour**, so a rule that reads as complete is routinely complete on one of
them only.

### 17.1 The suppression table

Every row is app-wide unless noted. "Switch" is the mechanism that does the work — where the two
engines need different ones, both are listed and both are required.

| Browser built-in | WebKit / iOS | Blink / Android | Where |
|---|---|---|---|
| **Page scroll / rubber-band / pull-to-refresh** | `overscroll-behavior: none` | same | `index.css`, on `html, body` |
| **Pinch-zoom and double-tap-zoom of the page** | `touch-action: none` (iOS Safari ignores the viewport meta's `user-scalable=no`) | `touch-action: none` + `user-scalable=no` | `index.css` on `#app-root`; `index.html`'s viewport meta |
| **Trackpad/two-finger page zoom over the canvas** | `gesturestart`/`gesturechange`/`gestureend` cancelled — WebKit-only events, fired for macOS trackpads as well as touch | *(no such events)* | `scene/controls/useTouchGestures.ts` |
| **Tap highlight flash** | `-webkit-tap-highlight-color: transparent` | same | `index.css` on `#app-root` |
| **Text auto-inflation on rotate** | `-webkit-text-size-adjust: 100%` | same | `index.css` on `html, body` |
| **Long-press text selection** (the blue "marking" field) | `user-select: none` | same | `index.css` on `#app-root` |
| **Long-press callout / context menu** | `-webkit-touch-callout: none` | **the property does not exist** — Blink never implemented it and drops the declaration; the menu is the `contextmenu` EVENT and must be cancelled in JS | `index.css` (iOS) + `hud/ContextMenuSuppressor.tsx` (both) |
| **Long-press image drag / native HTML5 image drag** | `-webkit-user-drag: none` | same | `index.css` on `#app-root img` |
| **Right-click menu over the map** | `contextmenu` cancelled on the canvas, so a right-drag rotate never pops a menu mid-gesture | same | `scene/controls/usePanZoom.ts` |
| **The tap's compatibility `click`, aimed at a popover the same tap opened** | *(not reachable — WebKit derives the click from the touch's ORIGINAL target)* | activation is gated on the element's own `pointerdown` | `live/hud/tapActivation.ts` |

Two rows in that table are the ones a reader should carry away, because they are the two places
where "iOS is quiet" was never evidence about Android:

- **`-webkit-touch-callout` is a WebKit property.** Setting it is not a cross-engine way to disable
  the long-press menu; on Blink it is an unknown declaration and is discarded. Android's menu comes
  from the `contextmenu` event, and no stylesheet can reach an event.
- **The long-press *menu* and the long-press *selection* are different built-ins with different
  switches**, and suppressing one says nothing about the other. `user-select` governs the selection
  on both engines; the menu needs the callout property (iOS) *and* the event handler (Android).

### 17.2 The context-menu policy

`src/platform/contextMenuPolicy.ts` is a pure predicate — target in, boolean out — and
`src/hud/ContextMenuSuppressor.tsx` is a render-nothing component mounted in `App.tsx` that
installs one `contextmenu` listener on `document` and cancels the event whenever the predicate says
so. Splitting it that way is what makes the policy testable without dispatching anything.

The policy is scoped, not blanket, and both exceptions are asserted positively in
`platform/contextMenuPolicy.test.ts` rather than inferred from nothing being set:

1. **Outside `#app-root`, the app does not interfere.** Anything mounted beside the app — the
   `/join` failure page (`main.tsx` renders it *instead of* `<App/>`), a future error boundary, a
   dev overlay — is an ordinary web page. This is the same scoping decision `index.css` already
   makes for `user-select`, where `html`/`body` deliberately carry no rule.
2. **The console panel and every editable field keep their menu.** `.console-panel` is this app's
   one copy/paste workflow (the log and the bug-report box) and is already the single carve-out in
   the `user-select` rule; taking its right-click *Copy* away would delete the other half of the
   same workflow. `input`, `textarea`, `select` and `[contenteditable]` are carved out **by
   element, not by location**, so a future text field mounted on the board keeps its *Paste* menu
   without anyone having to know this module exists. A checkbox is carved out too — it is an
   `input` — which is a harmless consequence of the simpler rule rather than a second decision.

**Desktop sees this too, by design.** `contextmenu` is not a touch event, so right-click over the
HUD no longer opens the browser menu. That is consistent with the map, which has cancelled its own
`contextmenu` since right-drag-rotate landed, and with the `user-select` block that already applies
to desktop. The canvas-scoped listener in `usePanZoom.ts` is kept as belt and braces: it runs
first, and it keeps the rotate gesture correct on its own terms if the app-wide policy is ever
scoped down.

### 17.3 Pointer → click: how a tap becomes an action

A tap does not end at `pointerup`. Every engine follows it with **compatibility mouse events** —
`mousedown`, `mouseup`, `click` — so that pages written for a mouse work under a finger. Those
events are synthesised *after* the pointer events have been delivered, and the two engines choose
their target differently:

| | Target of the tap's `click` |
|---|---|
| **WebKit / iOS** | derived from the element the touch STARTED on |
| **Blink / Android** | a fresh hit test at the tap point, run when the tap gesture is recognised — i.e. after `pointerup` handlers have already mutated the DOM |

Compatibility mouse events never generate pointer events in return (the Pointer Events mapping is
one-directional, or it would be circular), which is the structural fact the app relies on.

**Why this app is exposed at all.** `scene/map/Planet.tsx` cannot decide "tap" versus "pan" until
the finger lifts, so a planet's chooser opens from `pointerup`; `chooserStore` then anchors
`CommandChooser` at the release coordinates, putting its first row directly under the finger. On
Blink the fresh hit test finds that row. One tap on a planet therefore opened the order menu and
picked its first entry — and only on Android.

**The rule.** `src/live/hud/tapActivation.ts` gates activation on the element having seen **its
own** `pointerdown`:

```
activate  ⇔  this engine has no Pointer Events at all
          ∨  detail === 0                       (keyboard / programmatic — no pointer involved)
          ∨  this element saw its own pointerdown
```

Arming is per element and is spent on use, so a rejected click leaves nothing behind for a second
synthesised click to ride on. Two clauses are load-bearing rather than decorative: `detail === 0`
keeps Enter/Space activation of a `<button>` working (without it the fix would trade a touch defect
for an accessibility regression), and the capability probe makes the guard *inert* — never
inverted — in an engine that dispatches only mouse events, since there arming could never happen
and every click would be rejected.

**Why not a timer.** The usual answer to this class of defect is a "ghost click" window (ignore
clicks for ~300–500 ms after the gesture). It is rejected here because it is a guess about human
speed: it swallows a deliberate fast second tap, and goes wrong the other way on a slow frame. The
structural difference needs no clock and cannot be raced.

**The contract this creates.** *Any surface this app opens under the pointer, from a pointerup,
must activate through this guard.* Today that is `CommandChooser` — every row of it, including the
extra rows and "open in console ▸", which is why the rows go through a `<ChooserRow>` component
rather than a bare `<button onClick>`. The `RetreatPicker`, the modals and the fixed HUD bars are
not exposed: they are not positioned at the gesture's coordinates, so the tap's click cannot land
on them.

### 17.4 What the tests prove, and what they cannot

Consistent with §10's standing caveat on mobile: none of this is device-verified.

| Instrument | What it pins |
|---|---|
| `platform/contextMenuPolicy.test.ts` | The full carve-out table against a real jsdom tree — inside/outside `#app-root`, the console panel, each editable element kind, and a non-element target |
| `hud/ContextMenuSuppressor.test.tsx` | That a dispatched `contextmenu` is really cancelled, that the carve-outs survive a real dispatch, and that exactly one listener is installed and removed |
| `live/hud/tapActivation.test.ts` | The activation rule's complete eight-row truth table |
| `live/hud/CommandChooser.tapActivation.test.tsx` | The Android sequence (`pointerdown`/`pointerup` elsewhere → popover opens → `mousedown`/`mouseup`/`click`, detail 1, no pointerdown) replayed against the real component; 7 of its 10 rows fail if the guard is removed |
| `hud/common/dnd/touchAction.test.ts` | The CSS-text half: the `#app-root` declarations, `#app-root img`'s drag ban, and a sweep forbidding a `-webkit-touch-callout: none` anywhere it would read as "Android is handled here" |
| `hud/common/dnd/touchAction.test.ts` (exception block) | §17.5's pairing invariant: which tile modifiers relax `touch-action`, that the base class still resolves `none`, and which components call the hook |
| `hud/common/dnd/useHoldToDragPress.test.tsx` | §17.5's three-phase decision table in full, plus that the hold and `LONG_PRESS_MS` are never equal |
| `hud/build/ImageTile.holdToDrag.test.tsx` | That the gate reaches the three purchase kinds and not the two Units-page kinds, through the real React pointer plumbing |

What none of them can show is a browser. jsdom has no gesture recognition, no `touch-action`, no
compatibility-event synthesis and no Blink, so the component test reproduces the *input* Blink would
produce and asserts the app's answer to it — not that Blink produces it. The per-engine claims in
§17.1 and §17.3 are statements about the engines, sourced from their behaviour, and they belong in
the same unverified column as the rest of §10's touch table until M12 runs on real hardware.

### 17.5 The Inventory's drag-versus-scroll rule

The Inventory panel (`.build-modal__page-scroll`, `touch-action: pan-x pan-y`) is a scroll container
full of drag sources. Under a finger those two are the same gesture, so every tile in it resolves the
conflict one of two ways, and **which way is a property of the tile, declared in two places that must
agree**.

| Page | Tile component | `touch-action` | A finger that presses and moves |
|---|---|---|---|
| Units | `ModelTile`, and `ImageTile` for `'worker'`/`'transport'` | `none` (`.build-model-tile`) | drags, from the moment of contact |
| Buildings / Modules / Base | `ImageTile` for `'building'`/`'module'`/`'base'` | `auto` (`.build-model-tile--purchase`) | scrolls the panel — unless it held first |
| Technology | `TechnologyTile` | `auto` (`.build-model-tile--card`) | scrolls the panel — unless it held first |

**Positional arbitration (row 1).** `touch-action: none` forbids the browser to pan from anywhere on
the tile, and the tile starts its drag out of `onPointerDown`. The decision is then made by *which
pixel the finger lands on*: the tile box drags, everything around it — the `<inPlay>/<total>` line
above it, the cost line below it, the section headings, the dividers, the empty grid tracks beside a
short section — scrolls. Nothing distinguishes the two until the finger has already moved.

**Gestural arbitration (rows 2 and 3).** The tile lets the browser pan again, and gets its drag back
from `hud/common/dnd/useHoldToDragPress` instead: a `'touch'`/`'pen'` press runs
*holding → armed → dragging*, and only the last of those starts anything.

| what the finger does | phase | outcome |
|---|---|---|
| moves past `HOLD_TRAVEL_PX` (10px) before the hold | holding | abandoned — the browser scrolls, as it was allowed to |
| `pointercancel` (the browser has claimed it) | either | abandoned — it already *is* a scroll |
| lifts before the hold elapses | holding | abandoned — a tap is not a drag |
| rests for `HOLD_TO_DRAG_MS` (300ms) | → armed | nothing visible; a non-passive `touchmove` suppressor is installed |
| lifts while armed, never having moved | armed | abandoned — it was only a press |
| moves past `HOLD_TRAVEL_PX` while armed | → dragging | `startDrag` fires, at the finger |

Arming and beginning are separate events because `<Card>`'s prominent preview is a hold too
(`LONG_PRESS_MS`, 400ms): *hold and keep still* is the preview, *hold and then move* is the drag. The
two timers must never be equal — timers of the same duration started in the same event race — but
their order is free, because arming paints nothing and cancels nothing. The drag arms first, which
is why a quick hold-then-move opens no preview at all rather than opening one and destroying it on
the next frame. The scroll suppressor is installed at ARM time and not at begin time: the very
movement that starts the drag would otherwise be the browser's to claim.

**A mouse never takes any of this.** `useHoldToDragPress` passes every pointer that is not
`'touch'`/`'pen'` straight through to the same synchronous `startDrag` call the untouched tiles make,
and `touch-action` does not apply to a mouse at all. Every desktop drag in the Inventory is identical
on all three pages.

**The pairing invariant.** A tile's hook and its `touch-action` are only ever correct together —
the hook alone leaves a tile the browser is still forbidden to scroll from, and the relaxed
`touch-action` alone deletes the drag. `hud/common/dnd/touchAction.test.ts`'s exception block pins
all of it: which modifiers relax the property, that the base `.build-model-tile` still resolves
`none`, and which components call the hook. Changing a tile's row in the table above means changing
both halves in the same commit.

### 17.6 Touch targets

The app's chrome is sized in flat px for a mouse and scaled by `--ui-scale` for the viewport; neither
of those is a statement about a fingertip. Where a control is small enough that the difference
matters, it is widened on **`@media (pointer: coarse)`** — the capability, never a viewport
breakpoint, for the same reason `useHoldToDragPress` gates on `pointerType`: a touchscreen laptop and
a large phone both get the right answer, and a mouse at any window size keeps the compact chrome.

**The console panel's `×`** is the one that has needed it. On a phone the panel goes full-bleed
(`ConsolePanel.css`'s own media query), so its header's close button lands in the viewport's top-right
corner, and at its mouse size — 18px, deliberately tuned down when the header was found to be too
tall — that is ~4.6mm: roughly a fifth of the area of the 44px minimum every platform guideline
names, in the corner a thumb reaches worst, inside the top band where iOS Safari's own auto-hidden
chrome takes the first tap for itself. It failed intermittently, which is how it was reported.

Under a coarse pointer the painted box is 32px and an `::after` widens the hit area to 44px. The
expansion is **horizontal only**, and that is a constraint rather than a preference: there are 2px
above the button before the viewport edge, and `ConnectBar`'s own Connect button sits directly below
it, so a vertical expansion would start swallowing a control instead of empty chrome. Sideways there
is nothing but header. `consolePanelHeaderChrome.test.ts` pins both halves — the touch sizes, and
that nothing outside the coarse block resizes the button, so the desktop header keeps the height it
was tuned to.

It is worth stating what this was *not*, since the report guessed otherwise and the guess was
reasonable: not an overlay. Measured at 852×393 with the panel open, `elementFromPoint` returns the
button across its whole box and nothing else across any of it; the top-bar menu button is hidden
outright while the panel is open (see `--menu-reserve-w` in `index.css`, pinned by
`hud/common/menuCornerReserve.test.ts`), and both toast layers are `pointer-events: none`.

---

[← 16 · Event cards on the board](./16-event-cards.md) · [Overview](../ui-design.md) · [18 · The GPU budget →](./18-gpu-budget.md)
