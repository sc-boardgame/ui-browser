# Q2 Answer: Unit gift option labelling

> **ORCHESTRATOR CORRECTION (verified against source before M7 was briefed).** The headline YES below
> is correct, but it is imprecise on the one point M7's tile design actually forks on, and the
> original text's suggestion that a 3D model can be had "by parsing the label" is **wrong and must not
> be implemented** — that is precisely the "never guess a unit type" failure Q2 exists to prevent.
>
> The verified position, split into the two things a tile needs:
>
> | What the tile needs | Available today? |
> |---|---|
> | A **human-readable label** (`"2× Marine + 1× Siege Tank"`) | **YES**, free. `UnitGiftChoice.label`, exported from `sc-console/core` (`dist/core/index.d.ts:28`), built by `unitGiftLabel` (`src/core/commands/resolutionEditor.ts:617-626`) |
> | **Real unit ids**, to render a real 3D model via `unitModelFor` | **NO.** `unitGiftLabel` reads `option.units[] = {unit, count}` off the card def and **discards the ids**, returning only a joined string. `UnitGiftChoice` surfaces `{index, label}` and nothing else |
>
> The ids it consumes *are* in `Catalog.units`' id space — `unitGiftLabel` resolves them with
> `ctx.catalog.unitName(u.unit)` (`:622`), which is the same catalog. So there is **no id-space
> split**; the ids are simply not re-exported.
>
> **Consequence for M7:** a tile can carry a real, correct, printed label today with zero upstream
> work. A real 3D model needs one of:
> 1. **A one-field upstream addition** — `UnitGiftChoice` gains `units: {unit: string; count: number}[]`
>    beside `label`, populated at `resolutionEditor.ts:670`/`:681` where the array is already in hand.
>    Additive, ~3 lines, no behaviour change to any existing consumer. **This is the recommended path**
>    and it is a natural companion to the Q5 upstream ask.
> 2. Rendering a labelled tile with no model until (1) lands — honest and correct, and the label makes
>    it far less ugly than the `[PLACEHOLDER]` the plan feared.
>
> **Forbidden:** parsing `label` back into unit ids. It is a display string built through
> `catalog.unitName()`, it is localisation- and rename-fragile, and it reconstructs by guesswork data
> the wire already had.
>
> **Path correction to `06-open-questions.md` §Q2:** the file is
> `ui-console/src/core/commands/resolutionEditor.ts`, not `ui-console/src/core/resolutionEditor.ts`.
> Symbol locations (`unitGiftLabel:617`, the `gainUnits` builder `:665-681`) verified.

> ── **SECOND CORRECTION (M7, landed — verified by building it)** ────────────────────────────────
>
> The correction above is right that `UnitGiftChoice` is `{index, label}` and discards the ids. It is
> **wrong to conclude from that that a real 3D model needs an upstream addition.** The ids are
> reachable today, from the same public surface the label is built from:
>
> - `sc-console/core`'s `index.ts` does `export type * from './model/catalog.js'`, so
>   `EventCardDefJson`, `EventCardEffectJson` and `UnitGiftOptionJson` are all public.
> - `CatalogIndex.eventCardDef(id)` is a public method — `src/console/resolutionSteps.ts` already
>   calls it.
> - The served catalog genuinely carries the array: verified in the engine's own exported golden file
>   (`rulesEngine/src/test/java/engine/catalog/catalog.golden.json`, schema 36), where Scouting Party
>   (id 20) serializes as `"options":[{"units":[{"unit":"terran_marine","count":2}]}, …]`.
>
> This is **Option 3** in the body below ("access the EventCardDef directly"), which the body itself
> calls the cleanest — and it is emphatically **not** the forbidden Option 2: nothing parses the
> label. The label and the ids are read independently from the same published data, so they cannot
> disagree, and neither is reconstructed from the other.
>
> **What M7 actually shipped:** the label via `resolutionModelsFor` (core owns the printed-name
> formatting), the ids via `eventCardDef(...).effects[].options[].units[]`, and a
> `grantedUnitModelIds` filter that DROPS an id with no shipped model rather than falling back to
> `unitModelUrl`'s race-representative silhouette — because that fallback would state a unit type the
> card never printed, which is the actual thing Q2 forbids. Neither upstream option (1) nor the
> label-only degrade (2) was needed. `06-open-questions.md` **Q2 is closed.**

## Answer: YES

A printed `UnitGiftOption` **can be labelled client-side** using only what `sc-console/core` exports today.

## Exact type of the `gainUnits` ResolutionModel variant

