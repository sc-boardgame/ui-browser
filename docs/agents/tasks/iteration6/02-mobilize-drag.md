# 02 — Stream A: make the shipped Mobilize drag usable

**Goal.** A player executing a Mobilize order moves their units by dragging them, never opening the
console. Concretely: pick up one marine, see the areas it may enter light up, drop it in one, and
watch it move — or, if the drop was illegal, be *told so*.

**Non-goal.** Adding a new command. `MoveUnit` and `TransportUnit` are already submitted by
`submitUnitDrop`. This stream changes *how the gesture resolves and how it reports*, not what it
sends.

---

## 1. The three defects, restated as acceptance criteria

| # | Today | After Stream A |
|---|---|---|
| A1 | Dropping a 3-marine stack opens a 3-row chooser of near-identical `labelCommand` rows | Dropping *a marine* moves *that marine*, no chooser |
| A2 | An illegal drop snaps back in silence | An illegal drop toasts an honest, non-guessing message |
| A3 | Only the area under the cursor highlights, and only for build drags | Every area the dragged unit may legally enter highlights the moment it is picked up |

---

## 2. A1 — per-unit drag identity

### 2.1 Why this is cheap

`Command.java:139-140` says the intended interaction outright: *"One unit per command … moving
several means issuing this command several times."* The UI is already 90% of the way there —
`UnitGroupTokens` renders **one `<UnitModel>` per unit** (`expandUnitInstances`), it just throws the
instance's identity away at pointer-down and drags the whole group.

And the correspondence needed is already guaranteed by construction (doc 01 §6):
`projectView.ts:355-361` sorts each group's `members` deterministically, and
`unitInstances.ts:21-29` emits a group's `count` instances contiguously in that same order.
**The i-th rendered model of a group is `unitsByGroup.get(groupId)![i]`.** Nothing is derived; an
index is threaded.

### 2.2 The edits, in dependency order

**(a) `src/scene/map/tokens/unitInstances.ts`** — expose the index a caller can't otherwise
recover (the flat list interleaves groups, so a list-wide index is *not* the per-group one):

```ts
export interface UnitInstance {
  groupId: string
  ownerId: PlayerId
  unitDefId: UnitGroup['unitDefId']
  /** 0-based position of this unit WITHIN ITS OWN GROUP — the index into
   *  `ProjectionIndex.unitsByGroup.get(groupId)`, which projectView.ts emits in the same
   *  deterministic (type, index) order this function preserves. Not the index in the returned
   *  flat list: that interleaves groups. */
  indexInGroup: number
}
```

Pure change, extend `unitInstances.test.ts` — assert that two groups' instances each restart their
`indexInGroup` at 0.

**(b) `src/state/uiStore.ts`** — `DragState` gains one optional field (additive; the store's frozen
shape grows the same way `fromRoute` did in Iteration 3):

```ts
/** [Iter. 6, A1] For a 'unitGroup' drag: WHICH member of the group is being dragged — an index
 *  into ProjectionIndex.unitsByGroup's member list for `entityId`. Set only in LIVE mode
 *  (mock has no per-unit command and must keep its whole-group move/hide behaviour, §2.3). */
memberIndex?: number
/** [Iter. 6, A1] The area the drag STARTED in. `fromPlanet` alone cannot express this, and
 *  A2 needs it to tell a drop-back-where-it-started (a cancel) from a genuinely illegal drop
 *  (an error) — see §3.2's drop-in-place rule. Set for 'unitGroup' drags in both modes; it is
 *  inert in mock, which never reaches A2's branch. */
fromAreaIndex?: number
```

Set it in the same `setDrag` call as `memberIndex` — `UnitGroupTokens` already has the area in
scope as the enclosing `areas.map((area, ai) => …)` binding, so this costs one property, not a
lookup. Unlike `memberIndex` it is **not** live-gated: it describes the gesture, not the command,
and keeping it unconditional avoids a second mode branch in the same handler.

Mirror it on `src/scene/dnd/types.ts`'s `DragPayload` (the two shapes are kept in sync by hand —
see `uiStore.ts:20`'s existing note) and on `liveGestures.ts`'s structural `LiveDragPayload`.

**(c) `src/scene/map/tokens/UnitGroupTokens.tsx`** — set it at pointer-down, live only:

```ts
const live = useIsLiveMode()            // from '../../../live/liveReact' — the sanctioned surface
// …
setDrag({
  entityId: inst.groupId,
  kind: 'unitGroup',
  fromPlanet: planetId,
  ...(live ? { memberIndex: inst.indexInGroup } : {}),
})
```

