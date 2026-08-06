# 08 — `RelocateUnitsChoice` (deferred, honestly — and it was already deferred once)

```java
// EventCardResolution.java:80
record RelocateUnitsChoice(PVector<UnitId> units, PlanetId planet, int areaIndex) implements EventCardResolution
```

**Form** (`needsResolutionEditor` `:550` → `true`). `needsResolutionEditor`'s Javadoc calls it
*"unit subset × planet × area"* (`resolutionEditor.ts:530`).

## Design

| Design | × | Effect |
|---|---|---|
| Surprise Assault (III `:211`) | 2 | `RelocatesUpToNUnitsToAnyPlanet(2)` |

*"Immediately choose one area. You may move up to two of your units from the chose[n] area to one
empty or friend[l]y area on any planet. Units in excess of the unit limit are destroyed."*
(Typos are the fixture's, not this document's.)

## This is not a new deferral — it is an existing one, restated

`docs/design/ui-design/10-known-limitations.md:34` already carries a row for it, from Iteration 6
Stream C (doc 04 §4.4). Its reasoning is still exactly right and iteration 11 does not overturn it:

> *"Surprise Assault relocates up to `maxUnits` units, all sharing one source area, to ANY area in
> the galaxy — the units are on the map and the destination is an area, so a gesture is conceivable,
> but the command it produces is a `PlayEventCard` whose `resolutions` map must be built by the
> console's `ResolutionEditor` step machine. A map drag would need a second entry point into that
> wizard, mid-flow, carrying a partially-chosen resolution — a real feature ('start an event-card
> resolution from the board') that deserves its own scoping, not a rider on this one."*

**Iteration 11 builds exactly that "second entry point"** — the tray *is* "start an event-card
resolution from the board." So the first half of the objection dissolves. **The second half does
not**, and it is why this stays deferred:

1. **`units` is a `PVector` — ordered, and the order is load-bearing.** `EventCardResolution.java:77-78`
   documents *"units beyond its capacity are destroyed instead, in list order."* This is the same
   silent-overflow trap `10-known-limitations.md:26` records at length for `Retreat`: **the engine
   does not reject an over-capacity destination; it accepts it and silently destroys the excess**,
   and that row explicitly names *"`PlayEventCard`/`RelocateUnitsChoice`"* as sharing the behaviour.
   A drag-and-drop gesture has **no natural way to express a priority order**, which is precisely why
   `RetreatPicker` is a *checkbox list with a stated priority caution*
   (`RetreatPicker.tsx:18-27`) rather than a drag.
2. **A client-side overflow count was considered and rejected there, for reasons that hold here.**
   Same row: what counts against a destination's limit is order-scoped and derived from board state
   (`MOB-BG-090`'s `+2` enemy-area allowance), so any client computation *"would be a
   re-implementation of the rulebook, and a wrong one would be **worse than silence** — a confident
   wrong number attached to an irreversible action."*
3. **Up to 2 units in ONE command** — again the `PlaceStartingForces` "a drag is a fraction of a
   command" shape (`14-setup-phase.md:511-514`).

## Decision: deferred

`{kind:'unsupported'}`:

> *Surprise Assault moves up to two units at once, and the order you list them in decides which are
> destroyed if the destination overflows. Composing that from the board isn't available yet.*
> **[ open in console ▸ ]**

**The existing `10-known-limitations.md:34` row is UPDATED, not duplicated** — amended to record that
the "second entry point" half of its reasoning was closed by iteration 11 and the ordered-`PVector` /
silent-overflow half is what now keeps it deferred. Leaving a stale reason in place is the failure
mode `01-architecture.md` §2.2 warns about for the `EXCLUDED_COMMAND_TYPES` reason strings.

**If it is ever built**, the shape is `RetreatPicker`'s, not a drag: a checkbox list over the source
area's units with the **priority-order caution copy** always shown and never a computed count, plus a
destination picked separately. That reuses a surface that already exists and already got this exact
problem right once.

---

[← `SwapZAxisRouteEndpointsChoice`](./07-swapZAxis.md) · [index](./README.md) ·
[next: `PurchaseBuildingOrModuleChoice` →](./09-purchaseBuildingOrModule.md)
