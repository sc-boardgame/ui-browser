# 01 — When may a unit be moved? The full catalogue

The brief asked for a dedicated research pass on *"in what scenarios may a unit be moved, i.e. when
does this drag-and-drop need to work."* This is that answer.

## 1. Sources, and why the catalogue below is provably complete

Three source-of-truth artifacts were read rather than trusting prose (`rulesEngine/docs/
api-reference.md` has known drift — Iteration 5's own plan §8.2 caught it missing a `ResearchStep`
value the code had):

1. **`rulesEngine/docs/data/wire-manifest.json`** — the engine's generated manifest: every
   command's name and ordered field list. `ui-console`'s drift alarm
   (`src/core/model/wireManifest.test.ts`) diffs against it, so it cannot silently disagree.
2. **`ui-console/src/core/commands/catalogOfCommands.ts`** — the console's command spec table
   (**65 specs**): per command `phase`, `fields`, `editable`, `groupBy`. This is what
   `commandBridge.ts`'s `commandTypeNeedsConfirm` reads through `COMMAND_SPECS`.
3. **The engine's Java sources** — `LegalCommandGenerator.java`, `MobilizeDecider.java`,
   `BattleDecider.java`, `EventCardDecider.java`, `Command.java`.

**Why the list is exhaustive rather than merely long.** The engine has exactly **one** relocation
primitive: `Event.UnitMoved(UnitId unit, PlanetId planet, int areaIndex)`
(`api-reference.md:759`), which rewrites a `Unit`'s `(planet, areaIndex)` in place and does nothing
else (`reduce/applier/MobilizeApplier.java:52-64`). So enumerating its producers enumerates
movement, completely:

```
grep -rn "new Event.UnitMoved" rulesEngine/src/main/java/
```

yields **exactly six** construction sites — `MobilizeDecider.java:169` (shared by `MoveUnit` and
`TransportUnit`), `MobilizeDecider.java:294` (`UseRecall`), `BattleDecider.java:353`
(`UseRetreatEventCard`), `BattleDecider.java:2431` (`Retreat`), `BattleDecider.java:2513`
(`WithdrawCloakedUnit`), and `EventCardDecider.java:859` (`PlayEventCard` +
`RelocateUnitsChoice`). Two sibling primitives cover the non-unit movers: `Event.BaseMoved`
(`LiftBase`) and `Event.TransportsRelocatedByEventCard`.

Anything not on that list does not move a unit — including everything in §3, which *creates* units.

## 2. Every command that relocates a unit or a base

| Command | Phase (engine) | Wire fields | `editable` | `groupBy` | What moves, and to where |
|---|---|---|---|---|---|
| **`MoveUnit`** | mobilize | `player, order, unit, destAreaIndex` | — | `unit, destAreaIndex` | **One** unit, to another area of the **active planet** (implicit in `MobilizeFrame.planet()` — there is no `planet` field) |
| **`TransportUnit`** | mobilize | `player, order, unit, route, destAreaIndex` | — | `unit, route, destAreaIndex` | **One** unit, from *any other* planet, across a `route` the player owns a transport on, into an area of the active planet |
| **`UseRecall`** | **mobilize** ⚠ | `player, order, unit, destAreaIndex` | — | `unit, destAreaIndex` | **One** unit, from **any planet**, into an area of the active planet **that contains one of the player's own Arbiters**. ≤1 per Mobilize order |
| **`LiftBase`** | mobilize | `player, order, base, destAreaIndex` | — | `base, destAreaIndex` | **A base** (Terran only), to another area of the same planet; destination must be **genuinely friendly**, not merely empty |
| **`Retreat`** | combat (Step 9) | `player, order, units, route, destAreaIndex` | **`['unitList']`** | `route, destAreaIndex` | **Exactly `requiredCount`** units out of a battle; `route` absent (JSON `null`) ⇒ same planet, present ⇒ across it |
| **`UseRetreatEventCard`** | combat (Step 2) | `player, order, card, destAreaIndex` | — | `card, destAreaIndex` | **All** the player's units in the contested area (never named), to another area of **the same planet only** |
| **`WithdrawCloakedUnit`** | combat (Step 7) | `player, order, skirmishIndex, destAreaIndex` | — | `skirmishIndex, destAreaIndex` | **One** cloaked unit, named **not by id** but by the pending cursor `awaitingCloakWithdrawal[side]` |
| **`PlayEventCard`** + `RelocateUnitsChoice(units, planet, areaIndex)` | regrouping (Step 8) | `player, cards, resolutions` | **`['eventCardResolution']`** | `cards` | Up to `maxUnits` units **sharing one source area** (derived from the list), to **any planet in the galaxy** |

