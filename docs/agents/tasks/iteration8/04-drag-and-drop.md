# 04 — Drag and drop: staging → skirmish

The ask: *"The idea is that the player can drag and drop units from the staging area into the
skirmish zones."*

Mechanically this is `BTL-BG-060`/`CBT-BG-090` — **step 5, assign supporting units** (doc 01 §1):
the controller of the leftover units chooses which skirmish each one joins. In the prototype nothing
is submitted (README D4); the drop mutates `combatStore` and that is all.

---

## 1. Why combat runs its own drag controller

This repo has two drag systems (hookup guide §1.7) and six shipped DOM→scene drops. The combat
viewport uses **neither system's registries**, for the reason argued in README D2 and restated here
concretely, because "just reuse `sceneDrop.ts`" is the obvious wrong turn:

| Shared thing | Why combat can't join it | What combat does instead |
|---|---|---|
| `src/live/cameraRegistry.ts` — **one** module-level `LiveCameraController`, written by `CameraControlProvider` inside `<MapViewport>` | A second canvas registering itself silently redirects every *map* drop's ground raycast (build tiles, setup planets, starting forces) to the combat camera. Not registering leaves combat with no camera to raycast through. | Nothing. `combatGroundPoint` (doc 03 §4) is a **closed-form inverse** of a *fixed, known* camera — no live camera needed, and it is unit-testable with no canvas. |
| `state/uiStore.ts`'s `dropTargets` — one flat map | Combat slots would enter `resolveSceneDropTarget`'s nearest-target search for map drags, and map areas would enter combat's. Both are silent wrong-answer failures, not crashes. | Nothing is registered. The hit test searches the **computed slot table** (doc 03 §3), which is deterministic and needs no registration at all. |
| `scene/controls/useDragToken.ts` — the scene-native token drag | It is wired to `uiStore.drag`, `DragLayer`, `AreaMarkers` and the map's camera. Reusing it means reusing all four. | A local controller (§3), modelled on `BuildDragContext` — which exists for precisely this reason: *"the drag sources are heterogeneous and live in DIFFERENT trees."* |
| `hud/common/dnd/snapRegistry.ts` — `SnapRegistry` (live DOM rects) | Combat's targets are world-space slots, not DOM rects. | The **pure** half, `nearestSnap`, is genuinely reusable in shape but not in units; combat gets a 12-line world-space sibling, `nearestSlot` (§4), that mirrors it exactly — including the deterministic tie-break. |

**Net new machinery: one drag controller, one 12-line nearest-slot search.** Everything else is a
pure function that already had to exist for the scene to render at all. This is *less* than joining
the shared path would cost, not a parallel universe built out of pride.

> **If a future iteration adds a second drag inside the combat viewport** (a hand card onto a card
> slot — doc 05 §4 names it as the obvious next one), it goes through this same controller as a
> second `payload.kind`, exactly as `BuildDragContext` runs two gestures off `payload.target`. Do
> not add a third controller.

---

## 2. The gesture, end to end

```
 pointerdown on a staging tile (DOM, band 2 right)
   └─ CombatDragProvider.startDrag({ kind: 'combatUnit', unitId, … }, clientX, clientY)
        └─ combatDragStore.begin(payload)          ← discrete: React state, one flip
        └─ window pointermove listeners attached

 pointermove (every event, no React state)
   └─ setCombatPointer(clientX, clientY)           ← module-level ref
   └─ CombatDragGhost reads it in useFrame → combatGroundPoint() → moves the 3D model
   └─ nearestSlot(...) → setHoveredSlotId(id)      ← discrete, but see §5 on the no-op guard

 pointerup
   └─ resolve: nearestSlot(ground, candidateSlots, COMBAT_SNAP_RADIUS)
        ├─ hit  → combatStore.assignSupport(unitId, row)        (+ the unit leaves staging)
        └─ miss → snap back to staging; toast nothing (§6)
```