and relax the hide rule so only the dragged unit vanishes:

```ts
// Hide the instance(s) being dragged — they're rendered by <DragLayer/> instead. In live mode
// exactly ONE unit is in flight, so only that instance hides and the rest of the stack stays on
// the board (which is now the truth: the command moves one unit). In mock, memberIndex is unset
// and the whole group hides, byte-identical to before.
if (drag?.entityId === inst.groupId &&
    (drag.memberIndex === undefined || drag.memberIndex === inst.indexInGroup)) return null
```

**(d) `src/scene/controls/useDragToken.ts`** — carry it into the payload (two sites: the `payload`
built at effect start, and the object literal passed to `dt.onDrop`, which today re-spreads fields
by hand rather than forwarding `payload`).

**(e) `src/live/commandBridge.ts`** — `matchUnitDrop`'s gesture gains `memberIndex?: number`:

```ts
const members = index.unitsByGroup.get(gesture.groupId) ?? []
if (members.length === 0) return match([])
// [Iter. 6, A1] A per-unit drag narrows the candidate set to the ONE dragged unit. An absent or
// out-of-range index falls back to the whole group deliberately: a stale index must degrade to
// the pre-Iteration-6 behaviour (a chooser), never to an inert map.
const dragged = gesture.memberIndex !== undefined ? members[gesture.memberIndex] : undefined
const memberKeys = new Set((dragged ? [dragged] : members).map((u) => idKey(u)))
```

Everything below that line is unchanged.

**(f) `src/live/liveGestures.ts`** — thread `payload.memberIndex` through `liveAcceptsUnitDrop` and
`submitUnitDrop` into the matcher. No other change.

### 2.3 Why mock mode is untouched — and how that is proved

`memberIndex` is never set outside live mode, so: `matchUnitDrop` isn't called at all in mock;
the hide rule's `memberIndex === undefined` branch keeps the whole-group hide; and
`gameStore.moveUnitGroup` still moves the whole group. **Every existing `UnitGroupTokens` /
`useDragToken` / `AreaMarkers` test must pass unmodified** — that is the regression proof
(hookup guide §4.5). If one needs editing, the gating is wrong; fix the gating, not the test.

### 2.4 When the chooser still appears — and why that is correct

A1 removes the *illegitimate* chooser (N identical units). Three legitimate cases remain, and all
must keep working:

1. **Multi-route transport** — one unit, one destination area, two owned transports on two
   different routes reaching that planet. Genuinely ambiguous; `labelCommand` distinguishes the
   rows by route. Already covered by `commandBridge.test.ts`'s existing case.
2. **Move *and* Retreat both legal for one drop** — introduced by doc 03. Two genuinely different
   actions.
3. **Move *and* Recall both legal** — doc 04 §2.

---

## 3. A2 — an honest toast on an illegal drop

### 3.1 The precedent this follows

This is the *same reversal* the Iteration-4 follow-up already made for staging drags: **"always
allow, but show it's illegal"** (`10-known-limitations.md`, the staging row). The mechanism is also
already established — `live/buildDrop.ts`'s `resolveBuildPlacementTarget` resolves a release with a
**structural filter, never `accepts()`**, precisely so an illegal drop can still be reported. Unit
drags are the one gesture that never got that treatment.

### 3.2 The edits

**(a) `src/scene/dnd/hitTest.ts`** — a second pure export beside `nearestValidTarget`:

```ts
/** [Iter. 6, A2] The nearest target within `maxDist`, IGNORING `accepts` — so a release that no
 *  target would accept can still be reported to the player instead of failing silently. Never
 *  used to commit a drop; only to name where the player aimed. */
export function nearestTarget(point, targets, maxDist): DropTargetId | null
```

Colocated test in `hitTest.test.ts`: same fixtures as `nearestValidTarget`, asserting it returns a
target the latter rejects.

**(b) `src/scene/controls/useDragToken.ts`** — one `else` branch in `up`:

