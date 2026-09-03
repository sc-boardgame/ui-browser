# 04 — Milestones

## 1. Shape

Eleven milestones. **M1 runs alone** — it adds the ruleset flag every other milestone reads, and
this repo's history (iteration 11's M3×M7, iteration 12's M2×M4) is what that rule is made of.
After M1, §4's collision map governs.

Sequencing principle: the two milestones that unblock the most are M1 (ruleset awareness) and M2
(the Leadership card row), because §3's card-held units, §2's heroes and §1's play-area effects all
need somewhere to live. Do not start M6 (heroes) before M2 lands.

## 2. The milestones

### M1 — Ruleset awareness *(runs alone)*
The catalog is now two catalogs. `CatalogIndex` takes `{ broodWar }` and applies
`broodWarUnitOverlays` and the right Faction Sheet; nothing in this repo passes it yet.

- **Owns:** `src/live/projection/projectCatalog.ts`, `src/live/liveWiring.ts` (wherever the index is
  constructed), `src/live/projection/projectView.ts` (`MODULE_TYPES`).
- **Do:** thread `view.state.ruleset.broodWar` into the `CatalogIndex` constructor; make
  `MODULE_TYPES` ruleset-dependent; filter anything the UI offers **from the catalog** (rather than
  from `legal`) through `CatalogIndex.isAvailable`.
- **Done when:** a Brood War view renders the Archon's Brood War stats and the base view renders the
  base ones, proven by one test per ruleset off the same raw catalog; and no base-ruleset surface
  offers a `BROOD_WAR_ONLY` component.
- **Watch:** `isAvailable(undefined)` answers `true` on purpose — an older server that omits the
  field is not a reason to hide a component.

### M2 — The Leadership card row and picker
[`03`](./03-new-surfaces.md) §1. The biggest single piece, and the one most others need.

**Status: the Setup half exists.** The Stage I picker is part of the Setup faction picker
(`src/hud/setup/**` — `LeadershipSelect.tsx`, `leadershipChoiceModel.ts`; wire reader
`src/live/setupLeadership.ts`; doc 14 §14.2): it previews any faction's Stage I deck before the
faction is chosen, renders the real scans, commits a bare `ChooseLeadershipCard`, and derives the
"waiting on" roster from `awaiting`/`deferred`. Still open here: the play-area row, the Regrouping
(Stage II/III) wiring, and the resolution-carrying commits (Emperor Arcturus I's planets/first-player
choice, Storage Facilities' mandatory tokens) — doc 10 lists those three seams.

- **Owns:** a new `src/hud/leadership/**` for the row, plus `projectView.ts`'s player projection.
- **Do:** project `chosenLeadershipCards` / `leadershipCardsInPlayArea`; render a play-area row; build
  the picker for `ChooseLeadershipCard` with printed card text; wire the Setup and Regrouping steps.
- **Done when:** a two-seat Brood War game can get through both Leadership steps on the map alone.
- **Watch:** `PendingLeadershipChoice.committed` is redacted — a test must prove the "waiting on N"
  copy is driven by `awaiting`, not by `committed.length`.

### M3 — Leadership card art
[`02`](./02-assets-and-manifests.md) §3.5. **Done** — `src/live/projection/leadershipCardArtManifest.ts`
maps all 42 faces plus the 18 stage backs to individual scans under `assets/main/`, `prep-assets.mjs`
copies them, `projectCatalog` registers each as a `Catalog.cards` entry, and the manifest's test
fails on a missing public file.

- **Owns:** `scripts/prep-assets.mjs`, the leadership-art manifest + its on-disk cross-check test.
- **Done when:** all 42 cards render real art, and the cross-check test fails if a file is missing.

### M4 — Board installations
[`03`](./03-new-surfaces.md) §3.

- **Owns:** `src/scene/map/` installation markers, `public/assets/markers/installations/`,
  `src/live/commandBridge.ts` (`matchPlaceInstallation`), `src/live/liveGestures.ts`.
- **Done when:** `PlaceInstallation` is an area click; installations render; the Warp Gate relocation
  prompt drains its roster.

### M5 — Guard tokens and the Defend order
[`03`](./03-new-surfaces.md) §4.

- **Owns:** `src/live/setupFrameFlow.ts`'s Planning sibling, guard-token markers,
  `src/hud/combat/` for `UseGuardToken`.
- **Done when:** a player can use their one Defend order per Planning phase entirely on the map, and
  spend the resulting token in a battle in that area.
- **Watch:** `DefendFrame` opens during PLANNING. Anything keying "sub-frame ⇒ Execution" breaks.

### M6 — Heroes
[`03`](./03-new-surfaces.md) §2. **Needs M2.**

- **Owns:** a hero badge in `src/scene/map/tokens/`, hero prompts in `src/live/hud/`.
- **Done when:** all seven hero cards can place, and each card's own extra (respawn, retaliation,
  free research, deck search) has a prompt. Include the `HERO-BW-050` destroy-to-free-a-figure path —
  it is a second choice inside the placement gesture, not a separate command.
