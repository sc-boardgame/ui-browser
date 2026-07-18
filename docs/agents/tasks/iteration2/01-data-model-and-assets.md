# 01 — Data Model & Assets (foundation)

**Stream A. Do this first — B, C, and D all depend on it.** Suggested agent: **Sonnet 5**.

This document defines the mock-data shape extensions and the asset pipeline changes that the other
three streams build on. Nothing here renders anything new by itself; it makes the data and files
_available_ so the render/interaction work in `02`–`04` has something real to consume.

---

## 1. The renamed planet marker files (the new source of truth)

`assets/main/shared/marker/planetary/planets/` was renamed so each file encodes the planet's route
directions and its area count:

```
<planetname><DIRS>-<AREACOUNT>.<ext>
```

- `<DIRS>` = an ordered subset of `U L R D` (the same cardinal notation as `World*.obj` and
  `Direction` in `types.ts`) — which sides of the planet have routes.
- `<AREACOUNT>` = `2`, `3`, or `4` — how many areas the planet's face is divided into.
- Naming is **inconsistent** about the separator: most are `name-DIRS-N` (`bhekarro-UD-3.jpg`) but a
  few omit the dash before `DIRS` (`dylarivULRD-4.jpg`, `pridewaterULD-3.jpg`). One is special
  (`moria-special-5.jpg`) and one is a PNG (`typhon-L-2.png`).

**Do not parse these filenames at runtime.** The set is small, fixed, and irregular; a fragile regex
in the render path is the wrong tool. Instead:

1. Author a **typed manifest** `src/engine/fixtures/planetManifest.ts` — one hand-verified entry per
   planet — and a small tested parser used only to _generate/validate_ that manifest (or used in a
   test that asserts the manifest matches the on-disk filenames). Ship the manifest, not the parser.
2. The manifest is the single place the `directions` + `areaCount` per planet come from; the
   `PlayerView`/`Catalog` fixtures reference it.

### 1.1 The full parsed table (verified against the on-disk names — 2026-07-18)

| Planet id | File | `directions` | `areaCount` | Notes |
|---|---|---|---|---|
| `abaddon` | `abaddon-LR-2.jpg` | `L R` | 2 | |
| `antigaprime` | `antigaprime-ULD-3.jpg` | `U L D` | 3 | |
| `avernusstation` | `avernusstation-ULR-3.jpg` | `U L R` | 3 | |
| `bhekarro` | `bhekarro-UD-3.jpg` | `U D` | 3 | in the prototype cluster + has resources |
| `braken` | `braken-UR-3.jpg` | `U R` | 3 | |
| `chausara` | `chausara-UL-3.jpg` | `U L` | 3 | |
| `dylariv` | `dylarivULRD-4.jpg` | `U L R D` | 4 | no dash before DIRS |
| `erebusstation` | `erebusstation-LR-2.jpg` | `L R` | 2 | in the prototype cluster |
| `gehennastation` | `gehennastation-UD-3.jpg` | `U D` | 3 | |
| `halcyon` | `halcyon-UD-3.jpg` | `U D` | 3 | |
| `helios` | `helios-ULRD-4.jpg` | `U L R D` | 4 | |
| `hydrax` | `hydrax-ULRD-4.jpg` | `U L R D` | 4 | |
| `moria` | `moria-special-5.jpg` | — | 5 | **special — excluded entirely this iteration** |
| `paladinobelt` | `paladinobelt-ULRD-4.jpg` | `U L R D` | 4 | |
| `pridewater` | `pridewaterULD-3.jpg` | `U L D` | 3 | no dash before DIRS |
| `tarsonis` | `tarsonis-ULD-3.jpg` | `U L D` | 3 | in the prototype cluster + has resources |
| `torus` | `torus-ULRD-4.jpg` | `U L R D` | 4 | |
| `typhon` | `typhon-L-2.png` | `L` | 2 | **special — excluded entirely this iteration**; also PNG + single-dir → no `WorldL.obj` (see §3) |
| `vyctorv` | `vyctorv-LRD-2.jpg` | `L R D` | 2 | in the prototype cluster + has resources |

> **Key insight:** `areaCount` is **independent** of the number of directions (e.g. `vyctorv` has 3
> directions but 2 areas; `bhekarro` has 2 directions but 3 areas). Treat them as two separate
> attributes.

### 1.2 The parser (build-time / test-only)

Provide `parsePlanetFilename(file: string): { id, directions, areaCount } | { id, special: true }`
with a unit test covering: dashed names, dash-omitted names (`dylarivULRD-4`), the special name
(`moria-special-5`), and the `.png` extension. Rules:

- Strip the extension.
- If it contains `special`, return `{ id, special: true }` (id = the part before `-special`).
- Otherwise the trailing `-<N>` is the area count; the maximal trailing run of `[ULRD]` before that is
  the directions; everything before is the id.

Use this in a test (`planetManifest.test.ts`) that reads the directory listing and asserts the shipped
manifest matches — so a future rename is caught, not silently wrong.

---

## 2. `types.ts` extensions

Add the following to `src/engine/types.ts`. Keep them as a hand-authored subset (same style as the
existing types) and comment every field as "prototype shape, real schema owned by rulesEngine/server".

### 2.1 Planet areas

```ts
export type UnitCategory = 'flying' | 'nonflying' | 'all'

export interface PlanetArea {
  id: string                 // stable, e.g. 'bhekarro-area-0'
  index: number              // 0-based, matches the area layout order in 02 §2
  capacity: number           // how many units may occupy this area (display/logic later)
  unitCategory: UnitCategory // which units may be placed here
}
```

### 2.2 `PlanetState` additions

```ts
export interface PlanetState {
  // ...existing (id, pos, directions, rotationY, orderSlots, unitGroups, base, conquestMarker)
  areaCount: 2 | 3 | 4          // from the manifest; drives area subdivision + snappoints
  areas: PlanetArea[]           // length === areaCount
  /** Directions that are dangling (no connected neighbor) and carry a z-axis marker.
   *  Data comes from rulesEngine later; hard-coded in the fixture for now. */
  zAxisStubs?: Direction[]
}
```

> `conquestMarker` on `PlanetState` is **deprecated by this iteration** — the yellow half-circle it
> drove is being re-cast as the z-axis marker (`02` §5). Leave the field in the type for now (a real
> conquest chip may return later) but stop populating it in the fixture; the render path for it is
> removed in `02`.

### 2.3 Resource cards (local player play area)

The existing `localPlayer.resourceCards: { id, value }[]` placeholder is replaced with real,
planet-linked, typed resource cards:

```ts
export type ResourceType = 'crystal' | 'gas'

export interface ResourceCardState {
  id: string             // stable, e.g. 'res-bhekarro-1'
  planetId: PlanetId     // which planet this resource belongs to
  areaIndex: number      // which area on that planet it corresponds to
  type: ResourceType     // crystal | gas — drives grouping + which default header it sits under
  value: number          // the number printed on the card's resource field
  art: string            // '/assets/resources/bhekarro-1.jpg' (full card, see §4.3)
  depleted?: boolean     // depleted variant exists on disk; unused this iteration, model it anyway
}
```

Update `LocalPlayerState.resourceCards` to `ResourceCardState[]`. Add the two default header images to
the catalog (§2.5).

### 2.4 Hero / faction art on players

```ts
export interface PlayerSummary {
  // ...existing
  heroArt: string   // '/assets/heroes/arcturusmengsk.png' — real faction/hero logo (04 §3)
}
```

### 2.5 Catalog additions

```ts
export interface Catalog {
  // ...existing
  resourceHeaders: { crystal: string; gas: string }  // the two default resource-field images
}
```

---

## 3. Planet → OBJ model mapping (no code change, but a constraint to honor in fixtures)

`worldModelUrl(directions)` (in `scene/constants.ts`) already maps a direction set to a
`World*.obj` file, using the fixed order `U L R D`. Every multi-direction combo in the table above
resolves to an existing model (`LR, UD, UL, UR, ULD, ULR, LRD, ULRD` all exist in
`assets/main/shared/models/`).

**`moria` and `typhon` are both special and excluded entirely this iteration** — exclude them from the
shipped manifest, the fixtures, and all route/area computation.

**The single-direction-model gap (documentation only):** `typhon` is single-direction `L`, and there
is **no `WorldL.obj`** (the models have no dead-end variant — see the note in `constants.ts`). Since
typhon is excluded, this does not block the iteration. Recorded for the future: if a single-direction
planet is ever needed, give it e.g. `WorldLR` with `L` real and `R` as a dangling stub.

---

## 4. `prep-assets.mjs` changes

`scripts/prep-assets.mjs` copies the permitted subset from repo-root `assets/` into
`public/assets/`. Extend it (keep the hand-maintained explicit lists — do not auto-glob):

### 4.1 Planets — new source filenames

The `PLANET_FILES` list currently copies `main/shared/marker/planetary/planets/<id>.jpg` →
`planets/<id>.jpg`. The source names changed. Copy from the **new** names to a **stable public name**
so the rest of the app keeps using clean ids:

```
main/shared/marker/planetary/planets/erebusstation-LR-2.jpg  -> planets/erebusstation.jpg
main/shared/marker/planetary/planets/vyctorv-LRD-2.jpg       -> planets/vyctorv.jpg
main/shared/marker/planetary/planets/tarsonis-ULD-3.jpg      -> planets/tarsonis.jpg
main/shared/marker/planetary/planets/bhekarro-UD-3.jpg       -> planets/bhekarro.jpg
```

Drive this from the manifest (§1) so the source filename and the derived `directions`/`areaCount` come
from one place. Only copy the planets the fixture actually uses (the cluster in §5). The public-side
name stays `<id>.jpg` (or `.png` for typhon if ever used).

### 4.2 Z-axis markers

Copy the half-circle markers used by the fixture:

```
main/shared/marker/planetary/z-axis/<color>.jpg -> z-axis/<color>.jpg
```

The mockup's z-axis markers are yellow; `z-axis/` has `blue, green, orange, pueple` (sic), `white`,
`yellow`. Copy at least `yellow` (used in the mockup); copy the player colors you reference. See
`02` §5 for how they map to players/colors.

> **Dimensions/format caveat:** these are **1024×1024, RGB (no alpha)** — the half-circle is painted on
> a background, so it needs transparency handling (UV-crop to the half-circle region, or a
> luminance/black key like `BLACK_KEY_LUMINANCE_THRESHOLD`) before it reads as a floating marker.
> Confirm what the background is (open the file) and pick the approach in `02` §5.2.

### 4.3 Resource cards

The play area shows resources for **bhekarro, vyctorv, tarsonis** (prompt). Copy the two default
headers + the per-planet full cards used by the fixture. Source names have spaces; rename to clean
public names:

```
main/shared/cards/Resources/resource-crystal-default-processed.png -> resources/header-crystal.png
main/shared/cards/Resources/resource-gas-default-processed.png     -> resources/header-gas.png
main/shared/cards/Resources/Bhekar Ro 1.jpg -> resources/bhekarro-1.jpg
main/shared/cards/Resources/Bhekar Ro 2.jpg -> resources/bhekarro-2.jpg
main/shared/cards/Resources/Bhekar Ro 3.jpg -> resources/bhekarro-3.jpg
main/shared/cards/Resources/Vyctor V.jpg    -> resources/vyctorv-1.jpg
main/shared/cards/Resources/Tarsonis 1.jpg  -> resources/tarsonis-1.jpg
main/shared/cards/Resources/Tarsonis 2.jpg  -> resources/tarsonis-2.jpg
```

(Depleted variants exist — `..._depleted.jpg` — copy them too if you wire the `depleted` flag; not
required this iteration.)

> **Dimensions:** full resource cards ≈ **1349×2113 RGB** (card aspect, 1.566). The two default headers
> are **wide strips with DIFFERENT heights**: crystal **592×208**, gas **592×223** (both RGBA). Because
> the two headers differ in height, do not assume a single header height — size each from its own
> aspect. The header aspect (≈2.85 wide) also drives the resource-field **strip height** used for the
> overlap-stack in `04` §2 (strip height ≈ renderedCardWidth ÷ headerAspect); tune against the art.

### 4.4 Hero / faction logos

```
main/protoss/aldaris/marker/special/hero-processed.png        -> heroes/aldaris.png
main/protoss/tassadar/marker/special/hero-processed.png       -> heroes/tassadar.png
main/zerg/queenofblades/marker/special/hero-processed.png     -> heroes/queenofblades.png
main/zerg/theovermind/marker/special/hero-processed.png       -> heroes/theovermind.png
main/terran/arcturusmengsk/marker/special/hero-processed.png  -> heroes/arcturusmengsk.png
main/terran/jimraynor/marker/special/hero-processed.png       -> heroes/jimraynor.png
```

The fixture's four players (Arcturus, Aldaris, Queen of Blades, Jim Raynor) all have logos here.

> **Dimensions:** all **RGBA (transparent background)** and roughly **square** (aspect ≈ 1.0), but at
> **wildly different resolutions** — Arcturus 1126×1120, Aldaris 808×799, Queen of Blades 390×394, Jim
> Raynor 382×383. So: render them into a **fixed square** badge with `object-fit: contain` (never
> stretch), and don't assume a resolution. Assert each is near-square in the dimension test (§4.6). The
> low-res ones (≈382²) are fine at badge size but will blur if enlarged — keep badges small.

### 4.5 Event cards — individual high-quality files (phase-sorted)

