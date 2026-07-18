# 05 — Milestones, Testing & Acceptance

Phasing, dependency ordering, and the acceptance bar for Iteration 2. Owners follow the sizing table
in the [README](./README.md).

---

## 1. Phasing & dependency order

```
Phase 0 — Stream A (01: data model & assets)   ← BLOCKS everything
            │
     ┌──────┼───────────────┐
     ▼      ▼               ▼
Phase 1   Phase 1        Phase 1        (run in parallel once A is merged)
Stream B  Stream C       Stream D
(02)      (03)           (04)
     └──────┴───────┬───────┘
                    ▼
Phase 2 — Integration pass + docs sync (orchestrator)
```

- **Phase 0 (Stream A):** must land and be green before B/C/D start — they import its types, fixtures,
  and assets. Run `npm run prep-assets` at the end of Phase 0 so the new `public/assets/*` exist for
  everyone.
- **Phase 1 (B, C, D):** independent; parallelize across agents. Minimal shared-file contention —
  the main overlaps are `catalog.ts`/`playerView.ts` (owned by A, read by all) and `sceneConstants.ts`
  / `index.css` (additive). Coordinate additive edits; avoid reformatting shared files.
- **Phase 2 (orchestrator):** run the full app, verify against the mockup end-to-end, reconcile any
  cross-stream layout collisions (e.g. resource panel vs. left rail vs. hand overlay), and update
  `docs/design/ui-design.md` + `docs/design/summarization.md` to match what shipped.

## 2. Definition of "green" (every stream, every commit)

```bash
npm run build   # tsc -b && vite build — exits 0, no type errors
npm run lint    # oxlint — prints nothing
npm test        # vitest run — ALL pass (existing 97 + new)
npm run prep-assets   # idempotent; repopulates public/assets from the new source lists
```

Then a **manual verification pass** with `npm run dev` against
[`../../../design/main-screen-figma.png`](../../../design/main-screen-figma.png), captured as
screenshots into [`../../verification/`](../../verification/) (follow the existing convention there).

## 3. Mandatory unit tests (per `mainprompt.md`)

Logic must be pure + tested. New test files expected:

| Stream | Test file | Covers |
|---|---|---|
| A | `engine/fixtures/planetManifest.test.ts` | filename parser (dashed, dash-omitted, special, .png) + manifest matches on-disk names |
| A | `engine/fixtures/fixtures.test.ts` (extend) | directions↔connections invariant **+** `areas.length===areaCount` **+** `zAxisStubs ⊆ directions` |
| B | `scene/map/areas.test.ts` | area centroid layout for 2/3/4 (symmetry, counts, signs) |
| B | `scene/map/routes.test.ts` | one snap per real connection; midpoint + axis correctness |
| B | `scene/map/z-axis.test.ts` | per-direction z-axis transform: arc faces away from planet |
| B | (order stack) | exact-point + `i·stackDy` stacking (fold into a small test) |
| C | `hud/common/handLayout.test.ts` | count-driven spacing bounds, fan-width cap, symmetry, **reachability invariant**, z-order |
| D | `hud/bottom/resourceLayout.test.ts` | grouping by planet/type, ordering determinism, `stackOffset` monotonicity |
| A | `scripts/assetDimensions.test.ts` | copied assets match expected px dimensions/aspect (heroes near-square, cards ≈1.55, z-axis 1024², header heights differ) |

