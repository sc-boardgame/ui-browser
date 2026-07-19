# Stream B — Z-axis rework

The hardest visual task in the iteration. In [`current-looks.png`](./current-looks.png) the z-axis
markers (the mockup's yellow half-circles on the dangling up/down stubs — above Tarsonis, below
Vyctor V, etc.) are visibly broken in three ways the prompt calls out:

1. **Orientation still wrong** — "still the wrong way around (image and black background of the
   z-axis misaligned)". Iteration 2.1's "FIX 3" corrected the *yaw* (`+π` half-turn in
   `zAxisMarkerTransform`) but the marker still reads wrong: the yellow half-circle art and the black
   JPG background are not aligned to the half-disc geometry, so black shows where the arc should be.
2. **Wrong positions** — the markers do not *connect* to their stub the way a normal
   planet-to-planet route connects two discs. They float at the stub tip rather than reading as a
   route endpoint.
3. **No route snappoints** — a z-axis stub has no route snappoint, so (unlike every real connection,
   Stream A5) nothing can be placed on the z-axis route.

Owning files: `src/scene/map/zAxis.ts` (pure transforms + snappoints, tested),
`src/scene/map/tokens/ZAxisMarker.tsx` (render), `src/scene/sceneConstants.ts` (knobs), and the
z-axis art `public/assets/z-axis/yellow.jpg`. The fixture flags stubs via
`PlanetState.zAxisStubs` (already present).

---

## B1 — Fix the marker orientation (art ↔ geometry alignment)

**Diagnosis first, then fix.** There are two independent orientations that must agree, and the bug
is almost certainly the **texture-to-geometry** mapping, not the yaw:

- The **geometry** is a `circleGeometry(radius, 48, thetaStart = π, thetaLength = π)` — a half-disc
  whose arc bulges toward local `−Z`. `zAxisMarkerTransform` yaws it so the arc faces outward along
  the stub. `arcFacing()` is unit-tested to equal `DIRECTION_AXIS[d]`, so **the geometry's arc points
  the right way** — leave the yaw math alone unless a screenshot proves otherwise.
- The **texture** is `yellow.jpg` (1024², painted half-circle on the **bottom half** of the image, on
  a black background). `ZAxisMarker.tsx` currently trims it with a symmetric `Z_AXIS_TEX_INSET`
  repeat/offset. The bug: a `thetaStart = π` half-disc's default UVs sample the **upper** half of the
  0..1 UV square, but the painted half-circle lives in the **lower** half of the image → the geometry
  samples the black half, and the small inset can't rescue a half-image mismatch. That is the "image
  and black background misaligned" the prompt sees.

**Fix — make the UVs sample the painted half of the image:**
- Preferred: **author explicit UVs** on the half-disc so its arc/diameter map onto the image's
  painted half-circle (bottom half), independent of the black margin. A half-disc has a known,
  small vertex set — compute UVs in a `useMemo` when building the geometry (center vertex → the
  midpoint of the diameter in image space; rim vertices → around the painted arc). Add a pure helper
  `zAxisHalfDiscUVs(segments): Float32Array` in `zAxis.ts` with a unit test asserting all UVs land in
  the image's painted region (`v ≤ 0.5` if the paint is the bottom half — verify the actual asset
  first, see below).
- Simpler fallback if authored UVs are overkill: **flip the texture** (`tex.flipY`, or an offset of
  `{0, 0.5}` + `repeat.y = 0.5`) so the default half-disc UVs land on the painted half, keeping the
  existing `Z_AXIS_TEX_INSET` only to trim the residual border. This is a 2-line change; try it
  first and screenshot.
- **Verify the asset before coding:** open `public/assets/z-axis/yellow.jpg` and confirm which half
  holds the paint and the exact border thickness; record it in a comment. Do not assume — Iteration 2
  already warned that z-axis art orientation is a calibration trap.

**Acceptance:** the yellow half-circle fully fills the half-disc with its flat (diameter) edge toward
the planet and round arc outward; **no black square/margin** visible from the map camera at normal
zoom.

---

## B2 — Position the marker so it CONNECTS to its stub route

**Ask:** the z-axis marker should read as a route endpoint that *connects* to the stub, "just like
other planets" connect to a shared route midpoint — not a disc floating near the tip.

**Current:** `zAxisMarkerTransform(d)` places the marker at `STUB_REACH * Z_AXIS_STUB_FRAC` (0.82)
along the stub — near the tip, but there is no route line/midpoint it sits on, so it looks detached.

