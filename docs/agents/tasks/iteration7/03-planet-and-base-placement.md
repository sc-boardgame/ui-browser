# 3. The Setup staging area, planet placement, and the base

**Steps:** `PLACE_PLANETS_ROUND_1`, `PLACE_PLANETS_ROUND_2`.
**Commands:** `PlacePlanet`, `PlaceBase`, `DeclineBasePlacement`. **Stream:** B.

---

## 1. The gesture, end to end

1. The Setup staging area sits centre-top and holds my unplaced drawn planets (doc 01 Gap 2) and,
   while a base decision is pending, my base token.
2. On my turn, `pointerdown` on a staged planet starts a DOM drag (imperative floating chip).
3. **The moment the drag starts**, every legal destination lights up on the board — computed once,
   from the legal `PlacePlanet` candidates for *that* planet (§4).
4. As the chip nears a highlighted connector, that connector's **ghost outline** — the space the
   planet would occupy, at the orientation that candidate implies — brightens.
5. On `pointerup` over a ghost, the matching candidate is submitted **verbatim**.
6. Empty map ⇒ there are no connectors; the single `attachment: null` candidate is submitted for a
   drop anywhere on the board, and the engine centres it (today's behaviour, preserved).
7. A miss reports an honest toast — never a silent snap-back (the `reportUnitDropMiss` precedent).

The player never picks a side, an orientation, or an attachment. **The server enumerated all of
them** (doc 01 §3); the UI's whole job is to render each candidate as a place you can drop on.

---

## 2. The DOM→scene drop, for the third through sixth time

Hookup guide §3.7 explicitly defers the question: "If you're adding a THIRD DOM→scene drop,
re-examine whether even this two-function split still holds." Iteration 7 adds four (planet, base
token, z-axis end, starting unit/transport). **Make the call now, before writing the first one.**

**The call: extract, but only the part that is genuinely shared.** `buildDrop.ts`'s
`findBuildDropTarget` is already the shared half — raycast the ground plane through
`getLiveCameraController()`, then search `useUiStore.getState().dropTargets` for the nearest target
whose `accepts(payload)` is true within `DROP_SNAP_RADIUS`. That function is **payload-agnostic
apart from its name and its `{ kind: 'buildUnit' }` payload construction.**

Do this, in Stream 0 or as the first commit of Stream B:

1. Move the search into `src/live/sceneDrop.ts` as
   `resolveSceneDropTarget(payload: DragPayloadLike, clientX, clientY): { target, uiPlanetId, areaIndex, ground } | null`
   — taking the payload it should test with, rather than building one.
2. `buildDrop.ts` keeps both its public callers and both keep their exact current signatures and
   behaviour; they now delegate the search. **No behavioural change, and its tests must pass
   untouched** — that is the proof the extraction is faithful.
3. Docs 03/04/05's four new gestures call `resolveSceneDropTarget` directly.

What is deliberately **not** extracted: the commit half. `buildDrop`'s two callers already differ
(fire-and-forget `onDrop` vs. awaited submit with rollback), and Setup's four differ again. Six call
sites confirm the original judgement — the shared part is the *search*, not the *commit*.

New `DragKind`s in `scene/dnd/types.ts` (mirrored in `state/uiStore.ts`, as the existing kinds are):
`'setupPlanet'`, `'setupBase'`, `'setupZAxis'`, `'setupUnit'`, `'setupTransport'`.

---

## 3. `SetupStaging` — the component (decision D5)

`src/hud/setup/SetupStaging.tsx`, mounted unconditionally by `HudOverlay`, rendering `null` unless
live mode **and** the top frame is a `SetupFrame` whose step has a row in **D5**'s table.

- Built on `hud/common/Modal.tsx` with the build staging modal's settings — centre-top placement,
  `dismissOnClickAway={false}`, `dismissOnEscape={false}` (`BuildOverlay.tsx`'s header explains
  why) — so it cannot be dismissed into a state where the player has no way to place anything.
- **Contents are a pure function of the step**, `setupStagingItems(view, catalog, localPlayer)` in
  `src/hud/setup/setupStagingModel.ts`, returning a discriminated list:

```ts
export type StagingItem =
  | { kind: 'planet'; engineId: string; uiId: string; label: string; art: string | undefined }
  | { kind: 'base' }
  | { kind: 'zaxis' }                                  // doc 04
  | { kind: 'unit'; rosterIndex: number; unitDefId: string; label: string }   // doc 05
  | { kind: 'transport' }                              // doc 05
export function setupStagingItems(...): StagingItem[]
```

  One pure function, one test, four features — and the "z-axis only appears after planet placement"
  requirement is a table row, not a conditional buried in JSX.
