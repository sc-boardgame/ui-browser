# 5. Starting forces — many drags, one command

**Step:** `PLACE_STARTING_FORCES`.
**Command:** `PlaceStartingForces { player, unitAreaIndexes: number[], transportRoute: RouteId }`.
**Stream:** C (needs doc 03's staging + `sceneDrop`; independent of doc 04).

---

## 1. Why this is the hardest one

Every other Setup gesture submits on release. This one **cannot**: the command carries the area
assignment of *every* starting unit plus the transport's route, all at once. Placing one Marine is
not a command — it is a third of one.

So the shape is: **compose locally, submit once.**

1. The staging area shows my faction's starting-unit roster (one item per roster entry, in roster
   order) plus one transport item.
2. Each unit is dragged onto an area of my base's planet; each drop records `rosterIndex → areaIndex`
   in a local store and drops a provisional token on the board.
3. The transport is dragged onto a route connected to that planet; that records `transportRoute`.
4. When every roster entry and the transport are assigned, a **Confirm** button appears in the
   button area. Clicking it submits **one** `PlaceStartingForces`.
5. Any assignment can be changed until Confirm — drag a placed unit to another area, or back to the
   staging area to unassign it.

---

## 2. The roster — and the two `core` functions that already do this

`unitAreaIndexes` is **index-aligned with the faction's roster**: `SetupDecider.java:616` reads
`catalog.startingUnits().get(player.faction())`, refuses on a length mismatch
(`Rejection.StartingUnitCountMismatch`), and assigns `roster.get(i) → unitAreaIndexes.get(i)`.

⇒ The UI must present the roster **in the catalog's own order** and submit an array in that same
order. `rosterIndex` is not cosmetic — it is the join key of the whole feature. Never sort the
staging items, never collapse identical unit types into one stack.

**Do not write that read.** `sc-console/core` already exports the exact pair (doc 01 §3.5), and two
shipped drivers already use them — the TUI's `runAreaListEditor` and **this repo's own**
`src/console/StartingForcesEditor.tsx`:

```ts
import { startingForcesRows, withAreaAssignment } from 'sc-console/core'

startingForcesRows(cmd, view, catalog)  // -> { unitDef, label, areaIndex }[]  — roster order,
                                        //    printed labels, viewer's own faction, index-aligned
withAreaAssignment(cmd, rowIndex, area) // -> a copy of cmd with one index reassigned
```

