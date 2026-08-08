# 02 — The targeting layer

Everything the matrix asks for reduces to one question asked once per selected card: **what, if
anything, does this card want the player to point at?** This document is the answer's design.

---

## 1. The rule that keeps this from becoming a 38-row lookup table

A per-card table of gestures would rot the first time the engine prints a new card, and it would be
a client-side rulebook — the one thing
[`../../../ui-element-hookup-guide.md`](../../../ui-element-hookup-guide.md) forbids outright.

It does not need to be one. **A gesture is a function of the offered resolution's `@kind`, and
nothing else.** There are 13 wire variants (`ui-console/src/core/model/commands.ts:72-93`), each
already carrying the ids of exactly the board things it names. So the whole classifier is one
switch over 13 cases with **no card name anywhere in it**, and a new design with an existing
resolution kind becomes contextual for free.

### 1.1 `src/live/eventCardTargets.ts` — new, pure, no React, no store, no I/O

*(As built, `EnginePlanetId` below is core's own `PlanetId` — there is no `EnginePlanetId` type in
`sc-console/core`. The engine↔ui distinction is real but it lives in `planetIdMap`, not in a type
name.)*

```ts
export type EventCardTarget =
  | { kind: 'area';        planet: PlanetId; areaIndex: number }
  | { kind: 'route';       route: RouteId }
  | { kind: 'routeEnd';    route: RouteId; majorEnd: boolean }
  | { kind: 'inPlayCard';  card: EventCardId }
  | { kind: 'unitsToArea'; units: UnitId[]; planet: EnginePlanetId; areaIndex: number }
  | { kind: 'transportMoves'; moves: { transport: TransportId; route: RouteId }[] }
  | { kind: 'overlay' }          // composed in the Build overlay — already shipped
  | { kind: 'none' }             // an ABSTENTION: a real option with no board referent

/** The board thing(s) one offered resolution names. Total; never throws; unknown `@kind` ⇒ null. */
export function projectResolutionTarget(res: EventCardResolution): EventCardTarget[] | null
```

The full table, which is the module's whole body:

| `@kind` | Yields |
|---|---|
| `GainUnitsChoice` | `[{area, planet, areaIndex}]` |
| `DepleteAreasChoice` | one `area` per `areas[]` entry — **0 entries ⇒ `[{kind:'none'}]`** (the optional "deplete nothing" candidate) |
| `UndepleteAreaChoice` | `area === null ? [{kind:'none'}] : [{area}]` |
| `ChooseRouteChoice` | `[{route}]` |
| `GainTransportsChoice` | one `route` per `routes[]` entry |
| `RelocateTransportsChoice` | `[{transportMoves: moves}]` |
| `SwapZAxisRouteEndpointsChoice` | `[{routeEnd: A}, {routeEnd: B}]` |
| `RelocateUnitsChoice` | `[{unitsToArea}]` |
| `ChooseOpponentsEventCardChoice` | `[{inPlayCard: card}]` |
| `ExecuteAnotherEventCardChoice` | `[{inPlayCard: card}]` |
| `GainConquestPointChoice` | `[{kind:'none'}]` |
| `PurchaseTechnologyChoice` | `[{kind:'overlay'}]` |
| `PurchaseBuildingOrModuleChoice` | `[{kind:'overlay'}]` |

**`null` is the fail-safe**, not an empty array: an unrecognised `@kind` means "this build does not
know what this names", which must degrade to `{kind:'unsupported'}` and the console, exactly as
`eventCardPlay.ts` already degrades an unknown *design*. Returning `[]` would silently read as "no
targets ⇒ nothing to point at ⇒ show a confirm button", which is the same polarity inversion
`needsResolution(undefined) === false` already caused once and which iteration 11's classifier
guards against by construction. **Mirror that guard here and pin it with the same style of negative
test.**

### 1.2 Two new plan shapes on the existing classifier — not a second classifier

`src/live/eventCardPlay.ts` keeps its single entry point `eventCardPlayPlan(input)`. That is
non-negotiable: the tray and the options row read the **same** plan, which is what guarantees the
tray can never enable a card the options row has nothing to show for (iteration 11's own stated
property, tested directly). Two members are added to `EventCardPlayPlan`:

```ts
/** R-D — the branch step. Offered when a card's candidates project to MORE THAN ONE target kind
 *  (ignoring `none`). Pressing a row does NOT submit; it enters that branch's targeting mode. */
| { kind: 'branch'; options: readonly EventCardBranchOption[] }

/** The board is now the input surface. `targets` are the pointable options; `abstentions` are the
 *  genuine no-referent options that stay in the button area (R4b's honest remainder). */
| { kind: 'target'
    targetKind: Exclude<EventCardTarget['kind'], 'none' | 'overlay'>
    targets: readonly { target: EventCardTarget; command: Command }[]
    abstentions: readonly EventCardPlayOption[]
    compose: { min: number; max: number } | null }
```

**Where the old shapes go.** `confirm` (bucket A) is untouched. `handoff` (overlay/staging) is
untouched. `unsupported` is untouched and remains the fail-safe. **`pick` narrows**: it survives
only for candidates that project to `{kind:'none'}` — i.e. a plan that is *entirely* abstentions.
In practice, after this iteration, no shipped design produces a `pick`-only plan; it is kept because
deleting a fail-open shape to prove a point is how the next engine card breaks the UI.

**`compose` is the multi-step marker.** `null` means one click submits. Non-null means the player
accumulates between `min` and `max` targets and a **Confirm** row in the button area submits. It is
derived from the design's own effect (`DepleteAreas.maxAreas`, `RelocatesUpToNUnitsToAnyPlanet(n)`,
`RelocatesOrGrantsTransports(n, _)`, `GainUnitsOrTransports(_, n)`), **read from the catalog def
that is already an input to the classifier** — never counted from the candidate list, which is
non-exhaustive for exactly the `DepleteAreas` case that needs this most.

### 1.3 The legality rule is unchanged and must be tested the same way

Every `command` reachable from a `target` plan is **an element of the input `legal`, carried by
reference**. For the single-click cases that is literal: the offered command that carries that
resolution is the one submitted, untouched. For the two composers it is one field substituted via
core's `withResolution(cmd, card, toResolution(model, selection))`, every other field carried
through — the `withRetreatUnits` / `withResolutionPayment` move, a precedent chain three deep, and
this makes it four. Tests use `toBe`, never `toEqual`, on the carrier command.

---

## 2. Deriving the highlight and the hit-test from one function

The property to preserve, in the hookup guide's own words: *"one function, so the highlight can
never promise a destination the drop then refuses."* Concretely:

```ts
// src/live/eventCardTargeting.ts — new; the impure-but-synchronous read layer.

/** Every board target the currently-selected event card offers RIGHT NOW. Reads `legal` and the
 *  tray's selection from the stores synchronously — never a fetch, never a cached copy. */
export function activeEventCardTargets(): { targetKind; targets; compose } | null

/** Hot-path predicates — ONE per target kind, each a presence check over `activeEventCardTargets`.
 *  Drive BOTH the ring/marker highlight and the click/drop acceptance. */
export function eventCardAcceptsAreaClick(uiPlanetId: string, areaIndex: number): boolean
export function eventCardAcceptsRouteClick(uiRouteId: string): boolean
export function eventCardAcceptsInPlayCard(card: CardId): boolean
```

This mirrors `liveAcceptsGrantedUnitDrop` exactly, including its most important negative property:
**no limit, capacity, ownership or adjacency test lives here or anywhere downstream of it.** The
engine already crossed every printed option with every eligible board position and re-ran each
through `Decider.decide` before offering it, so *"may this go here"* is answered entirely by whether
a matching command is in `legal`.

### 2.1 The map wiring points, named

| Where | What is added | Precedent in the same file |
|---|---|---|
| `src/scene/map/AreaMarkers.tsx` | one more handler in the existing live-mode `onAreaClick` chain; `highlight` gains one more disjunct | `handleSetupAreaClick` — the chain already returns `boolean` for "I consumed it" |
| `src/scene/map/RouteMarkers.tsx` | `RouteSnapRing` gains a live-mode `onClick` + an invisible larger pick disc (`ROUTE_PICK_RADIUS`) so a route is comfortably clickable | `BattleAreaMarker.tsx`'s proxy sphere, and its `stopPropagation`-on-both-`onPointerDown`-and-`onClick` discipline (H-N1) |
| `src/scene/map/RouteMarkers.tsx` | `routeMarkerDraggable()` gains one more true case: an active `transportMoves` targeting session | the function exists precisely to gate this |
| `src/live/liveGestures.ts` | `UNIT_DROP_MATCHERS` gains one entry: `matchRelocateUnitsDrop` | four matchers already there, append-only by convention |

