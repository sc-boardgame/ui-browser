# 07 — Implementation seams

**Read this before writing code for M2 onward.** Everything here was read from source for this
document; every signature is quoted, not paraphrased. It exists because the rest of the plan names
these seams without specifying them, and three of them fail at **runtime** rather than at compile
time — a `toResolution` kind mismatch **throws**.

Line numbers are as read; if one has drifted, the symbol name is the authority.

---

## 1. The three id vocabularies, and the table that maps them

This is the single most likely place to get lost. **Three different `kind` strings describe the same
concept**, and they never match each other:

| Concept | Wire `EventCardResolution['@kind']` | Core model/selection `kind` | This plan's `EventCardTarget['kind']` |
|---|---|---|---|
| place a granted unit | `GainUnitsChoice` | `gainUnits` | `area` |
| gain transport(s) on route(s) | `GainTransportsChoice` | `gainTransports` | `route` |
| deplete area(s) | `DepleteAreasChoice` | `depleteAreas` | `area` |
| un-deplete an area | `UndepleteAreaChoice` | `undepleteArea` | `area` (or `none` when `area === null`) |
| move transports | `RelocateTransportsChoice` | `relocateTransports` | `transportMoves` |
| choose a route | `ChooseRouteChoice` | `chooseRoute` | `route` |
| swap z-axis ends | `SwapZAxisRouteEndpointsChoice` | `swapZAxis` | `routeEnd` |
| move units | `RelocateUnitsChoice` | `relocateUnits` | `unitsToArea` |
| buy a building/module | `PurchaseBuildingOrModuleChoice` | `purchaseBuildingOrModule` | `overlay` |
| buy a technology | `PurchaseTechnologyChoice` | `purchaseTechnology` | `overlay` |
| pick an opponent's card | `ChooseOpponentsEventCardChoice` | `chooseOpponentsEventCard` | `inPlayCard` |
| take the conquest point | `GainConquestPointChoice` | `endDrawsNear` (`executeCard: null`) | `none` |
| execute another card | `ExecuteAnotherEventCardChoice` | `endDrawsNear` (`executeCard: id`) | `inPlayCard` |

Note the **13 → 12 collapse** at the bottom: `GainConquestPointChoice` and
`ExecuteAnotherEventCardChoice` are two wire variants but **one** model/selection kind
(`endDrawsNear`), distinguished by whether `executeCard` is `null`. `eventCardTargets.ts` projects
from the **wire** `@kind` (13 cases); the composer path speaks the **model** kind (12). Do not
collapse the two switches into one.

> **CLARIFICATION (M1, as built).** "12" is exactly right for **`ResolutionSelection`** and for
> `toResolution`'s own switch, and that is what M1's H10 test crosses (12 × 12: the diagonal
> succeeds, all 132 off-diagonal cells throw). **`ResolutionModel` itself has 13 members** — those
> 12 plus `{kind:'none'}` (`resolutionEditor.ts:207`), which has no `ResolutionSelection`
> counterpart at all. So `none` is a `ResolutionModel` that can never be composed (`toResolution`
> throws for it against every selection) and must never be stored as a branch's model.
> `eventCardComposeStore.test.ts` says that outright rather than leaving it to arithmetic, and
> `eventCardBranchLabels.test.ts` covers all 13 so no label can go missing for it either.

---

## 2. Wire ids ↔ ui ids: use `ProjectionIndex`, never a parser

Every mapping this iteration needs **already exists** on `ProjectionIndex`
(`src/live/projection/projectView.ts:67-107`). Reach it exactly the way the shipped gestures do:

```ts
const { legal, index } = useLiveStore.getState()
if (!legal || !index) return false
```

| You have | You need | Use | Milestone |
|---|---|---|---|
| a clicked ui route/snap id (`route-<a>-<b>`, `zaxis-<planet>-<dir>`) | wire `RouteId` | `index.routeIdByUiRoute.get(uiRouteId)` | M3, M9, M10 |
| a candidate's wire `RouteId` | the ui route to highlight | `index.uiRouteByRouteId.get(routeId)` | M3, M9, M10 |
| an engine `PlanetId` off a candidate | the ui planet id the scene uses | `index.planetIdMap.toUi(enginePlanetId)` (`planetIdMap.ts:65`, `engineToUiPlanetId`) | M2, M4, M7 |
| a clicked ui unit-group id (+ member) | wire `UnitId[]` | `index.unitsByGroup.get(groupId)` | M7 |
| a clicked route-marker id (`tr-<owner>-<i>`) | wire `TransportId` | `index.transportIdByUiMarker.get(markerId)` | M10 |

