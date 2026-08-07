# 05 — `RelocateTransportsChoice` (deferred, honestly)

```java
// EventCardResolution.java:58
record RelocateTransportsChoice(Map<TransportId, RouteId> moves) implements EventCardResolution
```

**Form** (`needsResolutionEditor` `:548` → `true`).

## Design — one, with two branches

| Design | × | Effect | Branches |
|---|---|---|---|
| Emergency Rerouting (I `:99`) | 2 | `RelocatesOrGrantsTransports(2, 1)` | **this** (move up to 2 transports) **OR** [`GainTransportsChoice`](./02-gainTransports.md) (gain 1 free transport) |

`resolutionModelsFor` `:725-737` returns **both** models for this effect, so the player picks a branch
before anything else. **Neither branch is served by iteration 11**, so Emergency Rerouting degrades
wholly.

## Why it is a form

The field is a **`Map<TransportId, RouteId>`** — a per-transport destination mapping, up to 2 entries.
`needsResolutionEditor`'s Javadoc names it explicitly among the set-or-map-valued cross products
(`resolutionEditor.ts:532-533`: *"`RelocateTransportsChoice`'s transport→route map"*). Enumerating it
as buttons is (transports choose 2) × (routes)² rows.

## Why it looks closer than it is

A transport **is** a board token with an existing drag gesture — `tr-<owner>-<index>` route markers
are draggable and `matchUnitDrop`/`TransportUnit` already exists. So "just drag the transport to the
new route" seems free. It is not, for two reasons:

1. **The command is `PlayEventCard`, not a mover.** The existing transport drag resolves through
   `UNIT_DROP_MATCHERS` (`liveGestures.ts`), whose stated invariant is that every entry is **disjoint
   by command `@type`** (hookup guide §5.2). A `PlayEventCard` matcher could be appended without
   breaking that — but:
2. **Up to 2 transports move in ONE command.** A single drag is a fraction of the answer. This is the
   `PlaceStartingForces` shape (*"placing one unit is a fraction of a command, not a whole one"*,
   `14-setup-phase.md:511-514`) — the only card family in this iteration that genuinely is — and it
   would need a compose-locally-submit-once store plus a Confirm row plus a legality-aware highlight
   per partial state. For **2 physical cards** (2.9% of the deck), one of whose branches is also
   unserved.

## Decision: deferred

`{kind:'unsupported'}`, with words that name the real shape:

> *Emergency Rerouting moves up to two transports in one action. Composing that from the board isn't
> available yet.* **[ open in console ▸ ]**

Recorded in `10-known-limitations.md` in the commit that ships M3.

**If it is ever built**, the reference is `14-setup-phase.md` §14.7 end to end — draft in a store,
`legal.some(...)` presence checks for the per-drag highlight (never a count comparison), and a
Confirm row that submits the **matcher's** candidate, never the local draft.

---

[← `UndepleteAreaChoice`](./04-undepleteArea.md) · [index](./README.md) ·
[next: `ChooseRouteChoice` →](./06-chooseRoute.md)
