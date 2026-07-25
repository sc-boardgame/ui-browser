# 04 — Stream D: parking space → map, and the real `BuildUnit`

**Item 5.** Drag a unit out of the parking space onto the map; it appears as a real model on the
board; releasing it on a planet area sends a composed `BuildUnit`. Accepted → the staged workers
become fixed by gamestate and the resource numbers deduct. Rejected → the unit goes back to the
parking space.

This is the hardest item, and the brief is right that the transition is the interesting part:
the parking space is a `<Canvas>` **inside a `position: fixed` modal that sits on top of the map
`<Canvas>`**. Dragging "out of" it means crossing a portal boundary, a z-index, and a renderer.

## 1. Why the existing DnD systems don't cover this, and what does

The repo has three drag mechanisms (hookup guide §1.7, §3.7):

| system | space | fits? |
|---|---|---|
| `scene/dnd/*` + `useDragToken` | world / R3F pointer events on the map canvas | ✗ — its pointer events never fire while the cursor is over a modal |
| `hud/common/dnd/*` (`useDomDrag` + `SnapRegistry`) | DOM `getBoundingClientRect` targets | ✗ — wrong hit-test space for a world-anchored area |
| `live/buildDrop.ts` + `cameraRegistry` | DOM `pointerup` → ground raycast → `uiStore.dropTargets` | **✓ — this is the one** |

`handleBuildUnitDrop` already does exactly the release half of this gesture for the
`BuildableUnits` tiles. **The key insight that makes the whole stream tractable:**
`CameraController.groundHitFromClient(clientX, clientY)` is pure math over the camera and the
ground plane. It does not care which DOM element is under the pointer, whether a modal is in the
way, or whether the map canvas received the event. So a plain `window` `pointermove` listener can
drive a world position for the whole drag, straight through the modal.

