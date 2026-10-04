# Adding a new UI element and hooking it to real gameplay

A practical, file-path-grounded guide for a developer (or agent) adding a **new** map/HUD element
to `ui-browser` and taking it all the way from a mock-fixture sketch to a real command against the
live server. It follows the lifecycle every shipped element has gone through: **render it against
mock data → feed it live projected data → make it act through the shared session → respect the
import boundaries**. Read [`design/summarization.md`](./design/summarization.md) first for the
overall repo map; this guide goes one level deeper on the specific mechanics of hookup.

**Depth references** (each has more detail than this guide repeats):

- [`design/ui-design/12-live-map.md`](./design/ui-design/12-live-map.md) — the as-built live map:
  projection layer, session unification, the gesture→command bridge, the confirm handoff, tests.
- [`design/ui-design/11-console-panel.md`](./design/ui-design/11-console-panel.md) — the console
  panel (`src/console/`): the `sc-console/core` seam, `GameSession`, `DoMenu`/`ConfirmSend`/editors.
- [`design/summarization.md`](./design/summarization.md) — the fast-start folder map, frozen
  contracts, and conventions.
- [`agents/tasks/hookup1-plan/hookup1-phase3/`](./agents/tasks/hookup1-plan/hookup1-phase3/README.md)
  — the phase-3 plan (five docs) this guide's conventions were extracted from; read a specific doc
  when you need the *why*, not just the *what*.

---

## The lifecycle at a glance

```
1. Render it (mock-first)  →  2. Feed it live data  →  3. Make it act  →  4. Respect the boundaries
   scene/ or hud/, fixtures     src/live/projection/     src/live/commandBridge.ts   importBoundary.test.ts
```

Build every new element in that order. Steps 1 and 2 can ship independently (a display-only element
that renders real data is a complete, useful increment); step 3 only makes sense once step 2 exists.

---

## 1. Render it (mock-first)

### 1.1 Where it lives: scene vs. hud

| If the element... | It goes in | Because |
|---|---|---|
| Is part of the 3D board (a token, a marker, an area highlight) | `src/scene/**`, inside the one `<Canvas>` (`src/scene/MapViewport.tsx`) | It needs world coordinates, R3F meshes, camera-relative math |
| Is DOM chrome around the board (a panel, a strip, a modal, a card) | `src/hud/**`, inside `<HudOverlay>` (`src/hud/HudOverlay.tsx`) | It's plain HTML/CSS, portal/z-index based |

`HudOverlay`'s outer container is `pointer-events: none` (`.hud-overlay` in `src/index.css`) so empty
space click/drag-throughs to the Canvas underneath. Every interactive HUD panel re-enables
`pointer-events: auto` on **itself**, not the container — copy the pattern from an existing sibling
(`TopBar.tsx`'s phase-strip box, `LeftRail.tsx`'s toggle) rather than inventing a new one.

### 1.2 The frozen contracts — read before writing a line

These shapes are the seam between "the server" (real or mock) and everything you render. Changing
one is a big deal — see `docs/design/summarization.md`'s "frozen contracts" section for the full
current shape; the essentials:

- **`src/engine/types.ts`** — the hand-authored `PlayerView`/`Catalog` shape. Everything on screen
  reads from here (via `gameStore`), never from a fixture or the wire view directly.
- **`src/state/gameStore.ts`** — the server-owned snapshot. Read via narrow selectors
  (`useGameStore(s => s.players)`), never destructure the whole store. `seed(view, catalog)` is
  called exactly once per client swap by `EngineProvider` — don't call it from your new component.
- **`src/state/uiStore.ts`** — client-local interaction state (focus, hover, drag, the
  `dropTargets` registry). Continuous per-frame values (drag position, camera damping) belong in
  refs or the imperative `CameraController`, **never** in this store — see §1.7.
- **`src/state/palette.ts`** — the only place a player/race color is decided
  (`playerColor(colorIndex)`, `raceColor(race)`).
- **`src/scene/constants.ts`** (frozen — world scale, `DIRECTION_AXIS`, `gridToWorld`, camera
  numbers) vs. **`src/scene/sceneConstants.ts`** (scene-implementation-only numbers — pan/zoom feel,
  token sizes). New scene-local numbers go in the latter, never as an inline magic number.

If your element needs a genuinely new field on `PlayerView`/`Catalog`, that's a bigger change than
this guide covers by itself — check whether the projection can compute it instead (§2.4) before
touching the frozen contract, and if you do touch it, extend the mock fixtures (below) and the
projection (§2) together so mock and live stay in lock-step.

### 1.3 Extending the mock fixtures

`src/engine/fixtures/{playerView.ts,catalog.ts}` are the hand-authored mock data every new element
should render against **first**, before any live wiring exists. Keep `directions` ↔ `connections`
consistent (`fixtures.test.ts` checks this) and reuse the id conventions other fixtures already use
(see the id-format table in [`12-live-map.md`](./design/ui-design/12-live-map.md) §12.2.3 — the live
projection emits the same prefixes, so a fixture id that doesn't collide with them is one less thing
to reconcile later).

### 1.4 Asset policy: only-permitted-assets + `[PLACEHOLDER]`

Real art is limited to an explicit, hand-maintained allowlist copied by `scripts/prep-assets.mjs`
(combat cards, the card back, planet marker textures, `World*.obj` models, event-card files, z-axis
marker texture, resource-card art + headers, hero/faction logos, the worker-pool strip). Before
adding a new visual:

1. Check whether it's already in the allowlist (`prep-assets.mjs`'s header comment lists every
   category, and `docs/design/ui-design/07-design-tokens.md` has the full table).
2. If it needs a new real asset, add it to `prep-assets.mjs`'s copy list (hand-maintained on
   purpose, not derived — "so it's obvious what ships") and re-run `npm run prep-assets`.
3. If no real asset exists yet, render a `[PLACEHOLDER]` (CSS/geometry/text) exactly like
   `SlotBox`/`IconStub`/`hud/common/cardFace.ts`'s `CardPlaceholderFace` do — mark it
   `[PLACEHOLDER]` in a comment so a later pass can find it. **Never guess an asset path and render
   a possibly-broken `<img>`** — this is the same discipline that gave `Card.tsx` its placeholder
   card face (§2.4 below) instead of a wrong image.

### 1.5 Reuse the `<Card>` model — don't build a second one

