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

### 3.3 The 6 Brood War planets
`avernus_station`, `erebus_station`, `gehenna_station`, `hydrax`, `moria`, `paladino_belt`.

Art exists at `assets/!New/Planets/BW/` (all six), and `erebusstation.jpg` is already in
`public/assets/planets/`. **This is the one item on the list that is not only art.** Each planet also
needs:
- a `PLANET_MANIFEST` entry — area count, connector directions, area polygons. That is hand-authored
  map geometry, and `planetIdMap.test.ts` cross-checks every entry against the manifest;
- a `planetIdMap.ts` entry mapping the engine's snake_case id to the squashed manifest id
  (`avernus_station` → `avernusstation`, and so on — all six are multi-word or need squashing);
- the `IDENTITY_ENGINE_IDS` / overrides split in that file currently documents "the 12 engine
  planets"; that sentence becomes wrong the moment an 18th exists.

Two of the six are "station" tiles, which may not have the same area topology as a planet. Check the
scans before assuming they do.

### 3.4 The 8 Brood War buildings and 9 module variants
Buildings: `protoss_gateway_2_bw`, `protoss_gateway_3_bw`, `protoss_robotics_bay_1`,
`protoss_robotics_bay_2`, `terran_barracks_2_bw`, `terran_barracks_3_bw`, `terran_starport_2_bw`,
`terran_starport_3_bw`. Note the `_bw` suffix pattern: these *replace* base-game levels rather than
extending the track, so the building-track projection must pick per ruleset, not concatenate.

Modules: the three new types (`DEFENSIVE`, `ASSIST`, `OFFENSIVE`) × three races. `MODULE_TYPES` in
`projectView.ts` is a fixed list of the base game's three and needs to become ruleset-aware.

### 3.5 The 42 Leadership cards
18 Stage I, 12 Stage II, 12 Stage III — exactly 3/2/2 per faction. These have no renderer at all
yet, so the art is only useful once [`03`](./03-new-surfaces.md) §1's picker exists. Sequence the art
with that milestone rather than ahead of it.

Source: `assets/!New/Cards processed/<Leader Colour>/Leadership/`.
