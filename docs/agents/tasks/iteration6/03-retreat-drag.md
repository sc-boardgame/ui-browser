# 03 — Stream B: Retreat as a map gesture

**Goal.** When a battle reaches Step 9 and the player owes a retreat, they drag a unit out of the
contested area onto the destination area — and the existing console `RetreatEditor` opens,
pre-loaded, to choose *which* units go. No new editor, no new modal, no new store.

**Why this is the highest value-per-line item in the iteration.** Retreat is the ask's own second
half, it is the one movement command with a genuinely awkward console path (a collapsed leaf buried
under `DoMenu` → drill by route → drill by area → editor), and its map gesture is ~80 lines
because every hard part already exists.

---

## 1. What makes it cheap: the confirm mailbox already handles it

`Retreat` declares `editable: ['unitList']` (`catalogOfCommands.ts:579-591`). Therefore
`commandTypeNeedsConfirm('Retreat')` is **already `true`**, and `submitAndReport`
(`liveGestures.ts:121`) **already** routes any such command to `openConfirmFor` instead of the wire:

```ts
async function submitAndReport(cmd: Command): Promise<void> {
  if (commandTypeNeedsConfirm(cmd['@type'])) { openConfirmFor(cmd); return }
  // …direct submit…
}
```

`openConfirmFor` sets `consoleStore.pendingConfirm`; `ConfirmSend.tsx:55` already dispatches the
`unitList` aspect to `RetreatEditor`. **So the entire submit half of this stream is zero new code.**
All Stream B has to write is the matcher and the dispatch.

This is exactly the hookup guide §3.3 contract — *"Never build a second payment/set editor for a map
gesture; every editable command routes through this one mailbox."*

## 1.1 …but the mailbox opens the console panel, and that is now against the direction

**Maintainer directive, stated during review:** *"What we definitely don't want is a redirect to the
console — the console should not be required anymore in a finished game."*

`openConfirmFor` sets `consoleStore.pendingConfirm` **and opens the console panel**. So the
zero-code path above is, precisely, a console redirect: the player drags a unit on the map and the
console panel pops open to ask which units retreat. That is the interaction the directive rules out.

Two options, and the recommendation is the first:

1. **Recommended — a small in-HUD retreat picker.** `live/hud/RetreatPicker.tsx`, mounted by
   `LiveHud` beside `CommandChooser`, driven by `sc-console/core`'s **pure** `retreatUnitChoices` /
   `withRetreatUnits` — *the exact two functions the console's `RetreatEditor` is itself a thin
   driver over* (`src/console/RetreatEditor.tsx` is ~60 lines, almost all JSX). `live/hud/**` may
   import `core`, so this needs no boundary change. It is a checkbox list plus a
   "retreating N unit(s)" tally — realistically under 100 lines, and it reuses the same pure core
   logic, so it is **not** a second implementation of the rules, only a second surface. Precedent:
   `ResolutionEditor`'s `InlinePaymentStep` already reuses `PaymentEditor`'s underlying pure core
   functions rather than the component, for the same reason.
   - It should reuse doc 09's confirm modal as its shell where that fits, or sit beside it —
     decide when building; both are pop-layer-free `live/hud` components.
2. **Fallback — keep `openConfirmFor` for this iteration** and record the console dependency as an
   explicit known limitation with the end-goal attached. Choose this only if Stream B is running
   out of room; it is strictly a step backwards from the directive, so it must be *recorded*, not
   silently taken.

**Everything else in this doc is unaffected.** The matcher (§2), the destination-not-units
asymmetry (§2.2) and the candidate collapse (§2.3) are all upstream of where the unit list is
chosen, and they stay exactly as specified whichever option is taken. Only the final hop changes.