`BuildDragContext` (the build overlay's own cross-portal drag controller) already owns the other
half — one provider, one floating ghost, `window` listeners, heterogeneous sources including R3F
meshes. Stream D extends that controller rather than adding a fourth system.

## 2. New state

```ts
// src/state/placementStore.ts
//
// Lives in state/ (not hud/ or live/) deliberately: BOTH scene/** (to render the in-flight model
// and the pending unit) and hud/** (to drive the drag) must read it, and there is no established
// hud↔scene import edge. state/** is importable from everywhere. Precedent: uiStore's own
// three-independent DropTarget mirror.

export interface PlacementDrag {
  placedItemId: string          // the buildStore cart item in flight
  unitDefId: string             // 'unit' kind only — see §8
  label: string
  /** Where it sat in the parking space, so a miss/rejection can put it back exactly there. */
  origin: { x: number; y: number }
}

export interface PendingUnit {
  id: string                    // 'pending-<n>', module counter, no RNG
  unitDefId: string
  uiPlanetId: string
  areaIndex: number
  /** The raw WORLD {x, z} ground hit the player released at. Converted to the planet's local
   *  frame at RENDER time by PendingUnitTokens, which already holds that planet's transform —
   *  see §5.3 ("Coordinates — decided"). */
  world: { x: number; z: number }
}

export interface PlacementStore {
  drag: PlacementDrag | null
  pending: PendingUnit[]
  startDrag: (d: PlacementDrag) => void
  endDrag: () => void
  /** Returns the generated id, so the caller can remove exactly this entry after the await. */
  addPending: (p: Omit<PendingUnit, 'id'>) => string
  removePending: (id: string) => void
  /** Drop every pending entry — the build overlay's unmount safety net (§6). */
  clearPending: () => void
}
```

Plus, in the same module but **outside** zustand, the continuous value:

```ts
let ground: { x: number; z: number } | null = null
/** Written on every pointermove during a placement drag; read in useFrame. NEVER React/zustand
 *  state — the repo's hard rule (no setState in useFrame / per-move). Mirrors DragLayer's
 *  groundRef and useDomDrag's imperative transform writes. */
export function setPlacementGround(p: { x: number; z: number } | null): void
export function getPlacementGround(): { x: number; z: number } | null
```

## 3. Drag start — inside the parking `<Canvas>`

`ParkingCanvas.tsx` currently binds `onClick` on each placed item's `<group>` to remove it. That
becomes a pointer-down/up pair with a click-vs-drag threshold:

```ts
// src/hud/build/placementDrag.ts (pure helper + the orchestration hook)
/** A release within DRAG_THRESHOLD_PX of the press is a CLICK (remove the item); anything
 *  further is a DRAG. Pure, tested. */
export const DRAG_THRESHOLD_PX = 4
export function isClickNotDrag(dx: number, dy: number): boolean
```

On a drag start (`kind === 'unit'` only, and only when the placement is offered — §6):

1. `placementStore.startDrag({ placedItemId, unitDefId, label, origin })`.
2. `useBuildDragStore.getState().setActive(unitDefId)` — **free reuse**: `AreaMarkers` already
   ring-highlights every area the bridge reports a legal `BuildUnit` for, via
   `useBuildDropHighlight`, keyed off exactly this store. Nothing new to build for target
   highlighting.
3. `setPlacementGround(getLiveCameraController()?.groundHitFromClient(x, y) ?? null)`.
4. Bind `window` `pointermove` / `pointerup` (the `BuildDragContext` idiom — the controller owns
   the listeners, sources just call in).

`ParkingCanvas` hides the model of the item being dragged (`placementStore.drag?.placedItemId`),
exactly as `UnitGroupTokens` hides the group being dragged.

## 4. The transition — what the player sees

This is the "clever transition" the brief anticipates, and it is three cooperating pieces.

### 4.1 A real model on the map, from the first frame

New `src/scene/map/BuildPlacementLayer.tsx`, mounted inside the map `<Canvas>` alongside
`<DragLayer/>` (in `Scene.tsx`):

```tsx
// Renders the in-flight build placement as its REAL unit model, positioned every frame from
// placementStore's module ref — the same shape DragLayer uses for a unit-group drag, but driven
// by a DOM pointer stream instead of scene pointer events (the pointer starts inside a modal,
// where the canvas never sees it). No setState in useFrame.
const drag = usePlacementStore((s) => s.drag)          // discrete: mount/unmount only
useFrame(() => {
  const g = getPlacementGround()
  if (ref.current && g) ref.current.position.set(g.x, DRAG_LIFT_Y, g.z)
})
… <UnitModel modelUrl={unitModelUrl(drag.unitDefId, race)} color={factionColor}
             scale={unitModelScale(drag.unitDefId)} emissive={DROP_HIGHLIGHT_COLOR} … />
```

Reuse `DRAG_LIFT_Y` / `DROP_HIGHLIGHT_COLOR` from `sceneConstants.ts` — no new magic numbers.

### 4.2 The modals get out of the way

The model is rendered in the map canvas, which is **behind** the modals — so while the pointer is
still over the parking modal the model would be invisible. Fix it and make it the transition:

```css
/* Modal.css */
.hud-modal--placement-drag {
  opacity: 0.18;
  pointer-events: none;
  transition: opacity 120ms ease;
}
```

`Modal` gains an additive `className?: string` prop (it is otherwise feature-free — keep it that
way; the *caller* decides). `BuildOverlay` and `ResourceSummaryPanel` pass the modifier when
`placementStore.drag !== null`. Result: press on a parked unit, start moving, and the three panels
fade back while the real model emerges over the board and follows the cursor. Release → the panels
fade in.

`pointer-events: none` is not strictly required (the `window` listeners fire regardless) but it
prevents a modal's own hover/click handlers firing mid-drag.

### 4.3 The DOM ghost is suppressed

`BuildDragContext`'s floating `.build-drag-ghost` chip is the right affordance for a
building-modal → parking drag. For a parking → map drag the 3D model **is** the ghost.

**Decided:** extend the existing `BuildDragProvider` rather than adding a fourth controller. Its
whole reason for existing is "one provider owns the one ghost and the one set of window listeners,
and every source — DOM tile or R3F mesh — just calls `startDrag`" (its own header comment); a
second controller would contradict that. `BuildDragPayload` gains a discriminator:

```ts
/** 'toParking' — a building-modal tile dragged into the parking space (the existing gesture;
 *  renders the DOM ghost, hit-tests the parking rect on release).
 *  'toMap' — a parked unit dragged onto the board (Iteration 4; renders NO DOM ghost — the real
 *  3D model in BuildPlacementLayer is the ghost — and hit-tests the scene on release). */
target: 'toParking' | 'toMap'
```

The provider renders `{dragging && ghost && ghost.target === 'toParking' && <div className="build-drag-ghost" …/>}`
and branches its `onUp` between `dropPositionInRect` (existing) and §5.3's release sequence. Both
branches stay in one place, which is also where the "released outside anything → snap back" rule
lives today.

## 5. The drop

### 5.1 Resolving the target

`live/buildDrop.ts` gains a *resolver* beside the existing committer:

```ts
export interface PlacementTarget {
  targetId: string
  uiPlanetId: string
  areaIndex: number
  /** The raw ground hit, for the planet-local free-drop position. */
  ground: { x: number; z: number }
}

/** Same raycast + nearest-accepting-target search as `handleBuildUnitDrop`, but RETURNS the
 *  resolution instead of invoking `onDrop` — the parking→map placement has to compose a payment
 *  and await an outcome (to roll the cart back), neither of which fits `onDrop: (p) => void`. */
export function resolveBuildPlacementTarget(
  unitDefId: string,
  clientX: number,
  clientY: number,
): PlacementTarget | null
```

It builds the same `{ kind: 'buildUnit', id: unitDefId }` payload for the `accepts()` test, so
`AreaMarkers`' existing `accepts`/`onDrop` need **no change at all** and no new `DragKind` is
introduced. Factor the shared raycast + nearest-target loop so `handleBuildUnitDrop` calls the
resolver and then `onDrop`s — one search, two callers.

To get `(uiPlanetId, areaIndex)` without parsing `${planetId}#area${index}` (ids are documented as
not delimiter-safe), add two optional descriptive fields to `DropTarget` in `state/uiStore.ts` and
populate them in `AreaMarkers.tsx`:

```ts
/** [Iter. 4] For area targets: which planet/area this target is, so a resolver can report the
 *  destination without parsing `id`. Optional — non-area targets (routes) leave them unset. */
planetId?: string
areaIndex?: number
```

Additive, three-independent, no boundary implications.

### 5.2 The commit

```ts
// src/live/liveGestures.ts
/** Submit one composed BuildUnit for a parking-space placement and report the outcome to the
 *  caller (unlike every other gesture here, which is fire-and-forget): the caller owns the
 *  parking cart and must put the item back on a rejection.
 *
 * DEVIATION, deliberate (hookup guide §3.3): a BuildUnit has an `editable` payment aspect, so the
 * established path is `openConfirmFor` → the console's PaymentEditor. Here the payment has
 * ALREADY been composed by the player, on the map, by dragging workers onto resource cards — the
 * resource modal IS the payment editor for this gesture. Routing it through the console would ask
 * the same question twice. No second editor is built: the composition uses core's own pure
 * `withPayment`, and the console flow stays the path for every other editable command. */
export async function submitBuildPlacement(
  unitDefId: string,
  uiPlanetId: string,
  areaIndex: number,
  staged: Readonly<Record<string, number>>,
): Promise<SubmitOutcome>
```

Body:

```ts
const session = getLiveSession()
const { legal, wireView, index } = useLiveStore.getState()
if (!session || !legal || !wireView || !index) return { kind: 'error', message: 'not connected' }

const { candidates } = matchBuildUnitDrop(legal, wireView, { unitDefId, toUiPlanetId, toAreaIndex })
if (candidates.length === 0) return { kind: 'error', message: 'no legal BuildUnit here' }
if (candidates.length > 1) { /* §5.4 — chooser */ }

// `GestureMatch.candidates` is typed `Command[]` (commandBridge.ts:50), but `withPayment` is
// `<T extends Command & { payment: PaymentWire }>`. Narrow explicitly — do NOT cast:
const chosen = candidates[0]
if (chosen?.['@type'] !== 'BuildUnit') return { kind: 'error', message: 'unexpected candidate' }

const cmd = withPayment(chosen, stagedToPaymentWire(staged, index))   // core, Stream C
const outcome = await submitDirect(session, cmd)
reportOutcome(outcome)          // module-local in liveGestures.ts — same file, no export needed
return outcome
```

> The narrow is not ceremony: `matchBuildUnitDrop` filters to `BuildUnit` internally but widens its
> return to `Command[]` via the shared `GestureMatch`. Widening `GestureMatch` or casting would
> both be worse than one guard at the single call site that needs the field.

`matchBuildUnitDrop` is unchanged. It already:
- requires `topFrame(wireView)` to be a `BuildFrame` **on the dropped-on planet**, which is
  precisely the brief's *"this shall only be possible during an actual building command"*;
- selects, never constructs — the only thing this stream substitutes is the `payment` field, using
  core's own `withPayment`, which is the sanctioned way to edit an offered command.

### 5.3 The full release sequence (hud side, `placementDrag.ts`)

```
pointerup
 ├─ endDrag(); setPlacementGround(null); buildDragStore.setActive(null)
 ├─ target = resolveBuildPlacementTarget(unitDefId, x, y)
 ├─ MISS → done. The item never left the cart; ParkingCanvas re-shows it. (Snap-back.)
 └─ HIT
     ├─ item = buildStore.items.find(i => i.id === placedItemId)   ← capture BEFORE removing
     ├─ pendingId = placementStore.addPending({ unitDefId, uiPlanetId, areaIndex, world: target.ground })
     ├─ buildStore.removeItem(placedItemId)            ← leaves the parking space
     ├─ outcome = await submitBuildPlacement(unitDefId, uiPlanetId, areaIndex, staged)
     ├─ ok       → removePending(pendingId); buildStagingStore.clear()
     └─ rejected
        /error   → removePending(pendingId); buildStore.restoreItem(item)
```

`restoreItem(item: PlacedItem)` re-inserts the captured record **with its original id and x/y** —
that's why the item is captured before `removeItem`, and why `restoreItem` takes no separate
position argument (`PlacedItem` already carries `x`/`y`). `PlacementDrag.origin` exists for the
in-flight snap-back affordance, not for the restore.

- **Coordinates — decided, don't re-litigate:** `PendingUnit` stores the raw **world** `{x, z}`
  ground hit, *not* a planet-local point. The conversion happens in the scene, in
  `PendingUnitTokens`, which is mounted inside `Planet.tsx` (§6) and therefore already holds that
  planet's `world` offset and `rotationY`. This keeps `live/**` and `hud/**` out of scene-space
  math entirely (`live/**` may not import `scene/**`) and needs no extra `DropTarget` field.

  The inverse transform itself already exists inline in `AreaMarkers.tsx`'s mock `onDrop` branch
  (`rotateY({ x: g.x - world.x, z: g.z - world.z }, -rotationY)`, using that file's module-local
  `rotateY`). Extract it once as a pure `worldToPlanetLocal(ground, world, rotationY)` in
  `scene/map/areas.ts` (which already has a test file) and have both `AreaMarkers` and
  `PendingUnitTokens` call it — one implementation, one test, no second copy.
- `buildStore` needs a `restoreItem(item: PlacedItem)` action (re-insert with its original id and
  position) — a two-line addition to `buildComposition.ts` + `buildStore.ts`, tested.

### 5.4 Ambiguity

`matchBuildUnitDrop` filters on `unit` **and** `areaIndex` within the frame's planet, so >1
candidate should not occur. If it does (a tech-required unit with alternative `destroys` sets —
Guardian / Archon, `BLG-BG-070`/`090`), open the existing chooser
(`useChooserStore.open({ candidates, … })`) rather than picking one, per hookup guide §3.5 — and
have the chosen row run the same `withPayment` + `submitDirect` path. Keep the cart rollback
attached to whichever branch resolves.

## 6. The pending unit on the map

New `src/scene/map/tokens/PendingUnitTokens.tsx`, mounted in **`src/scene/map/Planet.tsx`
immediately after `<UnitGroupTokens …>` (today at `Planet.tsx:175`)**, taking the same
`planetId` / `areas` / `world` / `rotationY` / `ownerVisuals` props that surrounding component
already receives — which is exactly what makes the world→local conversion (§5.3) free.

For each `placementStore.pending` entry whose `uiPlanetId` matches, it renders one `<UnitModel>`
at `worldToPlanetLocal(entry.world, world, rotationY)`, **visibly provisional** — reduced opacity
plus a slow emissive pulse — so it never reads as confirmed board state.

Lifecycle honesty, worth writing into the header comment: the entry is removed the moment the
submit **resolves**, not when the re-seeded view is observed to contain the new unit. The repo does
no client-side event folding (hookup guide §2.4); the ~1-RTT re-seed lands immediately after and
renders the real unit from `gameStore`. There may be a one-frame gap. That is the honest,
architecture-consistent behaviour, not a bug to paper over with a matcher that guesses which new
`UnitGroup` corresponds to our command.

**Lifetime — no re-seed subscription needed.** Every pending entry is created and destroyed inside
one awaited `submitBuildPlacement` call (§5.3), so there is no path where a pending unit outlives
its command under normal operation. The only leak is a hard failure mid-await (torn-down session,
navigation), so belt-and-braces: `BuildOverlay`'s unmount effect calls `placementStore.clearPending()`
alongside `buildStagingStore.clear()`. Do **not** add a `gameStore.seed` / `viewSeq` subscription
for this — that would be a second update path of exactly the kind hookup guide §2.4 forbids.

## 7. Mock mode

Recommended: the placement gesture is **live-only**. In mock mode a parking item is not draggable
to the map, and the parking modal shows the same hint style the resource modal uses
(*"unit placement needs a live Build order"*). Rationale: `12-live-map.md` §12.4.2's no-optimism
decision, and hookup guide §3.4's "the mock path must stay untouched" — adding a second
optimistic `gameStore` mutation for a command that has a real path is exactly the pattern that
decision exists to prevent.

Counter-argument, if you'd rather demo without a server: mock mode could drop straight into
`placementStore.pending` and leave it there (no submit). Cheap, self-contained, and it never
touches `gameStore`. Say the word and it's ~10 lines.

Gate the affordance the same way `BuildableUnits` does — `useIsLiveMode() && useBuildableNow(unitDefId)`
— so a parking unit only shows a grab cursor when a `BuildUnit` for it is currently legal
*somewhere*. Per-area legality stays with `AreaMarkers`' `accepts` highlighting.

## 8. Out of scope this iteration: worker and transport placement

The parking space also holds `worker` and `transport` items. They are **different commands** and
neither maps onto a planet-area drop:

| cart kind | command | why not now |
|---|---|---|
| `worker` | `BuildWorkers(order, count, payment)` | no map target — it's a count; workers arrive already-spent in `unavailable`. The natural affordance is a "+/−" on the worker pool, not a map drop. |
| `transport` | `BuildTransport(order, route, payment)` | targets a **route**, not an area. The map already has route snappoints (`RouteMarkers.tsx` registers a `'routeMarker'` `DropTarget` per snap), so this is a real follow-up: resolve against route targets instead of area targets, same submit shape. |

Dragging either to the map is a no-op snap-back in Iteration 4. Say so in the parking modal's
header comment so the next reader doesn't assume it's a bug.

## 9. Files touched

| File | Change |
|---|---|
| `src/state/placementStore.ts` + `.test.ts` *(new)* | drag + pending state, ground ref |
| `src/state/uiStore.ts` | `DropTarget` gains optional `planetId` / `areaIndex` |
| `src/scene/map/AreaMarkers.tsx` | populate the two new descriptive fields |
| `src/scene/map/BuildPlacementLayer.tsx` *(new)* | the in-flight model |
| `src/scene/map/tokens/PendingUnitTokens.tsx` *(new)* | the provisional dropped model |
| `src/scene/Scene.tsx` | mount both |
| `src/scene/map/areas.ts` + `.test.ts` | extract `worldToPlanetLocal` (currently inline in `AreaMarkers`) |
| `src/live/buildDrop.ts` + `.test.ts` | `+ resolveBuildPlacementTarget`; `handleBuildUnitDrop` reuses it |
| `src/live/liveGestures.ts` + `.test.ts` | `+ submitBuildPlacement` |
| `src/live/commandBridge.test.ts` | a case pinning that a `withPayment`-substituted candidate is still the *selected* command (no construction) |
| `src/hud/build/placementDrag.ts` + `.test.ts` *(new)* | `isClickNotDrag`, the release sequence |
| `src/hud/build/ParkingCanvas.tsx` | pointerdown/up + hide-while-dragging |
| `src/hud/build/buildComposition.ts` / `buildStore.ts` + tests | `+ restoreItem` |
| `src/hud/common/Modal.tsx` / `.css` | additive `className` prop; `--placement-drag` modifier |
| `src/hud/build/BuildOverlay.tsx`, `hud/bottom/ResourceSummaryPanel.tsx` | pass the modifier while dragging |

## 10. Boundary check

```
hud/build/placementDrag.ts  →  state/placementStore, state/buildStagingStore,
                               live/buildDrop, live/liveGestures, live/liveReact   ✓ (hud → live, allowed)
scene/map/BuildPlacementLayer, PendingUnitTokens  →  state/placementStore, scene/**  ✓
live/buildDrop, live/liveGestures, live/buildPayment  →  sc-console/core, state/uiStore, live/**  ✓
```

No new `live → scene`, `live → hud`, `console → live`, or `scene|hud → sc-console/core` edges.
Run `src/live/importBoundary.test.ts` after the first cross-directory import lands, not at the end.

## 11. Acceptance

With a live seat, a revealed+executed Build order (a `BuildFrame` open on planet P), and a unit
in the parking space:

1. Press and drag the parked unit → the three modals fade back; the unit's **real model** appears
   on the map under the cursor; legal areas ring-highlight.
2. Release over a legal area of P → the model stays there, provisional; a `BuildUnit` is submitted
   carrying the staged payment.
3. Server accepts → the provisional model is replaced by the real unit on the next re-seed; the
   staged workers now render as **fixed** (`workersPlaced`) badges in the resource modal and can
   no longer be dragged; the resource numbers reflect the deduction.
4. Server rejects (e.g. stage a deliberately wrong payment) → a toast names the rejection, the
   provisional model disappears, and the unit is **back in the parking space at the position it
   was dragged from**.
5. Release over empty space / an illegal area → nothing is sent; the unit is still in the parking
   space.
6. With no `BuildFrame` open, the parked unit is not draggable to the map at all.
7. Mock mode: unchanged in every respect — every pre-existing scene/DnD test passes unmodified.