> **Never parse a ui id back into its parts.** `transportIdByUiMarker`'s own doc comment states the
> reason: the ui id *encodes* the parts but is not delimiter-safe (a `PlayerId` may contain a `-`).
> The map exists precisely so nobody re-derives it.

### 2.1 `AreaResourceCardId` is matched, never constructed

`DepleteAreasChoice.areas` / `UndepleteAreaChoice.area` carry
`AreaResourceCardId = {'@kind', planet: EnginePlanetId, areaIndex}` (`ids.ts:41-44`).

**Do not build one from a clicked area.** Go the other way: map each *candidate's* `planet` to a ui
planet id and compare against the clicked `(uiPlanetId, areaIndex)`. The clicked area then names a
candidate that already exists, and the command carrying it is submitted by reference. Building an
`AreaResourceCardId` client-side would be constructing part of a command — the thing
[`../../../ui-element-hookup-guide.md`](../../../ui-element-hookup-guide.md) §3.1 forbids, and the
reason every test here asserts `toBe`.

---

## 3. The compose → submit path, exactly

**This is the seam that throws.** Four calls, in this order, and every argument matters.

```ts
import {
  resolutionModelsFor,   // resolutionEditor.ts:657
  toResolution,          // resolutionEditor.ts:240  ⚠ THROWS
  withResolution,        // setEditors.ts:131
  candidateResolutionsFor,
} from 'sc-console/core'
```

### Step 1 — get the model

```ts
resolutionModelsFor(
  card: EventCardId,
  def: EventCardDefJson | undefined,
  candidates: readonly EventCardResolution[],
  ctx: ResolutionCtx,          // { view?, catalog?, player? }  — resolutionEditor.ts:473
): ResolutionModel[]
```

- `candidates` = `candidateResolutionsFor(legal, cardGroup, card, type)` — **always with an explicit
  `type`**, never its `'PlayEventCard'` default. `eventCardPlay.ts` already does this and its header
  says why (post-`cf028d6` the same card can be offered under both `@type`s at once).
