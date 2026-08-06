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

Three branch sites: `releasePlacementDrag`'s if-chain (`placementDrag.ts:259-284`, fn at `:252`),
`useStagingItemPress`'s kind dispatch (`:589-723`, chain ≈`:640-700`), and the ghost gate at
**`src/scene/map/BuildPlacementLayer.tsx:52`** (`drag.kind !== 'unit'`) — note that is a `scene/**`
file, not `hud/build/`.

**4. The drop.** `resolveSceneDropTarget(payload, clientX, clientY)`
(`src/live/sceneDrop.ts:90-116`) already returns `{target, uiPlanetId, areaIndex, ground}`
(`SceneDropResolution` `:69-82`) within `SCENE_DROP_RADIUS` (`:57`, `= 2.5`) — **per-area targeting
is its default shape; no new search code.** Add `'grantedUnit'` to `DragKind` in
`src/state/uiStore.ts` **and** its hand-synced mirror in `src/scene/dnd/types.ts` (iteration6 doc 04
§5 makes "both unions agreeing" a named load-bearing test), and extend `AreaMarkers.tsx`'s
`accepts`/`onDrop` branch the way `'buildUnit'` was added.

**5. The commit.** New `releaseGrantedUnitPlacement`, on `releaseUnitPlacement`'s template
(`placementDrag.ts:311-342`): resolve target → provisional pending token → match against `legal` →
await submit → clear token.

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

## The one thing that may not be derivable client-side

`GainUnitsChoice` carries only an **`optionIndex`** — an opaque integer. The units a branch grants
live in `UnitGiftOption` on the **engine** side. Whether `sc-console/core`'s `resolutionModelsFor`'s
`gainUnits` model exposes a per-option label/unit list (it reads the card def, so it very likely
does) **was not verified for this plan**. Two paths:

- **If it does:** the tile shows the real units and a real 3D model. Preferred.
- **If it does not:** the tile is labelled *"Option 1"/"Option 2"* with a `[PLACEHOLDER]` model —
  honest, ugly, and correct — and the real fix is an upstream label accessor. **Never guess a unit
  type from the option index.**

Verify before writing M7's tile. [`06-open-questions.md`](../06-open-questions.md) **Q2**.

## Tests

- `commandBridge.test.ts` — `matchGainUnitsChoice` selects by `toBe` from a hand-built legal set;
  a wrong `areaIndex` selects nothing; **disjointness from `matchBuildUnitDrop` (`:570`) in both
  directions** with both command types in one legal set (both can put a unit in an area; only
  `@type` separates them).
- `placementStore.test.ts` — the `'grantedUnit'` variant round-trips; the `DragKind` unions in
  `state/uiStore.ts` and `scene/dnd/types.ts` agree (the named load-bearing test).
- A rejection test asserting **`buildStore.restoreItem` is never called** on a rejected granted-unit
  submit — the one assertion that pins §5's divergence from the cart.

---

[← index](./README.md) · [next: `GainTransportsChoice` →](./02-gainTransports.md)