⚠ **`UseRecall`'s `phase: 'combat'` in `COMMAND_SPECS` (`catalogOfCommands.ts:664`) is a mislabel.**
The engine gates it on `Frame.MobilizeFrame` (`LegalCommandGenerator.java:1102`), at hook point
`AFTER_MOBILIZE_MOVE`. That file already documents one correction of exactly this class (the
Strategy commands, `catalogOfCommands.ts:708-713`, *"The engine code is the authority here"*); this
looks like an outstanding second instance. **Do not** use the spec's `phase` to decide when a
gesture is offered — use `legal`, as always.

**Non-unit relocation, listed for completeness:** `PlayEventCard` + `RelocateTransportsChoice`
(Emergency Rerouting — moves transports between routes) and `PlayEventCard` +
`SwapZAxisRouteEndpointsChoice` (Navigation Error — moves *routes*; transports on them are
unaffected).

## 3. What is *not* movement

**Creation** — these place units into areas but mint brand-new `UnitId`s and emit no
`Event.UnitMoved`. All already have map gestures (Iterations 4/5) except where noted:
`BuildUnit` (`unit` is a `UnitDefId`, a *type*, not a `UnitId`; `editable: ['payment']`),
`BuildBase`, `BuildTransport`, `PlaceBase` (Setup), `PlaceStartingForces`
(`editable: ['areaList']`, no map gesture), and `PlayEventCard` + `GainUnitsChoice`.

**Removal:** `DestroyUnit`, `DestroyBase`.

**Touches units but does not relocate them** — these rearrange a battle's internal structure, not
board position, and stay console-only: `PairSkirmish`, `UnassignSupport`, `ChooseSkirmishTarget`,
`UseConsume`.

## 4. The four structural facts that decide the whole design

### 4.1 Every mover carries an opaque `order: OrderId` — the client can never construct one

`MoveUnit`, `TransportUnit`, `UseRecall`, `LiftBase`, `Retreat`, `UseRetreatEventCard` and
`WithdrawCloakedUnit` all carry `order`. An `OrderId` is
`(owner, type, special, index)` — it **encodes the order's type**, which is withheld from every
viewer, including the order's own owner, until the order is revealed (`PLAN-BG-060`;
`docs/architecture.md` §6; quoted at length in `commandBridge.ts:157`).

**Consequence, and it is the single most important line in this plan:** "just send it and let the
engine reject it" is not available for any movement command — there is no value the client could
put in `order`. Every gesture must *select* a command the server already offered. This is why the
README's §1 adopts only half the brief's proposal.

### 4.2 `legalCommands` enumerates every concrete (unit, destination) pair — not templates

This is the fact that makes the whole iteration cheap, so it is evidenced rather than asserted.

**The documented contract** (`api-reference.md:155-164`): *"Returns a `List<Command>` of
fully-formed, ready-to-submit command objects (with concrete IDs / indices / payment stubs filled
in). The property the test suite enforces: every command offered is accepted by `reduce`, and every
command `reduce` would accept was offered."* The **only** documented exception is the `payment`
field of the five construction commands (`LegalCommandGenerator.java:98-117`). Movement commands
carry no `payment`, so they fall under the full property.

**The generator code** — every movement generator builds the full cross product and filters each
candidate through the *actual decider*:

```java
// LegalCommandGenerator.java:812-835 — MoveUnit
for (UnitId unitId : ownUnitsOnPlanet)
    for (int area = 0; area < planetDef.areaCount(); area++) {
        Command candidate = new Command.MoveUnit(player, frame.order(), unitId, area);
        if (Decider.decide(state, catalog, candidate) instanceof DecideOutcome.Decided) legal.add(candidate);
    }
```