`live/**` may import `sc-console/core`, so the map gesture uses these directly. It needs **no**
projected roster (doc 01 Gap 3 exists for doc 02's picker, not for this doc), no label lookup of its
own, and no bespoke composition helper.

**The transport count is structural, not data.** `catalog.startingTransports(faction)` is real
printed data (all six factions: 1) but the engine's own note says nothing reads it dynamically —
`PlaceStartingForces`'s single bare `transportRoute` field enforces "exactly one" by construction
(doc 01 §3.5). Emit exactly one transport staging item, unconditionally. Reading
`startingTransports` to decide *how many* would invent a data dependency the command shape does not
have.

Under Brood War the roster moves to a Leadership card (`GAL-BW-145`). When that lands it is
`startingForcesRows`' problem, upstream in `ui-console` — one more reason not to fork the read here.

**The base planet** is not on the command at all; the engine derives it from my base
(`SetupDecider.java:621`). The UI still needs it, to know which areas to highlight: the planet of my
own `BaseEntity` in `view.state.bases`. No base yet ⇒ no candidates ⇒ the staging shows nothing.

---

## 3. Composition state: an in-progress *command*, not a bag of assignments

Because `withAreaAssignment` operates on a `PlaceStartingForces`, the natural local state is **the
command being built**, seeded from an offered candidate — the same "start from a server candidate
and edit it immutably" shape `withCards`/`submitStrategyChoice` and every console editor already
use. That is strictly better than a parallel `Map<rosterIndex, areaIndex>`: the thing on screen and
the thing submitted are the same object, so they cannot drift.

`src/state/startingForcesStore.ts`:

```ts
interface StartingForcesState {
  /** The command under construction, seeded from `legal[0]` of type PlaceStartingForces the first
   *  time the step opens (any candidate will do — every field is about to be overwritten, and
   *  seeding from an offered one guarantees a correct `player` and a well-formed array length). */
  draft: PlaceStartingForces | null
  /** Which roster indexes the player has actually placed. The draft's array is always FULL (the
   *  engine refuses a short one), so "unplaced" cannot be expressed in the draft itself — this is
   *  the set that drives the staging list and the Confirm button's enablement. */
  placed: ReadonlySet<number>
  /** ui route id of the chosen transport route, or null — kept alongside the draft because the
   *  draft stores the wire RouteId and the staging/scene side speaks ui ids. */
  transportUiRoute: string | null

  seed(candidate: PlaceStartingForces): void
  assign(rosterIndex: number, areaIndex: number): void      // withAreaAssignment + placed.add
  unassign(rosterIndex: number): void                       // placed.delete only; draft untouched
  setTransportRoute(uiRouteId: string | null, routeId: RouteId | null): void
  clear(): void
}
```

The `placed` set is the one genuinely new concept here, and it exists for a specific reason worth
stating in the store's header: **`unitAreaIndexes` has no "unassigned" value.** It is a
`number[]` of exactly roster length, and `0` means "area 0", not "not yet placed". Tracking
placement separately is what lets the staging area show five items shrinking to zero without
lying to the draft.

Discrete state only — the in-flight pointer position stays a module ref (`placementStore.ts`'s
header states the rule and the reason).

**Lifecycle.** `clear()` on any observed change of `SetupFrame.step`, and on a successful submit.
This is the one place in the iteration where staging contents are **not** purely re-seed-derived
(decision **D5**'s note), because the assignment genuinely is client-local until Confirm. Say so in
the header, the way `buildStagingStore`'s does for staged workers.

Provisional tokens on the board come from the existing `placementStore.pending` mechanism if its
shape fits, otherwise from a parallel list here rendered by `SetupPlacementLayer`. Prefer reusing
`placementStore` — but do **not** contort its `PendingUnit` shape; a second list with the same
lifecycle discipline beats a shared shape that fits neither.

> **CORRECTION (post-implementation, iteration 7 as-built) — open item O5, resolved to neither
> option offered above.** `src/scene/map/StartingForcesLayer.tsx` holds no token list at all,
> reusing neither `placementStore.pending` nor a parallel list. It reads `startingForcesStore`'s own
> `draft`+`placed` directly on every render and resolves each placed roster index's world position
> from the already-registered area drop target's own `worldAnchor`
> (`useUiStore.dropTargets['<planet>#area<n>']`) — fully derived from state that already exists,
> rather than stored a second time. See
> [`../../design/ui-design/14-setup-phase.md`](../../design/ui-design/14-setup-phase.md) §14.7.

---

## 4. Submitting: compose, then prove it was offered

`PlaceStartingForces` has `editable: ['areaList']`, so `commandTypeNeedsConfirm` is `true` and
`submitAndReport` would route it to the console's `pendingConfirm`/editor (hookup guide §3.3).

**Decision: this gesture bypasses that and submits directly — because the map gesture IS the
editor**, driving the very same `withAreaAssignment` the console editor drives, from drags instead
of number inputs. Routing a fully-composed assignment into a console editor so the player can
retype the same array is exactly the "two surfaces for one command" defect the iteration-6
integration fix (`commandsArea.ts` header CORRECTION) settled. `StartingForcesEditor.tsx` stays
available and unchanged for anyone who prefers it; the map path does not feed into it.

What makes that safe is **not** trusting the draft. Before submitting, find it in the legal set:

```ts
// commandBridge.ts
export function matchStartingForces(
  legal: readonly Command[],
  gesture: { draft: PlaceStartingForces },
): GestureMatch {
  const d = gesture.draft
  return match(legal.filter((c): c is PlaceStartingForces =>
    c['@type'] === 'PlaceStartingForces' &&
    c.transportRoute === d.transportRoute &&
    c.unitAreaIndexes.length === d.unitAreaIndexes.length &&
    c.unitAreaIndexes.every((a, i) => a === d.unitAreaIndexes[i])))
}
```

Note it takes the **draft command**, not loose fields — the draft already carries the wire
`RouteId`, so no `ProjectionIndex` lookup is needed here at all (the ui-route → `RouteId` translation
happens once, at the transport drop, in `setTransportRoute`).

This is a **presence check, not a rule** — the engine enumerates the entire assignment space
(`areaIndexCombinations`, doc 01 §3), so a legal composition is always present and an illegal one
(over an area's unit limit, `GAL-BG-160`) is always absent. Confirm is enabled iff this returns
exactly one candidate, and it submits **that candidate**, verbatim — not the draft. They are equal
by construction; submitting the server's own object keeps the "only ever select, never construct"
property literally true.

> **Deliberate deviation (post-implementation, iteration 7 as-built) — not an error, recorded so a
> reader doesn't mistake the extra guard for scope creep.** The shipped Confirm-enablement check
> (`useStartingForcesConfirm()`, `src/live/liveReact.ts`) requires `placed.size === roster.length &&
> transportUiRoute !== null` **before** even calling `matchStartingForces` — stricter than "this
> section's matcher returns exactly one candidate" alone. Reason: the draft is seeded from an
> *already-legal* offered candidate, so its `transportRoute` field is a real, legal value from the
> moment the step opens — without the extra guard, a player who has placed every unit but never
> touched the transport tile could see Confirm enable on the strength of a route they never chose,
> silently disagreeing with the staging area's own "transport still unplaced" tile. See
> [`../../design/ui-design/14-setup-phase.md`](../../design/ui-design/14-setup-phase.md) §14.7.

⇒ Free bonus: the per-area unit limit needs no client-side check anywhere. An area that would
overflow has no surviving candidate, so the drop is refused by the ordinary `accepts` path and the
button stays disabled — the same mechanism at both ends.

> **Verify the volume first** (doc 01 §3's action item, milestone 0.5). `areaCount ^ rosterSize ×
> routes` is a real number on a real board; if it is tens of thousands, the per-drop scan is still
> fine, but the *fetch* may not be. Measure before building; record in doc 06 §6.

### Highlighting while dragging a unit

`accepts` for a `'setupUnit'` payload on area `(planet, areaIndex)` = "does at least one legal
candidate agree with my current partial assignment **and** put this roster index in this area". That
is a pure function over the partial assignment; put it in `src/live/setupForces.ts` next to the
matcher and test it directly:

```ts
export function areaAcceptsRosterUnit(
  legal, index, partial: ReadonlyMap<number, number>, rosterIndex: number, areaIndex: number,
  uiRouteId: string | null,
): boolean
```

Same for the transport over a route. The partial-consistency filter is what makes the highlight
honest as the assignment fills in.

---

## 5. The Confirm button, in the button area

The ask says "show a confirm button in the button area when all forces are placed". The button area
is the bottom-centre **Commands** strip (`src/live/hud/CommandsArea.tsx`).

`PlaceStartingForces` is currently in `EXCLUDED_COMMAND_TYPES` with the reason
`"editable aspect ('areaList') — Setup's own UI besides"` (`commandsArea.ts:180`). That exclusion is
still right in spirit — the bar must not offer a bare verbatim submit of some arbitrary
server-enumerated assignment — but the bar now needs to host *this* gesture's Confirm.

**Do not** move `PlaceStartingForces` into `COMMANDS_AREA_TIERS`. That table means "submit a legal
candidate verbatim as a button", which is precisely what we must not do here. Instead add a
**gesture-owned row**, the way `UseSpecializedStrategy`'s in-bar card-set menu is a bespoke row
(`CommandsArea.tsx`'s `StrategyCardSetRow`) rather than a plain candidate button:

- a `StartingForcesConfirmRow` rendered when the step is `PLACE_STARTING_FORCES` and this seat has
  candidates;
- disabled with a count ("3 of 5 units placed") until `matchStartingForces` resolves to one;
- on click, submits that candidate through a dedicated `liveGestures.submitStartingForces()` — a
  verbatim-submit path that does **not** go through `submitAndReport`'s editable-command redirect,
  exactly as `submitStrategyChoice` already does and for the same reason (see its doc comment).
- Update `commandsArea.ts`'s `EXCLUDED_COMMAND_TYPES` entry's *reason string* to name this row, so
  the drift-alarm table keeps telling the truth about where the command's one surface is.

---

## 6. Rejection and rollback

One submit, so one outcome. On rejection: keep the whole local assignment intact, clear the
provisional tokens, toast the rejection. Do not clear `startingForcesStore` — the player's work is
the only thing they'd lose, and the assignment is still valid input for a retry after the board
changes. `placementDrag.ts`'s cart-restore-on-rejection is the precedent for "the gesture's own
state survives a refusal".

---

## 7. Tests

| Test | Asserts |
|---|---|
| `commandBridge.test.ts` | `matchStartingForces` matches on exact, **order-sensitive** array equality (a permutation of the same multiset must NOT match); differing `transportRoute` ⇒ empty; wrong length ⇒ empty |
| `setupForces.test.ts` | `areaAcceptsRosterUnit` true only when a candidate agrees with the partial assignment; tightens as the partial fills; false for an area no candidate uses (the `GAL-BG-160` limit case, driven by the legal set, never by a client check) |
| `startingForcesStore.test.ts` | `seed` from a candidate; `assign` goes through `withAreaAssignment` and leaves other indexes untouched; `unassign` shrinks `placed` **without** mutating the draft array; clear on step change; **not** cleared on a rejection |
| `setupStagingModel.test.ts` | roster items come from `startingForcesRows` in catalog order, one per entry, identical types **not** collapsed; `rosterIndex` matches position; **exactly one** transport item regardless of `startingTransports` |
| `commandsArea.test.ts` | the drift alarm still passes with the updated exclusion reason; `PlaceStartingForces` is still **not** in `COMMANDS_AREA_TIERS` |
| `liveGestures.test.ts` | `submitStartingForces` submits verbatim and does not open the console confirm |
