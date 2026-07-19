# Stream A — Scene markers & snappoints

Six independent fixes to the 3D map's per-planet attachments. All are edits to Iteration-2 files.
None change the engine contract. Every value you change is (or becomes) a named constant in
`src/scene/sceneConstants.ts` or a pure helper in `src/scene/map/`.

Reference the defect screenshot [`current-looks.png`](./current-looks.png) throughout — each task
below points at what is wrong in it.

Coordinate reminder (from `areas.ts`): planet-local space has the disc on the XZ plane, `+X` = image
right, `+Z` = toward camera / "front / bottom of the face", `−Z` = "back / top of the face". Art
space is `u` = image-right, `v` = image-up, mapped by `artToLocal(u, v, scale) = { x: u·scale,
z: −v·scale }`. So **"move right" = increase `u`**, **"move down on the face" = decrease `v`** (more
negative).

---

## A1 — Remove the stray base-marker square

**Symptom (screenshot):** a small solid square (player-tinted, currently red) pokes out of the
bottom edge of every planet, half-hidden behind the order hexagon. It is the `BaseMarker` primitive.

**Cause:** `Planet.tsx` renders `{planet.base && <BaseMarker … />}` at `BASE_MARKER_Z`
(`PLANET_DISC_RADIUS * 0.78`, near the front edge). It is a leftover placeholder that no longer has a
design purpose and reads as a rendering glitch.

**Fix — delete the base marker entirely:**
- `src/scene/map/Planet.tsx`: remove the `<BaseMarker … />` render (line ~153) and its import
  (line 31).
- `src/scene/map/tokens/BaseMarker.tsx`: delete the file.
- `src/scene/map/tokens/layout.ts`: remove the now-unused `BASE_MARKER_Z` export.
- `src/scene/sceneConstants.ts`: remove `BASE_MARKER_SIZE` and `BASE_MARKER_NEUTRAL` (grep first to
  confirm no other consumer — there is none as of Iteration 2.1).
- Leave `PlanetState.base` in `src/engine/types.ts` **as-is** (harmless; a real base marker may
  return later). Do not touch fixtures.

**Acceptance:** no square at the bottom of any planet; `npm run build`/`lint`/`test` stay green (no
dangling imports/consts). Grep `BaseMarker`/`BASE_MARKER` returns nothing.

---

## A2 — Nudge & shrink the order-marker hexagons

**Symptom (screenshot):** the order hexagons (red "2" pucks, lower-left of each planet) sit slightly
too high and too far left, and are a touch too big.

**Cause:** placement is the single art-space point `ORDER_HEX_LOCAL = { u: -0.58, v: -0.6 }` in
`sceneConstants.ts`, mapped through `artToLocal`; size is `ORDER_MARKER_SCALE`.

**Fix — recalibrate two constants (values are a starting point; verify against a screenshot):**
- `ORDER_HEX_LOCAL`: move **right** → `u` less negative; move **down** (a tiny bit) → `v` more
  negative. Start from `{ u: -0.50, v: -0.64 }` and fine-tune. Keep both magnitudes < ~0.7 so the
  pile stays over the painted hexagon and inside the disc.
- `ORDER_MARKER_SCALE`: reduce **very slightly** — change the `0.3` half-width factor to `~0.27`
  (`ORDER_MARKER_SCALE = (PLANET_DISC_RADIUS * 0.27) / 0.4`). "A very tiny bit smaller", not a
  redesign.
- No code changes in `OrderSlots.tsx` — it already reads both constants.

