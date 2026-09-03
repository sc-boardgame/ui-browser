# 02 — Assets and manifests

The "just add another one of a thing that already exists" half of the ask. Two items in it turned
out to be genuinely free and are already done; the rest are not free, and this file says exactly why.

## 1. Already done — nothing to do

| Thing | Why it was free |
|---|---|
| **The 8 Brood War units** — Corsair, Dark Archon, Dark Templar, Medic, Valkyrie, Devourer, Infested Terran, Lurker | `.obj` models were already in `public/assets/models/units/`, and all eight were already in `unitModels.ts`'s race map **and** its height map. They render exactly like base-game units. |
| **The 2 unit overlays** — Archon and Scourge, whose stats Brood War reprints | `CatalogIndex`, constructed with `{ broodWar: true }`, applies `broodWarUnitOverlays` over the base entries by id. Needs the ruleset flag threaded (M1) and nothing else. |
| **Event cards** | `eventCardArtManifest.ts` already covers all 70 in the catalog — verified by its own on-disk cross-check test. |

## 2. Why the rest is not scriptable

The existing manifests are hand-authored **on purpose**, and their headers say so at length.
`cardArtManifest.ts` records that files 1–18 were verified by *opening the images* and matching two
independent signals per spot-check: the card's printed footer ordinal, and its four corner pips read
as `[majorAttack, minorAttack, minorHealth, majorHealth]` against the catalog's own values list.

That discipline exists because the failure mode is silent: a card that shows the wrong art is not a
crash, it is a lie the player acts on. **Do not infer a mapping from filenames.** The same file also
records that each leader's folder contains files 19–20 depicting content absent from the base-game
catalog — which is precisely the Brood War content this milestone is trying to map, so the "out of
scope" note in that header needs rewriting, not just extending.

## 3. The work

Source scans live in `assets/!New/` (a sibling of this repo, not inside it).

### 3.1 Brood War combat cards
Per-faction counts, read from the exported catalog (`Standard` + `Reinforcement`, availability
`BROOD_WAR_ONLY`):

| Faction | Standard | Reinforcement |
|---|---|---|
| RAYNOR | 5 | 2 |
| MENGSK | 5 | 2 |
| KERRIGAN | 7 | 0 |
| OVERMIND | 7 | 0 |
| TASSADAR | 4 | 1 |
| ALDARIS | 4 | 1 |

Note the shape change this forces on the manifest: `cardArtManifest.ts` maps art by **ordinal within
a leader's folder**, and the two factions of a race currently share one ordinal↔identity table
because they print the same 18 designs in different border colours. Verify that still holds for the
Brood War designs before reusing the table — Kerrigan/Overmind and Raynor/Mengsk have *different*
Standard counts from Tassadar/Aldaris, which is the first hint that the shared-table assumption
needs re-checking rather than re-applying.

Source: `assets/!New/Cards processed/<Leader Colour>/Combat/`.

### 3.2 Brood War technology cards
10–12 new designs per faction (RAYNOR 10, MENGSK 10, OVERMIND 10, KERRIGAN 12, TASSADAR 12,
ALDARIS 12). `projectCatalog` resolves technology art **per printed COPY, not per design name** —
a design with two copies carrying different values gets two entries — so each new copy needs its
own. That property is load-bearing and has its own guard test; do not collapse it.

Source: `assets/!New/Cards processed/<Leader Colour>/Tech/`.

### 3.3 The Brood War planets — **ALL 6 DONE**

**This section was wrong when first written** and is corrected here. It claimed the manifest was
hand-authored map geometry that had to be created. It did not: the marker filenames under
`assets/main/shared/marker/planetary/planets/` already encode both attributes as
`<planetname><DIRS>-<AREACOUNT>.<ext>`, and `PLANET_MANIFEST` already carried five of the six from
iteration 2.

Cross-checked against a schema-65 catalog export — every filename agrees with the engine exactly:

| engine id | ui id | engine areas / sides | marker file |
|---|---|---|---|
| `avernus_station` | `avernusstation` | 3, ULR | `avernusstation-ULR-3.jpg` |
| `erebus_station` | `erebusstation` | 2, LR | `erebusstation-LR-2.jpg` |
| `gehenna_station` | `gehennastation` | 3, UD | `gehennastation-UD-3.jpg` |
| `hydrax` | `hydrax` | 4, ULRD | `hydrax-ULRD-4.jpg` |
| `paladino_belt` | `paladinobelt` | 4, ULRD | `paladinobelt-ULRD-4.jpg` |
| `moria` | — | **5**, ULRD | `moria-special-5.jpg` |

**Done:** those five are mapped in `planetIdMap.ts`, pinned in `planetIdMap.test.ts` against the
engine's own numbers, and added to `prep-assets.mjs`'s `LIVE_PLANET_IDS` so their art is copied.
`public/assets/planets/` now holds 17 tiles. No new geometry was authored — the `World*.obj`
variants they need (ULR, LR, UD, ULRD) were already in `MODEL_FILES`.

#### Moria — everything needed, measured

Moria is a **4-area disc plus a moon as area index 4**. Evidence, all independent and agreeing:

- the printed tile (`moria-special-5.jpg`) shows an ordinary 4-wedge disc with a separate small
  disc up and to the right, joined by a stalk;
- the engine gives it 5 areas, of which **only area 4** is `FLYING_ONLY`, carries the tile's 1
  conquest point, and has **no resource card** — the other four have GAS 1 / MINERAL 1 / GAS 2 /
  MINERAL 2, which match the tile's icons wedge-for-wedge under the clockwise `areaIndex`
  convention (0 = top-left, 1 = top-right, 2 = bottom-right, 3 = bottom-left);
- its model is `assets/main/shared/models/World with moon.obj`.

