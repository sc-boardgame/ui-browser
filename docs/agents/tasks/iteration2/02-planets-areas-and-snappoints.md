# 02 — Planets, Areas & Snappoints

**Stream B. Depends on Stream A (`01`).** Suggested agent: **Opus 4.8** (hardest task: 3D geometry +
placement math + orientation calibration; the pure math is unit-tested).

Everything here lives under `src/scene/map/`. The reference is
[`../../../design/main-screen-figma.png`](../../../design/main-screen-figma.png) — keep it open. All
coordinates below are **planet-local** (the `<Planet>` group is centered at the disc center, disc on
the XZ plane, `+X` = right, `+Z` = front/toward camera, `-Z` = back). Local→world is the existing
`gridToWorld(pos.x, pos.z)`.

---

## 1. Planet texture mapping + drop the drawn name label

The renamed JPGs already carry (a) the correct area-division lines and (b) the planet's **name** baked
into the art. Two consequences:

1. **Model selection is unchanged in mechanism:** `worldModelUrl(planet.directions)` still picks the
   OBJ, but `directions` now comes from the manifest (`01` §1), so the model matches the art's route
   layout. Verify each cluster planet loads the right model (`vyctorv → WorldLRD`, `tarsonis → WorldULD`,
   `bhekarro → WorldUD`, `erebusstation → WorldLR`).
2. **Remove the world-space name `<Text>`** in `Planet.tsx` (lines ~162–173) and its imports
   (`LABEL_*` from `sceneConstants`, `LABEL_Z` from `layout.ts`). This also resolves the known
   label-bleed polish item in `ui-design.md` §10. Keep `name` available for the `aria-label`/cursor
   tooltip only.

### 1.1 Texture-orientation calibration (do this before any snappoint work)

The area snappoints and the order-marker snappoint must land **on the painted areas / painted
hexagon**. That requires knowing how the square JPG's "up" maps into planet-local space, and whether
the chosen OBJ needs a `rotationY` to align its route stubs with the painted routes.

- Establish, empirically against the running app, the transform from **art space** (u = image right,
  v = image up) to **local space** (x, z). The expected default is `x = u`, `z = -v` (image-up = local
  `-Z` = "back", matching `U → -Z`), but **confirm it** — the UV authoring may differ per model.
- If a planet's painted routes don't line up with its OBJ stubs, correct with `PlanetState.rotationY`
  (already supported), and apply the **same** rotation when computing snappoint positions (compute
  them in local pre-rotation space and let the parent group's `rotation={[0, rotationY, 0]}` carry
  them — snappoints are children of the same group, so this is automatic if you add them inside the
  group).
- Deliver a short note in `ui-design.md` recording the confirmed art→local transform so future work
  doesn't re-derive it.

---

## 2. Area subdivision + per-area marker snappoints

