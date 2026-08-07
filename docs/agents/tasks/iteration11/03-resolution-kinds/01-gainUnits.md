# 01 — `GainUnitsChoice` (R4d: the staging area opens with the unit inside)

```java
// EventCardResolution.java:28
record GainUnitsChoice(int optionIndex, PlanetId planet, int areaIndex) implements EventCardResolution
```

**Form** (`needsResolutionEditor` `:546` → `true`). Milestone **M7** — the largest single item in the
iteration, and the one the maintainer named explicitly (R4d).

## Designs

| Design | × | Printed options |
|---|---|---|
| Scouting Party (I `:117`) | 2 | 2 Marines / 2 Zerglings / 1 Zealot |
| Air Support (II `:136`) | 2 | 1 Wraith / 1 Mutalisk / 1 Scout |
| Reinforcements (II `:162`) | 2 | Marine+Siege Tank / Hydralisk+Ultralisk / Zealot+Reaver |
| Flagship (III `:196`) | 2 | Battlecruiser / Guardian+Scourge / Carrier |
| Invasion Preparation (II `:150`) | 2 | Wraith / Scout / Mutalisk — **one of two branches**, see [02](./02-gainTransports.md) |

**8 copies fully served + 2 partially.**

## The correction this document exists to make

> An earlier reading assumed a granted-unit placement is *"composed locally, submitted once, like
> `PlaceStartingForces`."* **That is wrong, and building it that way would produce a whole store of
> dead fields.**

Three facts, each verified in source:

1. The wire type carries **one** `planet` and **one** `areaIndex` — not a list.
2. `UnitGiftOption.java:7-12`: a branch's `units` *"bundles every unit type/count the branch
   grants together (Reinforcements/Flagship's own two-unit branches), **all landing in the same chosen
   destination area atomically**."* A two-unit branch **cannot** split across areas.
3. `LegalCommandGenerator.gainUnitsChoices` (`:2313-2330`) crosses every printed option with every
   friendly-or-empty area of every placed planet (`:2319-2324`), re-running each through
   `Decider.decide` before offering it. **Every candidate is already a complete, self-contained
   answer.**

`ui-console` classes it a *form* only because it has two independently-chosen components (option ×
destination), **not** because it needs N destinations.

⇒ **One drag, one drop, one submit.** No composition, no "N of M placed" counter, no Confirm row.

**Do NOT build a `grantedForcesStore`.** `src/state/startingForcesStore.ts` is hardwired to
`PlaceStartingForces.unitAreaIndexes`'s fixed-length-array shape (`draft`, `placed: ReadonlySet<number>`,
`transportUiRoute` — `14-setup-phase.md:507-544`). Every one of those fields is dead weight here.
Model the commit on the **Build overlay's** `releaseUnitPlacement`
(`src/hud/build/placementDrag.ts:311-342`) instead.

## The UI, end to end

**1. The tile.** `EventCardStaging.tsx` (new, `src/hud/event/`) renders one
`hud/common/staging/StagingTile.tsx` per **printed option** the server is offering for the selected
card. `StagingTile`'s props (`:58-88`) are already generic — `label`, opaque `payload: P`, `model?`,
`camera?`, `onPress?`, `disabled?` — so **it needs zero changes**. The 3D model comes from
`hud/build/buildModels.tsx`'s `ModelView kind="unit"` resolved through `unitModelFor`, exactly as
`setupStagingModels.tsx` does (`14-setup-phase.md:296-309`).

**2. "Open" is emergent, not an action.** There is no `openStaging()` in this repo — verified,
`grep -rn "openStaging" src/` is empty. `SetupStaging.tsx` mounts unconditionally
(`HudOverlay.tsx:97`) and self-gates to `null` (`SetupStaging.tsx:507`), its contents a pure function
of the step (`setupStagingModel.ts:163`). `EventCardStaging` copies that discipline exactly; its gate
is *"does `legal` contain a `GainUnitsChoice`-bearing command for the selected card"* — a presence
check on `legal`, never a frame field. This is the `cardFundedTechnologiesFromLegal`
(`commandBridge.ts:920`) idiom one command over.

**3. The drag.** A new `'grantedUnit'` variant on `src/state/placementStore.ts`'s `PlacementDrag`
(kind union `:51-59`, union `:73-165`), on the `'technology'` variant's precedent (`:134-165`) — the
closest existing member, because it too resolves to a `PlayEventCard` chosen from `legal` at
drag-start:

```ts
{ kind: 'grantedUnit'; cardId: string; optionIndex: number; label: string
  origin: { x: number; y: number } }
// no `cost` — a grant is not paid for
// no `placedItemId` — there is no cart entry; the tile is a `legal`-derived READ
```

~~Three~~ **TWO** branch sites (**CORRECTION, M7 landed** — see
[`01-architecture.md`](../01-architecture.md) §6.1's own correction): `releasePlacementDrag`'s
if-chain (`placementDrag.ts:259-284`, fn at `:252`) and the ghost gate at
**`src/scene/map/BuildPlacementLayer.tsx:52`** — note that is a `scene/**` file, not `hud/build/`.
`useStagingItemPress` is **not** one of them and cannot be: it is parameterised on a `PlacedItem`,
i.e. on a `buildStore` cart entry, and a granted unit has none by construction. Its drag-START lives
in `hud/event/EventCardStaging.tsx`, exactly as the Setup staging area's five drags live in
`hud/setup/SetupStaging.tsx`.

**4. The drop.** `resolveSceneDropTarget(payload, clientX, clientY)`
(`src/live/sceneDrop.ts:90-116`) already returns `{target, uiPlanetId, areaIndex, ground}`
(`SceneDropResolution` `:69-82`) within `SCENE_DROP_RADIUS` (`:57`, `= 2.5`) — **per-area targeting
is its default shape; no new search code.** Add `'grantedUnit'` to `DragKind` in
`src/state/uiStore.ts` **and** its hand-synced mirror in `src/scene/dnd/types.ts` (iteration6 doc 04
§5 makes "both unions agreeing" a named load-bearing test), and extend `AreaMarkers.tsx`'s
`accepts`/`onDrop` branch the way `'buildUnit'` was added.

**5. The commit.** New `releaseGrantedUnitPlacement`, on `releaseUnitPlacement`'s template
(`placementDrag.ts:311-342`). **CORRECTION (M7, landed):** it resolves the target and then invokes
**that target's own `onDrop`** (which `AreaMarkers.tsx` routes to `submitGrantedUnitDrop` →
`submitGrantedUnitPlacement`) rather than submitting itself, and it stages **no provisional pending
token**. Full reasoning in [`01-architecture.md`](../01-architecture.md) §6.2's correction; in
short, `addPending` is keyed on ONE `unitDefId` while a branch grants several atomically, and
submitting inside the release would have given this payload kind a second commit path and left the
`accepts`/`onDrop` branch dead.

**The rollback differs from a build cart, and the code must say so.** A build release restores a cart
item on rejection (`buildStore.restoreItem`). **There is no cart item here** — the staged thing is a
`legal`-derived READ, not client state. A rejected submit clears the pending token and the tile
simply keeps rendering, because `legal` still offers it. Adding a restore path would create a second
source of truth for a tile that already has one.

**6. The matcher.** `matchGainUnitsChoice(legal, {cardId, optionIndex, planet, areaIndex})` in
`src/live/commandBridge.ts`, written on the exact template of `matchCardFundedTechnologyPurchase`
(`:950`) + `cardFundedTechnologyChoiceIn` (`:895`, interface `:890`): filter `legal` for the command
whose resolution entry for this card is a `GainUnitsChoice` with those exact three fields, then hand
to the private `match(candidates)` reducer (`:100`). **Selection only — the whole command comes back
by reference.**

## Submitted

`submitGrantedUnitPlacement` (`src/live/liveGestures.ts`) → `submitDirect` + `reportOutcome`.
**Not `submitAndReport`** — `PlayEventCard` declares `editable: ['eventCardResolution']`
(`catalogOfCommands.ts:437`), so `submitAndReport` (`liveGestures.ts:186`) would route it to
`openConfirmFor` and open the console panel, the exact redirect this iteration exists to remove
(`13-build-modal.md:1532-1535`). The narrow function throws on any other command type, exactly as
`submitStrategyChoice` was narrowed after the Industrial Strategy correction
(`12-live-map.md:747-749`).

## The one thing that may not be derivable client-side — **RESOLVED (M7, landed)**