- `ctx` — build it from the live session, the same source `liveLabelCtx()` uses: `{ view, catalog,
  player }`. `player` matters for exactly one thing (pricing a card-funded technology against that
  seat's own deck); pass it anyway.
- Returns an **array** — a split-effect card (Emergency Rerouting, Invasion Preparation) returns
  **two** models. That array *is* R-D's branch list; see §4.

### Step 2 — read the bounds off the model, not off the def and not off `legal`

**This corrects [`04-milestones.md`](./04-milestones.md) H6, which told you to re-read `maxAreas`
from the def yourself.** Don't — the model already carries it, because `resolutionModelsFor` read it
from the def for you:

| Model kind | Bound field |
|---|---|
| `depleteAreas` | `model.max`, `model.optional` |
| `relocateTransports` | `model.max` |
| `relocateUnits` | `model.max` |
| `gainTransports` | `model.count` |

So `plan.compose = { min: model.optional ? 0 : 1, max: model.max }`. **Never** `candidates.length` —
`depleteAreasChoices` offers a deliberately non-exhaustive sample (14 of 79 possible ≤2-subsets), so
counting candidates silently caps the player at what the server happened to list.

Each model also carries its `OptionList<T>` of choices (`{items, total, noun}`,
`resolutionEditor.ts:62-68`). `items` is **capped** at `RESOLUTION_LIST_CAP` while `total` is the
real count — for board targeting, drive the highlight off the **candidates**, not off `items`, or a
card with more targets than the cap will silently lose some.

### Step 3 — build a `ResolutionSelection` whose `kind` matches the model's

`ResolutionSelection` (`resolutionEditor.ts:214-232`) is its **own** union, keyed by the *model*
kind from §1's middle column:

```ts
{ kind: 'depleteAreas'; areas: AreaResourceCardId[] }
{ kind: 'relocateUnits'; units: UnitId[]; planet: PlanetId; areaIndex: number }
{ kind: 'relocateTransports'; moves: { transport: TransportId; route: RouteId }[] }
{ kind: 'gainTransports'; routes: RouteId[] }
{ kind: 'chooseRoute'; route: RouteId }
{ kind: 'undepleteArea'; area: AreaResourceCardId | null }
{ kind: 'chooseOpponentsEventCard'; card: EventCardId }
{ kind: 'endDrawsNear'; executeCard: EventCardId | null }
// … plus gainUnits, swapZAxis, purchaseBuildingOrModule, purchaseTechnology
```

### Step 4 — `toResolution`, then `withResolution`

```ts
export function toResolution(model: ResolutionModel, selection: ResolutionSelection): EventCardResolution
// resolutionEditor.ts:241 —
//   if (model.kind !== selection.kind) throw new Error(`toResolution: selection '…' does not match model '…'`)

export function withResolution<T extends PlayEventCard | ResolveDrawnEventCard>(
  cmd: T, card: EventCardId, resolution: EventCardResolution | undefined,
): T   // setEditors.ts:131 — replaces this card's entry, keeps every other field and the card order
```

> **⚠ `toResolution` throws on a kind mismatch.** It is not a type error, because both arguments are
> wide unions. A composer that picks the wrong model out of the array — trivially easy on a
> split-effect card, which returns two — crashes inside a submit handler. **Carry the model you used
> to build the bounds all the way through to the `toResolution` call; never re-derive it at submit
> time.** Store it beside `branch` in `eventCardComposeStore`. Pin it with a test that asserts the
> composer never calls `toResolution` with mismatched kinds for any of the 12 model kinds.

### Step 5 — submit

`withResolution` returns the **same command object shape** with one entry substituted. Submit it
through `submitEventCardOption` (`liveGestures.ts:3620`), which already accepts exactly the three
in-scope `@type`s and bypasses the console's editable-aspect redirect.

**The identity rule shifts, and the test must shift with it.** For a single-click target the
submitted command is `toBe`-identical to a `legal` element. For a composed one it cannot be — one
field changed. So assert instead: **every field except `resolutions` is `toBe`-identical to the
carrier**, and the carrier itself came out of `legal` by reference. That is the same assertion shape
`withRetreatUnits` and `withResolutionPayment` are already tested with.

---

## 4. R-D branch rows: where the labels come from

**Constraint: this repo does not hand-write user-facing command text.** Every existing string comes
from `labelCommand` / `describeResolution` / `labelCost`.

A branch is *not* a candidate, so `describeResolution` (`labels.ts:195`) does not apply — it takes an
`EventCardResolution`, and at branch time the player has not chosen one.

**The decision, made here so nobody invents strings:** a branch row is labelled from the
`ResolutionModel` it represents, by a new pure function beside the classifier:

```ts
// src/live/eventCardBranchLabels.ts — new, pure, no core-string duplication.
export function branchLabel(model: ResolutionModel, ctx: LabelCtx): string
```

with exactly one line per model kind, and each line built from the model's **own numeric fields**
plus the shared `LabelCtx`, never from a card name:

| Model | Label |
|---|---|
| `relocateTransports` | `Move up to ${model.max} transports` |
| `gainTransports` | `Gain ${model.count} free transport${model.count === 1 ? '' : 's'}` |
| `gainUnits` | `Place granted units` |
| `depleteAreas` | `Deplete up to ${model.max} areas` |
| `relocateUnits` | `Move up to ${model.max} units` |
| others | fall back to the model kind, sentence-cased |

This is a **new** vocabulary, not a duplicate of an existing one, and that is why it gets its own
file with its own test rather than being inlined. If `sc-console/core` later grows a
`describeResolutionModel`, this module is the one place to delete.

**Only reached when `models.length > 1`.** A single-model card never shows a branch row — the plan
goes straight to `target`. Pin that with a test: Stellar Maelstrom (one model) must never produce
`{kind:'branch'}`.

> **NOTE (M1, as built).** `ctx` is in the signature and threaded by every call site, but **no line
> in the table above reads it** — each is derived from the model's own numeric fields, which is
> precisely what lets one pair of labels serve both Emergency Rerouting and Invasion Preparation.
> The parameter is kept anyway because this module's stated exit condition is core growing a
> `describeResolutionModel(model, ctx)`: callers already passing the shared `liveLabelCtx()` make
> that a one-line deletion rather than a signature change rippling through three files.
> `eventCardBranchLabels.test.ts` asserts the independence directly (a rich `LabelCtx` and an empty
> one produce identical output for all 13 model kinds), so the day a line *does* start reading the
> ctx, that test fails and says so.

---

## 5. M9: what is and is not reused from the Setup transport drop

[`04-milestones.md`](./04-milestones.md) says M9 reuses the shipped Setup gesture "almost verbatim."
**That overstates it, and the difference is the whole milestone.** Read:

```ts
// liveGestures.ts:1991
export function liveAcceptsSetupTransportDrop(uiRouteId: string): boolean {
  if (!liveModeActive()) return false
  const { legal, index } = useLiveStore.getState()
  if (!legal || !index) return false
  if (!useStartingForcesStore.getState().draft) return false     // ← Setup-only gate
  return routeAcceptsTransport(legal, index, currentUnitPartial(), uiRouteId)
}

// liveGestures.ts:2001
export function commitSetupTransportDrop(uiRouteId: string): void {
  if (!liveAcceptsSetupTransportDrop(uiRouteId)) return
  const { index } = useLiveStore.getState()
  const routeId = index?.routeIdByUiRoute.get(uiRouteId) ?? null
  useStartingForcesStore.getState().setTransportRoute(uiRouteId, routeId)   // ← writes a DRAFT, submits NOTHING
}
```

Setup is a **compose-locally, submit-once** flow: the drop records a draft and a later Confirm sends
one command. M9 is different — a one-route gain **submits on drop**, and Invasion Preparation's
two-route case composes then confirms.

**So M9 reuses the *shape*, not the functions:** the `RouteDropTarget` registration in
`RouteMarkers.tsx`, the `routeIdByUiRoute` resolution, and the accept/highlight pairing. It writes
its own `liveAcceptsEventCardTransportDrop` / `submitEventCardTransportDrop` in its own headed
section. **Do not widen the Setup functions** — their `startingForcesStore.draft` gate is what keeps
them from firing outside Setup, and removing it to share them would arm the Setup drop during
Regrouping.

The staging tile itself *is* nearly verbatim: `SetupStaging.tsx:287-288` already builds a transport
tile from `{ kind: 'setupTransport', id: 'transport', label: 'Transport' }` over the shared
`StagingTile`, and `setupStagingModel.ts:81` already has a `{ kind: 'transport' }` item. Generalising
`EventCardStaging` means adding a transport branch to its tile builder — not a new tile component.

---

## 6. Where each new module gets its inputs

| Module | Reads | How |
|---|---|---|
| `eventCardTargets.ts` | nothing | pure; takes an `EventCardResolution`, returns targets |
| `eventCardTargeting.ts` | `legal`, `index`, tray selection | `useLiveStore.getState()` + `useEventCardPlayStore.getState()` — synchronous, never cached |
| `eventCardPlay.ts` | as today, plus `resolutionModelsFor` | `def` and `labelCtx` are already inputs; add the models |
| `eventCardComposeStore.ts` | nothing | holds `branch`, the **chosen `ResolutionModel`**, and `picked` |
| `eventCardBranchLabels.ts` | `LabelCtx` | `liveLabelCtx()` |
| `OpponentPlayAreaPicker.tsx` | a core-free hook | `useOpponentEventCardTargets()` in `liveReact.ts` |
| scene handlers | `liveGestures` exports only | `scene/**` never imports `sc-console/core` |

---

## 7. The five things that will bite, ranked

1. **`toResolution` throws** on a model/selection kind mismatch (§3 step 4). Carry the model through.
2. **Three `kind` vocabularies** (§1). The wire switch has 13 cases; the model switch has 12.
3. **`OptionList.items` is capped** (§3 step 2). Highlight from candidates, not from `items`.
4. **`compose.max` from the model** (§3 step 2), never from `candidates.length`.
5. **Widening a Setup gesture to share it** (§5) arms it in the wrong phase.
