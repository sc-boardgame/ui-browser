# 04 — Stream C: the remaining movers, built and deferred

Doc 01 catalogued eight ways an entity changes location. Docs 02 and 03 cover four of them
(`MoveUnit`, `TransportUnit`, `Retreat`, and — via the shared resolver — nothing else yet). This
doc covers the rest: **two to build**, **four to defer with reasons written down**.

---

## 1. Build vs. defer, and the test that decides it

The question is not "is it a movement command" but **"does the map already show a token the player
could grab, and can the map name the destination?"**

| Command | Token on the map? | Destination nameable by the map? | Verdict |
|---|---|---|---|
| `UseRecall` | yes — a unit | yes — an area | **build** (§2) |
| `LiftBase` | yes — `BaseMarker.tsx` | yes — an area | **build** (§3) |
| `WithdrawCloakedUnit` | **no** — the unit is named by `skirmishIndex` | yes | defer (§4.1) |
| `UseRetreatEventCard` | no — the gesture is *playing a card* | yes | defer (§4.2) |
| `PlaceStartingForces` | no — units don't exist on the board yet | yes, but N at once | defer (§4.3) |
| `PlayEventCard`/`RelocateUnitsChoice` | yes — units | yes — any area in the galaxy | defer (§4.4) |

---

## 2. `UseRecall` — small, but **not** a copy of `matchUnitDrop`

**Fields:** `player, order, unit, destAreaIndex` — byte-identical to `MoveUnit`. It is tempting to
route it through the same matcher. **Do not.** Two differences make that wrong:

1. **The source planet is unconstrained.** `LegalCommandGenerator.java:1108-1112` offers Recall for
   *every unit the player controls, on any planet*. `matchUnitDrop`'s same-planet branch
   (`commandBridge.ts:115`) would silently exclude exactly the interesting case — recalling a unit
   from across the galaxy, which is the whole point of the ability.
2. **The destination therefore needs a frame gate.** With the source unconstrained, filtering on
   `destAreaIndex` alone would match a Recall targeting the *active* planet's area 1 when the
   player dropped on some *other* planet's area 1. This is the same false-positive
   `matchBuildUnitDrop` was written to prevent (`commandBridge.ts:258-263`) — area indices are not
   globally unique.

**So it mirrors `matchBuildUnitDrop`, not `matchUnitDrop`:**

```ts
/** A unit drop → the legal `UseRecall` for that unit + area, if any. Takes `WirePlayerView`
 *  (not `ProjectionIndex`) for the same reason `matchBuildUnitDrop` does: only the open frame
 *  knows which planet an `destAreaIndex` is an index INTO. `UseRecall` is a MOBILIZE-phase
 *  command (`LegalCommandGenerator.java:1102`) despite `COMMAND_SPECS` labelling it 'combat' —
 *  see doc 01 §2. Nothing here reads that label; the gate is the open `MobilizeFrame`. */
export function matchRecallDrop(
  legal: readonly Command[],
  wireView: WirePlayerView,
  gesture: { draggedUnit: UnitId | undefined; toUiPlanetId: string; toAreaIndex: number },
): GestureMatch {
  const top = topFrame(wireView)
  const framePlanet = top && top['@kind'] === 'MobilizeFrame' ? top.planet : undefined
  if (framePlanet === undefined || engineToUiPlanetId(framePlanet) !== gesture.toUiPlanetId) return match([])
  if (!gesture.draggedUnit) return match([])
  const key = idKey(gesture.draggedUnit)
  return match(legal.filter((c): c is UseRecall =>
    c['@type'] === 'UseRecall' && idKey(c.unit) === key && c.destAreaIndex === gesture.toAreaIndex))
}
```

No `editable` aspect ⇒ direct submit through the existing `submitAndReport`. Add it to doc 03 §3's
one resolver; when both a Move and a Recall are legal for one drop, the chooser shows both, which is
correct — they consume different resources (Recall is once per order, `MobilizeFrame.recallUsed`).

**Note for the implementer:** `MobilizeFrame` is the frame kind to check — confirm its exact
`@kind` string and `planet` field against `sc-console/core`'s frame types before writing the guard,
the same way `matchBuildUnitDrop` checks `'BuildFrame'`. Do not copy the string from this doc.

---

## 3. `LiftBase` — the one new draggable token

**Fields:** `player, order, base, destAreaIndex`. Terran only; same planet; the destination must be
**genuinely friendly**, not merely empty (`Command.java:182-186`) — a distinction the client must
never try to evaluate, only render.

### 3.1 The base is already on screen

`scene/map/Planet.tsx:166` renders `<BaseMarker/>` snapped to its own area centroid, exactly like a
unit token (`tokens/BaseMarker.tsx`). It is simply not draggable. This is the same starting position
`BuildableUnits` tiles were in before Phase 3 M4.

### 3.2 No `ProjectionIndex` change is needed — and that is the design

`BaseId` is **not** projected today: `projectView.ts:376-378` emits
`base: { ownerId, areaIndex }` with no id. The obvious move — add a `baseIdByUiPlanet` lookup — is
**unnecessary**, because the matcher never has to name the base:

- At most one base exists per planet (that is what `BaseAlreadyOnPlanet` enforces).
- `LiftBase` is gated on the open `MobilizeFrame`, whose `planet` is the only planet in play.