- **Watch:** no new models needed; the badge is the new art.

### M7 — Off-board unit holding areas
[`03`](./03-new-surfaces.md) §6. **Needs M2** (the card row is where they live).

- **Owns:** the holding-area slot in `src/hud/leadership/**`, `projectView.ts`'s unit-group loop,
  `src/live/buildDrop.ts` / `placementDrag.ts` for the build destination.
- **Done when:** a unit built onto a card is visible, and can be moved onto the board by both routes.

### M8 — Resource tokens in the build overlay
[`03`](./03-new-surfaces.md) §5. Small and self-contained.

- **Owns:** `src/hud/build/` staging, `src/live/buildPayment.ts`.
- **Done when:** a player holding tokens can spend them on a build, and `stagedToPaymentWire` still
  never spends one on its own.

### M9 — The Star order
[`03`](./03-new-surfaces.md) §7. Small; touches order-slot art and one prompt.

- **Owns:** `public/assets/markers/orders/`, `projectView.ts`'s `ORDER_TYPE_TO_KIND`,
  `src/live/liveGestures.ts` (`ExecuteOrder`).
- **Done when:** a Star order renders as itself and both its execution-time choices are on the map.

### M10 — Area restrictions and strategic areas
[`03`](./03-new-surfaces.md) §8. Small; presentational.

- **Owns:** `projectView.ts`'s area map, `src/scene/map/AreaMarkers.tsx`.
- **Done when:** a ground-only area refuses a flying unit's drop *visually* before the server does,
  and a strategic area is marked.

### M11 — The Brood War combat pauses
[`03`](./03-new-surfaces.md) §9. The largest after M2, and the only one that can be taken
independently of everything else.

- **Owns:** `src/hud/combat/**`, `src/live/projection/projectBattle.ts`.
- **Done when:** each of the four `AbilityPause.Kind`s, Recharge, the Defensive-module swap, Infest
  Command Center and a hero's start-of-battle ability has a prompt, and a Brood War battle never
  stops without an explanation.
- **Watch:** the ability-owner-is-not-the-actor trap. Derive the actor from `legal`, never from
  `AbilityPause.side`.

## 3. Deliberately out of scope

- Brood War **combat and technology card art** ([`02`](./02-assets-and-manifests.md) §3.1/§3.2). It
  needs image-by-image hand verification and belongs in its own pass, on its own commit, with the
  manifest header rewritten — not bolted onto a feature milestone.
- **Moria** ([`02`](./02-assets-and-manifests.md) §3.3). The other five Brood War planets are done;
  Moria needs a model-selection seam, an `areaCount` of 5 and an absolute 5th snappoint. Every
  measurement it needs is recorded there, so it is a short, well-specified job — but it touches
  `engine/types.ts` and `scene/map/areas.ts`, so it collides with M10 and belongs in its own pass.
- The **8 Brood War buildings / 9 module variants** ([`02`](./02-assets-and-manifests.md) §3.4).
  The `_bw` suffix means they *replace* base levels, so the building-track projection has to choose
  per ruleset — a design decision, not an art drop.

Each of those three is a real deliverable; they are excluded from the milestone list because they
are art-pipeline passes with their own verification discipline, not UI features.

## 4. Collision map

| | M1 | M2 | M3 | M4 | M5 | M6 | M7 | M8 | M9 | M10 | M11 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **M1** | — | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| **M2** | ✗ | — | seq | ok | ok | seq | seq | ok | ok | ok | ok |
| **M4** | ✗ | ok | ok | — | ok | ok | ok | ok | ok | ✗ | ok |
| **M5** | ✗ | ok | ok | ok | — | ok | ok | ok | ok | ✗ | ✗ |
| **M8** | ✗ | ok | ok | ok | ok | ok | ✗ | — | ok | ok | ok |
| **M9** | ✗ | ok | ok | ok | ok | ok | ok | ok | — | ✗ | ok |
| **M11** | ✗ | ok | ok | ok | ✗ | ok | ok | ok | ok | ok | — |

`seq` = must follow, not merely avoid. The `✗` pairs share a file: M1 with everything (it changes
the catalog index every projection reads); M4/M5/M9 with M10 (all four touch `projectView.ts`'s area
and order projection); M5 with M11 (guard-token spending is a combat prompt); M7 with M8 (both touch
the build/placement drag).