**Fix — treat the dangling stub as half of a real route and put the marker at the route seam:**
- A normal connection's route snappoint is the **midpoint between two disc centers**, exactly where
  the two stubs meet (`routes.ts`: `GRID_SPACING = 2·STUB_REACH`). For a z-axis stub there is no
  second planet, but the stub tip is at `STUB_REACH` from the disc center — the same distance a real
  route midpoint sits. **Move the z-axis marker (and its snappoint, B3) to sit at the stub tip /
  route seam** so its flat diameter edge meets the stub end the way two discs meet at a route.
- Concretely: raise `Z_AXIS_STUB_FRAC` so the marker's *flat edge* (not its center) lands at the tip.
  Because the half-disc's flat edge is offset from its center by ~`Z_AXIS_MARKER_RADIUS` toward the
  planet, set the center at `reach = STUB_REACH − k·Z_AXIS_MARKER_RADIUS` (derive `k` from the
  geometry so the diameter edge sits at `STUB_REACH`). Add this as a computed offset in
  `zAxisMarkerTransform` rather than a hand-tuned fraction, and unit-test that the **flat edge**
  (center + radius toward `+Z`, then yawed) lands at world `STUB_REACH` along `DIRECTION_AXIS[d]`.
- Keep the marker's own art facing outward (B1). The net effect: the half-circle caps the stub end,
  visually closing the route the way a neighboring planet's edge would.

**Acceptance:** each z-axis marker sits flush at the end of its stub, arc pointing away, so the stub
reads as a completed route rather than a dangling bar with a floating disc.

---

## B3 — Add route snappoints on z-axis stubs

**Ask:** "there need to be route snappoints there aswell" — a z-axis route should accept the same
placeholder route marker as a normal route (Stream A5).

**Fix:**
- `zAxisSnappoints(stubs)` already returns one snap per flagged stub at the marker offset. **Convert
  these into real route drop targets** so the A5 `'routeMarker'` placeholder can snap onto them:
  - Give each z-axis snappoint a **world-space** position (it is currently planet-local; expose a
    world variant the way `AreaMarkers` composes `world + rotateY(local)`), because route markers /
    drop targets live in world space (Stream A5 registers route targets in `RouteMarkers`, a
    world-space sibling layer).
  - Register a `DropTarget` (`kind: 'slot'`, `accepts: p => p.kind === 'routeMarker'`, `onDrop`:
    same optimistic-placeholder handling as A5) at each z-axis snappoint. Put this registration
    where the z-axis marker is rendered (inside `ZAxisMarker`, which is a `<Planet>` child that knows
    its world offset + rotationY), mirroring `AreaMarkers`' local→world composition.
  - Render a small anchor ring + an initial placeholder `RouteMarkerToken` at the z-axis snappoint,
    so there is something to drag there too (consistent with A5's route snappoints).
- Align the z-axis snappoint position with B2's corrected marker seam (they share
  `zAxisMarkerTransform` as the single source of truth — do not compute the position twice).

**Tests (`z-axis.test.ts`):** keep the existing `arcFacing === DIRECTION_AXIS[d]` assertion; add:
- the flat-edge-lands-at-`STUB_REACH` assertion (B2);
- `zAxisSnappoints` returns one world-space snap per flagged stub, positioned at the corrected seam;
- (if you author UVs) `zAxisHalfDiscUVs` lands entirely in the painted region (B1).

**Acceptance:** the A5 placeholder route marker can be dragged onto a z-axis stub's snappoint and
snaps there, exactly as it does on a normal planet-to-planet route.

---

## Sequencing note

B depends on **nothing** in A except sharing the `'routeMarker'` drag kind + route `DropTarget`
pattern (A5). If A and B run in parallel, agree up front on: the `DragKind` union value name
(`'routeMarker'`), the `RouteMarkerToken` component's props, and the shared route-marker
placeholder state shape (see [`05`](./05-milestones-testing-acceptance.md) §2). B then registers its
z-axis route targets using that same contract.

## Files touched (Stream B)

| File | Change |
|---|---|
| `src/scene/map/zAxis.ts` + `z-axis.test.ts` | seam-aligned offset (B2), world-space snappoints (B3), optional `zAxisHalfDiscUVs` (B1) |
| `src/scene/map/tokens/ZAxisMarker.tsx` | fix texture UVs/flip (B1), register z-axis route drop targets + placeholder token (B3) |
| `src/scene/sceneConstants.ts` | retune/replace `Z_AXIS_STUB_FRAC`, `Z_AXIS_TEX_INSET`, `Z_AXIS_MARKER_RADIUS` as needed |
| (shared with A5) `dnd/types.ts`, `RouteMarkerToken.tsx` | reuse the `'routeMarker'` kind + token |