> **Update:** the `event/new/` folder was removed. Event cards now live sorted by **phase** in
> `assets/main/shared/cards/event/{1,2,3}/` — individual high-quality JPGs (≈1340×2100, card aspect).
> There is also an `event/Backs/` folder (`Events back 1/2/3.jpg`) for per-phase card backs. **Use
> these.** Counts on disk: phase 1 = 16 files, phase 2 = 18, phase 3 = 11. Filenames have spaces and
> `x2` suffixes (`Aggressive Strategy x2.jpg`) — rename to clean public names on copy.

- Pick 2–3 example cards for the prototype's `eventCardsInPlay` (any phase is fine — these are just
  sample art). Copy them via `prep-assets.mjs` to `cards/event/<id>.jpg` and point the catalog's event
  `CardDef.art` at the full files (see `03` §2). Example:

  ```
  main/shared/cards/event/1/Aggressive Strategy x2.jpg      -> cards/event/101.jpg
  main/shared/cards/event/1/Advanced Reconnaissance x2.jpg  -> cards/event/102.jpg
  main/shared/cards/event/2/Air Support x2.jpg              -> cards/event/103.jpg
  ```

- These are full independent files (like combat cards) — they no longer need `eventCardGrid.ts`
  slicing. Leave that module + test intact (harmless), but the new event `CardDef`s reference the
  copied JPGs directly. If you also want a per-phase back, copy one from `event/Backs/`.
- Keep the combat-card `CARD_ASPECT` (`cardGeometry.ts`) — the event JPGs share it closely (≈1340×2100
  → 1.566 vs. the combat 1354×2089 → 1.543); no per-type aspect needed.

### 4.6 Asset dimensions — record & test (do not assume)

New assets vary enormously in size, format, and aspect. Guessing leads to stretched logos, wrong strip
overlaps, and mis-keyed markers. So:

1. **Record** the measured dimensions of every newly-copied asset (the table below is the 2026-07-18
   baseline — re-measure if you re-export).

   | Asset | Dimensions | Format | Notes |
   |---|---|---|---|
   | Event card (phase 1/2/3) | ≈1341×2098 | RGB | card aspect ≈1.566 |
   | Resource full card | ≈1349×2113 | RGB | card aspect ≈1.566 |
   | Resource header — crystal | 592×208 | RGBA | strip; aspect 2.846 |
   | Resource header — gas | 592×223 | RGBA | strip; aspect 2.655 (≠ crystal) |
   | Z-axis marker | 1024×1024 | **RGB (no alpha)** | half-circle on a background → needs keying/crop |
   | Hero — Arcturus | 1126×1120 | RGBA | square-ish |
   | Hero — Aldaris | 808×799 | RGBA | square-ish |
   | Hero — Queen of Blades | 390×394 | RGBA | square-ish, low-res |
   | Hero — Jim Raynor | 382×383 | RGBA | square-ish, low-res |

2. **Derive layout from measured values**, not literals: card aspect from the real px; the
   resource-field strip height from the header aspect (§4.3); hero badges via `object-fit: contain` in
   a fixed square (§4.4).
3. **Test it.** Add `scripts/assetDimensions.test.ts` (or a Node/vitest check) that reads the copied
   `public/assets/*` files and asserts each matches its expected dimensions/aspect within a tolerance
   (e.g. heroes near-square `|w/h − 1| < 0.05`; cards aspect ≈1.55 ± 0.05; z-axis exactly 1024²). Use
   `sharp` (already a dev dep, used by `prep-assets.mjs`) to read metadata. This catches a bad
   re-export before it ships as a stretched image.

---

## 5. Fixture reconciliation (`playerView.ts`)

The current fixture's `directions` for several planets **conflict** with the new
filename-encoded directions (e.g. current `bhekarro: ['U','R']` vs. new `U D`;
`tarsonis: ['L','R','D']` vs. new `U L D`). The filename data is now authoritative. **Rebuild the
prototype planet cluster** so `directions` match the manifest AND stay consistent with `connections`
(the `fixtures.test.ts` invariant must still hold).

### 5.1 Recommended cluster (matches the mockup)

A coherent 4-planet cluster that satisfies both the manifest directions and the mockup layout:

| Planet | `pos` (col,row) | `directions` (manifest) | Route usage | Dangling (`zAxisStubs`) |
|---|---|---|---|---|
| `erebusstation` | (0, 0) | `L R` | R → vyctorv | L (off-map / z-axis, optional) |
| `vyctorv` | (1, 0) | `L R D` | L → erebus, R → tarsonis | **D → z-axis marker** (yellow half-circle below it in the mockup) |
| `tarsonis` | (2, 0) | `U L D` | L → vyctorv, D → bhekarro | **U → z-axis marker** (yellow half-circle above it in the mockup) |
| `bhekarro` | (2, 1) | `U D` | U → tarsonis | D (off-map, optional z-axis) |

