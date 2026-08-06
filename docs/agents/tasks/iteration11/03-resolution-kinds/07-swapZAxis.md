# 07 — `SwapZAxisRouteEndpointsChoice` (deferred, honestly)

```java
// EventCardResolution.java:70-71
record SwapZAxisRouteEndpointsChoice(RouteId routeA, boolean routeAMajorEnd,
                                    RouteId routeB, boolean routeBMajorEnd) implements EventCardResolution
```

**Form** (`needsResolutionEditor` `:549` → `true`). Four fields, two of them ordered route/end pairs
— `needsResolutionEditor`'s Javadoc names it as *"two ordered route/end pairs"*
(`resolutionEditor.ts:531`).

## Design

| Design | × | Effect |
|---|---|---|
| Navigation Error (I `:105`) | 2 | `SwapsZAxisRouteEndpoints()` |

*"Choose either end of any z-axis navigation route. Switch its location with either end of any other
z-axis navigation route. Transports on these routes move as well. Both ends of a z-axis navigation
route may never connect to the same planet."*

## Why this one is genuinely tempting — and still deferred

**Iteration 7 already built the exact gesture vocabulary this card needs.** `14-setup-phase.md` §14.6
shipped a **two-stage, one-command** z-axis gesture: drop on a highlighted stub records the major end
**locally** (`setupPlacementStore.zAxisMajorEnd`, `resolveZAxisMajorDrop` → `setZAxisMajorEnd`,
nothing sent), the highlight set re-derives to every legal partner
(`zAxisMinorEndpointsFor`), and only the **second** drop submits, resolving to exactly one candidate
via `matchPlaceZAxisRouteMinor` (`commandBridge.ts:1216`). There is a `ZAxisHalfPlacedMarker`, a
`'setupZAxis'` `DragKind`, endpoint highlight sets in `src/live/setupZAxis.ts`, and a full
asymmetry-regression test suite.

**A four-stage version of that is the natural build**: pick end A → pick end B → submit. So why not?

1. **`setupZAxis.ts`'s functions are `PlaceZAxisRoute`-shaped, not `PlayEventCard`-shaped.**
   `zAxisMajorEndpoints(legal, planetIdMap)` / `zAxisMinorEndpointsFor(legal, major, planetIdMap)`
   filter `legal` for `PlaceZAxisRoute`. Reusing them means either widening both to take a command
   predicate, or writing parallel functions. Widening a Setup module for an event card is exactly the
   cross-contamination `14-setup-phase.md:304-305` guards against (*"nothing about the build cart is
   reachable from Setup"*).
2. **The endpoint asymmetry trap is real and already cost this repo a bug.** `setupZAxis.ts`'s header
   cites `sc-boardgame/ui-browser#36` — a UI route id naming only its major end — and both functions
   *"read exactly one of `majorEnd`/`minorEnd` and never fall back to the other, by design."* This
   card's resolution names **two** routes and **two** booleans, doubling the surface for that mistake.
3. **2 physical cards, 2.9% of the deck**, against a four-stage gesture on a token class that is
   half-invisible by default (the half-placed marker's alpha-test defect,
   `14-setup-phase.md:471-485`, is a live reminder of how easy this surface is to get subtly wrong).

## Decision: deferred

`{kind:'unsupported'}`:

> *Navigation Error swaps two z-axis route ends at once. Choosing them from the board isn't available
> yet.* **[ open in console ▸ ]**

Recorded in `10-known-limitations.md` in the commit that ships M3.

**If it is ever built**, do it as a *generalization* of `setupZAxis.ts` — widen both endpoint
functions to take the command predicate, keep `setupZAxis.test.ts` passing **unmodified** as the
proof of faithfulness (the repo's own extraction idiom, `14-setup-phase.md:193-196`) — never as a
parallel copy.

---

[← `ChooseRouteChoice`](./06-chooseRoute.md) · [index](./README.md) ·
[next: `RelocateUnitsChoice` →](./08-relocateUnits.md)