Measured from that OBJ: it extends `WorldULRD.obj`'s bounds from `x[-2.5, 2.5] z[-2.5, 2.5]` to
`x[-2.5, 3.5] z[-3.5, 2.5]`. The moon's own vertices span `x[1.5, 3.5] z[-3.5, -1.5]` — a disc of
radius 1 centred at **(2.5, −2.5)**, exactly `(+STUB_REACH, −STUB_REACH)`, the model's bounding-box
corner. Models drop in 1:1 (`scene/constants.ts`'s header), so **those are planet-local world
units directly**.

**All three landed — Moria now renders.** Reported as "Moria does not show up on the map or in
the staging area"; both symptoms had the same single cause, the missing `PLANET_MANIFEST` /
`planetIdMap` entry, since the map (`scene/map/Planet.tsx`) and the staging tray
(`hud/setup/SetupStaging.tsx`) both key off it. What was built, in the order listed below:

1. `PlanetManifestEntry.modelUrl` → `projectView` → `PlanetState.modelUrl`/`PlanetInHand.modelUrl`
   → `PlanetModel`'s optional `modelUrl` prop, which overrides `worldModelUrl(directions)`.
   `prep-assets.mjs` copies `World with moon.obj` to the space-free public name
   `WorldWithMoon.obj` (a URL with spaces has to be percent-encoded by every consumer or it 404s).
2. `AreaCount` in `engine/types.ts` — a single exported type replacing the `2 | 3 | 4` that was
   spelled out in six places, now admitting `5`.
3. `CENTROIDS[5]` in `scene/map/areas.ts`, whose fifth entry is an ABSOLUTE planet-local point
   (`{ local: { x: STUB_REACH, z: -STUB_REACH } }`) that bypasses `AREA_SNAP_RADIUS_FRAC`.

The old `moria is not mapped` pin in `planetIdMap.test.ts` is replaced by
`moria carries everything its fifth area needs`, which asserts the same three things positively —
including that the moon snappoint is identical at three different disc radii, the property that
would break first if someone folded it back into a scaled wedge centroid.

The OBJ measurements above were re-derived from the file before relying on them: the moon's
vertices span `x[1.50, 3.50] z[-3.50, -1.52]`, centre `(2.50, -2.51)`.

The original three-item list, kept for the record:

1. **A model-selection seam that is not `directions`.** `worldModelUrl(directions)` cannot pick the
   moon model: Moria is ULRD, like Torus, Helios, Hydrax and Paladino Belt. `PlanetModel` takes
   only `directions` + `faceArt`, so either the manifest gains a model override that is plumbed
   through `projectView` → `PlanetState`, or `PlanetModel` gains an optional `modelUrl`.
2. **`areaCount: 5`.** The type is `2 | 3 | 4` in six non-test places
   (`engine/types.ts` ×2, `planetManifest.ts`, `scene/map/areas.ts` ×2, `fixtures/playerView.ts`).
3. **A 5th area snappoint.** `CENTROIDS` holds art-space unit directions scaled by
   `AREA_SNAP_RADIUS_FRAC` (0.44) — a fraction whose whole purpose is keeping a marker *inside a
   wedge*. The moon is not a wedge of the disc, so it wants an **absolute** planet-local position
   `{ x: STUB_REACH, z: -STUB_REACH }`, bypassing that scale. Areas 0–3 reuse `CENTROIDS[4]`
   unchanged.

It was left out rather than half-done deliberately: mapping the id without all three would render
Moria as an ordinary 4-area ULRD planet and **silently lose its fifth area**. `planetIdMap.test.ts`
pinned the absence so that could not be "fixed" by adding the id alone.

#### Still open, and NOT part of this fix: Brood War resource-card art

`live/projection/resourceArtManifest.ts` records no entry for any of the six Brood War planets,
so `resourceCardArt` returns `undefined` and `projectView.ts` falls back to
`RESOURCE_BLANK_ART[type]` — a generic mineral/gas card rather than the printed one. It fails
safe and nothing renders broken, which is why it is not bundled in here. The art exists
(`assets/main/shared/cards/Resources/Moria 1..4.jpg`, `Avernus Station 1..2.jpg`, …, each with a
`_depleted` sibling). Closing it means reading each card image's own printed (type, capacity) and
matching it to the engine's resource cards for that planet — the file NUMBER is not a reliable
`areaIndex` (see that file's Chau Sara counterexample), so it must not be inferred by formula.

### 3.4 The 8 Brood War buildings and 9 module variants
Buildings: `protoss_gateway_2_bw`, `protoss_gateway_3_bw`, `protoss_robotics_bay_1`,
`protoss_robotics_bay_2`, `terran_barracks_2_bw`, `terran_barracks_3_bw`, `terran_starport_2_bw`,
`terran_starport_3_bw`. Note the `_bw` suffix pattern: these *replace* base-game levels rather than
extending the track, so the building-track projection must pick per ruleset, not concatenate.

Modules: the three new types (`DEFENSIVE`, `ASSIST`, `OFFENSIVE`) × three races. `MODULE_TYPES` in
`projectView.ts` is a fixed list of the base game's three and needs to become ruleset-aware.

### 3.5 The 42 Leadership cards
18 Stage I, 12 Stage II, 12 Stage III — exactly 3/2/2 per faction. **Done:** every face and each
faction's three stage backs are copied by `scripts/prep-assets.mjs` from the manifest
`src/live/projection/leadershipCardArtManifest.ts`, whose colocated test cross-checks the public
files and the source tree. The Setup picker (doc 14 §14.2) renders the Stage I faces; Stage II/III
faces are in place for the surfaces that do not exist yet.

Source: `assets/main/<race>/<leader>/cards/lead/lead<stage>-<n>.jpg` — individual one-card scans
only, never a cut from a `cardscombined.jpg` sheet. The four decks `main/` lacked were copied into it
from `assets/!New/Cards processed/<Leader Colour>/`, so `main/` is the single source.