**H-N1 applies to every new click handler**: `stopPropagation` on **both** `onPointerDown` and
`onClick`, with `onClick` stopping it as its *first* statement — otherwise the click also reaches
`AreaMarkers`' `PlaceOrder` submit or `Planet.tsx`'s click-to-focus. This has been re-learned in this
repo at least three times (`BattleAreaMarker`, `RetreatDestinationMarkers`,
`CloakWithdrawalDestinationMarkers` all carry the same comment). Do not re-learn it a fourth.

---

## 3. State: one store, and why single-click targets never touch it

**Single-target cards need no new state at all.** The selected card is already in
`eventCardPlayStore.selectedCardId`; the offers are already in `liveStore.legal`; the click handler
reads both synchronously and submits. Adding a "targeting mode" flag for these would be a second
source of truth for a fact `legal` already states, and the first re-seed that withdrew the offer
would leave it stale.

**Composition genuinely needs state**, because a partial selection exists nowhere else:

```ts
// src/live/hud/eventCardComposeStore.ts — new, on retreatPickerStore.ts's exact shape.
interface EventCardComposeStore {
  /** Which branch the player chose in the button area (R-D). `null` when the card has one branch. */
  branch: EventCardTarget['kind'] | null
  /** The targets accumulated so far. Ordered; a repeat click removes (toggle), like the tray's
   *  own `select`. Cleared whenever `selectedCardId` changes or the phase closes. */
  picked: EventCardTarget[]
  setBranch(kind): void
  toggle(target): void
  clear(): void
}
```

**Lifetime is the component's job, not the store's** — the same split
`eventCardPlayStore`/`EventCardTray` already documents. `EventCardTray.tsx` owns the effect that
clears `picked`/`branch` on a selection change or phase close, because it already owns the
equivalent effect for `trayHidden` and for a stale `selectedCardId`.

---

## 4. The contextual hide — and the import-boundary hazard it walks into

R2's ask: *"When clicking that event card I want the event cards to be hidden and then have a free
view on the map."* That is one bit: when the selected card's plan is `kind:'target'` (or `'branch'`,
since the branch resolves into a target), set the existing `trayHidden`.

> **CORRECTION (M1, as built — code wins).** *"Set the existing `trayHidden`"* is **necessary but
> not sufficient**, and shipping only that would have left the cards on screen for exactly the case
> R2 is about. `eventCardTrayVisibility(phaseOpen, selectedCardId, trayHidden)` returns `'row'` —
> row shown, `trayHidden` deliberately **ignored** — the moment a card is selected, and that rule is
> correct on its own terms (a selected/enlarged card must stay visible regardless of a prior hide;
> see that module's own header, point 1). So M1 does both: the effect writes `trayHidden` (the bit
> stays true and observable, and it is what keeps the row hidden on the frame after the plan
> resolves), **and** `EventCardTray.tsx` composes `showRow = visibility !== 'absent' && !wantsBoard`.
> The composition is in the component rather than in `eventCardTrayVisibility.ts` because
> `wantsBoard` is a fact about the live **plan**, not about the tray's own state, and that module is
> deliberately pure policy over three tray inputs with a DOM-free test. The effect is edge-triggered
> on `wantsBoard` and restores `trayHidden` to `false` on the way out, so Cancel — and a re-seed that
> withdraws the offer — both return the row without stranding the player behind a toggle
> `eventCardTrayToggleVisible` does not render while a card is selected.

**Where the decision lives.** Not in the pure classifier (no side effects), not in the store (no
policy). In `EventCardTray.tsx`'s effects, beside the reset-on-phase-reopen and drop-stale-selection
effects it already owns. That keeps every `trayHidden` transition in one file, as that file's header
already claims.

**The hazard.** `EventCardTray.tsx` lives in `src/hud/event/` and `src/hud/**` may never import
`sc-console/core` — enforced by `src/live/importBoundary.test.ts`. `EventCardPlayPlan` references
`Command`, a core type, so the tray **cannot** consume the plan to make this decision.

**The resolution**, and it is the pattern this repo already uses twice for exactly this problem
(`useEventCardHand`, `useGrantedUnitOffers`): a new hook in `src/live/liveReact.ts` returning a
**plain, core-free** value.

```ts
/** Whether the selected card's own plan puts the board in play — the ONE bit `EventCardTray`
 *  needs to auto-hide. Deliberately a boolean and not the plan: `hud/**` may not see a `Command`. */
