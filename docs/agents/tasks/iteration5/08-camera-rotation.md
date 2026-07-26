# 08 — Stream 7: right-drag camera rotation

**New feature, `ui-browser` only, `src/scene/**`.** Independent of every other stream.

## 1. What is being asked for

Press and hold the **right** mouse button and drag: the camera **orbits around the map**, so the
board can be viewed from other angles. The **camera angle itself stays fixed** — the tilt
(`CAMERA_TILT_DEG = 60`) does not change; only the compass direction you look from does.

In camera terms: **azimuth (yaw) becomes user-controllable; polar angle (tilt) and dolly distance
do not change.** The eye keeps orbiting on the same cone around the look-at target.

## 2. Where the constraint currently lives

`src/scene/camera/cameraController.ts` — its header states the current contract in as many words:

> *Fixed-angle contract: the camera orientation NEVER changes. The offset from the look-at target
> to the eye is a constant direction (from the frozen `CAMERA_OFFSET`, which encodes
> `CAMERA_TILT_DEG`); only its length (the dolly distance) varies with zoom.*

and implements it as:

```ts
const offsetDir = new THREE.Vector3(0, CAMERA_OFFSET.y, CAMERA_OFFSET.z).normalize()
```

— computed **once**, at controller construction, and exposed as `readonly offsetDir`. Everything
downstream (`update()`'s eye write, `focusOn`, `panGrab`, `zoomAt`) reads it.

This feature *relaxes* that contract along exactly one axis, and the header comment must be
rewritten to say so precisely — it is the first thing anyone touching the camera reads, and leaving
it claiming "NEVER changes" is how the next bug gets written.

## 3. The change

### 3.1 Controller

```ts
azimuth: number                       // radians, 0 = today's view (looking from +Z)
rotateBy(deltaRadians: number): void  // adds to azimuth, wraps into [-π, π)
resetView(): void                     // azimuth = 0
```

`offsetDir` stops being a construction-time constant and becomes derived: keep the frozen base
direction (`CAMERA_OFFSET`, normalized — the tilt), and rotate it about **Y** by `azimuth` whenever
azimuth changes. Two honest ways to do it; pick one and comment why:

- recompute `offsetDir` inside `rotateBy` (cheap — it happens per pointermove, not per frame), or
- keep `baseOffsetDir` and apply the rotation in `update()`.

Prefer the first: `offsetDir` stays a plain readable vector for every existing consumer, and no
per-frame work is added.

`azimuth` lives in a **ref-like controller field, not React state** — the repo's standing rule
(no `setState` in `useFrame`, no per-pointermove store writes). This is the same reason
`target`/`distance` already live here.

### 3.2 Input — `src/scene/controls/usePanZoom.ts`

Add a right-button drag alongside the existing left-button pan. Three things to get right:

1. **Listen on the canvas element, not through R3F's scene graph.** `usePanZoom`'s pan handler is
   spread onto `<GroundPlane>` and therefore reachable only if no mesh above it called
   `stopPropagation()`. `OrderSlots.tsx:365` stops propagation on `pointerdown` **for any button**,
   so a right-press starting on an order stack would silently never rotate. Install the
   `pointerdown` listener on `gl.domElement` (the same place the wheel listener already lives),
   filtered to `e.button === 2`, and use `window` `pointermove`/`pointerup` for the drag itself —
   the existing pan's own move/up pattern.
2. **Suppress the context menu** on the canvas (`el.addEventListener('contextmenu', e =>
   e.preventDefault())`). There is currently **no** `contextmenu` handler anywhere in `src/` — right
   click today pops the browser menu. Scope it to the canvas element only; the DOM HUD keeps its
   normal right-click.
3. **Precedence.** `UnitGroupTokens.tsx:130` already bails on `e.button !== 0`, so token drags are
   safe. Still bail out of rotation if `useUiStore.getState().drag` is set (a token drag owns the
   pointer), mirroring the pan handler's own guard, and bail while a parking→map placement drag is
   in flight (`placementStore`) for the same reason.

Mapping: horizontal pointer travel → `rotateBy(dx * ROTATE_SENSITIVITY)`. **Vertical travel is
ignored** — that would be tilt, which the request explicitly excludes. Do not add a "just a little
tilt" bonus.

### 3.3 Constants

`src/scene/constants.ts` is **frozen** (cross-cutting world/camera values) — `CAMERA_OFFSET`,
`CAMERA_TILT_DEG` and the distance clamps stay exactly as they are. The new value is
scene-implementation feel, so it goes in `src/scene/sceneConstants.ts`:

```ts
export const ROTATE_DRAG_SENSITIVITY = …   // radians per pixel; tune so a ~full-width drag ≈ 180°
```

That split is the repo's own documented rule ("central constants over magic numbers … scene-local
feel numbers go in `sceneConstants.ts`"), and following it here keeps `constants.ts`'s frozen
status intact.

## 4. What must keep working — verify each, they are not all obvious

| Concern | Expectation | Why |
|---|---|---|
| **Pan** (`panGrab`) | fine at any azimuth | it is grab-the-board: raycasts the ground under the cursor from the **live** camera and keeps that point under the pointer. No screen-axis assumption. |
| **Zoom** (`zoomAt`) | fine | same — zoom-toward-cursor is a ray hit plus a dolly along `offsetDir`. |
| **Planet click-to-focus** (`focusOn`) | fine | operates on the look-at target, not the eye direction. |
| **Token drag & drop** (`useDragToken`, `scene/dnd/hitTest.ts`) | fine | ground-raycast based, `screenToNdc` + the live camera. |
| **Parking→map placement** (`live/buildDrop.ts`, `BuildPlacementLayer`) | fine | ditto — it raycasts through the live camera every `pointermove`. |
| **Camera bounds** (`lib/mapBounds.ts`'s `clampTarget`) | **check** | bounds are an axis-aligned XZ box around the target. Clamping still works, but the *visible* region at 90° differs from at 0°, so the map may feel edge-clamped earlier in one orientation. Acceptable; confirm it is not clamping so hard that a rotated view can't reach a corner planet. |
| **Billboards / screen-facing sprites** | none exist | grepped: no `<Billboard>`, no `lookAt`, no sprites in `scene/**`. Order markers, unit tokens, route markers and the worker quad all lie flat on/near the ground plane, so they rotate with the board — which is correct, they are physical pieces. |
| **Planet face art** | rotates with the board — **intended** | planet names are baked into the texture. Viewed from the side they read sideways, exactly like a real board. Do **not** counter-rotate planets to keep text upright; that would break the illusion the whole map is built on. Say so in the commit message so nobody "fixes" it. |
| **DOM HUD** | unaffected | it is a fixed overlay, not in the scene. |
| **Mock and live mode** | both, identically | this is pure client camera state — no projection, no command, no store outside `scene/`. |

## 5. Two decisions to make

1. **Reset affordance.** A rotated map is easy to get lost in. Recommended: **double-right-click on
   empty map → `resetView()`** (cheap, discoverable-adjacent to the gesture itself), plus a `⟲`
   button in the HUD only if a natural home already exists — do not add a new panel for it.
2. **Persistence.** Recommended: **do not persist** the azimuth. It is a transient viewing
   preference, and a page reload landing at 137° with no memory of why is worse than always
   starting square-on. (The "Map: live/mock" toggle is persisted because it changes *behaviour*;
   this changes only the view.)

## 6. Tests

Follow the repo's preference — pure module + colocated test over a DOM/R3F test:

- Extract the math: `rotateOffsetDir(base: Vector3-like, azimuth: number)` (or reuse the existing
  `rotateY` pattern already in `scene/map/areas.ts`) into `scene/lib/` and unit-test it —
  azimuth 0 is today's vector; ±π/2 swaps the X/Z components with the right sign; **the Y component
  is invariant under every azimuth** (that assertion *is* "the tilt never changes", and it is the
  test that will catch a future regression).
- `rotateBy` wrapping: 2π returns to the start; the value stays in a bounded range rather than
  growing without limit across a long session.
- Sensitivity: a pure `azimuthDelta(dxPixels)` helper, tested for sign (drag right → the board
  turns the way a hand would turn it — pick a direction, assert it, and state the choice in the
  comment; either is defensible, an unstated one is not).

Then one **screenshot** of the map at a non-zero azimuth, committed beside this plan. Three
iterations in a row shipped visual work nobody had looked at; a camera change is exactly that class.

## 7. Documentation to update when this lands

- `cameraController.ts`'s header — rewrite the "fixed-angle contract" paragraph: tilt and distance
  behaviour are unchanged; azimuth is now user-controlled; the eye still orbits one cone.
- `docs/design/ui-design/04-map-viewport.md` — the camera/controls section.
- `docs/design/summarization.md` — the `scene/controls/` and `scene/camera/` folder-map entries, and
  the "Where to look for X" row for "Change pan/zoom feel" (it becomes pan/zoom/**rotate**).