**There is no floating DOM ghost.** This repo's convention for a drag heading into a 3D scene is
that *the real model in the scene is the ghost* — stated in `buildDragApi.ts`'s `target: 'toMap'`
branch (*"renders NO DOM ghost — the real 3D model in `scene/map/BuildPlacementLayer.tsx` IS the
ghost"*) and reaffirmed by Iteration 7's `SetupCarriedPiece.tsx`, which deleted a hand-copied DOM
chip for exactly this reason. `CombatDragGhost` is that layer here.

> **CORRECTION (Iteration 8, live-defect pass — "dragging units back to staging, they disappear
> behind the staging area").** The claim above is no longer true, and the reason is a gap this
> section didn't account for: `CombatChrome`'s band 2 (the two staging panels, `.hud-combat-staging`)
> is **opaque DOM painted ABOVE the canvas** (chrome z-index 1 over canvas z-index 0,
> `CombatViewport.css`), while `CombatDragGhost`'s model lives *inside* the canvas, underneath it.
> The moment a drag carries the pointer up under a staging panel — which is exactly where "drag a
> placed unit back into staging" legitimately ends — the panel painted over the 3D model and the
> dragged unit vanished outright, compounded by `CombatUnitSlots`/`CombatStagingArea` already hiding
> the SOURCE tile/model for the gesture's duration (this same section's own last paragraph). The fix,
> in `CombatDragContext.tsx`: a SECOND, DOM-space ghost, mounted alongside the 3D one and shown only
> while the pointer is over a staging panel (`overStagingPanel`, a live `getBoundingClientRect` query
> against `.hud-combat-staging` — not the containing band, which includes the non-opaque gap between
> the two panels). This is `BuildDragContext.tsx`'s own two-gesture idiom, but keyed to **screen
> occlusion** rather than `payload.target`: unlike Build's `toStaging`/`toMap` split (decided once, at
> pickup), the SAME combat payload legitimately crosses both a battlefield slot (3D-ghost territory,
> where the snapped-position preview has no DOM equivalent) and a staging panel (opaque-DOM territory)
> within one gesture, so there is no drag-start moment that picks the right representation for the
> whole gesture. `CombatDragGhost` itself is UNCHANGED — it keeps rendering the entire time and is
> simply, harmlessly painted over whenever the DOM ghost is the one currently visible. See
> `CombatDragContext.tsx`'s own header CORRECTION and `CombatDragContext.css`'s header for the
> mechanism; `CombatDragContext.test.tsx`'s "the DOM ghost" describe block is the regression guard.

---

## 3. `CombatDragProvider` — the controller

`src/hud/combat/CombatDragContext.tsx` + `src/hud/combat/combatDragApi.ts`, split the same way
`BuildDragContext.tsx`/`buildDragApi.ts` are (so the `.tsx` exports only a component, keeping
fast-refresh happy, and a *source* can import the hook without pulling in the provider).

```ts
// combatDragApi.ts
export interface CombatDragPayload {
  /** Only one kind in the prototype. A second ('combatCard') is the named extension point — §1. */
  kind: 'combatUnit'
  unitId: string
  /** Where the drag started, so a miss can restore it and a re-drop can vacate it. */
  from: { kind: 'staging' } | { kind: 'support'; row: number }
  /** Presentational only — the ghost's model + colour, captured at drag start so the release
   *  never has to re-resolve them (the same reason BuildDragPayload carries label/color). */
  unitDefId: string
  color: string
}

export interface CombatDragApi {
  startDrag: (payload: CombatDragPayload, clientX: number, clientY: number) => void
}
```

`from` is the one field `BuildDragPayload` has no analogue for, and it is what makes the gesture
**bidirectional**: a supporter already placed in row 1 can be dragged into row 2, or back onto the
staging panel. `CBT-BG-090` allows exactly that until the step is confirmed, and the engine has
`UnassignSupport` for it (doc 01 §3), so building it now costs one field and saves the hookup
iteration a re-design.

**Continuous vs. discrete state**, per hookup guide §1.8:

| Value | Frequency | Where it lives |
|---|---|---|
| pointer client x/y | every `pointermove` | module-level ref in `combatPan.ts`'s sibling `combatDragPointer.ts` |
| the ghost's world position | every frame | derived in `useFrame`, never stored |
| `dragging: boolean`, active payload | once per gesture | `combatDragStore` (zustand) |
| `hoveredSlotId: string \| null` | changes only when the slot changes | `combatDragStore`, written through a **no-op-when-unchanged** setter |

That last row is the one that bites: a naïve `setHoveredSlotId` on every `pointermove` re-renders
the whole row tree at pointer frequency. The setter compares and returns the same state object when
unchanged — the identical guard `SetupStaging.tsx`'s header describes (*"written to module refs / a
no-op-when-unchanged store setter rather than to React state"*).

---

## 4. The hit test

```ts
// combatSceneLayout.ts (pure, colocated-tested)

/** Mirrors hud/common/dnd/snapRegistry.ts's `nearestSnap` for WORLD space: the slot whose position
 *  is nearest `point` on the ground plane and within `radius`, or null. Ties break deterministically
 *  in favour of the earlier slot in `slots` (strict `<` keeps the first-seen winner), so the result
 *  never depends on iteration order — the same contract, and the same wording, as `nearestSnap`. */
export function nearestSlot(
  point: { x: number; z: number },
  slots: CombatSlot[],
  radius: number,
): CombatSlot | null

/** Snap radius, world units. Sized off the slot geometry rather than copied from the map's
 *  DROP_SNAP_RADIUS (2.5 world units == half a planet grid step), which is meaningless at this
 *  scale — a whole skirmish row is under 1 unit deep. */
export const COMBAT_SNAP_RADIUS = ROW_PITCH * 0.55
```

**Candidate slots.** The search is not run over the whole table. `candidateSlotsFor(payload, table)`
filters first, and this filter is the prototype's entire "legality" model (README D4 — a *layout*
constraint, not a rules one):

| Payload | Candidates |
|---|---|
| `kind: 'combatUnit'` from staging or a support slot | the **prospective support slot** of each row, **on the viewer's side only** |

Note it is one prospective slot **per row**, not per existing supporter: dropping into a row appends
to that row's support list, and which position within the row a supporter takes is layout's
business, not the player's. That is faithful to `CBT-BG-090` ("the controller chooses which
*skirmish*"), and it keeps the hit test to `rowCount` candidates.