- An item that has been placed (or whose command is in flight) is **removed from the list by the
  re-seed**, not by local state — except doc 05's locally-composed roster, which is explicitly
  different and says so there.
- Planet art: reuse the planet marker texture the map already loads
  (`PLANET_MANIFEST_BY_ID[uiId].sourceFile`); if the tile art is not reachable from the HUD, render
  the `[PLACEHOLDER]` tile (name + area count + connector directions) rather than a wrong image.

> **CORRECTION (post-implementation, iteration 7 as-built) — wrong field cited.**
> `PLANET_MANIFEST_BY_ID[uiId].sourceFile` is a **build-time-only** source-tree filename, meaningful
> solely to `scripts/prep-assets.mjs`'s copy step (which renames it into
> `public/assets/planets/<uiId>.jpg` on the way in) — the map itself never reads `sourceFile` at
> runtime, and pointing an `<img>` at it directly would be exactly the "guess an asset path and
> render a possibly-broken `<img>`" the hookup guide's asset policy (§1.4) forbids. The shipped
> staging tile instead reads `Catalog.planetsMeta[uiId].faceArt` (`/assets/planets/<uiId>.jpg`) —
> the same runtime path `scene/map/Planet.tsx` already loads to texture a *placed* planet, so it can
> never be "unreachable" in a way the map's own render wouldn't also suffer from. See
> [`../../design/ui-design/14-setup-phase.md`](../../design/ui-design/14-setup-phase.md) §14.4.

---

## 4. Highlighting where a planet may go

### The data

For the dragged planet `P`, take every legal candidate:

```ts
matchPlacePlanet(legal, { enginePlanetId: P }).candidates   // PlacePlanet[]
```

Each candidate is either `attachment: null` (empty map) or
`attachment: { existingPlanet, existingPlanetPrintedSide?, existingSide?, newPlanetPrintedSide }`.

> **Read the existing-planet side ONLY through `sc-console/core`'s `attachmentPrintedSide(a)`.**
> The component name differs between engine builds (doc 01 §2) and the drift alarm cannot see it.
> This is the exact defect that once printed `attached to Vyctor V/undefined` in the console.

> **CORRECTION (post-implementation, iteration 7 as-built) — that helper cannot actually be called
> from here.** `attachmentPrintedSide` is declared in `ui-console/src/core/commands/labels.ts` but
> is never re-exported through `sc-console/core`'s package entry point, so `live/**` structurally
> cannot import it. The shipped call site instead reads the side through
> `placePlanetAttachmentSides` in `src/live/commandBridge.ts` — the single reader of both spellings
> (`a.existingPlanetPrintedSide ?? a.existingSide`), tested for both spellings plus the
> neither-present case. See the correction on doc 01 §2.

### The geometry

Everything needed is already in `src/live/projection/galaxyLayout.ts`:

- `SIDE_TO_DIR` — printed `Side` → printed `Direction`.
- The existing planet's own `PlanetPlacement` (`layout.planets.get(uiId)`) carries `pos`,
  `quarterTurns`, `rotationY`.
- `placeNeighbour(base, baseSideDir, neighbourSideDir)` (line 305) — **the very function
  `deriveGalaxyLayout` uses to position a planet across a route.** Feed it the existing planet's
  placement, the compass direction of `existingPlanetPrintedSide` (i.e. `rotateDirection(printedDir,
  existingPlacement.quarterTurns)`), and the new planet's printed side, and it returns exactly the
  `{x, z, quarterTurns}` the planet will end up at once the server confirms.

⇒ **The ghost is not a guess.** It is the same computation, on the same inputs, that will run on the
next re-seed. If the two ever disagree the ghost is wrong and a test should say so (§7).

`placeNeighbour` and `rotateDirection` are module-private/exported respectively — export
`placeNeighbour` (and keep it pure) rather than duplicating its arithmetic.

> **CORRECTION (post-implementation, iteration 7 as-built) — the instruction above is a DEFECT; it
> was caught before shipping, and this is the most important correction in this iteration's docs.**
> Do **not** feed `placeNeighbour` a pre-rotated `rotateDirection(printedDir, quarterTurns)` for the
> existing side. `placeNeighbour(base, baseSide, neighbourSide)`'s own first line already performs
> that exact rotation internally (`rotateDirection(baseSide, base.quarterTurns)`) — following this
> section's literal instruction applies `quarterTurns` **twice**. Both `Attachment` sides are
> already printed (tile-local) and must pass straight through unrotated; `placeNeighbour` alone
> rotates. The shipped code (`src/live/setupPlacementGhosts.ts`) does exactly that.
>
> A negative-control test (`setupPlacementGhosts.test.ts`) reproduces this section's literal
> (wrong) formula and measures it against the real `deriveGalaxyLayout` result across all 4 seed
> rotations × 4×4 existing/new side pairs (256 cases): **192 of 256 disagree.** The 64 that happen
> to agree are exactly the cases where the anchor planet sits at `quarterTurns === 0` — meaning a
> test fixture built with a single rotation would have passed while shipping this bug. This is risk
> **R1** from doc 06 §6's own risk table, realised. See
> [`../../design/ui-design/14-setup-phase.md`](../../design/ui-design/14-setup-phase.md) §14.5 for
> the full as-built account.

