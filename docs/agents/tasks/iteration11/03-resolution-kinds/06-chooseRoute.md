# 06 — `ChooseRouteChoice` (pick, M3)

```java
// EventCardResolution.java:62
record ChooseRouteChoice(RouteId route) implements EventCardResolution
```

**Pick** (`needsResolutionEditor` `:562` → `false`). One scalar component ⇒ every candidate is a
complete answer.

## Design

| Design | × | Effect |
|---|---|---|
| Stellar Maelstrom (II `:180`) | 2 | `DestroysTransportsOnChosenRoute()` |

*"Immediately choose one navigation route. Any transports in the navigation route are destroyed."*

## UI (M3)

One button per legal `PlayEventCard`, submitted verbatim. `needsResolutionEditor`'s Javadoc gives
this kind's own label example: `choose r4 (Char ↔ Torus)` (`resolutionEditor.ts:535-536`).

**`RouteId` is a bare integer on the wire** (iteration6 doc 05 §6 established this while designing
the retreat collapse key). So a route button's label must be *rendered*, not the raw id — the
existing `route-<uiA>-<uiB>` ui-id convention (hookup guide §2.3) and
`ProjectionIndex.uiRouteByRouteId` are the join. `labelCommand` may already do this; verify rather
than assume, and never render a bare integer to the player.

## The gesture that was considered and NOT taken

A route is a board thing with a registered drop target and a snap ring, so *"click the route"* is
tempting and would satisfy the governing rule (`12-live-map.md:668-671`) more literally than a
button does.

**It is not taken, deliberately.** Two reasons:

1. **It would be a second surface for the same command.** The card is already the thing being
   clicked; adding a route click means `PlayEventCard` is offered by both the options row and a map
   target — the `UseIndustrialStrategy` defect (`12-live-map.md:736-753`) and the
   `DeclineBasePlacement` decision (`14-setup-phase.md:434-446`) both say don't.
2. **Route clicks are already spoken for.** `AreaMarkers`/route snap rings resolve unit and transport
   drops; adding a card-resolution meaning to the same click is exactly the kind of overloading the
   one-surface invariant exists to prevent.

If a later iteration wants route-highlighting *as feedback* while the button is hovered, that is
display-only and does not create a second submit path — it is a legitimate follow-up, not a
substitute. Recorded as a nice-to-have, not scheduled.

## Tests

- `eventCardPlay.test.ts` — Stellar Maelstrom → `{kind:'pick'}`, one option per candidate, each
  `command` `toBe` an element of the input `legal`.
- A label test asserting no option's label is a bare integer.

---

[← `RelocateTransportsChoice`](./05-relocateTransports.md) · [index](./README.md) ·
[next: `SwapZAxisRouteEndpointsChoice` →](./07-swapZAxis.md)