`GainUnitsChoice` carries only an **`optionIndex`** — an opaque integer, and it stays opaque:
nothing in this repo infers a unit type from it. What a branch is CALLED and what it GRANTS were
both verified reachable, from two different public surfaces of the same data:

| What the tile needs | Where it comes from | Verified |
|---|---|---|
| the printed **label** (`"1× Marine + 1× Siege Tank"`) | `sc-console/core`'s own `resolutionModelsFor` → `gainUnits.options[].label` (built by its private `unitGiftLabel` through `catalog.unitName()`) | `src/live/grantedUnits.test.ts`, against a real `CatalogIndex` |
| the branch's real **wire unit ids** | `CatalogIndex.eventCardDef(card).effects[].options[].units[] = {unit, count}` — the very field `unitGiftLabel` itself reads | present in the engine's exported catalog (`rulesEngine/src/test/java/engine/catalog/catalog.golden.json`, schema 36, Scouting Party id 20) |

> **CORRECTION to `q2-answer.md`'s orchestrator note.** That note concludes a real 3D model "is not
> available without a small upstream addition." That is true of **`UnitGiftChoice`**, which really
> does surface `{index, label}` and discard the ids — but it is not true of the **catalog**:
> `sc-console/core`'s `index.ts` does `export type * from './model/catalog.js'`, so
> `EventCardDefJson` / `EventCardEffectJson` / `UnitGiftOptionJson` are all public, and
> `CatalogIndex.eventCardDef()` is a public method already used by `src/console/resolutionSteps.ts`.
> **No upstream change was needed.** This is `q2-answer.md`'s own "Option 3 is the cleanest", and it
> is emphatically *not* its forbidden Option 2: **the label is never parsed back into ids** — both
> halves are read independently from the same published data.

The two failure modes Q2 exists to prevent are pinned as tests rather than as intentions:

- **`grantedUnitModelIds`** (`src/scene/map/tokens/unitModelFor.ts`) drops an id with no shipped
  model instead of falling back to `unitModelUrl`'s race-representative silhouette — that fallback
  is right for a build cart and would here state a unit type the card never printed.
- **No definition at all** ⇒ the tile is labelled by printed POSITION (`"Option 1"`) with no model,
  and it still exists, because `legal` still offers it. Honest, and never an invented unit name.

**One model per tile, even for a two-unit branch.** The label carries the whole composition; the
canvas shows the branch's first unit. Laying several models out inside a 64px tile is a framing
decision that cannot be validated without running the app, and M7 had no live-verification budget —
so the tile states less than the label rather than staking a layout nobody has looked at. The
in-flight ghost (`BuildPlacementLayer`) makes the same narrowing so the two cannot disagree.

[`06-open-questions.md`](../06-open-questions.md) **Q2** — closed.

## Tests

- `commandBridge.test.ts` — `matchGainUnitsChoice` selects by `toBe` from a hand-built legal set;
  a wrong `areaIndex` selects nothing; **disjointness from `matchBuildUnitDrop` (`:570`) in both
  directions** with both command types in one legal set (both can put a unit in an area; only
  `@type` separates them).
- `placementStore.test.ts` — the `'grantedUnit'` variant round-trips; the `DragKind` unions in
  `state/uiStore.ts` and `scene/dnd/types.ts` agree (the named load-bearing test).
- A rejection test asserting **`buildStore.restoreItem` is never called** on a rejected granted-unit
  submit — the one assertion that pins §5's divergence from the cart. (Landed in
  `placementDrag.test.ts`, alongside a sibling asserting `removeItem` is never called either and the
  worker staging is untouched: a grant is not paid for.)
- `grantedUnits.test.ts` (**new**) — the label comes from `core`, the unit ids from the card
  definition, and each degrade level names the branch by position rather than inventing a unit.
- `unitModelFor.test.ts` — `grantedUnitModelIds` DROPS an unknown id instead of falling back to the
  race representative. This is the executable form of "never guess a unit type."
- `EventCardStaging.test.tsx` (**new**) — mount safety in mock mode, one tile per OFFERED branch
  (de-duplicated across destinations), and the press capturing card/option/label/ids at drag-start.
  Plus the explicit negative: **no `Decline` affordance anywhere on this surface.**

---

[← index](./README.md) · [next: `GainTransportsChoice` →](./02-gainTransports.md)
