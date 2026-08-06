# 03 — One plan per `EventCardResolution` kind

The maintainer asked for *"individual plans for these different event card options."* This directory
is that: **one document per wire variant** of
`rulesEngine/src/main/java/engine/command/EventCardResolution.java` (a sealed interface, `:22`, with
13 records). The two End-Draws-Near variants share one document because `sc-console/core` models them
as one UI model.

Read [`02-card-taxonomy.md`](../02-card-taxonomy.md) §3 first — the pick/form split decides the
shape of every document here.

## The 13 variants

| # | Line | Wire variant | `needsResolutionEditor` | UI path | Milestone | Doc |
|---|---|---|---|---|---|---|
| 1 | `:28` | `GainUnitsChoice(int optionIndex, PlanetId planet, int areaIndex)` | **form** | R4d — staging tile → map drop | **M7** | [01](./01-gainUnits.md) |
| 2 | `:36` | `GainTransportsChoice(PSet<RouteId> routes)` | **form** | deferred, honestly | — | [02](./02-gainTransports.md) |
| 3 | `:43` | `DepleteAreasChoice(PSet<AreaResourceCardId> areas)` | **pick** if `maxAreas===1 && !optional`, else **form** | R4b buttons / deferred | **M3** / M8 | [03](./03-depleteAreas.md) |
| 4 | `:50` | `UndepleteAreaChoice(Optional<AreaResourceCardId> area)` | **pick** | R4b buttons | **M3** | [04](./04-undepleteArea.md) |
| 5 | `:58` | `RelocateTransportsChoice(Map<TransportId, RouteId> moves)` | **form** | deferred, honestly | — | [05](./05-relocateTransports.md) |
| 6 | `:62` | `ChooseRouteChoice(RouteId route)` | **pick** | R4b buttons | **M3** | [06](./06-chooseRoute.md) |
| 7 | `:70` | `SwapZAxisRouteEndpointsChoice(RouteId routeA, boolean routeAMajorEnd, RouteId routeB, boolean routeBMajorEnd)` | **form** | deferred, honestly | — | [07](./07-swapZAxis.md) |
| 8 | `:80` | `RelocateUnitsChoice(PVector<UnitId> units, PlanetId planet, int areaIndex)` | **form** | deferred, honestly | — | [08](./08-relocateUnits.md) |
| 9 | `:87` | `PurchaseBuildingOrModuleChoice(Upgrade upgrade, Map<ResourceCardId,Integer> payment)` | **form** | R4c — overlay UPGRADES page | **M6** | [09](./09-purchaseBuildingOrModule.md) |
| 10 | `:96` | `PurchaseTechnologyChoice(String techName, Map<ResourceCardId,Integer> payment, boolean addOneToHand)` | **form** | R4c — overlay TECHNOLOGY page (**already built**) | **M5** / M8 | [10](./10-purchaseTechnology.md) |
| 11 | `:104` | `ChooseOpponentsEventCardChoice(EventCardId card)` | **pick** | R4b buttons | **M3** | [11](./11-chooseOpponentsEventCard.md) |
| 12 | `:111` | `GainConquestPointChoice()` | **pick** | R4b buttons | **M3** | [12](./12-endDrawsNear.md) |
| 13 | `:119` | `ExecuteAnotherEventCardChoice(EventCardId card)` | **pick** | R4b buttons, **partial** | **M3** | [12](./12-endDrawsNear.md) |

## The 12 UI models they map to

`resolutionModelsFor(card, def, candidates, ctx)` (`ui-console/src/core/commands/resolutionEditor.ts:657-859`,
union declared `:164-210`) turns 13 wire variants into **12 UI models plus a `{kind:'none'}`
sentinel** (`:210`, returned at `:858`). Two effect kinds return **two** models — a genuine branch
the player picks between before anything else:

| Effect | Models returned | Line |
|---|---|---|
| `GainUnitsOrTransports` (Invasion Preparation) | `gainUnits` **+** `gainTransports` | `:677-691` |
| `RelocatesOrGrantsTransports` (Emergency Rerouting) | `relocateTransports` **+** `gainTransports` | `:725-737` |

Everything else returns a one-element list.

## The shape every document below follows

1. **Wire shape** — the Java record, verbatim, with its line.
2. **Which designs use it**, with copy counts.
3. **What the server enumerates** — and whether that enumeration is exhaustive.
4. **The UI path**, and why that one.
5. **What is submitted** — always a command selected from `legal`, with at most one field substituted
   by a `sc-console/core` pure function.
6. **What is deferred**, if anything, and the exact words the UI says when it defers.

## Two rules that apply to every document here

**Selection, never construction.** Every submitted command is an element of `liveStore.legal`. Where
a field is substituted, it is substituted by core's own pure helper on an offered command
(`withResolution` / `toResolution`, `resolutionSteps.ts:103`; `withResolutionPayment`,
`commandBridge.ts:970`), leaving every other field verbatim. Tests assert `toBe` on the source
candidate, never `toEqual` on a lookalike.

**Honest degradation.** A kind this iteration cannot compose renders a plain line naming the real
reason, keeps the card visible and selectable, and keeps the console path reachable. It never offers
a wrong or partial answer, and it never quietly drops the card from the tray.

---

[README](../README.md) · [01 — architecture](../01-architecture.md) ·
[02 — card taxonomy](../02-card-taxonomy.md) · [04 — milestones](../04-milestones.md) ·
[05 — testing](../05-testing.md) · [06 — open questions](../06-open-questions.md)