So the same frame-gate-then-filter-by-area shape as §2 selects the right command without the client
ever handling a `BaseId` — a *selection*, never a construction. Prefer this over growing the
projection: the hookup guide §2.2 permits adding an index field, but the cheapest correct design is
not to need one.

### 3.3 The edits

1. **`DragKind` gains `'base'`** — in `scene/dnd/types.ts` *and* its hand-synced mirror in
   `state/uiStore.ts` (both files carry a comment saying they are kept in sync manually; update
   both comments too).
2. **`BaseMarker.tsx` gains a pointer-down** that calls `setDrag({ entityId: <ui planet id>,
   kind: 'base', fromPlanet })` — live mode only, so mock's base marker stays inert and every
   existing base-marker test passes unmodified. Follow `UnitGroupTokens.tsx`'s handler exactly
   (`e.button !== 0` guard, `e.stopPropagation()` so it never starts a camera pan).
3. **`DragLayer.tsx` gains a `case 'base'`** rendering a floating `BaseMarker` look-alike, beside
   the existing `'unitGroup'` / `'routeMarker'` cases.
4. **`AreaMarkers.tsx`'s `accepts`/`onDrop`** branch on the new kind, exactly as they already do
   for `'buildUnit'` — the file's existing `p.kind === 'buildUnit' ? … : …` ternary becomes a small
   switch. Keep the mock branch untouched.
5. **`matchLiftBase` + `submitLiftBaseDrop`**, mirroring §2.

### 3.4 Scope honesty

`LiftBase` is Terran-only and rare. It is included because it is genuinely self-contained (it
touches no file Streams A or B touch except `AreaMarkers.tsx`'s branch) and because leaving the one
already-rendered non-unit token undraggable is the kind of gap that generates a bug report. **If the
iteration runs long, this is the item to drop** — it is the lowest value of the four built ones.
Say so in the milestone doc rather than quietly half-landing it.

---

## 4. Deferred, with reasons — each must be written into `10-known-limitations.md`

### 4.1 `WithdrawCloakedUnit` — no token to grab

The command carries `skirmishIndex`, not a `UnitId`; the actual unit comes from the engine's own
pending cursor, `BattleFrame.pending.awaitingCloakWithdrawal[side]` (`BattleDecider.java:2513`).
The map has no rendering of "the unit in skirmish 2" — skirmish structure exists only inside the
console's battle screen, which is console-only by the standing Phase-3 scope guard.

A map gesture would first require rendering skirmish pairings on the board. That is a battle-UI
feature, not a movement feature, and it should be scoped as one.

### 4.2 `UseRetreatEventCard` — the gesture is playing a card

Its destination is an area, but the thing the player *acts on* is an Event card in their play area.
Card→map drag is an **already-open known limitation** (`10-known-limitations.md`, "Card → map
drag": the `DragKind = 'card'` variant exists in the type but no card ever initiates a drag). This
command should land *with* that feature, not force a bespoke one-off path for a single card type.

Note also that its source units are never named — it moves *all* the player's units in the
contested area — so even with a card drag, the gesture would need to communicate "all of them",
which the retreat gesture in doc 03 does not have to.

### 4.3 `PlaceStartingForces` — a different interaction model

`unitAreaIndexes` is a **positional list, index-aligned to `Catalog.startingUnits[faction]`'s fixed
roster order** (`Event.StartingForcesPlaced`, `api-reference.md:824`) — there are no unit ids to
drag, because the units do not exist on the board yet. One command assigns the whole force, and its
`editable: ['areaList']` aspect exists precisely because it is a bulk assignment.

A drag-per-unit gesture would have to accumulate uncommitted client-side state across many drags
and submit once — the `buildStagingStore` pattern, not the drag-submits-a-command pattern this
iteration is about. Setup already has a working console path. Deferred as a *design* difference,
not a difficulty.

### 4.4 `PlayEventCard` + `RelocateUnitsChoice` — reachable only through the resolution wizard

Surprise Assault relocates up to `maxUnits` units, all sharing one source area, to any area in the
galaxy. The units *are* on the map and the destination *is* an area, so a gesture is conceivable —
but the command it produces is a `PlayEventCard` whose `resolutions` map must be built by
`ResolutionEditor`'s step machine (Iteration 5, doc 03). A map drag would need a second entry point
into that wizard, mid-flow, carrying a partially-chosen resolution.

That is a real feature ("start an event-card resolution from the board") and deserves its own
scoping. Deferring it also keeps this iteration clear of M11's combinatorial-collapse problem,
which Iteration 5 explicitly flagged as its one genuinely hard design problem.

---

## 5. Test bar for Stream C

| Test | File | Kind |
|---|---|---|
| `matchRecallDrop` returns nothing when the drop planet ≠ the `MobilizeFrame` planet | `commandBridge.test.ts` | pure, new — pins §2's false-positive guard |
| `matchRecallDrop` matches a unit dragged **from another planet** (the case `matchUnitDrop` would drop) | `commandBridge.test.ts` | pure, new — pins §2.1 |
| `matchLiftBase` gated on frame planet, filtered by area; >1 falls back to the chooser | `commandBridge.test.ts` | pure, new |
| The resolver offers Move + Recall as 2 candidates when both are legal | `liveGestures.test.ts` | new |
| `'base'` drags are inert in mock mode; existing `BaseMarker` tests pass unmodified | `BaseMarker`-adjacent | regression proof |
| Both `DragKind` unions (scene + uiStore) list the same members | a small new pure test | guards the hand-sync comment |