export function useSelectedEventCardWantsTheBoard(): boolean
```

Any milestone that finds itself wanting to hand a `Command`, an `EventCardPlayPlan`, or an
`EventCardResolution` into `src/hud/**` has taken a wrong turn — add a core-free hook instead.
`OpponentPlayAreaPicker` ([`03-new-surfaces.md`](./03-new-surfaces.md) §1) needs the same treatment
and gets it the same way.

### 4.1 The way back, and the cancel question

The toggle (now pinned to the top of the screen, and visible whenever the phase is open and nothing
is selected) is not enough on its own: `eventCardTrayToggleVisible` returns `false` once a card is
selected. So a targeting plan **must** put an explicit **"Cancel — choose a different event card"**
row in the button area. It clears the selection, which clears `picked`/`branch` and un-hides the
tray through the existing effects.

**What a click on bare map space does while targeting is deliberately left open** —
[`06-open-questions.md`](./06-open-questions.md) Q1, and it blocks M4. Today bare space deselects
(that is the click-away this repo's last pass narrowed). Once the map is a targeting surface, "click
the map" carries two meanings and they collide.

---

## 5. The three surfaces the button area keeps

Restating, so no milestone quietly grows a fourth:

1. **`confirm`** — bucket A. Unchanged.
2. **`abstentions`** — rendered from `plan.abstentions`: *"don't un-deplete anything"*, *"take 1
   conquest point"*, *"deplete nothing"*. Plus `DeclineEventCards`, which reaches the bar unaided
   through `commandsArea.ts` and **must not be given a second surface** — the
   `UseIndustrialStrategy` two-Decline defect has now been shipped twice in this repo and pinned by
   a named negative test once. Keep that test.
3. **`branch` rows (R-D) and the `Confirm` / `Cancel` rows of a composition.** Navigation, not
   options.

`EventCardOptionsRow.tsx` grows two branches (`branch`, `target`) and keeps its existing three. It
must keep `data-event-card-surface` reachable on its ancestor — the bar carries it — or the whole
class of defect fixed in the last pass returns.

---

## 6. Import boundaries, tabulated

| Module | May import | Must not |
|---|---|---|
| `src/live/eventCardTargets.ts` | `sc-console/core` types only | React, any store, any `hud/**` |
| `src/live/eventCardTargeting.ts` | `sc-console/core`, `live/**` stores | React, `hud/**`, `scene/**` |
| `src/live/hud/eventCardComposeStore.ts` | `sc-console/core` types, `live/**` | **React**, `hud/**` |
| `src/live/hud/EventCardOptionsRow.tsx` | `sc-console/core`, `live/**`, `state/**` | `hud/**` |
| `src/hud/event/**` | `live/**` hooks returning core-free shapes, `hud/**` | **`sc-console/core`, ever** |
| `src/scene/map/**` | `live/liveGestures`, `live/liveReact` | `sc-console/core`, `hud/**` |

`src/live/importBoundary.test.ts` enforces rows 4–6 mechanically. Rows 1–3 are conventions this
plan adds; **add them to that test** rather than trusting review. **M1 did** — see that file's
`[iteration 12, M1] the targeting layer stays as pure as its design claims` block.

> **CORRECTION (M1, as built — code wins) to row 3.** The original row banned
> `eventCardComposeStore.ts` from importing `sc-console/core` and allowed it `engine/types`
> instead. **That is not implementable.** The store's whole reason to exist beyond `picked` is
> hazard H10 — it holds the `ResolutionModel` that `toResolution` is later called with — and
> `picked` holds `EventCardTarget`s whose fields are wire ids (`PlanetId`, `RouteId`, `UnitId`,
> `TransportId`, `EventCardId`), all core types. Nor is there a boundary reason for the ban:
> `src/live/hud/**` is inside `live/**`, where core imports are legal and where the row directly
> above it (`EventCardOptionsRow.tsx`) already makes them. The rule that actually matters —
> **`src/hud/**` never imports `sc-console/core`** — is the phase-wide one and is untouched, because
> this file is not in `src/hud/**`. What *is* worth pinning for this module, and what the test now
> pins, is that it imports **no React**: it is a store, not a hook. The same "no React" row is what
> `eventCardTargeting.ts` needs too, for the sharper reason that a hook there would be unusable from
> a `<mesh>` pointer handler — which is its entire job.