`connections` (undirected): `erebus↔vyctorv`, `vyctorv↔tarsonis`, `tarsonis↔bhekarro`. Each real
connection uses opposite directions on the two planets (R↔L horizontally, D↔U vertically) — assert
this in the fixtures test as it does today.

`zAxisStubs`: at minimum `vyctorv: ['D']` and `tarsonis: ['U']` (the two yellow half-circles visible
in the mockup). Optionally add `erebusstation: ['L']` / `bhekarro: ['D']` if you want more on-screen.

Populate each planet's `areas` from `areaCount` (see `02` §2 for the layout/index convention). Give
areas placeholder `capacity`/`unitCategory` (e.g. `capacity: 2, unitCategory: 'all'`) — real values
come from the rules engine.

> You may keep 1–2 extra off-screen planets (as today) to prove panning, but every planet you include
> must have `directions` from the manifest and a real OBJ (§3).

### 5.2 Resource fixture data

`localPlayer.resourceCards` for bhekarro, vyctorv, tarsonis. **Type (crystal/gas) is NOT in the
resource filename** — it is shown by the colored strip at the top of each card (blue = crystal,
green/orange = gas). Determine each card's type + printed value by **opening the image** and reading
the strip, then hard-code it (the rules engine will supply this later). Reference (verify the rest
visually): `resources/bhekarro-1.jpg` → **crystal**, value `1` (blue strip, "I").

Recommended structure (confirm types/values against the actual images before finalizing):

```ts
resourceCards: [
  { id:'res-bhekarro-1', planetId:'bhekarro', areaIndex:0, type:'crystal', value: /*?*/, art:'/assets/resources/bhekarro-1.jpg' },
  { id:'res-bhekarro-2', planetId:'bhekarro', areaIndex:1, type:/*?*/,     value: /*?*/, art:'/assets/resources/bhekarro-2.jpg' },
  { id:'res-bhekarro-3', planetId:'bhekarro', areaIndex:2, type:/*?*/,     value: /*?*/, art:'/assets/resources/bhekarro-3.jpg' },
  { id:'res-vyctorv-1',  planetId:'vyctorv',  areaIndex:0, type:/*?*/,     value: /*?*/, art:'/assets/resources/vyctorv-1.jpg' },
  { id:'res-tarsonis-1', planetId:'tarsonis', areaIndex:0, type:/*?*/,     value: /*?*/, art:'/assets/resources/tarsonis-1.jpg' },
  { id:'res-tarsonis-2', planetId:'tarsonis', areaIndex:1, type:/*?*/,     value: /*?*/, art:'/assets/resources/tarsonis-2.jpg' },
]
```

To exercise the same-planet-same-type overlap rule in `04` §2, ensure at least one planet has **two
cards of the same type** (e.g. if bhekarro has 2 crystal areas, they stack).

### 5.3 Player hero art

Add `heroArt` to each `PlayerSummary` in the fixture:
`arcturusmengsk → /assets/heroes/arcturusmengsk.png`, `aldaris → …/aldaris.png`,
`queenofblades → …/queenofblades.png`, `jimraynor → …/jimraynor.png`.

---

## 6. `gameStore` / seed

`gameStore.seed()` already spreads the whole `PlayerView` + `Catalog` — the new fields flow through
with no change. Update `emptyLocalPlayer.resourceCards` typing and `emptyCatalog.resourceHeaders`
defaults so the pre-seed state still type-checks. No new store actions are required for this iteration
(markers/areas/resources are read-only display).

---

## 7. Deliverables & tests for Stream A

- `src/engine/types.ts` — new types (§2), build green.
- `src/engine/fixtures/planetManifest.ts` + `planetManifest.test.ts` (parser + on-disk match).
- `src/engine/fixtures/playerView.ts`, `catalog.ts` — reconciled cluster, resources, hero art.
- `src/engine/fixtures/fixtures.test.ts` — extend the existing directions↔connections invariant to
  also assert `areas.length === areaCount` and that every `zAxisStubs` entry is a member of
  `directions`.
- `scripts/prep-assets.mjs` — new copy lists (§4); running `npm run prep-assets` populates
  `public/assets/{planets,z-axis,resources,heroes,cards/event}`.
- `scripts/assetDimensions.test.ts` — asserts copied assets match expected dimensions/aspect (§4.6).
- `docs/design/ui-design.md` — document the new data shapes (orchestrator).