Prefer pure-module tests over DOM/component tests (matches the repo's existing style).

## 4. Per-stream acceptance criteria

### Stream A — Data model & assets
- [ ] `types.ts` compiles with `PlanetArea`, `PlanetState.areas/areaCount/zAxisStubs`,
      `ResourceCardState`, `PlayerSummary.heroArt`, `Catalog.resourceHeaders`.
- [ ] `planetManifest.ts` holds a verified entry per used planet; parser + match test pass.
- [ ] Fixtures rebuilt: cluster directions match the manifest and are consistent with `connections`;
      resources for bhekarro/vyctorv/tarsonis with real type/value; hero art on all players.
- [ ] `prep-assets.mjs` copies planets (new names → stable ids), z-axis, resources, heroes, and
      example event cards from `event/{1,2,3}/`; `npm run prep-assets` populates `public/assets/*`.

### Stream B — Planets, areas & snappoints
- [ ] No client-drawn planet name label (names come from the JPG art).
- [ ] Each planet is divided into its correct 2/3/4 areas with a marker snappoint in each; markers/
      units live in exactly one area (no general on-planet anchor); per-area drop targets work.
- [ ] A marker snappoint sits at the midpoint of every real route (erebus↔vyctorv, vyctorv↔tarsonis,
      tarsonis↔bhekarro).
- [ ] An **exact** order-marker snappoint on each planet's lower-left painted hexagon; multiple order
      markers **pile up** (stacked in Y), not spread.
- [ ] Textured z-axis half-circle markers on the flagged (`zAxisStubs`) dangling stubs only — yellow
      below Vyctor V and above Tarsonis — each rotated so the **round side faces away** from the planet,
      and **each with its own marker snappoint**. Bare dangling stubs get neither. Background keyed/
      cropped so the marker isn't a square tile. The old `ConquestChip` is gone/repurposed.
- [ ] All new pure helpers unit-tested; snappoint positions visually land on the painted art
      (calibrated).

### Stream C — Cards & hand
- [ ] All playfield cards visibly a little larger (event-in-play, draw/discard).
- [ ] Event cards use the new high-quality phase-sorted files (`cards/event/{1,2,3}/`).
- [ ] Hand: centered, revealed face-up, protruding past the bottom edge at rest; overlap/spacing
      changes with card count; hovering the hand lifts all cards fully on-screen; hovering one card
      lifts+enlarges it to full readability while neighbors stay reachable (can slide to switch).
- [ ] Hand layout math + interaction lifts unit-tested, including the reachability invariant.

### Stream D — Resources & faction UI
- [ ] Crystal + gas default headers side by side at the top of the play area (where the placeholder
      was); resource cards relatively small.
- [ ] Per planet: crystal/gas columns side by side; same-planet same-type multiples overlap to show
      only the resource-field strip of covered cards; different planets don't overlap.
- [ ] Resources shown for bhekarro, vyctorv, tarsonis.
- [ ] Real hero logos replace the placeholder badges in the bottom faction panel and left opponent
      cards, for all four players.
- [ ] Grouping/stacking helper unit-tested.

## 5. Risks & watch-items

- **Texture orientation (B):** the single riskiest item — area/order/z-axis positions are meaningless
  until the art→local transform is calibrated. Do §1.1 of `02` first and record the result.
- **Event cards moved (A/C):** `event/new/` was removed; cards are now phase-sorted under
  `event/{1,2,3}/` (+ `event/Backs/`). Pick example cards from there.
- **Resource type not in filenames (A/D):** must be read from each card's colored strip and hard-coded;
  double-check crystal vs gas per card by opening the images.
- **Asset dimensions (all streams):** never assume — hero logos span 382²→1126² and the two resource
  headers differ in height (208 vs 223); z-axis markers are 1024² RGB with no alpha. Derive layout from
  measured values and assert dimensions in a test (`01` §4.6).
- **Special planets:** `moria` **and** `typhon` are both excluded this iteration — keep them out of the
  manifest, fixtures, and route/area math.
- **Per-area drop targets (B):** denser anchors change drag-snap feel — re-tune `DROP_SNAP_RADIUS` /
  per-area radius and verify dragging a unit into a specific area works.
- **Layout collisions (Phase 2):** the relocated resource panel, the left rail, and the centered
  protruding hand all overlay the top/bottom of the play area — check they don't overlap badly at
  common viewport sizes (≥1280 wide, per the mockup framing).
- **Removed fields (B):** dropping the name label + `ConquestChip` + `conquestMarker` population; grep
  for dead imports/consumers (`LABEL_*`, `ORDER_ROW_Z`, `CONQUEST_*`, `handOpen` if retired) and keep
  the build clean (`noUnusedLocals`).

## 6. Docs to update on completion (orchestrator)

- `docs/design/ui-design.md` — new data shapes; planet area/snappoint/route/z-axis rendering; the
  reworked hand; resource panel; hero logos; remove the resolved name-label polish note (§10).
- `docs/design/summarization.md` — refresh the folder map + "current state" for the new modules
  (`areas.ts`, `routes.ts`, `RouteMarkers.tsx`, `ZAxisMarker.tsx`, `resourceLayout.ts`,
  `planetManifest.ts`) and the changed contracts (`PlanetState`, `LocalPlayerState`, `Catalog`,
  `PlayerSummary`).