Each planet is divided into `areaCount` (2/3/4) areas exactly as the art draws them. We **do not draw
the dividers** (they're in the art) — we only compute a **snappoint** (an anchor position) at each
area's centroid, replacing the current single "on-planet" unit anchor. **Markers/units live in exactly
one area; there is no general on-planet snappoint anymore.**

### 2.1 The division scheme (must match the art)

Defined in **art space** (u right ∈ [-1,1], v up ∈ [-1,1]), area **index order** as noted (keep this
order consistent with the fixture's `areas[]` and `areaIndex` on resources):

- **2 areas — vertical split down the middle:**
  - index 0 = **left**  `(u<0)` → centroid `(-0.45, 0)`
  - index 1 = **right** `(u>0)` → centroid `(+0.45, 0)`
- **3 areas — a normal "Y" (stem points DOWN; NOT an inverted Y / λ):** one vertical divider splits the
  **bottom** half into bottom-left/bottom-right; two diagonal dividers rise from the center to bound a
  single **top** wedge; all three lines meet at the center. So: **top area is one big wedge, bottom is
  two.** (Verified against the mockup — Tarsonis and Bhekar Ro both have a single top area with "2" and
  two bottom areas.)
  - index 0 = **top**          → centroid `(0, +0.42)`
  - index 1 = **bottom-left**  → centroid `(-0.45, -0.42)`
  - index 2 = **bottom-right** → centroid `(+0.45, -0.42)`
- **4 areas — vertical + horizontal split (quadrants):**
  - index 0 = **top-left**     → centroid `(-0.42, +0.42)`
  - index 1 = **top-right**    → centroid `(+0.42, +0.42)`
  - index 2 = **bottom-left**  → centroid `(-0.42, -0.42)`
  - index 3 = **bottom-right** → centroid `(+0.42, -0.42)`

Centroids are fractions of the disc radius; `0.42–0.45` keeps a marker comfortably inside its wedge.
Tune against the art during calibration (§1.1) and centralize the fraction as a constant in
`sceneConstants.ts` (e.g. `AREA_SNAP_RADIUS_FRAC`).

### 2.2 Pure helper + test (mandatory)

```ts
// src/scene/map/areas.ts
export interface AreaSnap { index: number; local: { x: number; z: number } }
export function areaSnappoints(areaCount: 2 | 3 | 4, discRadius: number): AreaSnap[]
```

- Maps each art-space centroid → local via the calibrated transform (§1.1), scaled by
  `discRadius * AREA_SNAP_RADIUS_FRAC`.
- `areas.test.ts`: assert count === areaCount; assert the 2-area points are mirror images on X with
  z≈0; for the 3-area **Y**, assert the single "top" area sits opposite (across the center on the v/z
  axis) the two bottom areas, and the two bottoms are X-mirror images of each other; assert the 4-area
  points are the four sign combinations. This locks the layout without a DOM.

### 2.3 Rendering the area snappoints + moving units into areas

- A new `AreaMarkers`/`AreaSnapPoints` component (child of `<Planet>`) renders a small marker anchor
  per area at `[local.x, TOKEN_Y, local.z]`. For the prototype a subtle disc/ring per area is enough
  (reuse an `ORDER_SLOT`-like primitive); the real "marker" tokens come later.
- **Unit groups now attach to an area, not the planet.** Distribute a planet's `unitGroups` across its
  area snappoints (e.g. by `areaIndex` if you extend `UnitGroup` with one, or round-robin for the
  prototype). Update `UnitGroupTokens`/`layout.ts` so unit chips render at the area centroid instead
  of the old single `UNIT_ROW_Z` band.
- **Drop targets become per-area.** Today `Planet.tsx` registers one `'planet'` drop target at the
  disc center (`useRegisterDropTarget`, lines ~95–108). Replace it with **one drop target per area**,
  each `worldAnchor` at the area centroid (local→world). `onDrop` still calls `moveUnitGroup` (keep the
  `// TODO: reconcile with server events` marker) but should also record which area — extend
  `moveUnitGroup` or add an `areaIndex` param (prototype-optimistic; TODO-marked). Keep `DROP_SNAP_RADIUS`
  logic in `hitTest.ts`, but note anchors are now denser (multiple per planet) — verify nearest-anchor
  selection still feels right; if needed, shrink the per-area snap radius in `sceneConstants.ts`.

> Keep the change surface honest: this removes the "planet as a single drop target" assumption. Grep
> for `kind: 'planet'` and the drop-registry consumers before/after; update `dnd/types.ts` if you add
> an `'area'` kind (optional — you can keep `'planet'` and carry `areaIndex` in the target id).

---

## 3. Route snappoints (markers on the route between two connected planets)

A **route snappoint** sits on each real connection, at the midpoint between the two planets'
centers (which is exactly where their stubs meet, since `GRID_SPACING = 2 * STUB_REACH`).

### 3.1 Which routes

- **Real connections** (both endpoints present, opposite directions) — i.e. the fixture's
  `connections` — each get a route snappoint at the midpoint.
- **Z-axis connectors also get a snappoint.** Not every dangling stub is a route — only the ones the
  fixture flags in `zAxisStubs` (§5) carry a z-axis marker, and **those markers also need a marker
  snappoint** (per the correction: "those with z-axes also need snappoints"). Place that snappoint at
  (or just inboard of) the z-axis marker on the stub (see §5.3 for the position). A plain dangling stub
  with **no** z-axis marker gets **no** snappoint.
- Exclude `moria` and `typhon` entirely.

### 3.2 Pure helper + test

```ts
// src/scene/map/routes.ts
export interface RouteSnap { id: string; world: { x: number; z: number }; axis: 'x' | 'z' }
// Given the planet world positions + the connection list, return one snap per connection.
export function routeSnappoints(
  planets: { id: string; world: { x: number; z: number } }[],
  connections: [string, string][],
): RouteSnap[]
```

- `world` = midpoint of the two centers. `axis` = whether the route runs along X (L/R link) or Z
  (U/D link) — useful for orienting a marker.
- `routes.test.ts`: for the cluster, assert 3 real-route snaps; assert the erebus↔vyctorv midpoint x
  equals the average of their x and z equal; assert a vertical link is flagged `axis:'z'`.

**Z-axis snappoints** (per §3.1): a marker snappoint must also exist at each z-axis marker. Compute it
from `planet.zAxisStubs` — one snap per flagged dangling stub at the stub position (§5.3). Put this in a
small pure helper (e.g. `zAxisSnappoints(planetWorld, zAxisStubs)`) or fold it into the `ZAxisMarker`
placement so the marker and its snappoint share one source of truth; test that a flagged stub yields a
snap at the expected offset and a bare stub yields none.

### 3.3 Rendering

A `RouteMarkers` layer (sibling of `PlanetsLayer`, reading `gameStore.planets` + `connections`) renders
a small marker anchor at each route midpoint at `y = TOKEN_Y`. Prototype: a flat disc/hex; the real
route markers come later. This is a **world-space** layer (not a planet child) since a route spans two
planets — compute world positions with `gridToWorld`.

> These are the "additional marker snappoints on the routes" from the prompt. The data (which routes
> can actually hold markers) comes from the rules engine later; for now every real connection gets one.

---

## 4. The lower-left order-marker snappoint (exact point, stacking)

Each planet has **one exact** snappoint in its **lower-left corner**, on the painted hexagon graphic
(visible on Erebus/Vyctor/Tarsonis/Bhekar Ro in the mockup — a white hexagon outline). Order markers
snap **exactly** to this point, and when there are several they **pile up** (stack along +Y), not
spread out.

### 4.1 Placement

- A single planet-local point over the painted hexagon: approximately art-space `(-0.6, -0.62)` →
  local via the §1.1 transform, scaled by disc radius. **Calibrate precisely against the art** so the
  marker sits on the painted hexagon; store the fraction pair as a constant
  (`ORDER_HEX_LOCAL` in `sceneConstants.ts`). This supersedes the current `ORDER_ROW_Z` band and the
  spread `rowOffsets` layout in `OrderSlots.tsx`.
- This is an **EXACT** snap: unlike area/route anchors there is no radius spread — every order marker
  goes to the same (x, z), differing only in stack height.

### 4.2 Stacking

- Rewrite `OrderSlots.tsx` (rename to `OrderMarkerStack` if clearer) so N order markers render at the
  **same** `(x, z)`, each lifted by `i * ORDER_MARKER_STACK_DY` in Y (a thin token thickness, e.g.
  `0.05–0.08`), so they read as a physical pile. Owner tint stays as today (`colorOf(ownerId)`).
- Pure helper + test: `orderStackY(index, baseY, stackDy): number` (trivial but keep the constant
  centralized and tested alongside the others, or fold into an `orderMarkerLayout` test).

> `orderSlots` in the fixture already carries owner/kind; keep that shape. The visual just changes from
> a spread hex row to an exact stacked pile at the hexagon.

---

## 5. Z-axis half-circle markers (on dangling stubs)

The mockup's yellow half-circles (below Vyctor V, above Tarsonis) are **z-axis route markers** — they
sit on **empty/dangling planet connectors** (a direction in `directions` with no connected neighbor)
and represent a route to a planet that isn't physically adjacent. **This re-interprets the current
`ConquestChip`** (the primitive yellow half-disc driven by `conquestMarker`) — replace it.

> **Not every dangling stub gets one** (per the correction). Only the stubs the fixture lists in
> `zAxisStubs` carry a z-axis marker; a bare dangling stub is just a dead-end. And each z-axis marker
> **also gets a marker snappoint** (§3.1) so a marker can be placed on that z-axis connection.

### 5.1 Disambiguation / cleanup

- Stop populating `PlanetState.conquestMarker` in the fixture (`01` §2.2).
- Remove the `ConquestChip` render from `Planet.tsx` (line ~160) and either delete
  `tokens/ConquestChip.tsx` or repurpose it into the new textured z-axis marker. Do **not** leave both
  a "conquest half-disc" and a "z-axis half-disc" — there is one half-circle concept now (z-axis).

### 5.2 Asset + geometry

- Use the textured half-circle images `assets/main/shared/marker/planetary/z-axis/<color>.jpg` (copied
  to `public/assets/z-axis/` in `01` §4.2). The mockup uses **yellow**. Map color per player/owner if
  desired (blue/green/orange/… available), else default yellow.
- **Format caveat (see `01` §4.2/§4.6):** each is **1024×1024 RGB with no alpha** — the half-circle is
  painted on a background. Open the file to see the background, then either UV-crop to just the
  half-circle region or key out the background (luminance/black key, cf. `BLACK_KEY_LUMINANCE_THRESHOLD`)
  so it renders as a floating marker, not a square tile. Square source (1:1) → a half-disc uses the top
  or bottom half of the texture; pick the UV region that contains the painted half-circle.
- Render as a **textured half-disc** (a `cylinderGeometry` cap `thetaStart=0, thetaLength=Math.PI`,
  lying flat with the texture mapped on the top face) or a half-circle plane. The asset's flat edge is
  its diameter; the round bulge is the arc.

### 5.3 Placement + rotation (the critical part)

For each dangling direction `d ∈ zAxisStubs` (`01` §5.1):

- **Position:** along the stub axis from the planet center, near the stub tip. Local offset =
  `DIRECTION_AXIS[d] * (STUB_REACH * Z_AXIS_STUB_FRAC)` (e.g. `Z_AXIS_STUB_FRAC ≈ 0.82`), at
  `y = TOKEN_Y`. `DIRECTION_AXIS` is in `scene/constants.ts`.
- **Rotation (must be correct):** the **flat (diameter) edge faces the planet; the round arc faces
  away** from the planet (outward along the stub). So the marker's outward normal in the disc plane
  = `DIRECTION_AXIS[d]`. Compute the yaw so the half-disc's arc points along `+d`:
  - `U (0,-1) → arc points -Z`, `D (0,+1) → arc points +Z`, `L (-1,0) → arc points -X`,
    `R (+1,0) → arc points +X`.
  - Provide a tested pure mapping `zAxisMarkerTransform(d): { offset:{x,z}, rotationY }` and verify
    each of the four directions in `z-axis.test.ts` (assert the arc-facing vector matches
    `DIRECTION_AXIS[d]`). Account for whichever half the `cylinderGeometry` cap fills by default (0..π
    fills one side — pick the `thetaStart` and base `rotationY` so "arc away from planet" holds; the
    test pins it).
- These markers are **planet-local children** (attach inside the `<Planet>` group so `rotationY` and
  position compose with the planet), OR a world-space `ZAxisMarkers` layer that reads
  `planets[].zAxisStubs`. Planet-local is simpler for rotation composition — prefer it.

> The prompt notes prior art placed these half-circles already (the `ConquestChip`); the real work is
> (a) use the **textured** z-axis asset, (b) place on **dangling stubs** not above the disc, and
> (c) get the **rotation** right (round part always away from the planet). The rules for _where_
> z-axis markers may legally connect come from the rules engine later — out of scope; render the ones
> the fixture flags.

---

## 6. File-by-file summary for Stream B

| File | Change |
|---|---|
| `scene/map/Planet.tsx` | Drop name `<Text>`; replace single planet drop target with per-area drop targets; render `AreaSnapPoints` + order-marker stack + z-axis markers (or delegate to sub-components); remove `ConquestChip`. |
| `scene/map/areas.ts` (+ `.test.ts`) | **New.** `areaSnappoints(areaCount, discRadius)`. |
| `scene/map/routes.ts` (+ `.test.ts`) | **New.** `routeSnappoints(planets, connections)`. |
| `scene/map/RouteMarkers.tsx` | **New.** World-space layer rendering a marker per route midpoint. |
| `scene/map/tokens/OrderSlots.tsx` | Rewrite → exact lower-left hexagon snappoint with +Y stacking. |
| `scene/map/tokens/UnitGroupTokens.tsx`, `tokens/layout.ts` | Units render at area centroids, not the old single band. |
| `scene/map/tokens/ConquestChip.tsx` | Remove or repurpose into the textured z-axis half-disc. |
| `scene/map/tokens/ZAxisMarker.tsx` (+ `z-axis.test.ts` for the transform) | **New.** Textured half-disc, placed/rotated per dangling stub. |
| `scene/sceneConstants.ts` | New constants: `AREA_SNAP_RADIUS_FRAC`, `ORDER_HEX_LOCAL`, `ORDER_MARKER_STACK_DY`, `Z_AXIS_STUB_FRAC`; retire `ORDER_ROW_Z`/`CONQUEST_*`/`LABEL_*` as they're removed. |
| `scene/Scene.tsx` / `MapViewport.tsx` | Mount `RouteMarkers` alongside `PlanetsLayer`. |

**Acceptance:** see `05`. In short: no drawn planet names; each planet visibly divided into the right
number of areas with a snappoint in each; markers/units confined to areas; a marker anchor at each
route midpoint; an exact stacked order-marker pile on each lower-left hexagon; textured z-axis
half-circles on the flagged dangling stubs (with a marker snappoint on each) and the round side facing
away from the planet; all new pure helpers unit-tested; build/lint/test green.