`TransportUnit` is the triple product `routes × units-elsewhere × areas` (`:846-875`); `UseRecall`
is all own units on any planet × all areas of the active planet (`:1101-1124`); `LiftBase` is own
bases × areas (`:884-907`); `Retreat` is `combinations(ownUnits, requiredCount) × destinations`
(`:1612-1663`), with an explicit javadoc argument that the subset space is small by construction.

**The `groupBy` column of §2 is the corroborating shape**: `buildMenuTree` groups a *flat list of
concrete commands* by those fields. If the engine emitted one template per order, there would be
nothing to group.

**So: for every legal destination of every movable unit, a distinct `Command` object is already
sitting in `liveStore.legal`.** A drag gesture never has to do more than *find* it.

### 4.3 Granularity is per-unit — except the three that carry an `editable` aspect

`MoveUnit` / `TransportUnit` / `UseRecall` / `LiftBase` each name exactly **one** entity. The
multi-unit movers are exactly the ones with an editor aspect: `Retreat` (`unitList`),
`PlayEventCard`/`RelocateUnitsChoice` (`eventCardResolution`), `PlaceStartingForces` (`areaList`).
That is not a coincidence — the engine collapses a combinatorial selection into one command plus an
editor, and `buildMenuTree` renders it as a *collapsed leaf* (`src/console/menuNav.ts:52`).

`MoveUnit`'s own javadoc (`Command.java:139-140`) states the intended interaction directly:
*"One unit per command … moving several means issuing this command several times while
`Frame.MobilizeFrame` stays open."* **The map gesture should mirror that**: one drag, one unit.

**Consequence:** a per-unit mover's gesture names *the unit and the destination* and submits
directly. `Retreat`'s gesture names **only the destination** and hands unit selection to the
existing `RetreatEditor` via the confirm mailbox — see doc 03 §3.

### 4.4 Three engine behaviours a UI must respect

1. **`MobilizeFrame.movedThisOrder`** — a unit that already moved this order is not offered again
   (`UnitAlreadyMovedThisOrder`). Shared across `MoveUnit`/`TransportUnit`/`UseRecall`. A client
   caching a move list across commands would offer stale moves; ours re-reads `legal` on every
   refresh (`legalSeq`), so this is handled — **do not** add a cache that breaks it.
2. **The `+2` enemy-area allowance is order-scoped and single-area** (`MobilizeDecider.java:155-163`):
   once you enter one enemy area, a second is `SecondEnemyAreaThisOrder`. It is derived from board
   state, not stored — a textbook example of why no client-side rulebook can exist here.
3. **Overflow destroys silently.** For `Retreat`, `UseRetreatEventCard` and `RelocateUnitsChoice`,
   units beyond the destination's capacity are **destroyed**, in the client-supplied order, and the
   command is **accepted, not rejected**. A UI that submits a retreat without warning will
   silently kill the player's units. See doc 03 §5 — this is a real hazard, not a nicety.

## 5. Per-command verdict: does it get a map gesture this iteration?

| Command | Verdict | Why | Doc |
|---|---|---|---|
| `MoveUnit` | **Fix the existing one** | Shipped but group-granular, silent on failure, no pre-drop affordance | [02](./02-mobilize-drag.md) |
| `TransportUnit` | **Fix the existing one** | Same gesture, same defects; its multi-route ambiguity is the *legitimate* chooser case and stays | [02](./02-mobilize-drag.md) |
| `Retreat` | **New gesture** | Destination is an area — the map can name it; units come from the existing `RetreatEditor`. High value, no new UI | [03](./03-retreat-drag.md) |
| `UseRecall` | **New, small** | Same fields as `MoveUnit`, but **source-planet-unconstrained** — it needs its own filter, not `matchUnitDrop`'s same-planet branch | [04](./04-other-movers.md) §2 |
| `LiftBase` | **New, self-contained** | The base marker is already rendered (`scene/map/Planet.tsx:166`, `tokens/BaseMarker.tsx`) — it just isn't draggable. Needs a new `DragKind` | [04](./04-other-movers.md) §3 |
| `WithdrawCloakedUnit` | **Deferred** | Its unit is named by `skirmishIndex` / the pending cursor, never by `UnitId`. The map has no token for "the unit in skirmish 2" | [04](./04-other-movers.md) §4.1 |
| `UseRetreatEventCard` | **Deferred** | Starts by *playing a card*; card→map drag is an open known limitation of its own | [04](./04-other-movers.md) §4.2 |
| `PlayEventCard`/`RelocateUnitsChoice` | **Deferred** | Reached only through the event-card resolution wizard; a map gesture would need a second entry into `ResolutionEditor`'s step machine | [04](./04-other-movers.md) §4.4 |
| `PlaceStartingForces` | **Deferred** | `unitAreaIndexes` is a **positional list index-aligned to the fixed starting roster** — not unit ids. A drag-per-unit gesture would accumulate client state and submit once: a different interaction model | [04](./04-other-movers.md) §4.3 |