**Acceptance:** order hexagons visibly sit lower-right of their old spot and slightly smaller,
still cleanly over the painted lower-left hexagon graphic on all of the 2/3/4-area planets. Confirm
with a screenshot (this is a visual-calibration task; there is no unit test for the exact nudge, but
`areas.test.ts`'s `artToLocal` coverage already protects the transform).

---

## A3 — Raise the area snappoints on 3-area planets

**Symptom:** on planets with 3 areas (the "Y with the stem down" layout — one big top wedge,
bottom-left, bottom-right), the three area snappoints sit a little too low, so unit tokens crowd the
dividers.

**Cause:** `CENTROIDS[3]` in `src/scene/map/areas.ts`:
```ts
3: [ { u: 0, v: 1 }, { u: -1, v: -1 }, { u: 1, v: -1 } ],
```
These unit directions are scaled uniformly by `AREA_SNAP_RADIUS_FRAC`.

**Fix — push all three 3-area centroids up (increase `v`), only for `areaCount === 3`:**
- Raise them by a uniform bump so they sit higher on the face. Start from:
  ```ts
  3: [ { u: 0, v: 1.25 }, { u: -1, v: -0.55 }, { u: 1, v: -0.55 } ],
  ```
  (top wedge higher; the two bottom wedges lifted from `−1` toward center so their markers move up).
  Tune the exact `v` values against a screenshot of a 3-area planet (tarsonis / bhekarro in the
  fixture — check which are `areaCount: 3` via `planetManifest.ts`).
- Do **not** change `CENTROIDS[2]` or `CENTROIDS[4]`.
- Keep every scaled centroid inside the disc: after scaling by `AREA_SNAP_RADIUS_FRAC` (0.44) the
  magnitudes above stay < disc radius. If a value pushes a marker past the wedge, prefer lowering
  `AREA_SNAP_RADIUS_FRAC` slightly over clamping in code.

**Tests:** extend `src/scene/map/areas.test.ts` — assert the 3-area centroids are all in the
**upper** half relative to their old positions (e.g. each new `v` > the old `v`), and that 2/4-area
centroids are unchanged. Keep the existing "inside the disc" / index-order assertions.

**Acceptance:** on a 3-area planet the three area markers (and the unit tokens that ride them, see
A4) visibly sit higher; 2- and 4-area planets are pixel-identical to before.

---

## A4 — Shrink unit tokens (the numbered squares) & give them dice-pattern stacking

Two coupled changes to the on-planet unit-group tokens. In the screenshot the numbered colored
squares (blue `1`, green `1`/`3`, red `2`) are `UnitChip`s rendered by `UnitGroupTokens`.

### A4.1 — Make the tokens much smaller

**Cause:** size is `UNIT_TOKEN_SIZE = PLANET_DISC_RADIUS * 0.34` in `sceneConstants.ts`; the text
and drag copy both derive from it.

**Fix:** at least halve it → `UNIT_TOKEN_SIZE = PLANET_DISC_RADIUS * 0.16` (start here; tune so the
count digit stays legible — `UnitChip`'s `fontSize = UNIT_TOKEN_SIZE * 0.7` scales with it
automatically). No `UnitChip.tsx` change needed; it reads the constant. The floating drag copy in
`DragLayer` uses the same `UnitChip`, so it shrinks in lock-step (verify).

### A4.2 — Distribute multiple tokens in an area with a dice / centered-cluster pattern

**Symptom:** when several unit groups occupy the same area they currently spread **horizontally**
only (`rowOffsets(bucket.length, UNIT_TOKEN_SIZE * 1.3)` in `UnitGroupTokens.tsx`) — a straight
row that overflows the wedge.

**Fix — replace the 1-D row with a 2-D "pip" layout** (like the dots on a die):
- Add a new pure helper `src/scene/map/tokens/clusterLayout.ts` (+ `clusterLayout.test.ts`):
  ```ts
  /** Local (x, z) offsets for `n` tokens clustered around an area centroid, spaced by `step`.
   *  Patterns mirror die pips:
   *   1 → center; 2 → side-by-side; 3 → triangle (one above two);
   *   4 → 2×2 square; 5 → 4 corners + center; 6 → 2×3; 7+ → grid, row-major, centered.
   *  +x = right, +z = toward camera ("down" on the face). */
  export function clusterOffsets(n: number, step: number): { x: number; z: number }[]
  ```
  Implement 1–6 as explicit hard-coded pip layouts (readability + exact match to the prompt's
  examples); for `n ≥ 7` fall back to a centered row-major grid (`ceil(sqrt(n))` columns). Center
  every pattern on `(0,0)` so the cluster is symmetric about the area centroid.
- `UnitGroupTokens.tsx`: replace `rowOffsets(...)` + the `[area.local.x + offs[i], TOKEN_Y,
  area.local.z]` positioning with `clusterOffsets(bucket.length, UNIT_TOKEN_SIZE * 1.25)` and
  position each token at `[area.local.x + off.x, TOKEN_Y, area.local.z + off.z]`.
- Keep `rowOffsets` in `layout.ts` only if something else still uses it (grep — after A1 removes the
  base marker, `rowOffsets` is used only here; you may delete it once `clusterLayout` replaces it, or
  leave it and its test alone — prefer deleting to avoid dead code per the repo's `noUnusedLocals`
  spirit).

**Tests (`clusterLayout.test.ts`):** for each `n` in 1..6 assert the exact pip count and geometry
(e.g. `n===2` → two points differing only in `x`, symmetric about 0; `n===3` → one point with the
most-negative `z` (top) and two below it; `n===5` → a center point at `(0,0)` plus four symmetric
corners; `n===4` → 2×2 with no center). Assert the whole set is centered (mean ≈ 0 on both axes)
for every `n`, and that offsets scale linearly with `step`.

**Acceptance:** two groups sit side by side; three form a triangle; four a square; five a 5-on-a-die;
etc., all centered on the area marker and comfortably inside the (now-raised, A3) wedge, with the
smaller (A4.1) tokens.

---

## A5 — Snappable placeholder marker on route snappoints

**Symptom / ask:** route snappoints (the small hex rings at each connection midpoint, from
`RouteMarkers`) are currently just static anchor rings — nothing can be placed on them. Introduce a
**new placeholder marker** that can be dragged and **snaps to** a route snappoint.

**Context:** `RouteMarkers.tsx` renders one ring per real connection at the world-space midpoint
(`routeSnappoints`). The scene already has a full drag-and-drop system: `uiStore.drag`,
`useDragToken`, `DragLayer`, and the `DropTarget` registry (`dnd/registry.ts`, `dnd/types.ts`). Unit
groups use `DragKind = 'unitGroup'`; a `'card'` and `'order'` kind already exist in the union.

**Fix — add a route-marker token + register route drop targets:**
1. **A draggable placeholder token.** Add `src/scene/map/tokens/RouteMarkerToken.tsx` — a small,
   neutral placeholder mesh (a low hex prism or disc; `[PLACEHOLDER]` geometry, no real art this
   iteration) sized ~`ROUTE_MARKER_RADIUS`. On `pointerdown` (button 0, `stopPropagation`) it starts
   a drag via `setDrag({ entityId, kind: 'routeMarker', fromRoute: <routeId> })`. While it is the
   active drag it hides (the floating copy lives in `DragLayer`, same pattern as `UnitGroupTokens`).
2. **A new drag kind.** Add `'routeMarker'` to `DragKind` in `dnd/types.ts` (and mirror in
   `uiStore.ts`'s drag payload type if it enumerates kinds). `DragLayer` renders a `RouteMarkerToken`
   look-alike for it while dragging (extend the existing kind switch).
3. **Route drop targets.** In `RouteMarkers.tsx`, alongside each ring, register a `DropTarget`
   (`kind: 'slot'`, `worldAnchor` = the snappoint world position, `accepts: p => p.kind ===
   'routeMarker'`, `onDrop`: move the placeholder onto this route — a local-only mutation with a
   `// TODO: reconcile with server events` marker, mirroring `AreaMarkers`' onDrop). Because a route
   marker is a prototype placeholder with no real fixture data yet, model its state minimally:
   a client-local `Set<routeId>`-style piece of `uiStore` (e.g. `routeMarkers: Record<RouteId,
   placeholder>`) is acceptable **only** if flagged with the same prototype/TODO comment the other
   optimistic mutations carry. Prefer: seed one or two placeholder route markers in the fixture
   (`PlayerView`) via a new optional field so the data path matches the eventual server shape — see
   [`05`](./05-milestones-testing-acceptance.md) §2 for which approach to pick.
4. **Where markers spawn.** Give each route snappoint an initial placeholder token so there is
   something to drag (the ask is "a placeholder marker that can be snapped to the route snappoints").
   Rendering a token at each route midpoint that can be picked up and re-dropped on any route
   snappoint satisfies "snappable placeholder" without inventing gameplay.

**Snap radius:** reuse `DROP_SNAP_RADIUS` (already `STUB_REACH`) — the existing drop hit-test in
`dnd/hitTest.ts` handles "nearest target within radius"; you only add new targets, not new hit-test
logic.

**Tests:** `routes.test.ts` already covers `routeSnappoints`. Add a small test for any new pure
placement helper you introduce (e.g. the token's local offset). The DnD registration itself follows
the established `AreaMarkers` pattern and needs no new hit-test test.

**Acceptance:** a neutral placeholder marker sits on route snappoints, can be dragged, and visibly
snaps back onto a route snappoint when released near one (and returns to its origin if dropped in
empty space, matching unit-group drag behavior).

---

## Files touched (Stream A)

| File | Change |
|---|---|
| `src/scene/map/Planet.tsx` | remove `BaseMarker` render + import (A1) |
| `src/scene/map/tokens/BaseMarker.tsx` | **delete** (A1) |
| `src/scene/map/tokens/layout.ts` | remove `BASE_MARKER_Z`; remove `rowOffsets` if unused after A4 |
| `src/scene/sceneConstants.ts` | remove `BASE_MARKER_SIZE`/`BASE_MARKER_NEUTRAL` (A1); retune `ORDER_HEX_LOCAL`, `ORDER_MARKER_SCALE` (A2); retune `UNIT_TOKEN_SIZE` (A4.1) |
| `src/scene/map/areas.ts` + `areas.test.ts` | raise `CENTROIDS[3]` (A3) |
| `src/scene/map/tokens/clusterLayout.ts` (+ test) | **new** dice-pattern cluster helper (A4.2) |
| `src/scene/map/tokens/UnitGroupTokens.tsx` | use `clusterOffsets` instead of `rowOffsets` (A4.2) |
| `src/scene/map/tokens/RouteMarkerToken.tsx` | **new** draggable placeholder (A5) |
| `src/scene/map/RouteMarkers.tsx` | render tokens + register route drop targets (A5) |
| `src/scene/dnd/types.ts`, `src/state/uiStore.ts`, `src/scene/map/DragLayer.tsx` | add `'routeMarker'` drag kind + floating copy (A5) |
