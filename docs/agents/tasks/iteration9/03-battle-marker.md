# 03 — The battle marker: a spinning icon on the map that opens combat

**The maintainer's ask, verbatim:**

> There is not yet a way to open the actual combat area when combat is happening in the game. Add
> the following: When there is a battle happening, on the main map, over the area where the combat
> is happening, add a spinning 3d combat icon (eg crossed swords). Clicking it or the area opens the
> combat ui.

**This is a planning document, not implementation.** Nothing under `src/` is touched by writing it.
It sits in the `iteration9` plan directory as **doc 03** because it is a live-hookup feature —
finding a battle on the wire and putting a UI element over it — but it is **deliberately decoupled
from `A.1 projectBattle`**, iteration9's largest milestone. §8 is why, and it is the most important
section in this document.

> **STATUS, measured at plan time (re-measured, not quoted from README's stale line).**
> `iteration9`'s **P.1/P.2/P.3 have already landed** on `iteration8`
> (`c5be9f1 refactor(combat): move the wire-shaped types to state/`,
> `6ffc682 feat(projection): map UnitDef.assist`, `b69493d fix(console): CardPlacement literals
> gain faceUp`) — `src/state/combatTypes.ts` exists today (`CombatState` lives there; `git log`
> confirms the move). **`A.1 projectBattle` has NOT landed** — `src/live/projection/` has no
> `battle`-named file (checked by listing the directory). So [`README.md`](./README.md)'s *"STATUS.
> Nothing has been built"* is stale; this is a `CORRECTION`, recorded here rather than re-editing
> that file, since P.1–P.3 are iteration9's own milestones and this doc doesn't own that file.
> Current baseline, re-measured: **206 test files / 4208 tests**, `npm test` green.
> `git -C ../ui-console status` → `main`, clean (**H1** verified — P.1 already merged there, see
> `../ui-console`'s `01ee7ca Merge branch 'fix/card-placement-faceup'`).

**Required reading**, in order: [`README.md`](./README.md) (E1, E2, E8 — the boundary fix, the
no-optimism rule, the fixture-gating decision), [`01-projection-and-commands.md`](./01-projection-and-commands.md)
§A.1 and §A.3 (the `topFrame`-not-`findFrame` correction; the planet-id mapping trap),
[`02-milestones.md`](./02-milestones.md) §E (open/close for real) and §4 (execution), then
`src/live/importBoundary.test.ts` in full — it is the file that makes §3 below non-negotiable.

---

## §1 — How the app learns a battle is in progress, and where

**Measured: this needs almost none of `A.1`.** The full `projectBattle` maps 16 `CombatState`
fields (doc 01 §A.2) — skirmishes, units, hands, modules, the whole board. A marker on the map needs
exactly two: which planet, which area. That is a **different, much smaller projection**, and it
already has a shipped precedent to copy line-for-line:

```ts
// src/live/setupFrameFlow.ts:29-34 — measured, verbatim
export function setupFrameInfo(view: WirePlayerView): SetupFrameInfo | null {
  const top = topFrame(view)
  if (!top || top['@kind'] !== 'SetupFrame') return null
  return { step: top.step, pendingBaseDecisionForMe: top.pendingBaseDecision?.player === view.player }
}
```

**Decision: a new, standalone module, `src/live/projection/battlePresence.ts`.**

```ts
export interface BattlePresence {
  uiPlanetId: string   // engineToUiPlanetId(frame.planet) — see the trap below
  areaIndex: number     // 0-based, as the wire has it — same convention combatTypes.ts uses
}

export function battlePresence(wire: WirePlayerView): BattlePresence | null {
  const top = topFrame(wire)
  if (!top || top['@kind'] !== 'BattleFrame') return null
  const uiPlanetId = engineToUiPlanetId(top.planet)
  if (!uiPlanetId) return null   // unmapped engine planet id — degrade, don't crash (§A.6's rule)
  return { uiPlanetId, areaIndex: top.areaIndex }
}
```

Two things this gets right that a naive version would miss, both already paid for by iteration9's
own measurements:

- **`topFrame`, never `findFrame`.** Doc 01 §A.1's `CORRECTION` (`01-projection-and-commands.md:37-43`)
  is exactly on point: a `BattleFrame` can sit below the stack top while something else (a
  `PendingBattleDecision` chooser, in the cases this repo doesn't build) is open, and every engine
  battle guard keys on stack position 0. `battlePresence` must not light up a marker for a battle
  that is not the thing currently being asked about.
- **The planet id is engine-shaped and must be mapped**, exactly the trap doc 01 §A.3 documents for
  `CombatState.planetId`: `BattleFrame.planet` (`../ui-console/src/core/model/view.ts:230`) is
  snake_case (`antiga_prime`); `scene/map/**` and `AreaMarkers`/`Planet.tsx` key everything on the
  ui/manifest spelling (`antigaprime`). `battlePresence` calls the existing, tested
  `engineToUiPlanetId` (`src/live/projection/planetIdMap.ts:65-67`) and returns `null` on an unmapped
  id — the same "degrade, don't crash" contract `projectView.ts` states for the whole directory,
  reused here rather than re-invented.

**Why not wait for `A.1` and read its `state.planetId`/`areaIndex` fields once they exist?** Because
`A.1` is gated on `P.1` merging to `ui-console` and is ~40% of iteration9's new tests (README's own
budget line). A marker that only needs "is there a battle, and where" would sit idle for the whole of
iteration9's W1–W4 for no reason — the two fields it needs are copy-paste-cheap off the raw frame and
need nothing `A.1` computes (no skirmishes, no units, no redaction). When `A.1` lands,
`battlePresence` and `projectBattle` will independently agree (both read `top.planet`/`top.areaIndex`
off the same frame) — there is no field to reconcile, because this module computes nothing `A.1`
also computes differently.

**`BattleFrame`'s field shape, measured** (`../ui-console/src/core/model/view.ts:225-241`):
`planet: PlanetId`, `areaIndex: number`, `attacker: PlayerId`, `defender: PlayerId` — confirms the
two fields this module reads exist exactly as named, with no redaction concern (they are never
hidden — a battle's location is public information by the engine's own design; contrast the
skirmish contents, which `PlayerView` does redact).

---

## §2 — Where map areas live, and how an area's world position is computed

**Measured, not assumed — this is the exact geometry `BaseMarker`/`AreaMarkers` already use.**

- `src/scene/map/areas.ts:143-149`'s `areaSnappoints(areaCount, discRadius): AreaSnap[]` returns one
  `{ index, local: {x, z} }` per area, **planet-local** coordinates (before the `<Planet>` group's
  own `position`/`rotationY` are applied).
- `src/scene/map/Planet.tsx:77-80` computes `areas` once per planet (`areaSnappoints(planet.areaCount,
  PLANET_DISC_RADIUS)`) and passes it to every per-area child: `<AreaMarkers planetId={planet.id}
  areas={areas} world={world} rotationY={rotationY} />` (`Planet.tsx:122`), and `<BaseMarker
  position={areas[Math.min(base.areaIndex ?? 0, areas.length - 1)].local} .../>` (`Planet.tsx:157`).
- The whole `<group position={[world.x, 0, world.z]} rotation={[0, rotationY, 0]}>` (`Planet.tsx:102-105`)
  carries every child's planet-local `{x, z}` into world space for free — a child mounted **inside**
  `<Planet>` never needs `planetLocalToWorld` itself (that helper exists only for `AreaMarkers`'
  registered `DropTarget.worldAnchor`, which must be in world space for the drop-target registry;
  `areas.ts:116-123`).

**"Over," given a defined height.** `TOKEN_Y = 0.22` (`sceneConstants.ts:42`, "just above the
0.2-high disc top") is the plane every flat token (area ring, base square, order hexagon) sits on.
`DRAG_LIFT_Y = 1.2` (`sceneConstants.ts:35`) is the established "floats clearly above the board"
height a currently-dragged piece uses (`SetupCarriedPiece.tsx:118`, `DragLayer.tsx:49`,
`BuildPlacementLayer.tsx:49`). The marker needs its own, higher constant — reusing `DRAG_LIFT_Y`
verbatim would let a persistent battle marker visually coincide with a transient drag ghost in the
same area, which is confusing on the one board state where both can be true at once (someone
dragging a unit while a battle sits on a neighbouring or even the same area). **Decision:
`BATTLE_MARKER_Y = DRAG_LIFT_Y + 0.4` (1.6)** — clearly above the drag-lift plane, on the same
constant-with-a-comment convention `baseMarkerGeometry.ts` and `sceneConstants.ts` both use.

---

## §3 — Which store carries the battle location, and the import boundary

**Two different stores for two different modes, gated exactly like every existing per-area hook —
never one store doing both jobs.**

- **Live:** nothing is stored at all — `battlePresence(wireView)` (§1) is recomputed on every render
  from `useLiveStore((s) => s.wireView)` (`src/live/liveStore.ts:27`), the same "derive, don't cache"
  discipline `useOverlayPage`/`useBuildSpecialOrderInfo` already follow
  (`src/live/liveReact.ts:198-203`, `:215-219`).
- **Mock:** `src/state/combatTypes.ts:258-262`'s `CombatState.planetId: string` /
  `areaIndex: number`, read off `useCombatStore` (`src/state/combatStore.ts`). **Not**
  `combatStore.open`. `close()` is documented to leave everything but `open` untouched
  (`combatStore.ts:154-158`: *"`open = false`. Nothing else is cleared"*), so `planetId`/`areaIndex`
  stay populated after the debug viewport is dismissed — which is exactly the signal a "there is
  still a battle here, minimized" marker needs, and exactly why reading `open` instead would be
  wrong: it would make the marker disappear the moment a reviewer closes the window they used to
  inspect the "battle." `EMPTY_COMBAT_STATE.planetId = ''` (`combatStore.ts:112`) is the untouched
  sentinel — `planetId !== ''` is the whole test.

**Import boundary, checked against `src/live/importBoundary.test.ts` directly, not assumed:**

- `battlePresence.ts` lives in `live/projection/**`. It returns a bespoke two-field interface, never
  `CombatState` — so it needs **none** of README **E1**'s fix. `classify()`
  (`importBoundary.test.ts:55-71`) never even sees a `hud/**` specifier from this file.
- The new hook (§6) lives in `src/live/liveReact.ts`, which already imports
  `useCombatStore` for other purposes precedent-wise (`state/**` is an allowed edge from `live/**` —
  E1's own argument, `README.md:120-125`: *"`state/**` is not scanned by either boundary test…
  `live/** → state/** is an allowed edge — and an already-used one`"*).
- The rendering side (`BattleMarkerToken`, `BattleAreaMarker`) lives in `scene/map/**`, which the
  phase-wide rule (`importBoundary.test.ts:113-129`) forbids from importing `sc-console/core`
  **directly** — satisfied, because `scene/map/**` never touches the wire type; it only calls the
  hook in `live/liveReact.ts`, exactly the allowed `scene/hud → live` arrow the file's own trailing
  comment names (`importBoundary.test.ts:108-112`).
- `scene/map/**` importing `state/combatStore.ts` directly (for the click handler, §7) is **also**
  already-precedented: `AreaMarkers.tsx:15` imports `useGameStore` from `state/gameStore`,
  `RouteMarkers.tsx:39-40` imports both `useGameStore` and `useUiStore`. No new edge class.

**One edge this feature does NOT need and must not add:** `scene/map/**` importing anything under
`hud/combat/**` (the fixture, `CombatState` the type, `combatStore`'s action signatures beyond
`setState`). There is no enforced test for `scene → hud` today (measured: zero existing hits,
`grep -rn "from '\.\./\.\./hud\|hud/combat" src/scene` returns nothing) — which makes it an
*unenforced* boundary, not a nonexistent one. §7 explains exactly why the click handler never needs
to cross it.

---

## §4 — Hover/click precedent, and the one to copy

**Named, per H4's review-gate requirement.** Three real precedents exist for "a small 3D token on
the map that reacts to click, positioned per-area, and must not fight the gestures already running
on the same board":

| Precedent | What it does | File:line |
|---|---|---|
| `AreaMarkers.tsx`'s `AreaDropTarget` | Per-area ring; `onClick` attached **only in live mode**, `e.stopPropagation()` inside the handler | `AreaMarkers.tsx:165-176` |
| `RouteMarkers.tsx`'s marker `<group>` | `onPointerDown` (`e.stopPropagation()`, guards `e.button !== 0`) **and** a separate `onClick`, live-gated the same way | `RouteMarkers.tsx:185-202` |
| `BaseMarker.tsx` | `onPointerDown` starts a live-only drag, `e.stopPropagation()` so it "does not start a pan / planet focus" | `BaseMarker.tsx:94-101` |

**The one to copy: `RouteMarkers.tsx`'s shape** (a marker with both a stop-propagating
`onPointerDown` **and** a separate `onClick`), because the battle marker, like a route marker, is not
itself a drop target and never registers with `useRegisterDropTarget` — it is a bare clickable token,
which is what `RouteMarkers`' `<group onPointerDown={...} onClick={...}><RouteMarkerToken/></group>`
already is. `AreaDropTarget`'s shape is the wrong one to copy verbatim: that component also
registers a `DropTarget` and computes `highlight` from four different live drag hooks — none of
which the battle marker needs, and copying that shape would mean the milestone has, per **D2**
(`../iteration8/README.md:117-136`), started reaching toward `uiStore.dropTargets` for something that
was never a drop target.

**A hazard neither precedent needed to solve, because none of them sits at a NEW, higher Y over an
EXISTING clickable area anchor:** see **H-N1** in §Hazards.

---

## §5 — The icon: what exists, and what has to be built

**Checked, exhaustively.** `public/assets/markers/**` (`bases/`, `buildings/`, `modules/`, `orders/`,
`planetary/`, `special/`, `workers/`) and `public/assets/models/**` (`coin8.obj`, `hexagon.obj`,
`square.obj`, `Trapezoid.obj`, `WorldLRD.obj` and its seven siblings, `units/*.obj`) — **nothing
resembling a weapon, a sword, or a generic "combat" icon exists anywhere in this repo's asset tree.**
The closest thing, `markers/special/`, holds only transport art and a worker icon.

**Iteration 8 README's Decision D5 forbids sourcing, generating, or committing new stock art**
(`../iteration8/README.md:207-213`: *"No stock image is sourced, generated, or committed"*), and
that decision's own justification — a placeholder that says so, one prop that swaps it later — is
the model to follow here too.

**Decision: build it from THREE primitives, entirely in JSX, no textures, no loaded geometry.**
This is strictly *less* machinery than `BaseMarker`/`RouteMarkerToken` (both load an `.obj` +
texture); it is closer to `AreaMarkers`' inline `<ringGeometry>`/`<meshBasicMaterial>` shape, one
level up in complexity. Concretely, in a new `BattleMarkerToken.tsx`:

- Two crossed **blades**: `<boxGeometry args={[BLADE_LENGTH, BLADE_THICKNESS, BLADE_THICKNESS]}>`,
  one rotated `+Math.PI / 4` about Z, one `-Math.PI / 4`, both centred at the group origin — an X in
  the local XY plane (blades standing vertical, since Y is up).
- Two small **crossguards**: a short, thin box on each blade, perpendicular to its length, offset
  ~30% along from the crossing point — enough for the silhouette to read as *swords*, not two crossed
  sticks.
- Material: `MeshStandardMaterial`, blades a cool steel tone (`#c9d1dc` — reusing
  `ROUTE_MARKER_COLOR`'s own value, `sceneConstants.ts:146`, for palette consistency with the rest of
  the map's metal tokens), crossguards a warm accent (`#d84a3a`) so the icon reads as *alert*, not as
  another neutral route/order token.
- All constants — `BLADE_LENGTH` (≈ `PLANET_DISC_RADIUS * 0.22`, the same order as
  `UNIT_MODEL_HEIGHT`, `sceneConstants.ts:54`), `BLADE_THICKNESS`, guard proportions — live in
  `battleMarkerGeometry.ts` as the file's own small "tuning surface," `baseMarkerGeometry.ts`'s own
  convention (`BASE_MARKER_SIZE`'s comment: *"THE ONE KNOB for the marker's on-board size"*).

**Say plainly: this will look rough.** Two crossed boxes with stub crossguards reads as "an X with
handles," not a rendered sword asset — closer to a wireframe glyph than to the game's unit models.
That is the honest state of it, and it is the repo's own convention to say so rather than to spend
budget polishing primitive geometry into something a real asset should be. If the maintainer wants a
proper model later, the swap is the same one-prop shape D5 used for the backdrop: this plan does not
block that.

> **CORRECTION (iteration8, post-playtest maintainer feedback — the icon shape above is
> superseded).** The maintainer looked at the shipped marker and said, verbatim: "The swords are
> pointing sideways instead of up. Put a bit more effort in designing them (they look very
> barebones, make them more beautiful, maybe add some blue glowing or so)." Both complaints trace
> to real, measured problems with the shape §5 describes above, not to a rendering bug:
>
> - **"Sideways instead of up."** The shipped `rotationZ = ±π/4` tilts each blade EXACTLY halfway
>   between "flat along local X" (0°) and "standing up along local Y" (90°) — the maximum possible
>   ambiguity between the two readings, on a camera (`CAMERA_TILT_DEG = 60`) that looks down at the
>   board from a steep, closer-to-top-down elevation where a 45°-off-horizontal bar reads as
>   "leaning/lying flat," not "pointing up."
> - **"Barebones."** Four flat, paper-thin boxes (two blade-boxes, two crossguard-boxes), all the
>   same `MeshStandardMaterial` shape, no taper, no grip, no pommel, no glow at rest.
>
> **Fixed in `battleMarkerGeometry.ts`/`BattleMarkerToken.tsx` directly — read those two files'
> headers for the full derivation, not this note.** Summary: each sword's tilt is now
> `±SWORD_SPLAY_RAD` (`π/8`, HALF the old `π/4`), so the vertical component of each blade's own
> axis dominates the horizontal one instead of splitting it 50/50. Each "sword" is five primitives
> (tapered `cylinderGeometry` blade, `coneGeometry` tip, `boxGeometry` guard, `cylinderGeometry`
> grip, `sphereGeometry` pommel) laid out so the blade/tip sit at positive local y (tip up) and the
> grip/pommel at negative local y (butt down), crossing near the lower third
> (`CROSS_FRAC = 0.33`) — still THREE.js primitives only, per D5, no new asset. A shared, flat
> `torusGeometry` halo (always face-on to a mostly-downward camera, since it lies in the XZ plane
> and is rotationally symmetric about the very axis the marker spins on) carries a `useFrame`-driven
> blue pulse (ref-mutated `emissiveIntensity`, never React state) for the "blue glowing" ask; the
> blades/fittings also carry a baseline (non-zero, at-rest) emissive lift, not only a hover one.
> This plan doc's own §5 code sketch (four boxes, `rotationZ = ±π/4`, hover-only glow) no longer
> matches the checkout — the code wins (H6).

> **CORRECTION (iteration8, second post-playtest maintainer pass — two further tweaks on top of
> the redesign above).** After the shape fix shipped, the maintainer looked again and said,
> verbatim: *"Make the swords a bit larger. Make the general area around the swords clickable to
> open the combat ui — not just exactly the asset (it's hard to click while rotating)."* Both are
> implemented directly in `battleMarkerGeometry.ts`/`BattleMarkerToken.tsx` — read those two files'
> headers for the full derivation, not this note. Summary:
>
> - **Larger.** `SWORD_LENGTH` moves from `PLANET_DISC_RADIUS * 0.22` (which matched
>   `UNIT_MODEL_HEIGHT`'s own fraction) to `PLANET_DISC_RADIUS * 0.27` — about a 23% increase in
>   every linear dimension, a deliberately modest step ("a bit larger," not "huge"). Every other
>   part is defined as a fraction of `SWORD_LENGTH` (or a `CROSS_FRAC`-split span of it), so this
>   one-constant change scales the whole silhouette uniformly.
> - **A forgiving hit area.** The pickable surface used to be exactly the union of the ten thin,
>   SPINNING sword-part meshes — the actual cause of "hard to click while rotating." A new
>   `BATTLE_MARKER_HIT_PROXY` (`battleMarkerGeometry.ts`) is a single large sphere
>   (`SWORD_LENGTH * 0.85` radius, clearing the swords' own farthest reach — the tip apex at
>   `(1 - CROSS_FRAC) * SWORD_LENGTH` — by a comfortable margin) centered on the crossing point.
>   `BattleMarkerToken.tsx` renders it as a SIBLING of the spinning `<group ref={groupRef}>`, never
>   a child of it, so the spin's `useFrame` callback (which writes exactly `groupRef.current`/
>   `haloMatRef.current` and nothing else) structurally cannot touch it — the proxy never rotates.
>   Material: `meshBasicMaterial` with `transparent`/`opacity: 0`, NO `alphaTest`,
>   `depthWrite={false}` — the identical recipe `src/hud/combat/CombatSkirmishClickTargets.tsx`
>   already uses for the same doc 08 §5.3 reason (`transparent` + a hard `alphaTest` discards every
>   fragment and makes a mesh both invisible AND unpickable; `Mesh.raycast()` gates only on
>   `object.visible`, never on opacity, so `opacity: 0` alone stays fully hit-testable). Ownership:
>   `BattleMarkerToken` renders the proxy (it is rendered geometry, gated by the same
>   `if (!active) return null` as everything else in that component) but adds NO click handling of
>   its own — a hit on the proxy bubbles to `BattleAreaMarker.tsx`'s existing
>   `onPointerDown`/`onClick` exactly the way a hit on a sword mesh always has, so H-N1's
>   double-`stopPropagation()` guard (§7 below) needed no changes, only a wider surface feeding it.
>   The MK.4 file-ownership row's "no click handling" phrase still holds under this reading: the
>   proxy is a rendered shape, not an event handler.

---

## §6 — The spin: driven by `useFrame`, never `setState`

**The repo's standing rule, restated exactly**: *"no `setState` in `useFrame`, and no per-frame React
state"* (`docs/design/ui-design/15-combat-viewport.md:217`, of `combatPan.ts`'s `panX` ref). The
precedent to copy is `OrderSlots.tsx`'s flip animation, which is closer to this feature's shape than
`combatPan.ts` (a continuous external-input value) because both are **self-driven, ref-owned,
unconditional per-frame motion** with no external input to track:

```ts
// src/scene/map/tokens/OrderSlots.tsx:369-405 — measured pattern, condensed
const meshRef = useRef<THREE.Mesh>(null)
useFrame((_, delta) => {
  const mesh = meshRef.current
  if (!mesh) return
  // ...mutates mesh.quaternion directly, never a React state setter...
})
```

**Decision: `BattleMarkerToken` holds a `groupRef = useRef<THREE.Group>(null)` and a single**
```ts
useFrame((_, delta) => {
  if (groupRef.current) groupRef.current.rotation.y += BATTLE_MARKER_SPIN_RAD_PER_SEC * delta
})
```
**and nothing else** — no state, no store, no prop drives the rotation. `BATTLE_MARKER_SPIN_RAD_PER_SEC
= Math.PI / 2` (one full turn every 4s — a readable, non-frantic spin) lives in
`battleMarkerGeometry.ts` beside the other tuning constants. The component's `active`/`hovered` props
(from its parent, §7) only ever gate **visibility** and **material emissive intensity** (the
`OrderSlots.tsx:424-431` "a slight emissive lift marks the top token as clickable" precedent, reused
for hover) — never the rotation itself, so toggling hover can never introduce a state-driven jump in
spin speed.

**Test technique to cite, not reinvent:** `CombatDragGhost.test.tsx`'s own header names the pattern —
*"`useFrame` CAPTURES the callback so the test can invoke it on demand"* — mock `@react-three/fiber`'s
`useFrame` to capture the callback, invoke it once with a fixed `delta`, and assert
`groupRef.current.rotation.y` advanced by exactly `BATTLE_MARKER_SPIN_RAD_PER_SEC * delta`. This is
the acceptance line for **MK.4** below.

---

## §7 — "Clicking it or the area": what's already clickable, and the collision it creates

**Are areas already clickable? Yes, in live mode only.** `AreaMarkers.tsx:175`:
`onClick={live ? onAreaClick : undefined}` — a click on the area's flat ring submits a `PlaceOrder`
chooser (`handleSetupAreaClick`, doc 03 §6.1 of iteration7's plan). In mock mode the ring has no
`onClick` at all. **This is a real, live, load-bearing gesture the marker must not break.**

**H-N1 — the collision this plan must guard against, and it is new (not in H1–H8 or H9–H13):** the
battle marker (§2, `BATTLE_MARKER_Y = 1.6`) and the area's own click-to-place-order ring
(`TOKEN_Y = 0.22`) are **siblings** inside the same `<Planet>` group, along the same vertical column,
both potentially intersected by one raycast. React-three-fiber does not stop at the nearest hit by
default — every intersected object along the ray receives the event unless one of them calls
`e.stopPropagation()`. A battle marker mounted without that call would, in live mode, **also**
trigger `AreaDropTarget`'s `onAreaClick` underneath it — submitting a `PlaceOrder` the user never
asked for, the instant they click the battle icon.

**Decision, following `RouteMarkers.tsx:185-202`'s exact shape:** `BattleAreaMarker`'s per-marker
`<group>` gets **both** `onPointerDown={(e) => e.stopPropagation()}` (to stop `Planet.tsx:86-99`'s
own pointerdown/pointerup travel-distance click-to-focus logic, which listens on the parent group)
**and** its own `onClick` handler that also calls `e.stopPropagation()` before doing anything else.
Both stops are required — one blocks the sibling ring's `onClick`, the other blocks the ancestor
group's synthesized click. This is not new machinery; it is the same double-stop
`OrderSlots.tsx:417-420`'s top token already performs for an unrelated reason (not fighting the
planet's own focus click), reused here for a new reason (not fighting the area ring's `PlaceOrder`
click).

**Does the marker register as a drop target, touch `cameraRegistry`, or touch `uiStore.dropTargets`?
No — and this is D2's warning, satisfied by construction, not by care.** The marker is never dragged
and never a drag destination; it has no `useRegisterDropTarget` call and needs none. `../iteration8/README.md:117-136`'s
warning is specifically about a *second canvas* or a *second flat map of drop targets* — neither
exists here. This feature adds exactly one clickable, non-registering token, the same category
`RouteMarkers`' marker `<group>` already is.

**What the click does — deferred to §8, because the honest answer depends on it.**

---

## §8 — ⚠ The honesty problem: sequencing the click against `projectBattle`

**This is the central decision of the plan.** Restated precisely: `battlePresence` (§1) can
**truthfully** tell the marker *"there is a battle at (planet, area)"* today, with zero dependency on
`A.1`. But **what happens when it's clicked** is a different question, and the three options from the
brief are not equally honest at every point in iteration9's timeline.

**Why "open `EXAMPLE_BATTLE` when clicked, in live mode" is disqualified outright.** The fixture is
Tarsonis, area 0, Arcturus Mengsk vs. Aldaris, hard-coded rosters (doc 15.6). A real battle at, say,
Antiga Prime area 2 between two different players would open a viewport captioned and populated as if
it were Tarsonis — not "the same shape, different data," but **a different battle entirely**,
presented as the one the marker just claimed to be standing over. This is exactly the class README
D5's honesty convention exists to prevent, one level more severe: D5's backdrop placeholder is
honestly labelled fake data standing in for a real background; this would be **real-looking but
wrong** game state, which is worse than an admitted placeholder.

**Why "wait for the whole of `A.1`+`E.1`+`E.2` before writing a single line of this plan" is also
wrong.** `A.1` is gated on `P.1` (already done) and is the largest single milestone in iteration9. A
marker that only needs two integers (§1) sitting idle behind that whole milestone wastes the one
thing this feature doesn't actually need.

**Decision: split the feature at exactly the seam the dependency actually falls on — visibility vs.
click — and ship them as two milestones with a real wave gap between them, not a manual toggle:**

1. **Ships now, independent of `A.1`.** The marker's **visibility**, **position**, and **spin** are
   fully truthful today: `battlePresence` reads only `topFrame(wire).planet`/`.areaIndex`, both
   public, redaction-free fields on the real wire type (§1) — nothing about this is provisional or
   fabricated. **In live mode, the marker renders with NO click handler at all.** This is not a
   disabled affordance — it is the established repo idiom for "not yet interactive": *"a card back
   gets no handler at all, not a disabled one — it has no identity to preview"*
   (`docs/design/ui-design/15-combat-viewport.md:454`, `CombatCardSlots.tsx`'s hover/lock trigger)
   and *"with an empty `legal`, no tile … attaches an `onPress` at all"*
   (`02-milestones.md:489`, **B.4**'s acceptance line). A marker with no handler cannot lie by
   opening the wrong thing, and a maintainer who clicks it and gets nothing reads correctly as "not
   wired yet," never as "broken."
2. **In mock mode, the click IS wired, from day one, and is fully honest.** §3 established that the
   mock signal (`combatStore.planetId !== ''`) can only ever be true after the maintainer's own debug
   action seeded it — there is no server, so there is no "real" battle to misrepresent; the marker's
   click simply reopens exactly the fixture the maintainer themselves loaded (§9).
3. **The live click is a second, small milestone (**MK.6**), sequenced to land only after
   iteration9's `A.1` (`projectBattle`) and `E.1`/`E.2` (`CombatViewport` mounts
   `useCombatLifecycle`, `02-milestones.md:145-187`) merge.** At that point the click becomes
   trivial and needs **no new guard logic**: `useCombatLifecycle`'s own contract is *"reseeds on
   every accepted frame, not only the transition"* (`02-milestones.md:169-172`) — so by the time a
   real battle marker is visible in live mode, `combatStore` has **already** been populated
   truthfully by the observer, unconditionally, before the marker is even clickable. MK.6's entire
   diff is: attach `onClick` in live mode too, calling the exact same reopen call mock mode already
   uses (`useCombatStore.setState({ open: true })`, §9) — never a value-matching guard, because
   `useCombatLifecycle`'s unconditional-overwrite contract is what makes the store trustworthy the
   moment the marker exists, not a coincidence to be defended against.

**Stated as risk, not swept under the rug:** between now and `A.1`/`E.1`/`E.2` landing, a maintainer
who sees the marker spinning during a real live game and clicks it gets **nothing** — not even a
tooltip. That is a real, if minor, UX gap, and it is the honest price of not fabricating a battle.
§Hazards' **H-N2** names it explicitly so a future milestone doesn't quietly "fix" it by reaching for
`EXAMPLE_BATTLE` as a stopgap.

---

## §9 — Demoing without a server

**No new debug-menu affordance is required.** `TopBar.tsx`'s existing "Open combat view" item already
does exactly the seeding this feature's mock path needs:

```ts
// src/hud/top/TopBar.tsx:79-85 — measured, verbatim (openDebugFixture)
function openDebugFixture(fixture: CombatState): void {
  if (lastFixtureRef.current === fixture) {
    useCombatStore.setState({ open: true })   // reopen without reseed
  } else {
    ...
    useCombatStore.getState().openCombat(fixture)   // full reseed
  }
}
```

Clicking **"Open combat view"** calls `openCombat(EXAMPLE_BATTLE)`, which sets
`planetId: 'tarsonis'`, `areaIndex: 0` (`EXAMPLE_BATTLE`'s own fixture literal,
`fixtures/exampleBattle.ts:176`) and `open: true`. Clicking the viewport's back button then calls
`close()`, which — per §3 — leaves `planetId`/`areaIndex` populated. **At that point, without any
code this plan adds to `TopBar.tsx`, `combatStore` already truthfully says "there is a (fixture)
battle at Tarsonis area 0," which is precisely the state `useBattleAreaMarker`'s mock branch reads.**

**The demo script, once this plan ships:** open the debug menu → "Open combat view" → close the
modal with the back button → look at Tarsonis on the map → area 0 now shows a spinning crossed-swords
icon → click it (or the area) → the viewport reopens, state preserved, via the exact same
`setState({ open: true })` reopen path the menu item itself uses on a second click. This is fully
offline, needs no Java server, and exercises the entire mock-mode code path this plan adds.

**Reuse, stated explicitly (H4):** the marker's mock click handler calls
`useCombatStore.setState({ open: true })` directly — the **same** call `TopBar.tsx:83` already makes
for its own reopen case, not a new store action, not a duplicated `openCombat` call, and not a
bespoke "peek" mechanism. A milestone that adds a new `combatStore` action for this (`openFromMarker`,
`reopen`, etc.) has failed the reuse check.

---

## File ownership — one owner per file

| File | Owner | Notes |
|---|---|---|
| `src/live/projection/battlePresence.ts` (+test) | **MK.1** | New. Pure; no React, no THREE, no store. |
| `src/scene/map/tokens/battleMarkerGeometry.ts` (+test) | **MK.2** | New. Pure geometry constants + `battleMarkerPosition`, mirrors `baseMarkerGeometry.ts`'s shape exactly. |
| `src/live/liveReact.ts` | **MK.3** | Append-only headed section (the file's established multi-owner convention — see iteration9 doc 02's own **A.4** row). Adds `useBattleAreaMarker(uiPlanetId, areaIndex): boolean` only; touches no existing export. |
| `src/scene/map/tokens/BattleMarkerToken.tsx` (+test) | **MK.4** | New. Dumb renderer: `active`/`hovered` props in, geometry + spin out. No store, no hook, no click handling — those live one level up. |
| `src/scene/map/BattleAreaMarker.tsx` (+test) | **MK.5**, amended by **MK.6** | New. Composition: iterates `areas`, calls `useBattleAreaMarker` per index, renders `<BattleMarkerToken>`, owns the click/stopPropagation wiring. **The one file with two owners, deliberately** — MK.6 only ever *adds* the live-mode `onClick` branch once its external dependency (iteration9 `A.1`+`E.1`/`E.2`) exists; it changes nothing MK.5 built. Same category as iteration9's own `state/combatTypes.ts` two-owner row (`02-milestones.md:244`). |
| `src/scene/map/Planet.tsx` | **MK.5** | **One line only**: `<BattleAreaMarker planetId={planet.id} areas={areas} />`, mounted beside the existing `<AreaMarkers .../>` call (`Planet.tsx:122`). No other line in this file changes. Mirrors **C.1**'s "also edits one file outside its own, and that's the only one" precedent (`../iteration8/08-execution-guide.md:130`). |

**Not on this list, and therefore not touched:** `state/combatStore.ts`, `state/combatTypes.ts`,
`hud/combat/**` (any file), `hud/top/TopBar.tsx`, `scene/map/AreaMarkers.tsx`,
`scene/dnd/**`, `live/cameraRegistry.ts`, `state/uiStore.ts`. If an implementing agent finds itself
editing one of these, stop — either this doc is wrong (write a `CORRECTION` block in the same
commit, **H6**) or the milestone has grown past its brief.

---

## Milestones, waves, and sequencing against iteration9

```
Wave 1  MK.1 battlePresence          ┐  2 agents, fully parallel, no shared file,
        MK.2 battleMarkerGeometry    ┘  no dependency on each other or on iteration9's A.1

Wave 2  MK.3 useBattleAreaMarker hook   (needs MK.1)         ┐  2 agents, parallel —
        MK.4 BattleMarkerToken          (needs MK.2)         ┘  MK.3 and MK.4 share no file

Wave 3  MK.5 BattleAreaMarker + Planet.tsx mount   (needs MK.3 + MK.4)   — 1 agent

        ⚑ SHIP HERE. The marker is live, visible, correctly positioned, spinning, and fully
          clickable in mock mode. Live-mode visibility is truthful; live-mode click is absent
          (§8), not broken.

── external gate ──────────────────────────────────────────────────────────────────────────
        iteration9's OWN wave graph runs independently: W0 (done) → W1 A.1 projectBattle →
        W3 E.1 CombatViewport mounts useCombatLifecycle / §E.2's observer → W4 live smoke run
        (02-milestones.md:280-313). MK.6 does not block any of it and is not blocked by
        anything except A.1 + E.1/E.2 landing.
── external gate ──────────────────────────────────────────────────────────────────────────

Wave 4  MK.6 live click (amends BattleAreaMarker.tsx only)   — 1 agent, after iteration9's
        A.1 + E.1/E.2 merge. Small: one `onClick` branch, one test.
```

**This plan does not add a row to iteration9's own wave diagram** (`02-milestones.md:280-313`) —
Waves 1–3 run entirely alongside iteration9's P/A/B/X waves with zero file overlap (verified against
`02-milestones.md`'s own file-ownership table, §4.1: none of that table's rows match this plan's
files). MK.6 is the only milestone with a real cross-plan dependency, and it is a dependency **edge**,
not a shared file — safe to schedule whenever iteration9's closing phase begins.

---

## Milestone acceptance criteria (doc 07 §3 style — one testable line each, behaviour not literals)

| # | Milestone | Acceptance |
|---|---|---|
| **MK.1** | `battlePresence` | Returns `null` for a wire view whose top frame is not a `BattleFrame` (mirrors `setupFrameFlow.test.ts`'s `wireViewWithFrame` helper, `setupFrameFlow.test.ts:7-10`). Returns `null` for a wire view where a `BattleFrame` exists **below** stack position 0 (the `topFrame`-not-`findFrame` negative control, doc 01 §A.1). Returns the correctly-mapped `{ uiPlanetId, areaIndex }` for a **non-Tarsonis, non-zero** case (e.g. `planet: 'antiga_prime', areaIndex: 2` → `{ uiPlanetId: 'antigaprime', areaIndex: 2 }`) — a suite that only ever exercises the identity-spelled case proves nothing about the mapping. Returns `null` for an unmapped engine planet id, asserted **not to throw**. |
| **MK.2** | `battleMarkerGeometry` | `battleMarkerPosition(local, y)` returns `[local.x, y, local.z]` for at least two distinct, non-origin `local` inputs. A single invariant test asserts `BATTLE_MARKER_Y > DRAG_LIFT_Y` (imported, not hand-copied) — the reason §2 gives for the constant, pinned so a future retune can't silently collide the two heights. |
| **MK.3** | `useBattleAreaMarker` | Mock branch: with `!useIsLiveMode()`, returns `true` iff `combatStore.planetId === uiPlanetId && combatStore.areaIndex === areaIndex`; `false` for `EMPTY_COMBAT_STATE`'s defaults (`planetId: ''`). Live branch: returns `true` iff `battlePresence(wireView)` resolves to the exact `(uiPlanetId, areaIndex)` pair asked for; `false` when `wireView` is `null`, when the battle is at a *different* area index on the *same* planet (an asymmetric non-identity case — not just "any other planet"), and when only mock-mode `combatStore` state exists. The selector reads two **primitive** store fields, never returns/derives a fresh object per call (**H3**'s discipline, applied preemptively). |
| **MK.4** | `BattleMarkerToken` | Capturing the `useFrame` callback (the `CombatDragGhost.test.tsx` technique) and invoking it once with a fixed `delta` advances `groupRef.current.rotation.y` by exactly `BATTLE_MARKER_SPIN_RAD_PER_SEC * delta` — proving the spin is ref-driven, not React-state-driven (no `act()`-triggered re-render is needed for the rotation to change). Renders nothing when `active` is `false`. `hovered` changes only the material's `emissiveIntensity`, never the rotation speed (a colocated test asserts the same rotation delta under both hover states). |
| **MK.5** | `BattleAreaMarker` + mount | With `combatStore.planetId === planet.id` for exactly one area index, exactly one `<BattleMarkerToken active>` renders among the planet's areas — not zero, not more than one. A synthesized click on the marker in mock mode calls `useCombatStore.setState({ open: true })` and **does not** also fire `AreaMarkers`' `onAreaClick` (asserted by spying on `handleSetupAreaClick` and proving it was not called — the **H-N1** regression guard). `Planet.tsx` renders byte-identically (snapshot) when no battle exists anywhere. |
| **MK.6** | Live click | Deferred until iteration9's `A.1`+`E.1`/`E.2` merge. Acceptance: in live mode, with the marker visible (`useBattleAreaMarker` true), a click calls `useCombatStore.setState({ open: true })` and **no other** store or `combatStore` action (spy-based, mirroring iteration9's own **B.2** acceptance line, `02-milestones.md:487`); the click never constructs a `CombatState` or calls `openCombat` directly — the observer is the only writer, per **H9**. |

> **CORRECTION (MK.6, implementation time).** §8 point 3's dependency check confirmed against the
> checkout, not assumed: `useCombatLifecycle` (`live/liveReact.ts:855-877`) is mounted unconditionally
> in `CombatViewport` (`CombatViewport.tsx:125`, above its own `if (!open) return null`), and
> `CombatViewport` is itself mounted unconditionally in `HudOverlay.tsx:104` — so the lifecycle really
> does run, and really does reseed `combatStore` from `projectBattle`, on every accepted frame
> regardless of `open`, exactly as §8 assumed. **What the live click is actually for, read off the
> effect's own deps (`[live, wireView, catalog]`, `liveReact.ts:876`):** the effect only re-runs when
> `wireView`'s identity changes, i.e. once per accepted frame. If the player closes the viewport
> (Escape / back button → `combatStore.close()`) while the SAME `BattleFrame` is still current,
> `wireView` has not changed, so the effect does not re-run and the viewport stays closed until the
> NEXT frame lands — even though the marker (which reads `battlePresence(wireView)` directly, not
> `combatStore.open`) is still visible the whole time. The click's genuine job is reopening exactly
> that gap; the lifecycle does not self-heal it. This matches §8's own prediction; no correction to
> the mechanism itself.
>
> One small deviation from the literal wording "attach `onClick` in live mode too": rather than
> keeping `onClick = live ? liveHandler : mockHandler` (two identical closures), the shipped
> `BattleAreaMarker.tsx` collapsed `onClick` to a single unconditional handler — mock and live now
> call the exact same `useCombatStore.setState({ open: true })` line, since MK.6 confirmed there is no
> behavioral difference between the two branches once the honesty gate closes. `useIsLiveMode()` is no
> longer imported in this file (it had no other use). Acceptance is unaffected: the live branch still
> calls only `setState({ open: true })`, still never constructs a `CombatState`/`openCombat`, still
> stops propagation first.

> **CORRECTION (MK.5, implementation time).** The MK.5 acceptance line's literal phrase — *"`Planet.tsx`
> renders byte-identically (snapshot) when no battle exists anywhere"* — reads as "mount the real
> `<Planet>` and snapshot it." Measured against the actual checkout: `Planet.tsx` renders
> `<PlanetModel>` (`tokens/PlanetModel.tsx`), whose `useWorldModel` calls `@react-three/fiber`'s
> `useLoader(OBJLoader, url)` and Suspends — there is no real R3F `<Canvas>`/reconciler in this
> repo's test harness (`globals: false`, no `@testing-library`, no WebGL, per the plan's own test
> idiom), so mounting `<Planet>` through plain `react-dom` would hang or throw on the OBJ load, not
> prove anything about the battle marker. No existing test in the repo mounts `<Planet>` at all
> (checked: no `Planet.test.tsx` exists, and `grep -rl "from '.*/Planet'" src --include=*.test.tsx`
> returns nothing) — there was no working precedent to copy either.
>
> The byte-identical guarantee is instead proven **at its actual source**: `BattleAreaMarker.tsx`'s
> `BattleAreaMarkerItem` returns `null` (no wrapping `<group>`, no DOM at all) whenever its own
> `useBattleAreaMarker` is `false`, and the top-level `BattleAreaMarker` is a bare `<>...</>`
> Fragment — so mounting `<BattleAreaMarker planetId={planet.id} areas={areas} />` inside `Planet.tsx`
> contributes **zero** DOM nodes whenever no battle exists anywhere, by construction. This is
> logically sufficient for the same guarantee the plan wanted (adding a call that is proven to render
> nothing cannot change what its parent renders), verified directly in
> `BattleAreaMarker.test.tsx`'s `'no battle anywhere: zero DOM output (the byte-identical Planet.tsx
> guarantee)'` block (`container.innerHTML === ''` for both "no battle at all" and "battle on a
> different planet"), rather than through a heavier `<Planet>`-level `toMatchSnapshot()` this harness
> cannot run.

---

## Hazards

**Carried forward, and why each still matters at this feature's (small) scale:**

| # | Hazard | Applies here because |
|---|---|---|
| **H1** | The sibling `ui-console` checkout | Not touched by any milestone in this plan (see the not-touched list). Still worth the `git -C ../ui-console status` check before reporting any build failure — a stale checkout from iteration9's `P.1` in flight would produce the same phantom `TS2741`s. |
| **H3** | A zustand selector that allocates a fresh object per call → blank page | `useBattleAreaMarker` returns a plain `boolean`, never `{planetId, areaIndex}` — MK.3's acceptance line pins this. The temptation to write `const { planetId, areaIndex } = useCombatStore((s) => ({ planetId: s.planetId, areaIndex: s.areaIndex }))` (a fresh object every render) is exactly the shape that broke iteration 7; read the two fields as two separate primitive selectors instead. |
| **H4** | "Reuse X" read as "reuse the outermost shell" | This document names the exact precedent for every piece: `setupFrameFlow.ts`'s `topFrame` shape (§1), `baseMarkerGeometry.ts`'s pure-position-module shape (§2/§5), `RouteMarkers.tsx`'s click+stopPropagation shape (§4/§7), `OrderSlots.tsx`'s ref-driven `useFrame` shape (§6), `TopBar.tsx`'s `setState({open:true})` reopen call (§9). A milestone that hand-rolls any of these — a bespoke drop-target registration, a new store action for "open from marker," a `setState` inside `useFrame` — has failed its acceptance line even if the suite is green. |
| **H6** | Plan docs drift against the live checkout; the code wins | Already exercised while writing this doc: iteration9's own README status line was found stale (P.1–P.3 already shipped) and corrected above rather than silently trusted. |
| **H9** | No optimism, no second update path | This feature submits **zero** commands — the click only ever flips `combatStore.open`, which iteration9's own `useCombatLifecycle` (once it exists) is the sole future writer of truthful content into. MK.6 must not add a `viewSeq` check, a diff, or any "did the click land" verification — there is nothing to verify; `setState({open:true})` cannot fail. |
| **H-N1** *(new)* | The marker sits at a different Y than the area's own click-to-place-order ring, on the same raycast column, in the same `<Planet>` group. Without `e.stopPropagation()` on **both** `onPointerDown` and `onClick`, clicking the marker also submits a `PlaceOrder` through the ring beneath it. | §7 in full. MK.5's acceptance line makes this a spy-based regression test, not a comment. |
| **H-N2** *(new)* | Between this plan shipping and iteration9's `A.1`/`E.1`/`E.2` landing, a maintainer who clicks the marker during a real live game gets no response at all — not even a tooltip. | §8's stated, accepted cost of not fabricating a battle. **Do not "fix" this by wiring the live click to `EXAMPLE_BATTLE` as a stopgap** — that is precisely the lie §8 rejects. The correct fix is landing MK.6 promptly once its dependency clears, not a workaround. |
| **H-N3** *(new)* | The temptation to read `combatStore.open` as the mock "is there a battle" signal instead of `planetId`/`areaIndex`. | §3. `open` is "is the viewport currently showing," a UI-visibility fact; `planetId`/`areaIndex` is "does a battle exist," a data fact that `close()` deliberately preserves. Conflating them makes the marker vanish the instant the debug viewport is dismissed, which defeats the "Minimize and come back" affordance this marker exists to provide (the same affordance iteration9 §E.3 later formalizes for live mode with its own "Minimize, not Back" decision, `02-milestones.md:196-204` — this plan's mock-mode marker is a preview of exactly that behaviour). |

---

## If you are the first agent on this

1. Read this doc in full, then re-run the verify list below — ten minutes, and it is how you find
   out whether the plan still describes the repo (**H6**).

   | Claim | Check |
   |---|---|
   | `state/combatTypes.ts` already exists (iteration9 P.2 landed) | `ls src/state/combatTypes.ts` |
   | `live/projection/projectBattle.ts` does NOT exist (this plan's whole premise) | `ls src/live/projection/ \| grep -i battle` — expected: nothing |
   | `setupFrameFlow.ts`'s shape (§1's copy target) | `sed -n '29,34p' src/live/setupFrameFlow.ts` |
   | `combatStore.close()` only clears `open` (§3/§9) | `sed -n '154,158p' src/state/combatStore.ts` |
   | `AreaMarkers`' ring click is live-gated (§4/§7) | `sed -n '165,176p' src/scene/map/AreaMarkers.tsx` |
   | `TopBar`'s reopen call (§9) | `sed -n '79,86p' src/hud/top/TopBar.tsx` |
   | Baseline test count | `npm test` — expect 206 files / 4208 tests at plan time; re-measure |
   | `git -C ../ui-console status` | clean, on `main` (**H1**) |

2. Create worktrees per milestone off `iteration8` (or `iteration9` if that branch exists by the time
   you read this — check `git branch -a`), following `../iteration8/08-execution-guide.md` §1's
   topology and §2's H2 symlink setup.
3. Wave 1 (MK.1, MK.2) has no shared file and no ordering constraint — run both immediately.
4. Do not start MK.6 until you have independently confirmed (not assumed) that iteration9's `A.1`
   and `E.1`/`E.2` have merged: `grep -n "export function projectBattle" src/live/projection/projectBattle.ts`
   and `grep -n "useCombatLifecycle" src/hud/combat/CombatViewport.tsx` should both succeed.