```ts
const up = (ev: PointerEvent) => {
  const id = hitAt(ev.clientX, ev.clientY)
  if (id) { /* … unchanged commit path … */ }
  else if (payload.kind === 'unitGroup') {
    // [Iter. 6, A2] Nothing accepted the release. Resolve where the player AIMED (accepts-blind)
    // so live mode can say why nothing happened. Silent in mock, where accepts is always true for
    // a unitGroup and this branch is unreachable for an on-target release.
    const g = groundRef.current
    const missId = g ? nearestTarget(g, toHitTargets(useUiStore.getState().dropTargets), DROP_SNAP_RADIUS) : null
    const t = missId ? useUiStore.getState().dropTargets[missId] : undefined
    if (t?.planetId !== undefined && t.areaIndex !== undefined &&
        // Drop-in-place is a CANCEL, not an error — see the trap below.
        !(t.planetId === payload.from && t.areaIndex === payload.fromAreaIndex)) {
      reportUnitDropMiss(payload, t.planetId, t.areaIndex)
    }
  }
  useUiStore.getState().setDrag(null)
  setHighlightId(null)
}
```

A release into empty space resolves nothing and stays silent — that is a cancel, not an error.

### 3.2.1 The trap: `nearestValidTarget`'s origin-skip does not fire for unit drags

`hitTest.ts:25-27` skips the drag's origin so an in-place drop snaps back:

```ts
if (payload.from !== undefined && t.id === payload.from) continue
```

**That comparison never matches for a `'unitGroup'` drag.** `useDragToken.ts:56` sets
`originId = drag.fromPlanet` — a bare planet id — while area targets are registered as
`` `${planetId}#area${index}` `` (`AreaMarkers.tsx:57`). The skip works as intended only for
`'routeMarker'` drags, whose `fromRoute` *is* the target's own id.

Today that mismatch is harmless: the drop silently snaps back either way. **A2 makes it harmful** —
without the guard above, picking a unit up and putting it back down would fire an error toast
telling the player their own starting area is illegal. Hence `fromAreaIndex` in §2.2(b).

Resist the tempting "fix" of making `originId` a compound `planet#areaN` id: `fromPlanet` is typed
`PlanetId` and is read as a planet elsewhere in the same effect (the floating token's start anchor,
`useDragToken.ts:66-73`). Adding a separate, honestly-named field is smaller and cannot break the
route-marker path.

**(c) `src/live/liveGestures.ts`** — the reporter:

```ts
/** [Iter. 6, A2] Report a unit drop that no drop target accepted. Live mode only. Says WHAT is
 *  true ("no legal move…"), never WHY — the cause (not your turn, no Mobilize order open, the
 *  area is full, the unit already moved this order, MOB-BG-090's one-enemy-area rule) is the
 *  server's to know, and guessing it would be a client-side rulebook by the back door
 *  (hookup guide §3.1). */
export function reportUnitDropMiss(payload: LiveDragPayload, toUiPlanetId: string, toAreaIndex: number): void {
  if (!liveModeActive()) return
  reportOutcome({ kind: 'error', message: `no legal move for this unit into ${toUiPlanetId} area ${toAreaIndex + 1}` })
}
```

`reportOutcome` already pushes to both `LiveToasts` and `consoleStore.notices`, so the panel's
history agrees with the toast — same as every other gesture.

### 3.3 The wording rule, stated once

**Never explain a rejection the server didn't explain.** Doc 01 §4.4 lists three reasons a move can
be illegal that are *not* derivable client-side (`movedThisOrder`, the order-scoped single-enemy-
area `+2` allowance, per-area unit limits). `submitBuildPlacement`'s existing message
(`liveGestures.ts:362`) already models the right register — *"phrased as a fact, not a guess at the
cause"*. Copy that register.

---

## 4. A3 — highlight every legal destination during the drag

The single biggest usability win, and the smallest diff.

**(a) `src/live/liveReact.ts`** — mirror `useBuildDropHighlight` exactly, keyed off the scene's own
drag state instead of `buildDragStore`:

```ts
/** [Iter. 6, A3] Whether this area should ring-highlight during an in-progress live UNIT drag —
 *  legal-driven, the sibling of `useBuildDropHighlight` for the scene-native drag. Recomputes on
 *  drag start/end AND on a legal-cache refresh mid-drag. */
export function useUnitDropHighlight(uiPlanetId: string, areaIndex: number): boolean {
  const drag = useUiStore((s) => s.drag)
  const live = useIsLiveMode()
  useLiveLegalSeq()
  if (!live || drag?.kind !== 'unitGroup') return false
  return liveAcceptsUnitDrop(
    { kind: drag.kind, id: drag.entityId, memberIndex: drag.memberIndex },
    uiPlanetId, areaIndex,
  )
}
```

`live/**` → `state/**` is an allowed edge (`liveGestures.ts` already imports `state/gameStore`);
`importBoundary.test.ts` rule 2 only forbids `scene/**`/`hud/**`. Run it anyway.

**(b) `src/scene/map/AreaMarkers.tsx`** — one line each:

```ts
const unitHighlight = useUnitDropHighlight(planetId, area.index)
const highlight = buildHighlight || unitHighlight
// …color={highlight ? DROP_HIGHLIGHT_COLOR : SNAP_ANCHOR_COLOR} opacity={highlight ? 0.8 : 0.5}
```

**Cost check, since this subscribes ~48 components to `drag`:** `drag` is *discrete* state — it
changes exactly twice per gesture (start, end), never per pointer-move (the live position lives in
`useDragToken`'s ref, per the no-`setState`-in-`useFrame` rule). Two re-render passes per drag is
not a hot path. **Do not** be tempted to move this into `useFrame` or to subscribe to pointer
position.

**Interaction with `movedThisOrder`:** after a unit moves, the re-seed advances `legalSeq`, this
hook recomputes, and that unit's destinations correctly stop highlighting on the next pick-up. The
hook must therefore *not* memoize across `legalSeq` — the `useLiveLegalSeq()` subscription is
load-bearing, not decorative.

There is a second, stronger reason to read `legal` here rather than the frame: **`movedThisOrder`
is not available client-side at all.** The engine's `MobilizeFrame` is
`(order, planet, recallUsed, movedThisOrder)` (`api-reference.md:1034`), but `sc-console/core`'s
mirror (`model/view.ts:114-119`) carries only `order`, `planet`, `recallUsed` — the set was never
added. Harmless for this design, and a good illustration of why the legality read is the right one:
the affordance is correct even though the fact behind it is invisible. **Worth reporting upstream**
as a wire-mirror gap, but it blocks nothing here — do not add the field just to consume it.

---

## 5. A4 — fix the doc that has been wrong since Phase 3

`docs/design/ui-design/12-live-map.md` §12.4.1 currently claims one drag submits *"the first group
member the server offers a legal move for."* The code has never done that — it opened the chooser.
Rewrite §12.4.1 to state the **as-built-after-A1** behaviour (one drag = the *dragged* unit,
selected by `memberIndex`), and say explicitly that the previous text was inaccurate rather than
silently replacing it — the file's own convention for corrections (see its §12.11 entries).

Also update: `10-known-limitations.md`'s "Multi-unit drag batching is deferred" bullet, which
describes the group-drag model this stream replaces.

---

## 6. Explicitly not built (stretch, and why it stays a stretch)

**Modifier-drag batching** — hold a modifier, drag once, and repeat `MoveUnit` for the whole stack
until the server stops offering one. Tempting, and *newly* cheap now that A1 makes a single drag
correct. Left out of scope because:

- It needs a submit **loop** with re-fetched legality between iterations (each accepted `MoveUnit`
  changes `movedThisOrder` and the destination's remaining capacity, doc 01 §4.4), so it cannot
  just fire N commands from one `legal` snapshot — that would send moves the server will reject.
- It needs a partial-failure story (3 of 5 moved, then the area filled) that the current
  fire-and-forget toast path has no shape for.

Revisit only after A1–A3 have been used in a real game. Record it in `10-known-limitations.md` as a
*narrowed* deferral (the reason changed: it is no longer "the gesture is group-granular", it is
"batching needs a sequenced submit loop").

## 7. Test bar for Stream A

| Test | File | Kind |
|---|---|---|
| `indexInGroup` restarts per group; contiguous within a group | `unitInstances.test.ts` | pure, extend |
| `matchUnitDrop` with `memberIndex` selects exactly one unit's `MoveUnit` | `commandBridge.test.ts` | pure, new cases |
| `matchUnitDrop` with an out-of-range `memberIndex` falls back to the whole group | `commandBridge.test.ts` | pure, new |
| `matchUnitDrop` with `memberIndex` still returns >1 for a genuine multi-route transport | `commandBridge.test.ts` | pure, new — pins §2.4 |
| `nearestTarget` returns a target `nearestValidTarget` rejects; both return null past `maxDist` | `hitTest.test.ts` | pure, new |
| `reportUnitDropMiss` is a no-op in mock mode and pushes one notice in live | `liveGestures.test.ts` | new |
| **Drop-in-place is silent**: releasing on the drag's own `(fromPlanet, fromAreaIndex)` reports nothing | `useDragToken`-level or a pure extraction | new — pins §3.2.1 |
| `useUnitDropHighlight` false in mock, false with no drag, true only for accepting areas | `liveReact.test.ts` | new |
| Every pre-existing scene/DnD test passes **unmodified** | — | the §2.3 regression proof |