The same directive touches two other places: doc 07 §4(b) (the Strategy editor opens in the bar,
not the console) and doc 08 §5 (the chooser's legacy "open in console ▸" row).

---

## 2. The matcher

### 2.1 Shape

```ts
/**
 * A unit drop during a pending retreat → the legal `Retreat` commands it could mean.
 *
 * Mirrors `matchUnitDrop`'s destination resolution exactly:
 *  - `route` absent (wire `null`) ⇒ a same-planet retreat: the drop planet must BE the dragged
 *    unit's own planet.
 *  - `route` present ⇒ a cross-route retreat: the route must actually reach the drop planet
 *    (same `routeTouchesPlanet` helper, same `uiRouteByRouteId` lookup).
 *
 * TWO things make it differ from every other matcher in this file — see §2.2 and §2.3.
 */
export function matchRetreatDrop(
  legal: readonly Command[],
  index: ProjectionIndex,
  gesture: {
    draggedUnit: UnitId | undefined   // resolved from (groupId, memberIndex) by the caller
    sourceUiPlanetId: string | undefined
    toUiPlanetId: string
    toAreaIndex: number
  },
): GestureMatch
```

### 2.2 Difference 1 — the drag names the **destination**, not the units

Doc 01 §4.3: `Retreat` carries `units: List<UnitId>`, chosen in the editor. So *which* unit the
player grabbed does not determine what is submitted — it only expresses "retreat, that way".

That is a real asymmetry with `MoveUnit` and it must be stated in the matcher's doc comment, or the
next reader will assume a bug. The dragged unit is still used, for one thing only: **deciding
whether the gesture means a retreat at all.** A legal `Retreat`'s own `units` list is a
server-offered field, so filtering on membership is a structural selection, not a rule:

```ts
const draggedKey = gesture.draggedUnit ? idKey(gesture.draggedUnit) : undefined
// …then, per candidate:
if (draggedKey !== undefined && !c.units.some((u) => idKey(u) === draggedKey)) return false
```

Without this, dragging an *opponent's* token, or a unit not in the battle, would offer a retreat.
With it, the affordance appears only on units the server itself listed as retreat-eligible. If
`draggedUnit` can't be resolved (a stale `memberIndex`), the filter is skipped — degrade to
offering the retreat, never to an inert map (same defensive posture as doc 02 §2.2(e)).

### 2.3 Difference 2 — the candidates must be **collapsed** before they are offered

This is the one thing that will break if it is not designed for.

`LegalCommandGenerator.java:1612-1663` enumerates `combinations(ownUnits, requiredCount) ×
destinations`. For 5 units owing a 2-unit retreat with 3 destinations, that is
`C(5,2) × 3 = 30` legal `Retreat` commands — **all with the same `@type`, most differing only in
`units`**. Handing those to `openChooser` would produce a 30-row popover of near-identical labels:
precisely the defect doc 02 exists to remove, reintroduced at ten times the scale.

**Collapse by the command's own `groupBy` key — `['route', 'destAreaIndex']`** (doc 01 §2), keeping
the first candidate per key as the representative:

```ts
// The console does exactly this collapse for the same command (`grouping.ts`, `menuNav.ts:52`:
// a collapsed-count leaf stands in for N candidates and opens an editor). We reproduce the key,
// not the code — `grouping.ts` is a console-internal module outside the live→console import
// allowance, which permits only consoleStore/connectionConfig.
const byDest = new Map<string, Retreat>()
for (const c of matching) {
  const key = `${c.route ?? 'same'}|${c.destAreaIndex}`
  if (!byDest.has(key)) byDest.set(key, c)
}
return match([...byDest.values()])
```

Discarding the other candidates loses nothing: `RetreatEditor` rewrites `units` wholesale via
core's `withRetreatUnits`, so any representative for a given (route, area) reaches the same
submittable command set. **State that in the code comment** — a reader will otherwise flag the
discard as a bug.

After collapsing, a drop on one area normally yields **exactly one** candidate → straight to
`openConfirmFor`. Two candidates only when the same area is reachable both directly and across a
route, which is a real ambiguity and correctly goes to the chooser.

---

## 3. Dispatch: one gesture, three possible meanings

`AreaMarkers.tsx`'s `onDrop` must not grow a third parallel branch. Introduce **one resolver** in
`liveGestures.ts` that the drop target calls, and let it consult the matchers in turn:

```ts
/** [Iter. 6] The single live resolution of a unit drop. Consults every matcher whose command could
 *  explain this gesture and offers the union: Move/Transport (doc 02), Retreat (doc 03), Recall
 *  (doc 04 §2). 0 → report the miss; 1 → submitAndReport (which routes an editable command to the
 *  confirm mailbox by itself); >1 → the chooser, because the alternatives are genuinely different
 *  actions, not near-duplicates. */
export function submitUnitDrop(payload: LiveDragPayload, toUiPlanetId: string, toAreaIndex: number): void
```

Keeping the existing name and signature means `AreaMarkers.tsx`'s `onDrop` is **unchanged** by
Streams B and C — they only extend what the resolver consults. That is the point of routing every
scene gesture through `liveGestures`.

`accepts` (`liveAcceptsUnitDrop`) must be widened in the same way and stay a pure
`getState`-reading presence check with no fetch — it runs during hover hit-testing. Extract the
shared candidate computation into one internal function that both `accepts` and the resolver call,
so the highlight can never disagree with what the drop does.

**Chooser labelling.** With Move and Retreat candidates side by side, the rows must be
distinguishable. `labelCommand` (from `sc-console/core`) already prefixes by command type, and
`liveLabelCtx()` already threads `view` so unit labels carry their area suffix (the Iteration-5
labels fix). Verify this in the live run, doc 05 §4 — it is a one-look check, and a chooser with
two rows reading the same thing would undo the stream's value.

---

## 4. Is a retreat drag available at the right times?

Nothing in the client decides this — `legal` does. Two engine behaviours worth knowing while
testing, both from doc 01:

- **`Retreat` is never offered when no legal destination exists.** `Command.java:787-789`: the
  engine destroys the required units directly the instant Step 9 opens. So "I can't drag anywhere"
  is a faithful rendering of a real game state, not a bug — and A2's toast will say so honestly.
- **The retreating side may be the defender** under `BTL-BG-290`'s Assist exception. Do not write
  an attacker/defender assumption anywhere.

---

## 5. The overflow hazard — the one thing that needs a deliberate decision

**`Retreat` does not reject an over-capacity destination. It accepts it and silently destroys the
excess**, in the client-supplied `units` order (`Command.java:783-786`,
`BattleDecider.java:2427-2436`). A player who drags a 4-unit retreat into a 2-capacity area loses
two units and is told nothing.

Two options, and the recommendation is the first:

1. **Recommended: a static, always-shown caution in the retreat confirm step**, e.g. *"units beyond
   the destination's capacity are destroyed, in the listed order"*, plus making the editor's
   ordering visible as a *priority* (it already is one — the list is priority-ordered). This costs
   one line of copy, computes nothing, and cannot be wrong.
2. **Rejected for now: compute the overflow count.** It requires deciding what counts against a
   destination's limit — and doc 01 §4.4 shows that limit is *not* a static number
   (`MOB-BG-090`'s `+2` enemy-area allowance is order-scoped and derived from board state). Any
   client computation would be a rulebook re-implementation, and a wrong one would be worse than
   silence: it would be a confident wrong number.

The honest fix for (2) is upstream — a server-provided "this many will be destroyed" field on the
offered command. **Record that as a known limitation with the upstream ask**
(`10-known-limitations.md`), exactly as `discardTopId` was handled (hookup guide §2.5, option 2):
render the honest absence, request the field.

---

## 6. Test bar for Stream B

| Test | File | Kind |
|---|---|---|
| Same-planet retreat: `route == null` matches only when drop planet == source planet | `commandBridge.test.ts` | pure, new |
| Cross-route retreat: matches only when the route reaches the drop planet | `commandBridge.test.ts` | pure, new |
| **Collapse**: 30 hand-built candidates over 3 destinations collapse to 3 | `commandBridge.test.ts` | pure, new — pins §2.3 |
| A unit absent from every candidate's `units` yields no retreat candidate | `commandBridge.test.ts` | pure, new — pins §2.2 |
| An unresolvable `draggedUnit` still offers the retreat (degrade, don't go inert) | `commandBridge.test.ts` | pure, new |
| `Retreat` never reaches `submitDirect` unedited (`needsConfirm === true`) — it goes to the picker | `liveGestures.test.ts` | new — pins §1/§1.1 |
| The picker's confirm produces a command whose `units` came from `withRetreatUnits`, never hand-built | `RetreatPicker`-adjacent pure test | new — pins §1.1's "second surface, not second implementation" |
| The resolver returns Move + Retreat as 2 candidates when both are legal | `liveGestures.test.ts` | new — pins §3 |
| Mock mode: the resolver is never reached; existing `AreaMarkers` tests unmodified | — | regression proof |