### The rendering

New scene layer `src/scene/map/SetupPlacementLayer.tsx` (sibling of the existing
`BuildPlacementLayer`), reading one small store:

`src/state/setupPlacementStore.ts` — the **discrete** state only:
`{ dragging: {kind, id} | null, candidates: PlacementGhost[], hoveredIndex: number | null }`, where

```ts
interface PlacementGhost {
  key: string                       // stable: `${existingUiId}-${existingDir}-${newDir}`
  world: { x: number; z: number }   // from placeNeighbour + gridToWorld
  rotationY: number
  commandIndex: number              // index into the candidate array — submit that one verbatim
}
```

> **CORRECTION (post-implementation, iteration 7 as-built) — `world` cannot live where this sketch
> puts it.** `gridToWorld` lives in `src/scene/constants.ts`, and neither `live/**` nor `state/**`
> may import `scene/**` (`live/importBoundary.test.ts` enforces this at scan time) — so the
> conversion this sketch calls for cannot happen in the store this section places it in. The shipped
> `PlacementGhost` (`src/state/setupPlacementStore.ts`) instead carries a **grid** cell, `grid: {
> x: number; z: number }`, exactly the same coarse cell `PlanetState.pos` carries — not a world
> position. `src/scene/map/SetupPlacementLayer.tsx` calls `gridToWorld(ghost.grid.x, ghost.grid.z)`
> at render time, the identical pattern `Planet.tsx` already uses for a placed planet: one
> conversion, in the one layer that owns world space. See
> [`../../design/ui-design/14-setup-phase.md`](../../design/ui-design/14-setup-phase.md) §14.5.

The **continuous** pointer position stays a module-level ref, exactly as `placementStore.ts` does
(its header states the rule and the reason). No `setState` per pointermove, none in `useFrame`
(hookup guide §1.8).

Each ghost renders as a translucent planet-sized disc + a connector tick on the joining side;
`hoveredIndex` (a discrete change, so store-driven is fine) brightens one. `hoveredIndex` is
resolved by the same nearest-target search the drop will use, so **the highlight can never promise a
destination the drop then refuses** — the property doc 03 of iteration 6 established for unit drags.

