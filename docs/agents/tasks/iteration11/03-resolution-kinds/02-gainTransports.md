# 02 — `GainTransportsChoice` (deferred, honestly)

```java
// EventCardResolution.java:36
record GainTransportsChoice(PSet<RouteId> routes) implements EventCardResolution
```

**Form** — reached from two effects, both of which return **two** models
(`resolutionModelsFor` `:677-691` and `:725-737`), so the player picks a *branch* before anything
else.

## Designs

| Design | × | Effect | The two branches |
|---|---|---|---|
| Invasion Preparation (II `:150`) | 2 | `GainUnitsOrTransports(units, 2)` | 1 transport on **each of two different routes** **OR** 1 Wraith/Scout/Mutalisk in one friendly area |
| Emergency Rerouting (I `:99`) | 2 | `RelocatesOrGrantsTransports(2, 1)` | move up to 2 transports ([05](./05-relocateTransports.md)) **OR** gain 1 free transport on any route |

## Why it is a form and not a pick

The field is a **`PSet<RouteId>`** — a *set*, not a single route. Invasion Preparation's set has
cardinality **2** and the two routes must be *different*. Enumerating it as buttons means one button
per unordered pair of routes; on a mid-game board with ~15 routes that is ~105 rows of near-identical
text. This is precisely the *"cross product… listing them floods the menu"* case
`needsResolutionEditor`'s Javadoc describes (`resolutionEditor.ts:528-533`, which names
*"`GainTransportsChoice`'s route set"* explicitly).

## Decision: deferred, and what the UI says

Iteration 11 classifies this branch as `{kind:'unsupported'}` in `eventCardPlay.ts`. The options row
renders, for the branch:

> *Gain transports — choosing a set of routes isn't available from the board yet.*
> **[ open in console ▸ ]**

The card stays visible in the tray and stays selectable. The **other** branch of each card is
served independently, so:

- **Invasion Preparation** is *partially* served from M7: the `gainUnits` branch is a real staging
  drag ([01](./01-gainUnits.md)); the `gainTransports` branch says the line above. **This is the
  first card in the deck where two branches have different support levels, and the options row must
  render both branches side by side with the unsupported one visibly degraded rather than hidden.**
  Hiding it would misrepresent the card as having one option.
- **Emergency Rerouting** has *neither* branch served and degrades wholly.

## What a later milestone would build (not scheduled)

A route-click composer on the map: click a route snap-ring to add it to the set, a Confirm row in the
Commands bar showing "2 of 2 chosen". The submit takes **one offered command** and substitutes only
its `routes` field via core's `withResolution(cmd, card, toResolution(model, selection))`
(`resolutionSteps.ts:103`) — the same select-then-substitute-one-field move `withRetreatUnits` makes.
The Confirm-row shape already exists: `StartingForcesConfirmRow`
(`src/live/hud/CommandsArea.tsx:147-174`).

It is **not scheduled** because it costs a new map gesture on a target class (route snap rings) that
currently has no multi-select affordance, for 4 physical cards (5.7% of the deck), while
[01](./01-gainUnits.md) covers 8–10 for less new machinery.

## Recorded

A row in `docs/design/ui-design/10-known-limitations.md`, in the commit that ships M3 — per the
repo's standing rule that a deferral gets its row in the deciding commit (iteration6 doc 05 §2).

---

[← `GainUnitsChoice`](./01-gainUnits.md) · [index](./README.md) ·
[next: `DepleteAreasChoice` →](./03-depleteAreas.md)
