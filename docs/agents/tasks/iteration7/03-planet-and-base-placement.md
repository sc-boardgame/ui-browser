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
