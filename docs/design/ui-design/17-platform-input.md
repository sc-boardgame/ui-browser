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

What none of them can show is a browser. jsdom has no gesture recognition, no `touch-action`, no
compatibility-event synthesis and no Blink, so the component test reproduces the *input* Blink would
produce and asserts the app's answer to it — not that Blink produces it. The per-engine claims in
§17.1 and §17.3 are statements about the engines, sourced from their behaviour, and they belong in
the same unverified column as the rest of §10's touch table until M12 runs on real hardware.

---

[← 16 · Event cards on the board](./16-event-cards.md) · [Overview](../ui-design.md) · [18 · The GPU budget →](./18-gpu-budget.md)