Any card-shaped surface (hand, event cards in play, discard, a future new spot) reuses
`src/hud/common/Card.tsx` (`<Card id width />`) — the one component owning preview, hover/focus
enlarge, on-demand image loading, and the placeholder-face fallback (§2.4). Do not build a second
preview/enlarge/load path. If your element needs the enlarge behavior driven externally (like
`CardHand`'s click-to-select) rather than hover, use the existing `forceEnlarged` prop rather than
forking the component.

### 1.6 Modal / pop layer

A detail view over the board reuses `src/hud/common/Modal.tsx` (generic, feature-free — pass
`placement` to reposition) portaling into the shared pop-layer node from `PopLayerProvider`
(`src/hud/common/PopLayer.tsx`). Don't build a bespoke overlay unless you have a specific reason not
to use `Modal` — and if you do (the console panel, the live chooser popover both diverge
deliberately), document *why* in the component's header comment, the way `ConsolePanel.tsx` and
`src/live/hud/CommandChooser.tsx` do.

**A `Modal` consumer that must be openable from `live/**`** (which may not import `hud/**` at all,
§4.1) can't just call a `hud/**` component directly. `src/hud/common/ConfirmModal.tsx` (Iteration 6,
Stream G, docs .../iteration6/09-confirm-modal.md §2) is the reference pattern: split the REQUEST
(a tiny zustand mailbox in `state/`, e.g. `state/confirmStore.ts`'s `requestConfirm()`) from the
RENDERING (the `Modal`-wrapping component in `hud/common/`), mount the component once/
unconditionally, and let `live/**` reach it through the allowed `live -> state` edge instead of
re-implementing a second popover the way `CommandChooser` had to (the very deviation this section
warns about).

### 1.7 The two drag-and-drop systems

There are **two independent** DnD systems — pick the one matching your element's space, and don't
try to make one do the other's job:

| | Scene DnD (`src/scene/dnd/`) | DOM DnD (`src/hud/common/dnd/`) |
|---|---|---|
| Space | 3D ground-plane / world coordinates | 2D DOM `getBoundingClientRect` targets |
| Registry | `useUiStore.getState().dropTargets` (three-independent — plain `{x,y,z}`, no `THREE.Vector3` in the store's own types) | `SnapRegistry` (`src/hud/common/dnd/snapRegistry.ts`) |
| Register a target | `useRegisterDropTarget(target)` (`scene/dnd/registry.ts`) — memoize `target`, it adapts your `THREE.Vector3` anchor into the store's plain `{x,y,z}` | `useSnapTarget(registry, id, disabled?)` (`common/dnd/useDomDrag.ts`) |
| Hit-test | `nearestValidTarget(point, targets, payload, maxDist)` (`scene/dnd/hitTest.ts`, pure, unit-tested) | `SnapRegistry.resolve(point, radius)` |
| Drag orchestration | `useDragToken` (`scene/controls/useDragToken.ts`) | `useDomDrag` (`common/dnd/useDomDrag.ts`) |
| New drag-kind? | Add to `DragKind` in `scene/dnd/types.ts` | N/A — DOM DnD is generic, doesn't know what it's dragging |

**Crossing from DOM into the scene** (a HUD element dropped onto the board) is the one case that
needs both: `src/live/buildDrop.ts` is the worked example (§3.5) — a DOM `pointerdown`/`pointerup`
lifecycle that, on release, raycasts the scene's ground plane and resolves against the **scene's**
`dropTargets` registry directly, bypassing `SnapRegistry` entirely (the wrong hit-test space for a
world-anchored target). Follow that file's header comment if you're building a second instance of
this pattern, and reuse `src/live/cameraRegistry.ts`'s ref pattern to reach the camera controller
from outside the R3F tree.

#### 1.7.1 Every new drag source MUST route through `pointerSession` (Iteration 13)

Whichever of the two systems you use, **do not hand-bind `pointermove`/`pointerup` on `window`.**
That was the shape of all eight drag systems before iteration 13, and it has three defects, each of
which you would inherit:

1. **A cancelled gesture never fires `pointerup`.** The browser can claim a gesture as a scroll or
   zoom and fire `pointercancel` instead — Safari does this aggressively. The listeners stay bound,
   the drag stays flagged active, and on the map `uiStore.drag` stays set, which makes `usePanZoom`
   bail on every later press: **the map stops responding until reload.**
2. **No `pointerId` filter.** A second finger's `pointerup` — anywhere on screen — ends your drag.
3. **No pointer capture**, so a scrollable ancestor can steal the gesture mid-drag on iOS.

Instead call **`beginPointerSession(target, pointerId, { onMove, onUp, onCancel })`**
(`src/scene/dnd/pointerSession.ts`; `src/hud/common/dnd/pointerSession.ts` re-exports it for
`hud/**` callers — the implementation sits in `scene/**` because `hud/**` may import `scene/**` and
never the reverse). It captures the pointer, binds move/up/**cancel**/**lostpointercapture**,
filters every event by the session's own `pointerId`, and returns an idempotent disposer that is
safe to call from inside any handler.

**The one thing to get right: `onCancel` is not `onUp` with a null target.** A cancel must *abort*,
not commit:

- **Do not** submit, toast, or open a chooser. A cancelled unit drag is not an illegal drop.
- **Do not** call `onDrop(null)`. A `null` drop means *miss*, and some callers read a miss as
  "return the worker to the pool" — so collapsing the two silently mutates state on a cancel.
- **Do not** rewind a camera pan. A cancelled pan is not undone; that would be a visible jump.

`src/hud/combat/CombatDragContext.tsx` was already correct before iteration 13 and is the reference
implementation; its test *"removes all three listeners on pointercancel, without a ground/candidate
query"* is the shape to copy.

**Also declare `touch-action: none` on the drag source** (and `user-select: none`, or iOS starts a
text selection under the finger and cancels the drag). Without `touch-action` the browser waits
~100–300 ms, decides the movement is a scroll, and cancels the gesture.

Conversely, if your element *scrolls*, declare a `touch-action` that permits **exactly the axes its
own `overflow` scrolls** — `pan-x` for an `overflow-x: auto` strip, `pan-y` for an `overflow-y:
auto` list, `auto` for a box that scrolls both.

> ⚠️ **Correction (maintainer ruling, after a phone test).** The last sentence here used to read
> "`#app-root` is `touch-action: none`, which kills scrolling in every descendant that does not
> re-declare it". That is **false**. Per CSS Touch Action / Pointer Events, panning "is supported if
> it conforms to the `touch-action` property of each element between the hit tested element and
> **its nearest inclusive ancestor that is a scroll container**" — the intersection stops at the
> scroller, so an `overflow: auto` box re-enables its own panning underneath the root `none`
> (Blink: `AdjustTouchActionForElement`, "since panning is implemented by the scroller it is
> re-enabled for scrolling elements"; WebKit: `computeUsedTouchAction` resets the used value at any
> element with scrollable overflow). Your scroll container is not broken by the root declaration and
> does not need rescuing from it.
>
> The declaration still matters, for the opposite reason: Blink re-enables panning **per axis**, so
> naming an axis your `overflow` does not actually scroll (`pan-x` on a Y-only list) intersects to
> nothing and really is dead. Getting the axis right is the thing to check, and
> `src/hud/common/dnd/touchAction.test.ts` fails the build if a container disagrees with its own
> `overflow`.
`src/hud/common/dnd/touchAction.test.ts` enumerates both tables and will fail if you add a drag
source without one.

### 1.8 StrictMode, texture disposal, and no-`setState`-in-`useFrame`

- **Effects that create listeners/textures/clients must tear down cleanly.** React's dev StrictMode
  fires `setup → cleanup → setup` once on every initial mount specifically to catch effects that
  don't. Study `Planet.tsx`'s texture-load `useEffect` (a `disposed` guard so a stale load doesn't
  write into a torn-down component) and `EngineProvider.tsx`'s `useRef` holding a single client
  instance (constructed once, guarded against a second construction on the StrictMode re-render).
  If your element owns a resource that needs asymmetric teardown (like `ConsoleProvider`'s one-way
  `GameSession.close()`), the deferred-`queueMicrotask` pattern in `ConsoleProvider.tsx`'s header
  comment is the reference solution — don't invent a new one.
- **Never call `setState` (React or zustand) inside `useFrame`.** Continuous, per-frame values
  (camera position, an in-progress drag's live pointer position) live in refs or the imperative
  `CameraController`; only discrete, low-frequency changes go through store/React state. Reference:
  `CameraRig.tsx`/`cameraController.ts` and `DragLayer.tsx`/`useDragToken.ts` (scene), or
  `useDomDrag.ts`'s `moveFloatTo` writing `style.transform` directly (DOM) — both write imperatively
  every frame/pointermove and only call `setState` on a **discrete** transition (drag started/ended,
  which target is highlighted).

---

## 2. Feed it live data

Once your element renders correctly against the mock fixtures, extend the projection layer so it
renders the **real** game the same way. Everything in `src/live/projection/` is pure — no React, no
I/O, no store access — and colocated-tested.

### 2.1 Where each kind of wire fact lives

| Wire fact | Lives in | Projected by |
|---|---|---|
| Planet geometry (position/rotation/z-axis stubs) | `wire.state.routes` (no stored geometry — derived) | `src/live/projection/galaxyLayout.ts`'s `deriveGalaxyLayout` |
| Planet id spelling | Engine `PlanetId` (snake_case) vs. ui/manifest id (squashed) | `src/live/projection/planetIdMap.ts` |
| Orders, unit groups, bases, route markers, players, phase/round | `wire.state.*`, `wire.orderStacks` | `src/live/projection/projectView.ts` |
| Local player's hand/resources/workers/buildables | `wire.state.players[wire.player]`, `wire.state.resourceCards`, catalog | `projectView.ts`'s `projectLocalPlayer` |
| Catalog (units/cards/planets meta) | `sc-console/core`'s `CatalogIndex` | `src/live/projection/projectCatalog.ts` |

### 2.2 `ProjectionIndex` — the reverse-lookup table

`projectView` returns both the ui-shaped `view` **and** a `ProjectionIndex` — the wire↔ui lookup
tables the command bridge (§3) needs to translate a ui-side gesture back into wire ids:
`unitsByGroup` (ui group id → member wire `UnitId[]`), `routeIdByUiRoute`/`uiRouteByRouteId`,
`planetIdMap`, and `layout` (the full `GalaxyLayout`, for anyone needing world math beyond
`PlanetState`). If your new element needs a reverse lookup that doesn't exist yet, **add a field to
this index rather than re-deriving the mapping ad hoc elsewhere** — it's the one frozen-but-growable
shape for exactly this purpose (see `src/live/liveStore.ts`'s equivalent "frozen shape, additive
only" discipline for the bridge-facing store).

### 2.3 Id conventions — use these prefixes, don't invent new ones

| Prefix | Format | Meaning |
|---|---|---|
| `order-` | `order-<uiPlanet>-<i>` | One order slot (bottom→top index `i`) |
| `ug-` | `ug-<uiPlanet>-a<areaIndex>-<controller>` | One unit group (by area + controller) |
| `tr-` | `tr-<owner>-<index>` | One route marker (from a wire `Transport`) |
| `route-` | `route-<uiA>-<uiB>` | A normal route's ui drop-target/snap id |
| `zaxis-` | `zaxis-<uiPlanet>-<Direction>` | A z-axis stub snap id |
| `res-` | `res-<uiPlanet>-<n>` | One resource card (n = 1-based area index) |

If your new element needs a new kind of ui-side id, pick a short, unambiguous prefix and document
the format in a comment next to where it's generated (`projectView.ts` is full of examples) — and
make sure it can't collide with an existing prefix if ids ever get concatenated/parsed (see
`commandBridge.ts`'s `sourceUiPlanetOf`, which matches against the known planet-id set rather than
splitting on `-` blindly, precisely because ids aren't delimiter-safe).

### 2.4 The reseed loop — why there's no event folding

`src/live/liveWiring.ts`'s `wireLive` is the **only** re-seed mechanism. It inherits `ui-console`'s
FR-3.3 decision wholesale: the map never folds individual events client-side. Instead, every event
burst triggers one coalesced `session.view()` refetch (owned by `src/console/sessionWiring.ts`,
widened to also fire for the live map), which gets re-projected and fed into `gameStore.seed(...)` —
a full overwrite, not a patch. **Do not build a second update path for your new element** (a
subscription to raw events, a partial store patch) — if it needs to reflect the live game, it reads
from `gameStore`/`liveStore` like everything else and gets refreshed by the same re-seed. This also
means: don't assume per-event animation is available. If your element wants a transition (a token
sliding, a counter ticking up), the "before" state has already been overwritten by the time you'd
animate from it — per-event animation is an explicitly deferred future phase, not a gap to quietly
work around.

### 2.5 What to do when the wire view lacks a field

You'll frequently find the wire `PlayerView` doesn't carry something your ui shape wants (geometry,
an aggregate summary, a "top of discard" card). Two honest options, in order of preference:

1. **Compute it in the projection, with a documented deviation.** `resourceSummary` is the reference
   example (`projectView.ts`'s `projectLocalPlayer`): the projection sums per-card values/workers
   itself, with an inline comment explaining this deviates from "the UI never computes aggregates"
   and why it's acceptable (the render tree still gets a server-shaped aggregate from **one** seam —
   the projection — not scattered across components). Do this when the missing field is a pure,
   deterministic function of data the view already has.
2. **Request the field upstream and degrade honestly meanwhile.** When the data genuinely isn't
   derivable client-side (the discard pile's wire shape is an *unordered* `PSet` — there is no "top
   card" to compute, period), don't fake one. `discardTopId` is **omitted** from the projection, and
   `DrawDiscardPiles` already falls back to a card back for the absent case — the honest answer, not
   a guessed ordering.

Never silently invent a value the server didn't provide and didn't imply — either derive it
transparently (option 1, documented) or render the honest absence (option 2).

---

## 3. Make it act

### 3.1 The legality rule — the one non-negotiable

**"Can I do this here?" is answered *solely* by "does a matching command exist in
`liveStore.legal`."** Never write a client-side rule, threshold, or precondition check — no
"if the player has enough resources," no "if the area isn't full." The server is the only legality
authority; `src/live/commandBridge.ts`'s matchers all follow this pattern (structural filtering
against the server-offered legal set), and `commandTypeNeedsConfirm`/`buildableUnitDefIds` are
presence-checks, never rule evaluations. If you catch yourself writing a boolean expression that
duplicates a rule from `rulesEngine/`, stop — that logic belongs on the server, and your job is only
to check whether it already produced a legal command.

### 3.2 Writing a matcher in `commandBridge.ts`

A matcher is a pure function `(legal: readonly Command[], ...context, gesture) → GestureMatch`:

```ts
export function matchYourGesture(
  legal: readonly Command[],
  index: ProjectionIndex,     // or WirePlayerView, if you need frame-stack context (see matchBuildUnitDrop)
  gesture: { /* the ui-side facts your gesture carries */ },
): GestureMatch {
  const candidates = legal.filter((c): c is YourCommandType => /* structural match, never a rule */)
  return match(candidates)   // computes needsConfirm from COMMAND_SPECS automatically
}
```

Follow an existing matcher closest to your gesture's shape (`matchPlaceOrder` for a planet click,
`matchUnitDrop` for a drag-and-drop, `matchBuildUnitDrop` for a cross-boundary drop) rather than
starting from scratch. **Every new matcher needs a colocated test** in `commandBridge.test.ts`
against a hand-built legal set + `ProjectionIndex` fixture — this is not optional; it's the whole
proof that the matcher only ever selects, never constructs, a command.

### 3.3 `submitDirect` vs. `openConfirmFor`

Once a matcher resolves to exactly one candidate, decide how it reaches the wire:

- **`submitDirect(session, cmd)`** (`commandBridge.ts`) — for a command with **no** `editable`
  aspect in `COMMAND_SPECS` (a `core` export). Fire-and-forget: it submits, classifies the outcome
  into `{ok} | {rejected, rejection} | {error, message}`, and the caller reports it (toast +
  `consoleStore.notices`, §3.4). Use this for anything unambiguous once selected — `MoveUnit`,
  `PlaceOrder`, `RevealOrder`, `ExecuteOrder`, `PlaceBase`, etc.
- **`openConfirmFor(cmd)`** (`src/live/confirmHandoff.ts`) — for a command **with** an `editable`
  aspect (payment, card set, retreat selection, starting-forces assignment). It sets
  `consoleStore.pendingConfirm` and opens the panel; `DoMenu` renders the console's own
  `ConfirmSend`/editor for it. **Never build a second payment/set editor for a map gesture** — every
  editable command routes through this one mailbox. Check `commandTypeNeedsConfirm(cmd['@type'])`
  (also in `commandBridge.ts`) to decide which path applies; `liveGestures.ts`'s `submitAndReport`
  already does this check for you if you route your gesture through it.

### 3.4 Gesture entry-point gating

The live/mock mode check lives **at the gesture entry point** (the `onDrop`/`onClick` handler),
**never inside `gameStore`** — the store stays a dumb snapshot either way. The pattern, from
`AreaMarkers.tsx`'s `onDrop`:

```ts
onDrop: (p: DragPayload) => {
  if (liveModeActive()) {
    submitUnitDrop(p, planetId, area.index)   // live: real command, no optimistic mutation
    return
  }
  // mock (prototype): optimistic local mutation — TODO: reconcile with server events
  if (p.from) moveUnitGroup(p.id, p.from as PlanetId, planetId, area.index)
}
```

**The mock path must stay untouched** — your new live branch is additive, gated by
`liveModeActive()`/`useIsLiveMode()` (`src/live/liveGestures.ts`/`liveReact.ts`), never a
replacement for the mock behavior. This is the strongest regression guarantee the whole phase
relies on: every pre-existing scene/DnD test keeps passing unmodified because the mock branch never
changes shape.

For a hot-path predicate (an `accepts` check that runs during hover hit-testing), read
`useLiveStore.getState()` **synchronously** — never fetch, never `await`, inside `accepts`. The
legal-command cache is already kept warm by `liveWiring.ts`; your job is only to consult it.

### 3.5 The chooser popover for ambiguity

When a matcher's `candidates.length > 1` (several legal `TransportUnit` routes, `PlaceOrder`'s ≤3
order types, `PlaceBase` + `DeclineBasePlacement`), open the shared chooser instead of picking one
arbitrarily:

```ts
useChooserStore.getState().open({ candidates, screenX, screenY, extraRows? })
```

`src/live/hud/CommandChooser.tsx` renders it — one `labelCommand(...)` row per candidate, any
`extraRows` (non-command actions, e.g. "Focus planet"), and a persistent "open in console ▸" row.
Don't build a second popover; if your gesture's ambiguity doesn't fit the existing `ChooserRequest`
shape, extend it (it's a small, purpose-built store) rather than forking.

⚠️ **Any popover you anchor at the gesture's own coordinates must gate its rows through
`useTapSafeActivation` (`src/live/hud/tapActivation.ts`).** A chooser opened from a `pointerup` puts
a row directly under the finger that has not finished lifting, and Blink hit-tests the tap's
compatibility `click` *after* that, so the same tap picks a row — on Android only, since WebKit
derives the click from the touch's original target. `CommandChooser`'s `<ChooserRow>` is the worked
example: it takes an `onActivate` callback rather than an `onClick`, and the hook decides whether
the click is real. Reusing the chooser gets this for free; a hand-rolled popover does not. See
[`design/ui-design/17-platform-input.md`](./design/ui-design/17-platform-input.md) §17.3.

### 3.6 Extending drop-target `accepts` (`liveGestures`/`liveReact`)

To make an existing (or new) scene drop target legality-aware in live mode:

1. Add a hot-path predicate to `src/live/liveGestures.ts` (a plain function reading
   `useLiveStore.getState()`, no React) — e.g. `liveAcceptsYourGesture(...)`.
2. If a component needs a **reactive** version (re-renders when the legal cache refreshes), add a
   hook to `src/live/liveReact.ts` that wraps it (subscribe to `useLiveLegalSeq()` for the
   re-render trigger, then call the plain predicate) — see `useBuildDropHighlight` for the pattern.
3. Wire it into the target's `accepts`/`onDrop` in the scene component
   (`AreaMarkers.tsx`'s `AreaDropTarget` is the reference: `accepts` branches on `payload.kind` to
   route between the unit-drop and build-drop predicates).

`src/scene/**`/`src/hud/**` never import `sc-console/core` directly — `liveGestures.ts`/
`liveReact.ts`/`live/hud/*` are the **only** surface they touch to reach the bridge (§4.1).

### 3.7 DOM→scene drops: `cameraRegistry` + `buildDrop` as the worked example

If your new element is a HUD component that needs to drop something onto the 3D board (the one
case `src/live/buildDrop.ts` was built for — a `BuildableUnits` tile dropped onto a planet area),
follow that file plus `src/live/cameraRegistry.ts` end to end rather than re-deriving the approach:

1. A DOM `pointerdown` on your draggable element starts an imperative drag (a floating chip moved
   via `style.transform`, never React state per-move — §1.8) and records "something is being
   dragged" in a small dedicated store if the scene needs to reactively highlight targets during
   the drag (`src/live/buildDragStore.ts` is the reference — one scalar, not a full slice).
2. On `pointerup`, call your own `handleYourDrop(id, clientX, clientY)` (mirroring
   `handleBuildUnitDrop`): resolve `getLiveCameraController()?.groundHitFromClient(clientX, clientY)`
   for the world hit, then search `useUiStore.getState().dropTargets` for the nearest accepting
   target within your snap radius (mirror `scene/sceneConstants.ts`'s `DROP_SNAP_RADIUS` — keep the
   constant in sync by hand, since `live/**` cannot import `scene/**`), and invoke that target's
   `onDrop(payload)`.
3. Extend `DragKind` in `src/scene/dnd/types.ts` for your new payload kind (mirrored in
   `state/uiStore.ts`'s `DragKind`), and extend the receiving drop target's `accepts`/`onDrop` to
   branch on it (`AreaMarkers.tsx`'s pattern for `'buildUnit'`).

This is deliberately **not** built as a shared abstraction over both DnD systems — one call site
didn't justify it. If you're adding a second DOM→scene drop, that's the point to reconsider whether
generalizing `buildDrop.ts` is now worth it (a design decision, not a mechanical copy-paste).

**Update (Iteration 4, item 5) — the second drop landed, and here's the decision actually taken.**
The parking-space → map unit-placement gesture (a `src/hud/build/` cart item dragged out of a
modal-hosted `<Canvas>` onto the map `<Canvas>` behind it) is that second DOM→scene drop. The
decision was **not** to build a full shared abstraction over both DnD systems — the two gestures'
shapes still diverge too much for that (one is fire-and-forget with `onDrop: (payload) => void`;
the other has to compose a payment and `await` an outcome so it can roll a cart back on rejection).
Instead: factor the ONE part that actually was identical — the raycast + nearest-accepting-target
search — into one private function (`findBuildDropTarget` in `src/live/buildDrop.ts`) with **two
public callers**:

- `handleBuildUnitDrop(id, x, y)` — the original shape, invokes the winning target's `onDrop`
  directly. Unchanged.
- `resolveBuildPlacementTarget(id, x, y)` — **RETURNS** the resolution (`{ uiPlanetId, areaIndex,
  ground }`) instead of invoking anything. The caller (`hud/build/placementDrag.ts`) commits the
  drop itself: it stages a pending unit, awaits `submitBuildPlacement`, and restores the cart item
  on rejection — entirely outside `DropTarget.onDrop`. This is itself a documented deviation (a
  scene drop resolved but committed outside `onDrop` — see
  [`08-deviations.md`](./design/ui-design/08-deviations.md)), traded off deliberately: changing
  `onDrop`'s signature to support `await`/rollback for every existing caller (unit-group drops, the
  original build-tile drop) wasn't justified by the needs of one new caller.

Both callers build the same `{ kind: 'buildUnit', id: unitDefId }` payload for the `accepts()` test,
so `AreaMarkers`' `accepts`/`onDrop` contract needed **no change** and **no new `DragKind`** was
introduced — the shared half stayed a search, not a commit. If you're adding a THIRD DOM→scene
drop, re-examine whether even this two-function split still holds, or whether a real shared
abstraction (with an `await`-capable `onDrop` variant) is finally worth it — three data points is a
better basis for that generalization than two. See
[`12-live-map.md`](./design/ui-design/12-live-map.md) §12.4.6 for the full as-built account.

**Update (Iteration 7) — not the third DOM→scene drop, but the fourth through sixth, and here's the
decision actually taken.** Setup's map gestures (`docs/agents/tasks/iteration7/03-planet-and-base-
placement.md` §2) landed four new DOM→scene drops at once: planet placement, the base token, the
z-axis route's two ends, and starting-unit/transport placement — six call sites total once
`buildDrop.ts`'s original two are counted. The *search* half — raycast the ground plane, then find
the nearest `dropTargets` entry whose `accepts(payload)` is true within radius — was finally worth
extracting, and is now `resolveSceneDropTarget(payload, clientX, clientY)` in
`src/live/sceneDrop.ts`, taking an arbitrary `{ kind: DragKind; id: string }` payload rather than
building one. `buildDrop.ts`'s two callers now delegate to it with no behavioural change —
`buildDrop.test.ts` passing **unmodified** through the extraction commit is the proof the extraction
is faithful. The *commit* half was deliberately **not** extracted: it differs at every one of the
six call sites (fire-and-forget `onDrop` for the original build-tile drop and most of Setup's
release handlers; a purely-local `setHoveredIndex` assignment with no commit at all for the
planet/z-axis pointermove-tracking call sites; an `onDrop` whose own implementation awaits the
submit and keeps a provisional ghost until it resolves for the planet/z-axis release handlers). Six
data points confirm the original two-caller judgement rather than overturning it — the shared part
of a DOM→scene drop is the search, never the commit. See
[`14-setup-phase.md`](./design/ui-design/14-setup-phase.md) §14.3 for the full as-built account.

**Update (Iteration 11) — the seventh, and the extraction question stays settled.** The event-card
tray's granted-unit drag (`hud/event/EventCardStaging.tsx`'s tile drag onto a map area, R4d — see
[`16-event-cards.md`](./design/ui-design/16-event-cards.md) §16.6) is the seventh DOM→scene drop,
and the seventh data point confirms rather than reopens the six-caller judgement above: it calls the
SAME `resolveSceneDropTarget(payload, clientX, clientY)`, adding only a new `'grantedUnit'` member to
`DragKind` (mirrored in both `state/uiStore.ts` and `scene/dnd/types.ts`, per the "both unions agree"
load-bearing test this guide's §4.1 table already enforces) and a new `accepts`/`onDrop` branch in
`AreaMarkers.tsx`, on `'buildUnit'`'s exact precedent. The *commit* half is, once again, its own
shape: no provisional token (a unit-gift branch can grant several units of several types at once —
one `PendingUnit`'s single-`unitDefId` key cannot represent that, and the ~1-RTT re-seed is prompt
enough without one) and no rollback on rejection (there is no cart item to restore — the staged tile
is a `legal`-derived read, not client state, so a rejected submit simply leaves it rendering, because
`legal` still offers it). Seven data points, seven different commit shapes, one shared search — the
generalization question this section has asked at three, six, and now seven call sites keeps
resolving the same way.

**Update (sc-boardgame/ui-browser#100) — the installation token, and a tap twin.** A Brood War
installation the viewer owes (`PlaceInstallation` — Cerebrate Doggath at Regrouping, The Overmind /
Warp Gate at Setup) is staged by `hud/installation/InstallationStaging.tsx` and dragged onto an area
through the `placementStore` pipeline the held-units tile uses: a new `'installation'`
`PlacementDragKind` and `DragKind` (both unions, per §4.1's sync test), the shared
`resolveSceneDropTarget` search, and its own `accepts`/`onDrop` branch in `AreaMarkers.tsx`; the
ghost is the real token (`BuildPlacementLayer.tsx`). New here: the legal areas are lit for as long as
the placement is owed, not only mid-drag, and **tapping** a lit area submits too
(`handleInstallationAreaClick`, ahead of Setup's own area click) — the phone path, with no selection
state at all, because the one owed token is the only thing a tap there could mean.

**Update (board-tokens follow-up) — one owed-token family.** Tactical Mastery's special
conquest-point tokens use the same pipeline, and the panel is now shared:
`hud/staging/OwedTokenPanel.tsx` (the Modal, one tile, an optional "×N still owed" count and an
optional decline button) and `hud/staging/owedTokenDrag.ts` (the press).
`hud/staging/OwedTokenStaging.tsx` is the one HUD mount and keeps at most one panel on screen.
`ConquestPointTokenStaging.tsx` adds a `'conquestPointToken'` drag kind (both unions), its own
`accepts`/`onDrop`/always-on highlight/tap branch in `AreaMarkers.tsx` (`PlaceConquestPointToken`),
and its own coin ghost in `BuildPlacementLayer.tsx`.

**Update — the Defend order (BW6) joins the family.** `hud/staging/DefendOrderStaging.tsx` takes the
same spot, after both mandatory placements. The Defend order is placed like any other order: a
planet click's chooser (`handlePlanetClick`) has one "Defend order" row beside the `PlaceOrder`s.
`UseDefendOrder` also names the area, so that row submits nothing; it records the planet in
`live/defendPlanetStore` and the panel shows the leader's printed Defend token
(`main/<race>/<leader>/marker/orders/defend.jpg`, a coin in the transport layout) with a Cancel
button. That planet's offered areas light; a `'defendOrder'` drag onto one, or a tap on it, submits
its `UseDefendOrder`. The pick clears itself when the offer goes away. While the order is open
the panel shows the guard token (not draggable: it always goes on the defended area): units dragged
into the defended area are a new `UNIT_DROP_MATCHERS` entry (`matchDefendUnitDrop`, matched against
the `DefendFrame`'s own area, since neither command names a destination), and the panel's "Done"
submits `PassDefendMoveUnits`, which places the token. Once no unit can move in, the panel is skipped
and `autoFinishDefendOrder` submits it by itself (once per legal set).

---

## 4. Boundaries & conventions

### 4.1 The import-arrow rules — and which test enforces each

```
 scene/**, hud/**   (never import sc-console/core directly)
        │
        │  liveGestures.ts / liveReact.ts / live/hud/*  — the ONLY surface scene/hud touch
        ▼
      live/**  ──────────────►  sc-console/core
        │
        │  consoleStore / connectionConfig ONLY
        ▼
     console/**  ─────────────►  sc-console/core
```

| Rule | Enforced by |
|---|---|
| `live/**` never imports `console/**` except `consoleStore`/`connectionConfig` | `src/live/importBoundary.test.ts` (rule 1) |
| `console/**` never imports `live/**` at all | `src/console/importBoundary.test.ts` (no `live/**` allowance exists) |
| `live/**` never imports `scene/**`/`hud/**` | `src/live/importBoundary.test.ts` (rule 2) |
| `scene/**`/`hud/**` never import `sc-console/core` directly | `src/live/importBoundary.test.ts`'s phase-wide `describe` block |
| `console/**` never imports `ui-console/src/**`, `node:*`, or `tui` | `src/console/importBoundary.test.ts` |
| `live/**` never imports `ui-console/src/**`, `node:*`, or `tui` | `src/live/importBoundary.test.ts` |

**Run the relevant boundary test after adding any new cross-directory import** — these are scanning
tests (they read source text and classify every import specifier), so a violation fails immediately
and names the offending file/specifier. If you find yourself wanting to break one of these arrows,
that's a sign the new code belongs in a different directory, not a sign the test needs relaxing.

### 4.2 Where new code goes, by kind

| Kind of code | Goes in |
|---|---|
| Pure wire→ui projection logic | `src/live/projection/` |
| A new gesture matcher | `src/live/commandBridge.ts` |
| Scene/hud-facing plain functions (getState-based, no React) | `src/live/liveGestures.ts` |
| Scene/hud-facing reactive hooks | `src/live/liveReact.ts` |
| A live-only HUD overlay whose rendering needs no `hud/**`-only capability (popover, toast) | Store *and* component both in `src/live/hud/`, beside each other — `chooserStore.ts`+`CommandChooser.tsx`, `retreatPickerStore.ts`+`RetreatPicker.tsx`, `liveToasts.ts`+`LiveToasts.tsx` |
| A live-only HUD overlay whose rendering DOES need a `hud/**`-only capability (a `<Modal>`, an R3F `<Canvas>`, `<Card>`'s portal-enlarge) | Store/pure-policy stay in `src/live/hud/` as above; the RENDERING COMPONENT moves to `src/hud/<feature>/`, reaching the store/live data across the permitted `hud/** → live/**` edge via a `liveReact.ts` hook returning a plain, `sc-console/core`-free shape — see below |
| A module-level ref bridging live↔scene without an import (camera, session) | A new `*Registry.ts` at `src/live/` top level, mirroring `sessionRegistry.ts`/`cameraRegistry.ts` |
| Console panel UI/session logic | `src/console/` (Phase 2's territory — see [`11-console-panel.md`](./design/ui-design/11-console-panel.md)) |
| Mock-mode-only rendering/interaction | `src/scene/`, `src/hud/`, `src/engine/fixtures/` |

**The second row is a refinement, found while building Iteration 11's event-card tray, not a
correction of the first.** `src/live/hud/` — store beside its component, both inside the `live/**`
boundary — is the sanctioned bridge for a live-only HUD surface whose rendering is plain DOM: rows,
buttons, popovers. It stops being the right place the moment the *rendering itself* needs something
only `hud/**` may reach — `hud/common/Card.tsx`'s portal-enlarge mechanism (which needs to reuse the
shared pop layer's `hud/**`-only portal target, not reimplement it), `hud/common/Modal.tsx`, or an
R3F `<Canvas>` via `hud/common/staging/StagingTile.tsx`. `live/**` may never import `hud/**` at all
(`src/live/importBoundary.test.ts` rule 2, absolute — re-verified by scanning every pre-existing
`src/live/**` file: none imported `hud/**`), so a component needing one of those capabilities cannot
live in `src/live/hud/` no matter how live-only its data is. **What moves is only the rendering
component** — the tray's store (`eventCardPlayStore.ts`) and its pure visibility policy
(`eventCardTrayVisibility.ts`) stayed exactly at `src/live/hud/` as first designed, because neither
one needed a `hud/**` capability of its own; only `EventCardTray.tsx` (and, for the same reason,
`EventCardStaging.tsx`) moved to `src/hud/event/`. Distinguish this from the OTHER sanctioned
bridge — a store in `state/` with its component in `hud/**` (`confirmStore.ts`+`ConfirmModal.tsx`,
`placementStore.ts`+the build/staging components) — which exists for the same reason (a `hud/**`-only
rendering need) but is reached from a place that isn't `live/**` at all, so it doesn't cross this
boundary in the first place. Full account: [`16-event-cards.md`](./design/ui-design/16-event-cards.md)
§16.2.1.

### 4.3 TypeScript conventions

- `verbatimModuleSyntax` is on — use `import type { Foo }` for type-only imports, never a bare
  `import { Foo }` that TypeScript would otherwise elide.
- `noUnusedLocals`/`noUnusedParameters` — keep `npm run build` (which runs `tsc -b`) green; don't
  leave an unused destructure or parameter even if lint doesn't flag it.
- Prefer a structural interface over importing a concrete type across a forbidden boundary — see
  `cameraRegistry.ts`'s `LiveCameraController` (a same-signature structural type standing in for the
  real `CameraController`, so `live/**` doesn't need to import `scene/**` to use it) and
  `commandBridge.ts`'s `SubmitSessionLike` (a structural subset of `GameSession`, so bridge tests can
  fake a session with no network).

### 4.4 The test bar

- **Prefer a pure module + colocated `*.test.ts`** over a component/DOM test — the repo-wide
  convention (`src/scene/lib/*.test.ts` is the reference pattern). Every projection function, every
  matcher, every pure policy decision (`resourceModalDndDisabled`, `cardFace`) gets one.
- **A new matcher, projection function, or import-boundary-relevant module MUST have a test** —
  these are exactly the places a silent regression (a client-side rule creeping in, a boundary
  violation, a wrong id format) would otherwise go unnoticed.
- A component/DOM test is acceptable when the logic genuinely can't be extracted (rare) — but check
  whether the decision can be pulled into a pure function first (`resourceModalPolicy.ts` is the
  textbook example: the live-mode DnD-disable *decision* is one pure function with its own test,
  while `ResourceModal.tsx` itself stays untested at the component level).

### 4.5 Commit / green gates

Before considering any change done:

```bash
npm run build     # tsc -b && vite build — must exit 0
npm run lint      # oxlint — must print nothing
npm test          # vitest run — every test must pass, including your new ones
```

All three must be clean. If `npm run build`/`lint` are clean but a pre-existing test now fails,
that's a signal your change touched mock-mode behavior it shouldn't have (§3.4) — fix the gating,
don't adjust the test to match the regression.

---

## 5. Two worked checklists, mapped to steps 1–4

Two complete, real examples, kept side by side on purpose: the first crosses from a HUD panel onto
the board (a *DOM→scene* drop); the second starts and ends entirely inside the `<Canvas>` (a
*scene-native* drag) and — as of Iteration 6 — is the better reference for a gesture that can
resolve to **more than one** command type. Skim §5.3 below before picking which one to copy.

### 5.1 DOM→scene: the BuildUnit tile drag

The shipped `BuildableUnits` → planet-area drag (hookup Phase 3, M4) is a complete, real example of
every step above. Recap, with the actual files:

**Step 1 — render it (already existed, mock-first):** `src/hud/bottom/BuildableUnits.tsx` was
already a display-only ~3×4 grid of tiles reading `gameStore.localPlayer.buildableUnits` +
`catalog.units`; mock mode's rendering needed zero changes.

**Step 2 — feed it live data:** `projectView.ts`'s `projectLocalPlayer` already projected
`buildableUnits` (my race's units, catalog order) — true buildability was deliberately left out of
the projection (§2.5's "compute in projection" doesn't apply here — legality is never
projection-computed, only server-checked). `useBuildableNow(unitDefId)`
(`src/live/liveReact.ts`) is the live legality read: a presence-check over
`buildableUnitDefIds(liveStore.legal)` (`commandBridge.ts`).

**Step 3 — make it act:**
- `matchBuildUnitDrop(legal, wireView, gesture)` (`commandBridge.ts`) — the matcher, taking
  `WirePlayerView` instead of `ProjectionIndex` because `BuildUnit` needs `topFrame(view).planet` to
  disambiguate which planet's areas apply (§3.2's "closest existing matcher" advice, followed).
- `commandTypeNeedsConfirm` is always `true` for `BuildUnit` (it has a payment `editable` aspect)
  ⇒ every resolved drop routes through `openConfirmFor` (§3.3), never `submitDirect`.
- The DOM→scene crossing (§3.7): `src/live/buildDrop.ts` (release hit-test) +
  `src/live/cameraRegistry.ts` (reaching the camera from outside the R3F tree) +
  `src/live/buildDragStore.ts` (the one reactive scalar for area highlighting) +
  `AreaMarkers.tsx`'s extended `accepts`/`onDrop` for the new `'buildUnit'` `DragKind`
  (`scene/dnd/types.ts`).
- `BuildableUnits.tsx` itself reimplements `useDomDrag`'s *spirit* (imperative floating chip, one
  discrete `dragging` boolean) rather than reusing it literally, because the release hit-test
  targets the 3D ground plane, not a `SnapRegistry` DOM rect (§1.7's "don't make one system do the
  other's job").

**Step 4 — boundaries:** `buildDrop.ts`'s only imports are `state/uiStore` and its own
`cameraRegistry` — no `scene/**`, no `console/**` beyond nothing at all here. `commandBridge.ts`'s
`matchBuildUnitDrop` only reads `sc-console/core` types + the wire view. All new files pass
`src/live/importBoundary.test.ts` unmodified; `AreaMarkers.tsx`/`BuildableUnits.tsx` still pass the
phase-wide "scene/hud never imports `sc-console/core`" rule because they only ever touch
`liveGestures`/`liveReact`/`buildDrop`/`buildDragStore`/`cameraRegistry` — never `core` directly.

**Tests added:** `src/live/buildDrop.test.ts`, and `matchBuildUnitDrop`'s cases inside
`src/live/commandBridge.test.ts`.

### 5.2 Scene-native: the unit drag, and its multi-matcher resolver (Iteration 6, A1/M4)

The per-unit drag-and-drop (`UnitGroupTokens`/`UnitChip` → an `AreaMarkers` area target) never
leaves the scene — no DOM crossing, no `cameraRegistry`. What makes it the more instructive example
now is that the SAME gesture can resolve to **several different command types** depending on frame
state, none of it decidable client-side: `MoveUnit`, `TransportUnit`, `Retreat`, or (once M5's
`UseRecall` landed) a fourth. Recap, with the actual files:

**Step 1 — render it (mock-first, already existed):** `UnitGroupTokens`/`UnitChip` already rendered
one draggable token per unit-group member. Iteration 6's A1 (doc 02 §2) split what had been one
drag payload per whole group into one `memberIndex`-carrying payload per individual unit, so the
other members of a stack stay rendered on the board — visibly undragged — during and after the
drag, instead of collapsing into an N-row chooser.

**Step 2 — feed it live data:** `draggedUnitOf(index, groupId, memberIndex)`
(`src/live/commandBridge.ts`) resolves the ONE wire `UnitId` a drag names — once, from
`ProjectionIndex.unitsByGroup` — and hands that same value to every matcher below, so two matchers
can never disagree about which unit was picked up. An absent or out-of-range `memberIndex` widens
back to the whole group rather than degrading to nothing (doc 02 §7's load-bearing fallback test).

**Step 3 — make it act, with more than one possible meaning:** this is the part §5.1's single-
purpose `matchBuildUnitDrop` doesn't need to show. `src/live/liveGestures.ts`'s
`UNIT_DROP_MATCHERS` is the resolver every mover appends to:

```ts
type UnitDropMatcher = (g: UnitDropGesture) => readonly Command[]

const UNIT_DROP_MATCHERS: readonly UnitDropMatcher[] = [
  (g) => matchUnitDrop(g.legal, g.index, { ... }).candidates,           // MoveUnit/TransportUnit — doc 02
  (g) => matchRetreatDrop(g.legal, g.index, { ... }).candidates,        // Retreat — doc 03
  (g) => (g.wireView ? matchRecallDrop(g.legal, g.wireView, { ... }).candidates : []), // UseRecall — doc 04
]
```

Adding a new mover is the whole extension mechanism: **append one matcher here, and one pure
matcher function in `commandBridge.ts` — touch nothing else** (this is also doc 05 §1.1's collision
map: `commandBridge.ts` and this function are the two files every movement stream shares, and both
stay conflict-free only because the extension is additive). Two properties every entry must
preserve:

1. **Disjoint by `@type`.** Each matcher selects a different command type, so `unitDropCandidates`
   — which runs every matcher and concatenates the results — is a plain union, never needing to
   de-duplicate.
2. **Pure and order-independent.** Every matcher is a structural filter over the SAME `legal`/
   `index`/`wireView` snapshot handed to all of them; none reads outside state, awaits, or assumes
   an earlier matcher already ran. Ordering in the array is presentation order in the chooser, never
   precedence.

`unitDropCandidates` is the single computation behind BOTH the hover-time legality highlight (A3 —
`liveAcceptsUnitDrop` and the reactive `useUnitDropHighlight` hook in `liveReact.ts`) and the actual
drop resolver (`submitUnitDrop`) — **one function, so the highlight can never promise a destination
the drop then refuses** (doc 03 §3). `submitUnitDrop` branches only on candidate COUNT, staying
ignorant of which command type won: 0 is a miss (`reportUnitDropMiss`, A2's honest toast — never a
silent snap-back), 1 goes to `submitAndReport` (which itself routes a payment-bearing command to
the confirm mailbox and a `Retreat` to the in-HUD `RetreatPicker`, §1.6/§3.3), and >1 opens the
shared chooser — `labelCommand`'s per-type prefix is what keeps "move here" and "retreat here"
distinguishable rows instead of near-duplicates.

**This rule recurs three more times in this codebase, and the fourth is worth naming because it is
the one place the "highlight" isn't a ring at all.** `liveAcceptsSetupUnitDrop` (Setup's starting-
forces placement) and `liveAcceptsGrantedUnitDrop` (iteration 11's granted-unit staging area) are
the second and third instances — each a single presence-check function called from both a highlight
hook and a drop/click handler, never two derivations of the same fact. The **fourth instance is
iteration 12's event-card targeting layer** (`src/live/eventCardTargeting.ts`,
`docs/design/ui-design/12-live-map.md` §12.12.4): `activeEventCardTargets()` and the one-line
predicates built over it (`eventCardAcceptsAreaClick`, `eventCardAcceptsRouteClick`,
`eventCardAcceptsInPlayCard`, …) are read by BOTH the ring/marker highlight on the map and the
click handler that submits — including the one case that isn't a scene mesh at all,
`OpponentPlayAreaPicker.tsx`'s `aria-disabled` styling on a non-target card, which is this rule's
highlight expressed as a DOM attribute instead of a 3D ring. The module's own header names the
lineage explicitly (*"this module is its fourth instance, after `unitDropCandidates`,
`liveAcceptsSetupUnitDrop`, `liveAcceptsGrantedUnitDrop`"*) so a future fifth instance has something
to grep for.

**And here is that fifth instance — the one where NEITHER surface is on the board.**
`src/live/handDiscard.ts` (the hand-limit discard hookup, Regrouping Step 9) is read by
`hud/bottom/CardHand.tsx`, which decides which hand cards render marked, and by
`live/hud/CommandsArea.tsx`'s `DiscardHandCardsRow`, which shows *"Discard X/Y selected cards"* and
decides whether the button is pressable. One function, so a card can never be lit up under a button
that refuses to count it. It is worth naming here because it stretches the rule's vocabulary the
same way `OpponentPlayAreaPicker`'s `aria-disabled` did, one step further: there is no mesh, no ring
and no map gesture anywhere in it — the "highlight" is a `box-shadow` on a DOM card and the "drop"
is a button press. The rule was never about meshes; it is about two consumers never re-deriving one
answer, and this instance is the proof. (`handDiscard.test.ts` asserts the property directly rather
than leaving it implied by the shared call — sharing a function is not the same as testing that it
is shared.)

It is also the reference example for the **third gesture-owned Commands-bar row**, after
`StartingForcesConfirmRow` (§3.3's editable-aspect problem, Iteration 7) and `EventCardOptionsRow`
(Iteration 11). The pattern, now three times over: a command with an `editable` aspect whose editor
is a BOARD gesture rather than a form stays in `commandsArea.ts`'s `EXCLUDED_COMMAND_TYPES` (a flat
`legal` entry would submit the server's canonical value verbatim — here, the player's lowest-numbered
cards, chosen for him), gets a row rendered directly by the component from its own pure module's
hook, and submits through its own `liveGestures` function that bypasses `submitAndReport`'s
`openConfirmFor` redirect. Three properties make that bypass safe rather than a hole in §3.3, and
all three are worth checking before adding a fourth: the row is disabled until the composition
resolves to exactly one submittable command; the exclusion reason names the row, so the drift alarm
in `commandsArea.test.ts` catches a surface that moves; and the bypass function is per-command
(`submitStartingForces`, `submitEventCardOption`, `submitHandDiscard`), never a general
"editable commands may skip the confirm" rule.

**Step 4 — boundaries:** unchanged shape from §5.1 — every matcher in `commandBridge.ts` only reads
`sc-console/core` types plus the wire view/`ProjectionIndex`; `AreaMarkers.tsx`'s `onDrop`/`accepts`
only ever call `liveGestures`/`liveReact`, never `core` directly. All pass
`src/live/importBoundary.test.ts` unmodified.

**Tests added:** one colocated case-set per matcher in `commandBridge.test.ts` (`matchUnitDrop`'s
member-index narrowing/out-of-range fallback, `matchRetreatDrop`'s route/destination collapse,
`matchRecallDrop`'s frame gate); `liveGestures.test.ts` covers the resolver itself — the union
property, the 0/1/>1 branch, and that no matcher's candidates leak into another's.

### 5.3 Which one to copy

For a gesture that starts and ends inside the `<Canvas>`, and especially one that could resolve to
more than one command type depending on server state — start from §5.2. `UNIT_DROP_MATCHERS` is the
extension point (append a matcher), not `matchBuildUnitDrop`'s single-purpose shape. For a gesture
that crosses from a HUD panel onto the board, §5.1/§3.7 is still the reference — the two DnD
systems stay genuinely different (§1.7), and this is the one case that needs both.

### Common mistakes to avoid

- **Guessing legality.** Writing `if (resourceCards.length >= cost)` or similar instead of checking
  `liveStore.legal` for a matching command. There is no case where this is correct — see §3.1.
- **Importing `sc-console/core` from `scene/**`/`hud/**`.** Always go through
  `liveGestures.ts`/`liveReact.ts`/`live/hud/*` — the boundary test will catch a direct import, but
  don't rely on the test to tell you; design for the boundary from the start.
- **Optimistic mutations without mode gating.** Adding a new `gameStore` mutation that runs
  unconditionally (mock and live both) instead of gating it behind `liveModeActive()`/
  `useIsLiveMode()` at the gesture entry point (§3.4) — this silently reintroduces exactly the kind
  of client-side-truth bug the no-optimism decision (`12-live-map.md` §12.4.2) was made to avoid.
- **Unbranded/ad hoc ids.** Inventing a new id format instead of reusing the prefix table (§2.3), or
  parsing an existing id by splitting on `-` blindly (ids aren't guaranteed delimiter-safe — match
  against a known id *set* instead, as `commandBridge.ts`'s `sourceUiPlanetOf` does).
- **Art without manifest verification.** Wiring a numeric/guessed asset path for combat/event-card
  art instead of leaving it unset and letting the placeholder face render (§1.4/§2's art-gap
  policy) — a wrong card face is worse than an honest placeholder.
- **A second implementation of an existing flow.** Building a bespoke payment/editor UI for a new
  map gesture instead of routing it through `openConfirmFor` (§3.3) — the console's editor stack
  already exists precisely so this never needs duplicating.