Register one `DropTarget` per ghost (`scene/dnd/registry.ts`'s `useRegisterDropTarget`, memoized)
with id `setup-ghost-<key>` and `accepts: p => p.kind === 'setupPlanet' && p.id === draggedPlanet`.
That reuses the scene's existing hit-testing wholesale instead of writing a second one.

### The empty-map case

Zero candidates have an attachment ⇒ zero ghosts ⇒ nothing to highlight. Register a **single**
board-wide drop target (`setup-first-planet`) covering the board plane, so a drop anywhere submits
the one `attachment: null` candidate. The planet lands centred because the *engine* centres it;
the client does not choose a position at all.

---

## 5. Submitting, and the in-flight ghost (decision D6)

`PlacePlanet` has no `editable` aspect ⇒ `submitDirect` through `submitAndReport`.

Submission is **verbatim**: `candidates[ghost.commandIndex]`, never a command the client assembles
from a planet id and two sides. This is what keeps the "no client-side rules" boundary intact even
though the UI is doing geometry — the geometry decides *which offered candidate you meant*, never
*whether it is legal*.

While the submit is in flight, keep the chosen ghost rendered as a solid provisional planet, and
clear it **when the submit resolves** — not when the re-seed is observed to contain the planet.
That is `placementStore`'s existing lifecycle rule (its "LIFECYCLE HONESTY" header) and decision
**D6**; a one-frame gap where neither ghost nor real planet is on the board is the accepted,
architecture-consistent behaviour.

On rejection: clear the provisional, leave the planet in the staging area, toast the rejection.

---

## 6. The base — mostly already built

`PlaceBase`/`DeclineBasePlacement` already work end to end (doc 01 §5). Iteration 7's job is to make
them **discoverable**, not to rebuild them:

1. **The staging item.** While `SetupFrame.pendingBaseDecision.player === me`, the staging area
   shows a base token. Dragging it onto an area of the pending planet submits the matching
   `PlaceBase` — a second `resolveSceneDropTarget` caller whose accepting targets are
   `AreaMarkers`' existing per-area targets, extended to accept `'setupBase'`.
2. **The click keeps working.** `handleSetupAreaClick` stays exactly as it is; the drag is additive.
   A player who clicks an area still gets the same command (and the same chooser when Decline is
   also legal).
3. **Highlight the legal areas** during the base drag, via the existing reactive-highlight pattern
   (`useBuildDropHighlight`/`useUnitDropHighlight` → a new `useSetupBaseDropHighlight`), so the
   pending planet's areas light up the moment the token is picked up.
4. **Decline is already in the button area.** `DeclineBasePlacement` is a Tier-1 prompted entry in
   the Commands bar, auto-expanded exactly when `pendingBaseDecision.player === seat`
   (`commandsArea.ts:126,260`). The ask's "if decline is possible, show that in the button area" is
   **already satisfied** — verify it live (doc 06 §5) and change nothing.
   In round 2 it is simply not legal (`GAL-BG-080`), so the bar shows nothing. Correct, no work.

Do **not** add a second Decline button next to the staging area. The iteration-6 integration fix
(`commandsArea.ts`'s header CORRECTION) is the standing precedent: two surfaces for one command is
a defect, even when both work.

---

## 7. Tests

| Test | Asserts |
|---|---|
| `commandBridge.test.ts` | `matchPlacePlanet` filters by planet id; returns the `attachment: null` candidate on an empty map; **reads the existing side through `attachmentPrintedSide`** — one case per spelling (`existingPlanetPrintedSide` and legacy `existingSide`), both resolving |
| `setupPlacementGhosts.test.ts` | candidate → ghost: `placeNeighbour`'s output for a hand-built layout; stable `key`; one ghost per candidate; **round-trip property** — for a candidate whose placement is then applied, `deriveGalaxyLayout` puts the planet at the ghost's own `{x, z, quarterTurns}` (this is the test that catches a rotation-frame mistake) |
| `setupStagingModel.test.ts` | the D5 step table, all five rows; a planet with an unknown ui id is omitted with a diagnostic, not defaulted |
| `sceneDrop.test.ts` | the extracted search behaves identically to the old private one (port `buildDrop.test.ts`'s cases); `buildDrop.test.ts` itself passes **unmodified** |
| `liveGestures.test.ts` | planet drop with 1 ghost submits that candidate verbatim; 0 candidates ⇒ no submit + a miss report; a `'setupBase'` payload never reaches the planet path |
| `importBoundary.test.ts` | unchanged and passing — `hud/setup/**` must not import `sc-console/core` |

## 8. Open questions to settle while building

- **Does the staging area collide with `TopBar`?** The build staging modal is already centre-top.
  Setup's is never on screen at the same time (different frames), but the vertical offset must be
  checked against `TopBar`'s phase strip — iteration 6 doc 06 fixed exactly this class of collision
  for the build modals; reuse those measurements rather than new magic numbers.
- **Camera framing.** With one planet on the board the default camera may be far too wide. Out of
  scope to auto-frame, but note it in the live-verification log if it makes the gesture awkward.

> **CORRECTION (post-implementation, iteration 7 as-built) — no such measurement existed to reuse.**
> Iteration 6 doc 06 fixed only the **bottom**-bar collision (introducing `--hud-safe-bottom`,
> `calc(var(--bottom-h) + 8px)`), for the build overlay's modals. It never touched a TopBar
> collision — the build modals were left at a flat `top: 2.5vh`, on the stated premise that "only
> the bottom is wrong, the top is fine." Iteration 7 is what actually introduced the top-edge
> mirror, `--hud-safe-top: calc(var(--topbar-h) + 8px)`, and it is consumed in exactly one place:
> `SetupStaging.tsx`'s own placement (`top: var(--hud-safe-top)`).
>
> Also worth recording: the pre-existing build **Staging** modal's `top: 2.5vh` was left unchanged
> by this iteration and does **not** clear `--topbar-h` (`clamp(40px, 6vh, 56px)`) at ordinary
> viewport heights — `2.5vh` sits under the clamp's `6vh` middle term across the common viewport-
> height band, i.e. there is a residual, unaddressed collision risk on that one older modal. It was
> out of scope here (Setup's own modal never shows at the same time as the build overlay) but should
> not be assumed fixed by this iteration's `--hud-safe-top` work. See
> [`../../design/ui-design/14-setup-phase.md`](../../design/ui-design/14-setup-phase.md) §14.4.