From `/home/user/SyncedProgramming/sc-boardgame/ui-console/src/core/commands/resolutionEditor.ts:164-165`:

```typescript
{ kind: 'gainUnits'; options: OptionList<UnitGiftChoice>; destinations: OptionList<AreaChoice> }
```

The `UnitGiftChoice` type (lines 124-128):

```typescript
export interface UnitGiftChoice {
  index: number
  label: string
}
```

## How it works: YES path

The model provides **a label**, not a guessed option. The label contains real unit names, never an index guess.

### Label generation (resolutionEditor.ts:665-675)

When `resolutionModelsFor(card, def, candidates, ctx)` processes a `GainUnits` effect:

```typescript
case 'GainUnits':
  return [
    {
      kind: 'gainUnits',
      options: cappedList(
        (effect.options ?? []).map((o, index) => ({ index, label: unitGiftLabel(o, ctx) })),
        'unit options',
      ),
      destinations: giftDestinations(candidates, ctx),
    },
  ]
```

### Label computation (lines 617-626)

Each option's label is built from the actual unit identities in the `EventCardDefJson`:

```typescript
function unitGiftLabel(option: unknown, ctx: ResolutionCtx): string {
  const units = (option as { units?: { unit?: string; count?: number }[] } | undefined)?.units
  if (!Array.isArray(units) || units.length === 0) return 'a unit gift'
  return units
    .map((u) => {
      const name = u.unit ? (ctx.catalog ? ctx.catalog.unitName(u.unit) : u.unit) : 'unit'
      return `${u.count ?? 1}× ${name}`
    })
    .join(' + ')
}
```

### Concrete example (from resolutionEditor.test.ts)

For an EventCardDef with:
```typescript
{ kind: 'GainUnits', options: [
  { units: [{ unit: 'terran_marine', count: 2 }] },
  { units: [{ unit: 'terran_marine', count: 1 }] }
] }
```

The model produces:
```typescript
UnitGiftChoice[] = [
  { index: 0, label: '2× Marine' },
  { index: 1, label: '1× Marine' }
]
```

## Unit ID space: CONFIRMED same as Catalog.units

The unit identifiers in `UnitGiftOptionJson.units[].unit` are in **the exact same id space as `Catalog.units`**.

Evidence:
- **Engine source** (`rulesEngine/src/main/java/engine/catalog/UnitGift.java`): stores `UnitDefId unit` — the typed engine id.
- **Serialized to JSON as string** (`ui-console/src/core/model/catalog.ts:220`): `UnitGiftOptionJson` with `units: { unit?: string; count?: number }[]`
- **Catalog model** (lines 109-132): `UnitDefJson.id: string` — same string id space.
- **Test confirmation** (`ui-console/src/core/commands/resolutionEditor.test.ts`): unit ids like `'terran_marine'` are looked up directly via `catalog.unitName(u.unit)` without translation, proving they're in the same space.

## Exported symbols

`UnitGiftChoice` is exported from `sc-console/core` via:
- Source: `ui-console/src/core/index.ts:134`
- Built dist: `ui-console/dist/core/index.d.ts:28`

Both `UnitGiftChoice` and `ResolutionModel` are in the public API.

## Can ui-browser show real 3D models?

Yes. The label alone lets ui-browser show real unit names. To show 3D models per unit, ui-browser can:

1. **Use the label for display** — the string "2× Marine + 1× Siege Tank" is human-readable and correct.
2. **Parse the label** — extract unit names and counts from the label string and look them up in the catalog.
3. **Access the EventCardDef directly** — `resolutionModelsFor` is called with the `EventCardDefJson` as a parameter. The same definition that built the label also contains the raw option data at `effect.options[optionIndex].units[]`, where each `{ unit: 'terran_marine', count: 2 }` can be looked up via `catalog.unitName()` and `catalog.unitDef()` to get 3D models.

Option 3 is the cleanest: the EventCardDef is already passed to `resolutionModelsFor`, so ui-browser code building the tile can access it the same way the label was built, and extract unit IDs directly without parsing.

## Line number corrections in 06-open-questions.md

- **§Q2, line 36**: the cited `resolutionEditor.ts:665-691` is **approximately correct** — the gainUnits case is actually at lines **665-675**, not 691. The broader context for `ResolutionModel` and related helpers spans 657–980, so "around 657-691" captures the right region.
- **§Q2, line 46**: `ResolutionModel` union is at **lines 164-210** ✓ (cited as "`:164-210`", correct).

No material errors found — the seed research had the right files and general regions, just conservative estimate ranges.