Every deferral must be written into
[`../../../design/ui-design/10-known-limitations.md`](../../../design/ui-design/10-known-limitations.md)
by the stream that decides it (doc 05 §5) — tracked, not forgotten.

## 6. Identity and addressing — the formats a gesture must speak

| Thing | Wire form | UI form | Bridged by |
|---|---|---|---|
| A unit | `UnitId` — a **composite id, so a JSON object**, compared with `idKey`. ⚠️ **Its shape is changing** — see below | Not addressable at all today — the UI only has a *group* id | `ProjectionIndex.unitsByGroup: Map<uiGroupId, UnitId[]>` (`projectView.ts:59`) |

> ⚠️ **`UnitId` gained a permanent `owner`, and our mirror hasn't caught up.** The engine now reads
> `UnitId(PlayerId owner, UnitDefId type, int index)` and `Unit(UnitId id, PlanetId planet, int
> areaIndex)` — **no `controller`**. The client mirror still has `UnitId {type, index}` and a
> phantom `Unit.controller`, and `api-reference.md` still documents the old shape. Today's wire is
> unaffected because `server/.engine-ref` pins a revision one hour older than the change; it breaks
> the day the server re-pins. Full account and sequencing: [doc 13](./13-upstream-and-mirror-work.md)
> §1. Nothing in this catalogue's movement analysis changes — `idKey` equality still identifies a
> unit either way — but do not write new code against `Unit.controller`.
| A unit group | — | `ug-<uiPlanet>-a<areaIndex>-<controller>-<unitDefId>` (`projectView.ts:360`) | one group per (area, controller, **unit type**) |
| An area | a bare 0-based `int`; **no AreaId type**. Field is `destAreaIndex` on movers, `areaIndex` on placers. Bound is `PlanetDef.areaCount` | `<planetId>#area<n>` target id, plus explicit `planetId`/`areaIndex` fields on `DropTarget` | `scene/map/AreaMarkers.tsx:56-63` |
| A planet | `PlanetId(String)` → bare string, snake_case | ui id (squashed) | `projection/planetIdMap.ts` |
| A route | `RouteId(int)` → **bare integer**. Normal and z-axis routes share one id space and movement treats them identically | `route-<uiA>-<uiB>` / `zaxis-<uiPlanet>-<Direction>` | `ProjectionIndex.uiRouteByRouteId` / `routeIdByUiRoute` |
| "A reserve" | **Does not exist for units.** `Unit.planet`/`areaIndex` are non-optional; a destroyed unit leaves `GameState.units` entirely. Only *workers* have an off-board pool, and workers are not `Unit`s | — | — |

**The gap this iteration closes is the first row: a unit is not individually addressable in the UI
today.** Everything else already exists. Doc 02 §2 closes it — and more cheaply than it looks,
because `projectView.ts:355-361` already records each group's members in a **stable, deterministic
order** (sorted by `type` then `index`), and `scene/map/tokens/unitInstances.ts` already expands a
group into `count` contiguous instances in that same order. **The i-th rendered model of a group
already corresponds to `unitsByGroup.get(groupId)![i]`** — nothing needs re-deriving, only
threading through the drag.