The opponent's slots are never candidates — *"only the right staging area is actually controllable."*

---

## 5. Highlights

Two, both driven off `combatDragStore` and both rendered inside `CombatSkirmishRows`:

1. **Candidate outlines** — the moment a drag begins, every candidate slot (§4) draws a dashed
   ground outline. This is the map's own "legal destinations highlight on pickup" behaviour
   (Iteration 6, Stream A2), which is what taught this repo that a drag with no visible destinations
   reads as broken.
2. **Hover ring** — the currently-`hoveredSlotId` slot draws a solid ring in the viewer's faction
   accent, plus a **ghost preview** of the unit at the exact position it would take.

Both are `<mesh>`es positioned from the slot table (doc 03 §3), so a highlight can never appear
anywhere a drop wouldn't land — the two read the same table.

The ghost preview matters more than it sounds: `cardColumnX` (doc 03 §3.3) means adding a supporter
to the widest row **pushes both card columns outward for every row**. Showing the resulting position
before release is what stops that from reading as a glitch.

---

## 6. Release rules

| Release | Effect |
|---|---|
| Over a candidate slot, within `COMBAT_SNAP_RADIUS` | `combatStore.assignSupport(unitId, row)`. If `from.kind === 'support'`, the unit is removed from its old row first (one action, one store update — never remove-then-add as two). Dropping onto the row it is already in is a **no-op**, not a remove-and-re-add. |
| Anywhere else, having started **from staging** | Snap back. Silent — no toast. |
| Anywhere else, having started **from a support slot** | Return to the **staging area** (i.e. `unassignSupport`). |
| Over the opponent's half | Same as "anywhere else" — there are no candidate slots there, so it is a plain miss. |
| Pointer leaves the window / `pointercancel` | Treated as a miss. The listener set is torn down in the same `onUp`-shaped closure `BuildDragContext` uses, so there is no path that leaves listeners attached. |

**Why a miss from staging is silent but the map's is a toast.** Iteration 6's A2 replaced a silent
snap-back with an honest toast because on the map a miss usually means *"that move was illegal"* —
information the player needs. Here a miss means *"you released over empty ground"*, which is not
information; the candidate outlines (§5) already showed where the drops were. `liveToasts` is a
live-mode module anyway (`src/live/hud/`), and the prototype touches no `live/**` code (README D6).

**The dragged unit disappears from the staging panel for the duration** and reappears on a miss —
`StagingCanvas.ParkedItem`'s `if (draggedId === item.id) return null` pattern, applied to the DOM
tile list.

---

## 7. Files this doc creates

```
src/hud/combat/
  combatDragApi.ts            — the payload + context types + useCombatDrag()
  CombatDragContext.tsx       — the provider: window listeners, release routing, plus (CORRECTION,
                                Iteration 8 live-defect pass) a second DOM-space ghost shown only over
                                band 2's opaque staging panels — see §2's CORRECTION block
  CombatDragContext.css       — (CORRECTION, same pass) that DOM ghost's own paint
  combatDragStore.ts          — zustand: dragging, payload, hoveredSlotId (no-op-when-unchanged)
  combatDragStore.test.ts
  combatDragPointer.ts        — module-level pointer ref (continuous value, per hookup guide §1.8)
  CombatDragGhost.tsx         — the in-flight unit model, positioned in useFrame
  CombatSlotHighlights.tsx    — §5's candidate outlines + hover ring + preview; one of the three
                                children of CombatSkirmishRows (doc 03 §7's composition point)
  combatDrop.ts               — PURE: candidateSlotsFor + the release decision table (§6)
  combatDrop.test.ts          — every row of §6's table, plus the from-support cases
```

Both `.tsx` files above are **low-opacity materials**: see doc 08 §5.3 — `transparent` plus a hard
`alphaTest` discards *every* fragment once opacity drops below the threshold, which in Iteration 7
made a preview marker fully invisible rather than faint.

`nearestSlot`/`COMBAT_SNAP_RADIUS` live in `combatSceneLayout.ts` beside the slot table they search,
not here — one module owns the geometry.

`<CombatDragProvider>` wraps **both** `<CombatScene/>` and `<CombatChrome/>` inside
`CombatViewport.tsx`, because the drag's source is DOM (a staging tile) and its target is R3F — the
exact heterogeneity `BuildDragContext.tsx`'s header exists to explain.

---

## 8. Tests worth naming now

`combatDrop.test.ts` is where a reviewer should look first. Beyond §6's table:

- **A drop that changes `halfExtentX`.** Assign a third supporter to a row that had two; assert
  `cardColumnX` moved, that the card slots moved with it, and that `combatPanLimit` grew. This is
  the one cross-module interaction in the whole feature and the one a refactor is most likely to
  break.
- **A drop while `rowCount === 0`.** No candidates, so every release is a miss. Must not throw.
- **Re-drop onto the same row** is a no-op (`combatStore` state is referentially unchanged).
- **`nearestSlot` tie-break determinism**, mirroring `snapRegistry.test.ts`'s own tie case.
