#!/usr/bin/env node
/**
 * prep-assets.mjs — copies the PERMITTED asset subset (see
 * docs/agents/tasks/implementation-init/06-assets-and-data.md §1, extended per
 * docs/agents/tasks/iteration2/01-data-model-and-assets.md §4) from the repo-root
 * `assets/` folder into `ui-browser/public/assets/`, so the app never points Vite at
 * `assets/` directly.
 *
 * Run with:
 *   cd ui-browser && npm run prep-assets
 * (equivalent to: node scripts/prep-assets.mjs)
 *
 * Idempotent / re-runnable: every step overwrites its destination deterministically;
 * safe to run repeatedly (e.g. after fixtures change which files are referenced).
 *
 * What gets copied (must stay in sync with src/engine/fixtures/*.ts — the lists below
 * are intentionally hand-maintained, not derived, so it's obvious what ships):
 *   - Cards A+B (combat cards actually referenced by the hand fixture + the card back):
 *     copied at FULL quality, untouched (no resize/re-encode).
 *   - Planets C (marker JPGs referenced by the planet fixtures): new source filenames
 *     encode directions+areaCount (see src/engine/fixtures/planetManifest.ts, the
 *     single source of truth for the mapping) but are copied to STABLE public names
 *     (<id>.jpg) so the rest of the app is unaffected by the rename. The 4 mock-fixture
 *     planets plus (live-testing bug fix) all 12 real live-mode galaxy tiles
 *     (src/live/projection/planetIdMap.ts) are copied — see PLANET_IDS below.
 *   - Models D (World*.obj variants the fixtures' `directions` actually resolve to):
 *     copied as-is.
 *   - Order markers (live-testing bug fix, RE-FIXED TWICE after two regressions): per-LEADER
 *     order-marker art (build/mobilize/research), one subfolder per leader — see
 *     ORDER_MARKER_LEADERS below; leaders of the same race do NOT share art (verified with
 *     `cmp`), so this is keyed by leader, not race. Face-down/'unknown' orders reuse that SAME
 *     leader's `build.jpg` (no separate copy: `hexagon.obj`'s other cap already packs a
 *     leader-colored generic back on it — `OrderSlots.tsx` renders it mesh-flipped) — see
 *     ORDER_MARKER_KINDS below for the full history.
 *   - Resources (iteration 2): the two default crystal/gas headers + the per-planet
 *     full resource cards referenced by localPlayer.resourceCards. Source names have
 *     spaces; renamed to clean public names on copy.
 *   - Heroes (iteration 2): the 4 hero/faction logos for the fixture's 4 players.
 *   - Event cards (iteration 2): 2-3 example high-quality phase-sorted files (the old
 *     sprite-sheet slicing via eventCardGrid.ts is retired — event/new/ was removed
 *     upstream; that module + its test are left intact but unused, see 01 §4.5).
 *   - Event cards, full base-game manifest (event-card-art-mapping task): all 38
 *     (printedName, stage) base-game Event-card designs (src/live/projection/
 *     eventCardArtManifest.ts, the single source of truth for the source file per printed
 *     name/stage — hand-verified against rulesEngine's CatalogFixtures.eventCards(), see that
 *     file's header for the full verification pass, incl. two spelling-mismatch corrections and
 *     Brood War exclusion). Copied under NEW stage-disambiguated slugs
 *     (`cards/event/<slug>.jpg`) that don't collide with the pre-existing mock-only
 *     EVENT_CARD_FILES ids (101-103) above.
 *   - Combat cards, per LEADER (live-testing bug fix, Bug B): the real 18-card combat deck for
 *     each of the six base-game leaders (src/live/projection/cardArtManifest.ts, the single
 *     source of truth for the source filename per leader/ordinal — hand-verified against the
 *     printed card values/footer, see that file's header for the full verification pass).
 *   - Leadership cards, per FACTION (Setup picker, Brood War `SET-BW-075`): the 42 real Brood War
 *     Leadership card faces (6 factions × 3 Stage I + 2 Stage II + 2 Stage III) plus each
 *     faction's three stage card backs (src/live/projection/leadershipCardArtManifest.ts, the single
 *     source of truth for the source file per (faction, stage, index) — hand-verified face by face,
 *     see that file's header — the file number is NOT the engine index). Source:
 *     `main/<race>/<leader>/cards/lead/lead<stage>-<n>.jpg` + `lead<stage>bg.jpg`;
 *     copied to `cards/leadership/<leader>/<stageDir>-<index>.jpg` and
 *     `cards/leadership/<leader>/back-<stageDir>.jpg`, full quality, untouched.
 *   - Resource cards, per (planet, area) (live-testing bug fix, Bug C): the 26 real per-planet
 *     resource cards + their `_depleted` variants (src/live/projection/resourceArtManifest.ts,
 *     the single source of truth — hand-verified type+capacity per file, see that file's header).
 *     Slugified on copy (source names have spaces) into a NEW namespace
 *     (`resources/cards/<slug>.jpg`) that doesn't collide with the pre-existing mock-only
 *     `resources/<slug>.jpg` flat files below (RESOURCE_FILES, untouched).
 *   - Card backs, per LEADER (draw-pile-uses-local-faction-back task): each of the six leaders'
 *     own `genericcardbg.<ext>` (src/state/cardBackArt.ts, the single source of truth for the
 *     per-leader source dir/extension — genuinely mixed jpg/png across leaders, not a typo).
 *     Copied to `cards/back/<leader>.<ext>`, extension preserved from the source file (see that
 *     manifest's header for why). The pre-existing shared `cards/back/genericcardbg.jpg` (Card B
 *     above) is untouched — it remains the `Catalog.cardBackArt` fallback for when a specific
 *     leader can't be resolved.
 *   - Transport coin model + per-LEADER art (real-transport-asset task): the shared
 *     `coin8.obj` model (one copy — no per-leader/per-race variant) plus each of the six
 *     leaders' own `marker/special/transport.jpg` (src/scene/map/tokens/transportArt.ts, the
 *     single source of truth for the per-leader source dir / public path), replacing the old
 *     neutral placeholder hex-prism `RouteMarkerToken` used to render.
 *     [invisible-transport-coin bug fix] `coin8.obj` is NOT byte-copied like the other models —
 *     it's copied via `copyObjStrippingLineElements`, which strips its stray OBJ `l` (line
 *     element) primitive before writing. See that function's own doc comment for why: as-is,
 *     three.js's `OBJLoader` parses the file as a `LineSegments`-only object with ZERO `Mesh`
 *     children (confirmed empirically), so the coin rendered with no geometry at all.
 *   - Base markers, per LEADER (building-modal task): each of the six leaders' own
 *     `marker/modules/base.jpg` (src/scene/map/tokens/baseMarkerAssets.ts, the single source of
 *     truth for the per-leader source dir / public path), copied to `markers/bases/<leader>.jpg`.
 *   - Installation tokens (Brood War, sc-boardgame/ui-browser#100): the Overmind, Warp Gate and
 *     Cerebrate tokens plus both Zerg leaders' Infested Command Center printings, from each
 *     printing leader's `marker/special/` (src/scene/map/tokens/installationMarkerAssets.ts, the
 *     single source of truth for source file / public path), copied untouched to
 *     `markers/installations/`. Same packed two-face layout as `base.jpg`, so no crop.
 *   - Brood War board tokens (the board-tokens follow-up to #100): the shared special
 *     conquest-point token (Tactical Mastery) and guard token (Defend order), plus Aldaris' and
 *     Tassadar's mind-control markers (src/scene/map/tokens/boardTokenAssets.ts, the single source
 *     of truth — its header says which scan is which and why the per-leader `conquest.jpg` track
 *     markers are not used), copied untouched to `markers/special/`.
 *   - Faction worker markers + building markers + the shared resource-cost marker
 *     (building-modal task, src/hud/build/buildAssets.ts — the single source of truth for all
 *     three): each leader's own `marker/special/worker.jpg` (a NEW `markers/workers/<leader>.jpg`
 *     namespace, distinct from the pre-existing shared `markers/special/worker.png` copied by
 *     WORKER_RESOURCE_FILES above, which is untouched); each leader's `marker/buildings/*.jpg`
 *     (identical filenames within a race, still copied per leader to
 *     `markers/buildings/<leader>/<file>.jpg`); and the one shared
 *     `main/shared/marker/planetary/resources/resourcemarkers.jpg` crystal/gas cost-icon strip,
 *     copied to `markers/planetary/resources/resourcemarkers.jpg`.
 *   - Module markers, per LEADER x per FILE (doc 09 §3.3/§3.4, build-overlay-step-flow task):
 *     each leader's race-appropriate `marker/modules/*.jpg` — every `ModuleType` (Brood War's too)
 *     (src/hud/build/moduleMarkerIcons.ts's `moduleMarkerFile`, resolved per leader by
 *     `buildAssets.ts`'s `moduleMarkerFilesForLeader`), skipping Zerg's absent Supply module
 *     (`MOD-BG-020`). Copied to `markers/modules/<leader>/<file>.jpg`. RAW copy — like the
 *     building markers, these are confirmed TWO-SIDED scans (measured, see
 *     `moduleMarkerIcons.ts`'s trailing doc comment); this family's seam is the leader's own
 *     colour-bar hue rather than the building markers' near-black gap, so the existing
 *     `buildArtCrop.mjs` detector doesn't fire on it. **Resolved, Iteration 5 follow-up**: see
 *     "Module/base front-face icons" below — a hand-verified crop table
 *     (`src/hud/build/moduleBaseFrontCrop.ts`) now produces a processed front-face icon for this
 *     family too, same shape as the building markers' `-front.png` siblings. This raw copy stays —
 *     the parking-canvas 3D model's `PackedMarker` still needs the untouched two-sided original
 *     (see `buildModels.tsx`), only the flat tile switched to the processed icon.
 *   - PROCESSED marker icons (iteration 4, Stream A — docs/agents/tasks/iteration4/
 *     02-marker-art-processing.md): the three raw scans just above are physical, TWO-SIDED
 *     cardboard-token photographs, not icons — rendered raw they show a doubled trapezoid
 *     (buildings) or a stray print-reference swatch (worker). This step turns each into a
 *     front-face-only, background-keyed PNG via `buildArtCrop.mjs` (the pure geometry: band
 *     detection, crop rects, thresholds) + sharp (the actual crop/trim/alpha-key/resize/write),
 *     writing NEW `-icon`/`-front` filenames BESIDE the untouched raw copies above (never
 *     replacing them — the map's textured-transport-coin path still needs the two-face
 *     original):
 *       - `markers/workers/<leader>-icon.png` (worker blob, swatch blanked, alpha-keyed, ≤256²)
 *       - `markers/special/transport/<leader>-icon.png` (the coin's LEFT face only, ≤256²)
 *       - `markers/buildings/<leader>/<file-stem>-front.png` (the upper/front trapezoid only,
 *         per `BUILDING_FRONT_BAND`, ≤512²)
 *     All three are deterministic (no randomness, no embedded timestamps) — re-running this
 *     script produces byte-identical output every time.
 *   - Technology cards, per FACTION and per printed COPY (Iteration 6, Stream H4, reworked
 *     post-iteration-6): every hand-verified base-game Technology-card scan in each of the six
 *     leaders' own `cards/technology/` directories — src/live/projection/technologyArtManifest.ts
 *     is the single source of truth for the source files per (leader, printedName), and its header
 *     carries the full verification pass, including why the art is faction-specific rather than
 *     race-level, why a design has several differently-valued printed copies, and the two
 *     combined-printing scans. Copied LEADER-keyed and copy-numbered to
 *     `cards/technology/<leader>/<slug>-<copy>.jpg` (path built by the manifest's own
 *     `technologyArtPath`), full quality, untouched.
 *   - Portraits, per LEADER (Iteration 7, Stream 0, doc 01 §4 Gap 4): each leader's own
 *     `main/<race>/<leader>/portrait.jpg` (verified present for all six factions), copied to
 *     `portraits/<leader>.jpg` for the Setup faction picker (doc 02). Reuses
 *     `cardBackArt.ts`'s `CARD_BACK_SOURCE_DIR` (the SAME `<race>/<leader>` layout `portrait.jpg`
 *     lives in) rather than a new per-leader directory table — see PORTRAIT_FILES below.
 *   - Combat backdrops, per (planet, area) via a SHARED file set (Iteration 8, real-backdrop-art
 *     task): the 15 distinct `main/shared/combatbg/*.png` establishing shots the maintainer
 *     supplied, copied ONCE each (not once per planet/area — several (planet, area) keys
 *     legitimately share one file, see `src/hud/combat/combatBackdropArt.ts`'s own header) to
 *     `combat/backdrops/<file>.png`, filenames preserved verbatim. `combatBackdropArt.ts`'s
 *     `COMBAT_BACKDROP_FILES` (derived from its own `COMBAT_BACKDROP_TABLE`, not a second
 *     hand-typed list) is the single source of truth for exactly which files that is; its own test
 *     cross-checks that list against the real on-disk directory.
 */
import { mkdir, copyFile, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, extname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import {
  BUILDING_ALPHA_THRESHOLD,
  BUILDING_ICON_MAX_SIZE,
  BUILDING_TRIM_THRESHOLD,
  TRANSPORT_ALPHA_THRESHOLD,
  TRANSPORT_ICON_MAX_SIZE,
  WORKER_ICON_MAX_SIZE,
  WORKER_PEEL_GREY_RIM,
  frontBandRect,
  keyLuminanceToAlpha,
  rowLuminanceMeans,
  transportLeftHalfRect,
  workerCutoutAlpha,
  dilateMask,
  largestComponent,
} from './buildArtCrop.mjs'
import { PLANET_MANIFEST_BY_ID } from '../src/engine/fixtures/planetManifest.ts'
import {
  COMBAT_CARD_LEADERS,
  COMBAT_CARDS_PER_RACE,
  COMBAT_BROOD_WAR_ONLY_ORDINALS,
  COMBAT_CARD_BASE_SOURCE_DIR,
  COMBAT_CARD_SOURCE_DIR,
  baseReplacedOrdinals,
  combatCardBaseSourceFile,
  combatCardSourceFile,
} from '../src/live/projection/cardArtManifest.ts'
import { RESOURCE_ART_ENTRIES, resourceArtSlug } from '../src/live/projection/resourceArtManifest.ts'
import {
  EVENT_CARD_ART_ENTRIES,
  EVENT_CARD_STAGE_DIR,
  eventCardArtSlug,
} from '../src/live/projection/eventCardArtManifest.ts'
import {
  LEADERSHIP_CARD_ART_ENTRIES,
  LEADERSHIP_STAGE_DIR,
  leadershipCardArtPath,
  leadershipCardArtSourcePath,
  leadershipCardBackPath,
  leadershipCardBackSourcePath,
} from '../src/live/projection/leadershipCardArtManifest.ts'
import {
  TECHNOLOGY_ART_ENTRIES,
  technologyArtPath,
  technologyBaseSourceDir,
  technologySourceDir,
} from '../src/live/projection/technologyArtManifest.ts'
import { CARD_BACK_SOURCE_DIR, CARD_BACK_SOURCE_EXT, LEADER_SLUGS } from '../src/state/cardBackArt.ts'
import { SLUG_BY_FACTION } from '../src/state/factions.ts'
import {
  COMBAT_BACKDROP_FILES,
  COMBAT_BACKDROP_SOURCE_DIR,
} from '../src/hud/combat/combatBackdropArt.ts'
import { transportArt, transportArtSourceFile } from '../src/scene/map/tokens/transportArt.ts'
import {
  baseMarkerArt,
  baseMarkerArtSourceFile,
  baseMarkerFrontArt,
} from '../src/scene/map/tokens/baseMarkerAssets.ts'
import { installationArtJobs } from '../src/scene/map/tokens/installationMarkerAssets.ts'
import { boardTokenArtJobs } from '../src/scene/map/tokens/boardTokenAssets.ts'
import {
  RESOURCE_COST_MARKERS_ART,
  RESOURCE_COST_MARKERS_SOURCE_FILE,
  buildingMarkerArt,
  buildingMarkerFilesForLeader,
  buildingMarkerFrontArt,
  buildingMarkerSourceFile,
  factionWorkerArt,
  factionWorkerArtSourceFile,
  factionWorkerIconArt,
  moduleMarkerArt,
  moduleMarkerFilesForLeader,
  moduleMarkerFrontArt,
  moduleMarkerSourceFile,
  transportIconArt,
} from '../src/hud/build/buildAssets.ts'
import {
  firstBuildingArtPath,
  firstBuildingCropRect,
  firstBuildingMaskArt,
  firstBuildingSourceFile,
} from '../src/hud/build/firstBuildingCrop.ts'
import { playerCardIconJobs } from '../src/hud/left/playerCardArt.ts'
import { moduleBaseFrontCropRect } from '../src/hud/build/moduleBaseFrontCrop.ts'

const __dirname = dirname(fileURLToPath(import.meta.url))
const __filename = fileURLToPath(import.meta.url)
const ASSETS_SRC = resolve(__dirname, '..', '..', 'assets')
const PUBLIC_ASSETS = resolve(__dirname, '..', 'public', 'assets')

// --- referenced-file lists (keep in sync with src/engine/fixtures/*.ts) ---
const COMBAT_CARD_IDS = [0, 1, 2, 3, 4, 5, 6] // fixtures/catalog.ts COMBAT_CARD_NAMES

// Planets C — the 4-planet mock prototype cluster (fixtures/playerView.ts) PLUS (live-testing
// bug fix) all 12 real base-game galaxy tiles the live projection can place
// (src/live/projection/planetIdMap.ts's PLANET_ID_MAPPING.uiIds — the engine's actual galaxy).
// Source filename comes from planetManifest.ts (the single place directions+areaCount are
// recorded). Before this fix, only the 4 mock-fixture ids were copied, so 9 of the 12 live
// planets rendered their OBJ untextured (projectCatalog.ts always emits a faceArt path for
// every catalog planet — the gap was purely a missing copy, not a projection bug).
const MOCK_PLANET_IDS = ['erebusstation', 'vyctorv', 'tarsonis', 'bhekarro']
const LIVE_PLANET_IDS = [
  'abaddon',
  'antigaprime',
  'bhekarro',
  'braken',
  'chausara',
  'dylariv',
  'halcyon',
  'helios',
  'pridewater',
  'tarsonis',
  'torus',
  'vyctorv',
  // [Iteration 17] The Brood War tiles (catalog schemaVersion 65). Without these copies they
  // render their OBJ untextured — `projectCatalog` emits a `faceArt` path for every catalog
  // planet, so a missing copy is a black disc, not a skipped planet. `erebusstation`, the sixth,
  // is already in MOCK_PLANET_IDS above and reaches PLANET_IDS through the union.
  // `moria` joined this list once its moon model, `AreaCount` of 5 and fifth snappoint landed —
  // its art is `moria-special-5.jpg` and its model is `WorldWithMoon.obj` (see MODEL_FILES).
  'avernusstation',
  'gehennastation',
  'hydrax',
  'moria',
  'paladinobelt',
]
const PLANET_IDS = [...new Set([...MOCK_PLANET_IDS, ...LIVE_PLANET_IDS])]

const MODEL_FILES = [
  'WorldLR.obj',
  'WorldLRD.obj',
  'WorldUD.obj',
  'WorldUL.obj',
  'WorldULD.obj',
  'WorldULR.obj',
  'WorldULRD.obj',
  'WorldUR.obj',
  // ^ every direction set in PLANET_MANIFEST (see planetManifest.ts for mapping
  //   abaddon/erebus->LR, bhekarro/halcyon/gehennastation->UD, antigaprime/pridewater/tarsonis->ULD,
  //   braken->UR, chausara->UL, avernusstation->ULR, dylariv/helios/hydrax/paladinobelt/torus->ULRD,
  //   vyctorv->LRD) — this list is derived from worldModelUrl(directions) in src/scene/constants.ts
  //
  // [Iteration 17] Moria's model is the one that is NOT derived from directions — it is ULRD like
  // four other tiles, so `planetManifest.ts` names it outright via `modelUrl`. Renamed on copy:
  // the authored file has spaces, and a public URL with spaces has to be percent-encoded by every
  // consumer or it 404s. `WorldWithMoon.obj` is the single public name — keep it in step with
  // `planetManifest.ts`'s `modelUrl`.
  { src: 'World with moon.obj', dest: 'WorldWithMoon.obj' },
  'hexagon.obj', // iteration 2 FIX 2: the real order-marker hexagon prism (authored UVs)
  'square.obj', // z-axis route marker task: the flat tile textured with the z-axis color art
  'Trapezoid.obj', // doc 09 §3.4: the building-marker model — not yet copied before this pass
  'DepletedToken.obj', // [Iteration 12, R-C] the depletion marker's two-face plus-shaped token
]

// Z-axis route marker color art (z-axis route marker task) — the six real color jpgs, copied
// to STABLE public color names. The source directory's `pueple.jpg` is a genuine typo ("purple"
// misspelled) — fixed on copy to the public `purple.jpg` name (src/scene/map/tokens/
// zAxisMarkerAssets.ts / src/live/projection/zAxisColors.ts are the single sources of truth for
// that public name).
const Z_AXIS_COLOR_FILES = [
  { src: 'blue.jpg', dest: 'blue.jpg' },
  { src: 'green.jpg', dest: 'green.jpg' },
  { src: 'orange.jpg', dest: 'orange.jpg' },
  { src: 'pueple.jpg', dest: 'purple.jpg' }, // SIC in the source — fixed here
  { src: 'white.jpg', dest: 'white.jpg' },
  { src: 'yellow.jpg', dest: 'yellow.jpg' },
]

// Order markers (FIX 2, re-keyed per-leader in a later live-testing bug fix, then REGRESSION-
// FIXED TWICE here) — the real double-faced order-marker art on hexagon.obj. Each JPG packs BOTH
// faces of the token in a SQUARE 2048x2048 canvas (two hexagon-shaped caps stacked vertically)
// and hexagon.obj's authored UVs map its top/bottom caps onto exactly that layout. We copy the
// 3 kinds every leader actually has — mobilize/build/research — as real per-leader variants;
// there's no separate copy for 'unknown' (face-down), see below.
//
// [Live-testing bug fix] Every leader's build/mobilize/research were verified per-file with
// `cmp` — leaders of the SAME race do NOT share identical art (e.g. Arcturus Mengsk's build.jpg
// and Jim Raynor's build.jpg differ — different faction colors/iconography), so these are keyed
// by LEADER (matching the `heroes/<leaderSlug>.png` naming HERO_FILES already uses below), not
// by race. Gold variants (buildgold/mobilizegold/researchgold) exist for every leader too — an
// upgraded-order state the ui `OrderSlot` type doesn't model yet; not copied this pass, noted
// here for a future iteration.
//
// [REGRESSION FIX #1] The live-testing pass above ALSO started copying each leader's `defend.jpg`
// for face-down/'unknown', reasoning it was "the one generic file every leader has". That broke
// every order marker's rendering (user report: "textures are mapped wrong"): actually viewing the
// files shows `defend.jpg` is 672x280 — two ROUND faces side by side, the SAME layout as the
// unrelated `marker/special/{conquest,hero,transport}.jpg` set, not a hexagon double-cap texture
// at all — painting it onto hexagon.obj's hex-cap UVs slices it into nonsense.
//
// [REGRESSION FIX #2] The first fix for that fell back to copying ONLY arcturusmengsk's
// `specialorder.jpg` and using it, shared, for every leader's face-down orders. That un-broke the
// texture slicing but broke ownership again (user report: "now ALL marker assets are
// arcturusmengsk"): since every order is face-down in live mode, every marker on the map rendered
// Mengsk's red art. Root cause of the actual fix: viewing every leader's `build.jpg` shows it
// ALREADY packs a SECOND icon on hexagon.obj's other cap — a generic, leader-colored emblem,
// pixel-identical (verified with `magick compare`, RMSE ~0-400/65535 = JPEG noise) across that
// leader's build/mobilize/research/(mengsk's specialorder too), but visually distinct in color +
// art ACROSS leaders. So no extra file is copied for 'unknown' at all — `orderMarkerAssets.ts`'s
// `orderMarkerArt(leader, 'unknown')` just returns that SAME leader's `build.jpg` path, and
// `OrderSlots.tsx` rotates the marker's mesh 180° so that other cap faces the camera instead of
// the type-icon cap. `defend.jpg` and the old shared `specialorder.jpg` copy are both gone from THIS
// list; `defend.jpg` is copied again by `boardTokenArtJobs()` below, as the round Defend-order coin
// it really is (drawn by `CoinMarker`, never on hexagon.obj).
const ORDER_MARKER_KINDS = ['build', 'mobilize', 'research']
const ORDER_MARKER_LEADERS = [
  'arcturusmengsk', // terran
  'jimraynor', // terran
  'aldaris', // protoss
  'tassadar', // protoss
  'queenofblades', // zerg
  'theovermind', // zerg
]
const ORDER_MARKER_LEADER_DIR = {
  arcturusmengsk: 'terran/arcturusmengsk',
  jimraynor: 'terran/jimraynor',
  aldaris: 'protoss/aldaris',
  tassadar: 'protoss/tassadar',
  queenofblades: 'zerg/queenofblades',
  theovermind: 'zerg/theovermind',
}

// Resource cards (01 §4.3) — two default headers + the per-planet full cards
// referenced by fixtures/playerView.ts's localPlayer.resourceCards. Source names have
// spaces; renamed to clean public names.
const RESOURCE_FILES = [
  { src: 'resource-crystal-default-processed.png', dest: 'header-crystal.png' },
  { src: 'resource-gas-default-processed.png', dest: 'header-gas.png' },
  { src: 'Bhekar Ro 1.jpg', dest: 'bhekarro-1.jpg' },
  { src: 'Bhekar Ro 2.jpg', dest: 'bhekarro-2.jpg' },
  { src: 'Bhekar Ro 3.jpg', dest: 'bhekarro-3.jpg' },
  { src: 'Vyctor V.jpg', dest: 'vyctorv-1.jpg' },
  { src: 'Tarsonis 1.jpg', dest: 'tarsonis-1.jpg' },
  { src: 'Tarsonis 2.jpg', dest: 'tarsonis-2.jpg' },
]

// Worker pool + resource blanks + worker symbol (iteration 3, docs
// .../iteration3/03-resources-worker-pool-and-modal.md §1). The compact summary panel
// (ResourceSummaryPanel) draws numbers over these blanks; the worker symbol is both the
// compact-panel icon and the draggable token in the resource modal. Measured pixel dims
// are asserted in scripts/assetDimensions.test.ts (never assumed).
//   NOTE: the worker symbol is Arcturus's (terran) — race-generic enough for the
//   prototype; per-race worker art is a later concern.
const WORKER_RESOURCE_FILES = [
  { src: 'main/shared/cards/workerpools-processed.png', dest: 'resources/workerpool.png' },
  {
    src: 'main/shared/cards/Resources/resource-crystal-default-blank.png',
    dest: 'resources/crystal-blank.png',
  },
  {
    src: 'main/shared/cards/Resources/resource-gas-default-blank.png',
    dest: 'resources/gas-blank.png',
  },
  {
    src: 'main/terran/arcturusmengsk/marker/special/worker-processed.png',
    dest: 'markers/special/worker.png',
  },
]

// Hero / faction logos (01 §4.4) — the fixture's 4 players (Arcturus, Aldaris, Queen of
// Blades, Jim Raynor) all have a hero-processed.png under their race/leader folder.
// Hookup Phase 3 (doc 01 §1.4): the live projection can seat all SIX base-game leaders, so
// the two previously-uncopied ones (The Overmind, Tassadar) are copied too — both have a
// hero-processed.png on disk, verified 2026-07-21. Dest names follow the leader-directory
// scheme (theovermind/tassadar), keyed to the wire Faction in HERO_ART_BY_FACTION
// (src/live/projection/projectView.ts).
const HERO_FILES = [
  { src: 'main/terran/arcturusmengsk/marker/special/hero-processed.png', dest: 'arcturusmengsk.png' },
  { src: 'main/protoss/aldaris/marker/special/hero-processed.png', dest: 'aldaris.png' },
  { src: 'main/zerg/queenofblades/marker/special/hero-processed.png', dest: 'queenofblades.png' },
  { src: 'main/terran/jimraynor/marker/special/hero-processed.png', dest: 'jimraynor.png' },
  { src: 'main/zerg/theovermind/marker/special/hero-processed.png', dest: 'theovermind.png' },
  { src: 'main/protoss/tassadar/marker/special/hero-processed.png', dest: 'tassadar.png' },
]

// Portraits (Iteration 7, Stream 0, doc 01 §4 Gap 4) — the Setup faction picker's (doc 02) big
// vertical portrait, one per FACTION: `main/<race>/<leader>/portrait.jpg`, verified present for
// all six factions (terran/{arcturusmengsk,jimraynor}, zerg/{queenofblades,theovermind},
// protoss/{aldaris,tassadar}). Mirrors HERO_FILES' shape immediately above (a flat {src, dest}
// array) but iterates `state/factions.ts`'s `SLUG_BY_FACTION` — the SAME shared faction→slug
// table `projectView.ts`'s `HERO_ART_BY_FACTION` now reads (Gap 4) — rather than the leader-slug
// list `HERO_FILES` was hand-typed against, so portrait and hero art can never disagree about a
// faction's directory name. The source directory itself is `cardBackArt.ts`'s
// `CARD_BACK_SOURCE_DIR` (the SAME `<race>/<leader>` layout `portrait.jpg` lives in) — one fewer
// per-leader directory table to keep in sync.
const PORTRAIT_FILES = Object.values(SLUG_BY_FACTION).map((leader) => ({
  src: `main/${CARD_BACK_SOURCE_DIR[leader]}/portrait.jpg`,
  dest: `${leader}.jpg`,
}))

// Event cards (01 §4.5) — 2-3 example cards for localPlayer.eventCardsInPlay (any
// phase is fine, these are just sample art). Ids match fixtures/catalog.ts
// EVENT_CARD_NAMES (100+ range, distinct from combat card ids 0-20).
const EVENT_CARD_FILES = [
  { src: 'main/shared/cards/event/1/Aggressive Strategy x2.jpg', dest: '101.jpg' },
  { src: 'main/shared/cards/event/1/Advanced Reconnaissance x2.jpg', dest: '102.jpg' },
  { src: 'main/shared/cards/event/2/Air Support x2.jpg', dest: '103.jpg' },
]

// Unit models (unit-models-faction-colors task, expanded B2b) — the real per-unit .obj
// models for the FULL per-race roster (35 units), painted per-faction at render time
// (solid material, no textures). Copied to lowercase stable names keyed by unit def id —
// see src/scene/map/tokens/unitModels.ts's `UNIT_MODEL_DEFS` (the single source of truth
// for def id -> race, mirrored here for the copy step) and its test's file-existence tie-in.
// A group's model is picked by its (optional) `UnitGroup.unitDefId`; when absent/unknown the
// race representative (terran=marine, protoss=zealot, zerg=zergling) is used as fallback.
const UNIT_MODEL_FILES = [
  // terran
  { src: 'main/terran/models/Marine.obj', dest: 'models/units/marine.obj' },
  { src: 'main/terran/models/Firebat v2.obj', dest: 'models/units/firebat.obj' },
  { src: 'main/terran/models/medic.obj', dest: 'models/units/medic.obj' },
  { src: 'main/terran/models/ghost v2.obj', dest: 'models/units/ghost.obj' },
  { src: 'main/terran/models/Vulture.obj', dest: 'models/units/vulture.obj' },
  { src: 'main/terran/models/Goliath.obj', dest: 'models/units/goliath.obj' },
  { src: 'main/terran/models/SiegeTank.obj', dest: 'models/units/siegetank.obj' },
  { src: 'main/terran/models/Wraith.obj', dest: 'models/units/wraith.obj' },
  { src: 'main/terran/models/ScienceVessel.obj', dest: 'models/units/sciencevessel.obj' },
  { src: 'main/terran/models/Valkyrie.obj', dest: 'models/units/valkyrie.obj' },
  { src: 'main/terran/models/Battlecruiser.obj', dest: 'models/units/battlecruiser.obj' },
  { src: 'main/terran/models/SCV.obj', dest: 'models/units/scv.obj' },
  // protoss
  { src: 'main/protoss/models/zealot.obj', dest: 'models/units/zealot.obj' },
  { src: 'main/protoss/models/Dragoon.obj', dest: 'models/units/dragoon.obj' },
  { src: 'main/protoss/models/High templar v2.obj', dest: 'models/units/hightemplar.obj' },
  { src: 'main/protoss/models/DarkTemplar.obj', dest: 'models/units/darktemplar.obj' },
  { src: 'main/protoss/models/Dark Archon.obj', dest: 'models/units/darkarchon.obj' },
  // ⚠ The Archon renders a DARK ARCHON model, deliberately and on the maintainer's ruling — there
  // is no Archon model in `../assets`, and `protoss_archon` is the ONLY unit in the engine's
  // catalog (`rulesEngine/docs/data/units.csv`, 25 units) that had none. Without an entry it fell
  // through `unitModelUrl`'s race fallback and drew a ZEALOT, which is a lie about a unit that
  // exists, from a registry that had simply never listed it.
  //
  // `Dark Archon Zeratul v2.obj` rather than `Dark Archon.obj` so the two units stay TELLABLE
  // APART: the Brood War tech card is "Summon Archon and Dark Archon", so both can be on the board
  // at once, and the plain file stays where it is on `darkarchon` below — nothing that renders
  // today changes. Replace this line the moment a real Archon model exists; nothing else has to
  // change with it.
  { src: 'main/protoss/models/Dark Archon Zeratul v2.obj', dest: 'models/units/archon.obj' },
  { src: 'main/protoss/models/Reaver.obj', dest: 'models/units/reaver.obj' },
  { src: 'main/protoss/models/Scout.obj', dest: 'models/units/scout.obj' },
  { src: 'main/protoss/models/Carrier.obj', dest: 'models/units/carrier.obj' },
  { src: 'main/protoss/models/Arbiter.obj', dest: 'models/units/arbiter.obj' },
  { src: 'main/protoss/models/Corsair.obj', dest: 'models/units/corsair.obj' },
  { src: 'main/protoss/models/Probe.obj', dest: 'models/units/probe.obj' },
  // zerg
  { src: 'main/zerg/models/Zergling.obj', dest: 'models/units/zergling.obj' },
  { src: 'main/zerg/models/Hydralisk.obj', dest: 'models/units/hydralisk.obj' },
  { src: 'main/zerg/models/Mutalisk.obj', dest: 'models/units/mutalisk.obj' },
  { src: 'main/zerg/models/Ultralisk.obj', dest: 'models/units/ultralisk.obj' },
  { src: 'main/zerg/models/Defiler.obj', dest: 'models/units/defiler.obj' },
  { src: 'main/zerg/models/Devourer.obj', dest: 'models/units/devourer.obj' },
  { src: 'main/zerg/models/Lurker.obj', dest: 'models/units/lurker.obj' },
  { src: 'main/zerg/models/Scourge.obj', dest: 'models/units/scourge.obj' },
  { src: 'main/zerg/models/Queen Classic V2.obj', dest: 'models/units/queen.obj' },
  { src: 'main/zerg/models/guardian sc1.obj', dest: 'models/units/guardian.obj' },
  { src: 'main/zerg/models/drone.obj', dest: 'models/units/drone.obj' },
  { src: 'main/zerg/models/Infested terran v2.obj', dest: 'models/units/infestedterran.obj' },
]

async function copyOne(srcRel, destRel, label) {
  const src = resolve(ASSETS_SRC, srcRel)
  const dest = resolve(PUBLIC_ASSETS, destRel)
  await mkdir(dirname(dest), { recursive: true })
  await copyFile(src, dest)
  console.log(`  [${label}] ${srcRel} -> public/assets/${destRel}`)
}

/**
 * Strip OBJ "line element" (`l ...`) primitives from a plain-text `.obj`'s source, keeping
 * every other line (`v`/`vt`/`vn`/`f`/`o`/`usemtl`/`s`, comments, blank lines) byte-for-byte
 * unchanged. Exported (rather than kept local) so `coinModel.test.ts` can unit-test it directly
 * against a small fixture string, in addition to the end-to-end parse assertion against the
 * real emitted asset.
 *
 * WHY THIS EXISTS (invisible-transport-coin bug, root-caused empirically): `coin8.obj` (and its
 * `coin8-2/3/4.obj` siblings — same defect) carries one stray `l 64 65` line-element primitive
 * alongside its real `f` faces. three.js's `OBJLoader` reacts to an object containing BOTH `l`
 * and `f` primitives by emitting the WHOLE object as a single `LineSegments` child with NO
 * `Mesh` at all (confirmed by running `OBJLoader.parse()` on the file as-is: `children:
 * ['LineSegments']`, 0 meshes — vs. with every `l` line removed: `children: ['Mesh']`, 1 mesh,
 * a real vertex count). `useTransportModel.ts`'s `firstMeshGeometry` only looks for `isMesh`
 * children, so against the byte-copied original it silently returned an EMPTY geometry — the
 * coin rendered with zero triangles, i.e. nothing at all.
 *
 * DO NOT "simplify" the coin8.obj copy step back to a plain `copyOne` byte copy — that
 * reintroduces this exact bug.
 */
export function stripObjLineElements(text) {
  return text
    .split(/\r\n|\r|\n/)
    .filter((line) => line.trim().split(/\s+/)[0] !== 'l')
    .join('\n')
}

/** Like `copyOne`, but for an OBJ that needs `stripObjLineElements` applied to its source text
 *  before writing — reads as text rather than byte-copying. See `stripObjLineElements`'s doc
 *  comment for why this exists; used for `coin8.obj` only (the one model known to carry the
 *  defect so far). */
async function copyObjStrippingLineElements(srcRel, destRel, label) {
  const src = resolve(ASSETS_SRC, srcRel)
  const dest = resolve(PUBLIC_ASSETS, destRel)
  await mkdir(dirname(dest), { recursive: true })
  const text = await readFile(src, 'utf8')
  const cleaned = stripObjLineElements(text)
  await writeFile(dest, cleaned, 'utf8')
  console.log(
    `  [${label}] ${srcRel} -> public/assets/${destRel} (OBJ 'l' line-elements stripped)`,
  )
}

/**
 * Like copyOne, but logs+continues on failure instead of aborting the whole script.
 * Reserved for pre-existing (iteration-1, out-of-Stream-A-scope) sections whose source
 * numbering has drifted upstream in the shared assets/ tree (e.g. combat cards: the
 * source dir now starts at 1.jpg, not 0.jpg, but public/assets/cards/combat/0-6.jpg are
 * already committed and correct) — a failure there should not block the iteration-2
 * asset categories this script is actually responsible for landing.
 */
async function copyOneLenient(srcRel, destRel, label) {
  try {
    await copyOne(srcRel, destRel, label)
  } catch (err) {
    console.warn(`  [${label}] SKIPPED (pre-existing/out-of-scope): ${srcRel} — ${err.message}`)
  }
}

/**
 * Per-row mean luminance of the (full-resolution-height, width-shrunk-for-speed) source image at
 * `srcPath` — feeds `frontBandRect`'s seam detection. Width is downsampled to a fixed small size
 * with `fit: 'fill'` (height held EXACTLY to the source, so row indices stay 1:1 with the real
 * image — only the per-row AVERAGE gets cheaper to compute); this makes the ~40-file sweep fast
 * without losing the row-position precision `frontBandRect`'s crop rect needs.
 */
const ROW_PROFILE_WIDTH = 64

async function computeRowLuminanceMeans(srcPath, sourceHeight) {
  const { data, info } = await sharp(srcPath)
    .resize({ width: ROW_PROFILE_WIDTH, height: sourceHeight, fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  return rowLuminanceMeans(data, info.width, info.height, info.channels)
}

/** Read `sharpImg`'s current raw RGB(A) pixels, key near-black pixels to transparent alpha
 *  (`keyLuminanceToAlpha`), and return a fresh `sharp` instance over the resulting RGBA buffer —
 *  the shared last step of all three processed-icon recipes. */
async function keyToAlphaSharp(sharpImg, threshold) {
  const { data, info } = await sharpImg.raw().toBuffer({ resolveWithObject: true })
  const keyed = keyLuminanceToAlpha(data, info.width, info.height, info.channels, threshold)
  return sharp(keyed, { raw: { width: info.width, height: info.height, channels: 4 } })
}

/** Longest side a hand-cut worker (6000x9000 for Arcturus) is shrunk to before finding its token. */
const WORKER_HAND_CUT_WORK_SIZE = 1024

/**
 * Worker icon recipe: cut the token's silhouette out of the black field (`workerCutoutAlpha` —
 * largest blob, holes filled, swatch and stray specks dropped, edge antialiased), crop to it,
 * resize to fit `WORKER_ICON_MAX_SIZE`, write PNG. Used by every surface that shows a worker —
 * the player card, the resource modal, the building modal and the staging marker.
 */
export async function processWorkerIcon(srcPath, destPath, leader) {
  // A hand cut (GIMP) beside the scan wins over the automatic silhouette — today only Arcturus's
  // `worker-processed.png`. Its alpha is taken as is, minus any stray marks off the token.
  const handCut = resolve(dirname(srcPath), 'worker-processed.png')
  let data
  let info
  let alpha
  if (existsSync(handCut)) {
    ;({ data, info } = await sharp(handCut)
      .resize({ width: WORKER_HAND_CUT_WORK_SIZE, height: WORKER_HAND_CUT_WORK_SIZE, fit: 'inside' })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true }))
    const opaque = new Uint8Array(info.width * info.height)
    for (let i = 0; i < opaque.length; i++) opaque[i] = data[i * 4 + 3] > 8 ? 1 : 0
    const token = dilateMask(largestComponent(opaque, info.width, info.height), info.width, info.height, 2)
    alpha = new Uint8Array(opaque.length)
    for (let i = 0; i < alpha.length; i++) alpha[i] = token[i] ? data[i * 4 + 3] : 0
  } else {
    ;({ data, info } = await sharp(srcPath).removeAlpha().raw().toBuffer({ resolveWithObject: true }))
    alpha = workerCutoutAlpha(data, info.width, info.height, info.channels, {
      peelGreyRim: WORKER_PEEL_GREY_RIM.has(leader),
    })
  }
  const rgba = Buffer.alloc(info.width * info.height * 4)
  let minX = info.width
  let minY = info.height
  let maxX = -1
  let maxY = -1
  for (let i = 0; i < alpha.length; i++) {
    rgba[i * 4] = data[i * info.channels]
    rgba[i * 4 + 1] = data[i * info.channels + 1]
    rgba[i * 4 + 2] = data[i * info.channels + 2]
    rgba[i * 4 + 3] = alpha[i]
    if (alpha[i] > 2) {
      const x = i % info.width
      const y = (i - x) / info.width
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
  }
  if (maxX < 0) throw new Error(`worker icon: no token found in ${srcPath}`)
  await mkdir(dirname(destPath), { recursive: true })
  await sharp(rgba, { raw: { width: info.width, height: info.height, channels: 4 } })
    .extract({ left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1 })
    .resize({ width: WORKER_ICON_MAX_SIZE, height: WORKER_ICON_MAX_SIZE, fit: 'inside' })
    .png()
    .toFile(destPath)
}

/**
 * Transport icon recipe (doc 02 §2.5): crop the left coin face, key the black field to alpha,
 * resize to fit `TRANSPORT_ICON_MAX_SIZE`, write PNG. No trim step (doc's recipe doesn't call for
 * one — the left-half crop is already tight to the coin's own square field).
 */
async function processTransportIcon(srcPath, destPath) {
  const meta = await sharp(srcPath).metadata()
  const rect = transportLeftHalfRect(meta.width, meta.height)
  const img = sharp(srcPath).extract(rect)
  let keyed = await keyToAlphaSharp(img, TRANSPORT_ALPHA_THRESHOLD)
  // A crop printed upside down in its source (the crystal disc) is turned upright here.
  if (crop?.rotate180) keyed = sharp(await keyed.png().toBuffer()).rotate(180)
  await mkdir(dirname(destPath), { recursive: true })
  await keyed
    .resize({ width: TRANSPORT_ICON_MAX_SIZE, height: TRANSPORT_ICON_MAX_SIZE, fit: 'inside' })
    .png()
    .toFile(destPath)
}

/**
 * Building front-face recipe (doc 02 §2.3/§2.4): find the front band (`frontBandRect`, via
 * `buildArtCrop.mjs`'s seam detection + override table), crop it, trim to content bbox, key the
 * black field to alpha, resize to fit `BUILDING_ICON_MAX_SIZE`, write PNG.
 */
async function processBuildingFrontIcon(srcPath, destPath, fileName) {
  const meta = await sharp(srcPath).metadata()
  const rowMeans = await computeRowLuminanceMeans(srcPath, meta.height)
  const band = frontBandRect(fileName, rowMeans)
  let img = sharp(srcPath).extract({ left: 0, top: band.top, width: meta.width, height: band.height })
  img = img.trim({ threshold: BUILDING_TRIM_THRESHOLD })
  const keyed = await keyToAlphaSharp(img, BUILDING_ALPHA_THRESHOLD)
  await mkdir(dirname(destPath), { recursive: true })
  await keyed
    .resize({ width: BUILDING_ICON_MAX_SIZE, height: BUILDING_ICON_MAX_SIZE, fit: 'inside' })
    .png()
    .toFile(destPath)
}

/**
 * [Iteration 16] Player-card icon recipe: optionally crop a measured rect out of a packed marker
 * scan, key the black field to alpha, resize to fit, write PNG.
 *
 * Structurally the same as `processTransportIcon` — extract, key, resize — and it reuses that
 * family's own threshold/size constants rather than inventing a parallel pair, because it is the
 * same kind of source (a printed marker photographed on a black field) at the same kind of rendered
 * size (a small flat HUD icon). `crop` is `null` for a source whose printed token already fills its
 * canvas (the conquest-point scan), where there is no sub-rectangle to measure.
 *
 * No trim step, deliberately: these icons are round or hexagonal tokens whose crops are already
 * tight to the token, and trimming to a content bbox after keying would give each leader's order
 * token a slightly different framing depending on how far its art reaches into the corners.
 */
async function processPlayerCardIcon(srcPath, destPath, crop) {
  let img = sharp(srcPath)
  if (crop) {
    const meta = await sharp(srcPath).metadata()
    if (meta.width !== crop.sourceWidth || meta.height !== crop.sourceHeight) {
      throw new Error(
        `player-card icon: ${srcPath} is ${meta.width}x${meta.height}, but its measured crop was taken ` +
          `against ${crop.sourceWidth}x${crop.sourceHeight}. Re-measure it in src/hud/left/playerCardArt.ts ` +
          `rather than applying a now-wrong rectangle.`,
      )
    }
    img = img.extract({ left: crop.x, top: crop.y, width: crop.width, height: crop.height })
  }
  let keyed = await keyToAlphaSharp(img, TRANSPORT_ALPHA_THRESHOLD)
  // A crop printed upside down in its source (the crystal disc) is turned upright here.
  if (crop?.rotate180) keyed = sharp(await keyed.png().toBuffer()).rotate(180)
  await mkdir(dirname(destPath), { recursive: true })
  await keyed
    .resize({ width: TRANSPORT_ICON_MAX_SIZE, height: TRANSPORT_ICON_MAX_SIZE, fit: 'inside' })
    .png()
    .toFile(destPath)
}

/**
 * [Iteration 16] Stage-1 FIRST-track building tile recipe: crop the leader's first building bay out
 * of the faction sheet, resize to fit `BUILDING_ICON_MAX_SIZE`, write PNG.
 *
 * Deliberately NO trim and NO alpha key, unlike every other recipe in this file. Those two steps
 * exist to lift a marker off the near-black field of a two-sided scan; this source is a page of
 * painted artwork with no such field, so trimming would chase arbitrary content edges and keying
 * would punch holes in the building's own dark pixels. The rect IS the crop.
 *
 * `rect` is proportional (see `firstBuildingCrop.ts`), so this reads the real image's dimensions
 * and multiplies — which is also what makes one table serve both the ~6600×5050 scans and the two
 * 1024×1024 reductions.
 */
async function processFirstBuildingTile(srcPath, destPath, rect, maskPath) {
  const meta = await sharp(srcPath).metadata()
  const left = Math.round(rect.x0 * meta.width)
  const top = Math.round(rect.y0 * meta.height)
  const width = Math.round((rect.x1 - rect.x0) * meta.width)
  const height = Math.round((rect.y1 - rect.y0) * meta.height)

  // The SHAPE comes from that building's own stage-2 marker — see `firstBuildingMaskArt`'s doc
  // comment for the measurements that made this necessary. Resized to the mask's exact dimensions
  // with `fit: 'fill'` (not `'inside'`): the crop must map onto the trapezoid's bounding box
  // one-to-one, or the alpha would land on the wrong pixels.
  const mask = sharp(maskPath)
  const maskMeta = await mask.metadata()
  const maskAlpha = await mask.clone().ensureAlpha().extractChannel('alpha').raw().toBuffer()

  const body = await sharp(srcPath)
    .extract({ left, top, width, height })
    .resize({ width: maskMeta.width, height: maskMeta.height, fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer()

  await mkdir(dirname(destPath), { recursive: true })
  await sharp(body, { raw: { width: maskMeta.width, height: maskMeta.height, channels: 3 } })
    .joinChannel(maskAlpha, { raw: { width: maskMeta.width, height: maskMeta.height, channels: 1 } })
    .resize({ width: BUILDING_ICON_MAX_SIZE, height: BUILDING_ICON_MAX_SIZE, fit: 'inside' })
    .png()
    .toFile(destPath)
}

/**
 * Module/base front-face recipe (`src/hud/build/moduleBaseFrontCrop.ts`'s hand-verified table —
 * see that module's header for the full measurement and why it's a checked-in table, not a live
 * detector): crop the given `rect` (already the actual front band — no seam DETECTION here, unlike
 * `processBuildingFrontIcon`), rotate 180° (see below), trim to content bbox, key the black-ish
 * border field to alpha, resize to fit `BUILDING_ICON_MAX_SIZE`, write PNG. Reuses the SAME
 * trim/alpha-key/resize constants as the building recipe (same underlying two-sided-scan-with-a-
 * border-band shape, just a hand-measured rect instead of a detected one) rather than inventing a
 * parallel set. Asserts the real source image's height matches `rect.sourceHeight` FIRST — a
 * source-asset change (a re-scan, a different crop) must fail loudly here, not silently apply a
 * now-wrong rectangle.
 *
 * [fix(assets): module/base front icons rendered upside down] Reported live against real shipped
 * output (`public/assets/markers/modules/jimraynor/airsupportmodule-front.png`, among every other
 * entry `MODULE_BASE_FRONT_CROP` covers) — the front band's crop RECTANGLE was always correct (the
 * upper/"landed" half, matching the building recipe's own convention), but the band's CONTENT is
 * scanned rotated 180° from upright for this family, unlike the building markers. A plain 180°
 * rotation post-crop is the fix: it only reorders pixels within the already-correct rect, so the
 * `sourceHeight` assertion, the hand-measured `top`/`height` values, and the alpha-key/trim steps
 * below are all untouched and still correct.
 */
async function processModuleBaseFrontIcon(srcPath, destPath, rect) {
  const meta = await sharp(srcPath).metadata()
  if (meta.height !== rect.sourceHeight) {
    throw new Error(
      `prep-assets: ${srcPath} is ${meta.height}px tall, but moduleBaseFrontCrop.ts's entry for `
      + `${rect.leader}/${rect.fileName} was measured against ${rect.sourceHeight}px — re-measure `
      + 'that entry before shipping (see moduleBaseFrontCrop.ts\'s header).',
    )
  }
  // Materialize the extract to a real buffer before `.trim()` — chaining `.extract().trim()`
  // directly (fine for `processBuildingFrontIcon`'s crops) throws libvips's "bad extract area" on
  // at least one of this family's rects (reproduced against `arcturusmengsk/supplymodule.jpg`);
  // forcing the extract to resolve first, then re-opening it as its own sharp pipeline for the
  // trim step, sidesteps whatever vips-internal coordinate confusion causes that.
  const extracted = await sharp(srcPath)
    .extract({ left: 0, top: rect.top, width: meta.width, height: rect.height })
    .rotate(180)
    .png()
    .toBuffer()
  const img = sharp(extracted).trim({ threshold: BUILDING_TRIM_THRESHOLD })
  const keyed = await keyToAlphaSharp(img, BUILDING_ALPHA_THRESHOLD)
  await mkdir(dirname(destPath), { recursive: true })
  await keyed
    .resize({ width: BUILDING_ICON_MAX_SIZE, height: BUILDING_ICON_MAX_SIZE, fit: 'inside' })
    .png()
    .toFile(destPath)
}

async function main() {
  console.log(`Source: ${ASSETS_SRC}`)
  console.log(`Dest:   ${PUBLIC_ASSETS}\n`)

  console.log('Cards A — combat (full quality, untouched):')
  for (const id of COMBAT_CARD_IDS) {
    // Lenient: pre-existing iteration-1 section, out of Stream A's scope (see
    // copyOneLenient's doc comment) — the upstream source numbering has drifted.
    await copyOneLenient(
      `main/terran/arcturusmengsk/cards/combat/${id}.jpg`,
      `cards/combat/${id}.jpg`,
      'card',
    )
  }

  console.log('\nCard B — back (full quality, untouched):')
  await copyOneLenient(
    'main/terran/arcturusmengsk/cards/genericcardbg.jpg',
    'cards/back/genericcardbg.jpg',
    'back',
  )

  console.log('\nCard backs — per-LEADER (draw pile uses the local player\'s own faction back):')
  for (const leader of LEADER_SLUGS) {
    const ext = CARD_BACK_SOURCE_EXT[leader]
    await copyOne(
      `main/${CARD_BACK_SOURCE_DIR[leader]}/cards/genericcardbg.${ext}`,
      `cards/back/${leader}.${ext}`,
      'card-back',
    )
  }

  console.log('\nPlanets C — markers (new filenames -> stable public ids, near-native, untouched):')
  for (const id of PLANET_IDS) {
    const entry = PLANET_MANIFEST_BY_ID.get(id)
    if (!entry) throw new Error(`prep-assets: no planetManifest entry for planet "${id}"`)
    await copyOne(
      `main/shared/marker/planetary/planets/${entry.sourceFile}`,
      `planets/${id}.jpg`,
      'planet',
    )
  }

  console.log('\nModels D — World*.obj (referenced variants only):')
  for (const entry of MODEL_FILES) {
    // A plain string copies under its own name; `{src, dest}` renames on the way out (only
    // 'World with moon.obj' needs that — see the note in MODEL_FILES).
    const { src, dest } = typeof entry === 'string' ? { src: entry, dest: entry } : entry
    await copyOne(`main/shared/models/${src}`, `models/${dest}`, 'model')
  }

  console.log('\nZ-axis route marker color art (pueple.jpg source typo fixed to purple.jpg):')
  for (const { src, dest } of Z_AXIS_COLOR_FILES) {
    await copyOne(`main/shared/marker/planetary/z-axis/${src}`, `markers/planetary/z-axis/${dest}`, 'z-axis')
  }

  console.log('\nUnit models — per-race .obj (painted per-faction at render time):')
  for (const { src, dest } of UNIT_MODEL_FILES) {
    await copyOne(src, dest, 'unit-model')
  }

  console.log('\nOrder markers — double-faced order art for hexagon.obj, per LEADER (untouched):')
  // No separate copy for face-down/'unknown': orderMarkerArt() points it at this SAME leader's
  // build.jpg (its other, un-copied-separately cap is the leader-colored generic back) — see
  // this file's header comment (REGRESSION FIX #2).
  for (const leader of ORDER_MARKER_LEADERS) {
    const dir = ORDER_MARKER_LEADER_DIR[leader]
    for (const kind of ORDER_MARKER_KINDS) {
      await copyOne(
        `main/${dir}/marker/orders/${kind}.jpg`,
        `markers/orders/${leader}/${kind}.jpg`,
        'order',
      )
    }
  }

  console.log('\nResources — default headers + per-planet full cards:')
  for (const { src, dest } of RESOURCE_FILES) {
    await copyOne(`main/shared/cards/Resources/${src}`, `resources/${dest}`, 'resource')
  }

  console.log('\nWorker pool + resource blanks + worker symbol (iteration 3, untouched):')
  for (const { src, dest } of WORKER_RESOURCE_FILES) {
    await copyOne(src, dest, 'worker/resource')
  }

  console.log('\nHeroes — faction/hero logos:')
  for (const { src, dest } of HERO_FILES) {
    await copyOne(src, `heroes/${dest}`, 'hero')
  }

  console.log('\nPortraits — faction-picker per-LEADER portrait art (Iteration 7, Stream 0, Gap 4):')
  for (const { src, dest } of PORTRAIT_FILES) {
    await copyOne(src, `portraits/${dest}`, 'portrait')
  }

  console.log('\nCombat backdrops — 15 distinct per-(planet,area) establishing shots (Iteration 8, untouched):')
  for (const file of COMBAT_BACKDROP_FILES) {
    await copyOne(`${COMBAT_BACKDROP_SOURCE_DIR}/${file}`, `combat/backdrops/${file}`, 'combat-backdrop')
  }

  console.log('\nEvent cards — example high-quality phase-sorted files:')
  for (const { src, dest } of EVENT_CARD_FILES) {
    await copyOne(src, `cards/event/${dest}`, 'event')
  }

  console.log('\nEvent cards — full base-game manifest, per (printedName, stage) (event-card-art-mapping task):')
  for (const entry of EVENT_CARD_ART_ENTRIES) {
    const stageDir = EVENT_CARD_STAGE_DIR[entry.stage]
    const slug = eventCardArtSlug(entry.printedName, entry.stage)
    await copyOne(
      `main/shared/cards/event/${stageDir}/${entry.sourceFile}`,
      `cards/event/${slug}.jpg`,
      'event-card',
    )
  }

  console.log('\nLeadership cards — the 42 Brood War faces + 18 stage backs, per FACTION (Setup picker):')
  for (const entry of LEADERSHIP_CARD_ART_ENTRIES) {
    await copyOne(
      // Always defined for a manifest entry; the `?? ''` only satisfies the type at this call site.
      leadershipCardArtSourcePath(entry.faction, entry.stage, entry.index) ?? '',
      leadershipCardArtPath(entry.faction, entry.stage, entry.index).replace(/^\/assets\//, ''),
      'leadership-card',
    )
  }
  for (const faction of ['MENGSK', 'RAYNOR', 'OVERMIND', 'KERRIGAN', 'ALDARIS', 'TASSADAR']) {
    for (const stage of Object.keys(LEADERSHIP_STAGE_DIR)) {
      await copyOne(
        leadershipCardBackSourcePath(faction, stage),
        leadershipCardBackPath(faction, stage).replace(/^\/assets\//, ''),
        'leadership-back',
      )
    }
  }

  console.log('\nCombat cards — real per-LEADER art, ordinals 1-N (live-testing bug fix, Bug B):')
  for (const leader of COMBAT_CARD_LEADERS) {
    const dir = COMBAT_CARD_SOURCE_DIR[leader]
    // 1..18 plus Brood War's added 19/20 (SET-BW-006's 20-card deck) — see
    // COMBAT_BROOD_WAR_ONLY_ORDINALS. Without the latter those 12 cards render an untextured OBJ.
    const ordinals = [
      ...Array.from({ length: COMBAT_CARDS_PER_RACE }, (_, i) => i + 1),
      ...COMBAT_BROOD_WAR_ONLY_ORDINALS,
    ]
    for (const n of ordinals) {
      await copyOne(
        `main/${dir}/cards/combat/${combatCardSourceFile(leader, n)}`,
        `cards/combat/${leader}/${n}.jpg`,
        'combat-card',
      )
    }
  }

  // The pre-Brood-War printings of the designs the expansion reprinted. A SEPARATE source tree —
  // `main/` only ever mirrored the expansion's scans, which is why a base game had no correct art
  // to show. `<n>-base.jpg` alongside `<n>.jpg`; `combatCardArt` picks on the card's availability.
  console.log('\nCombat cards — pre-Brood-War printings of the reprinted ordinals:')
  for (const leader of COMBAT_CARD_LEADERS) {
    for (const n of baseReplacedOrdinals(leader)) {
      await copyOne(
        `${COMBAT_CARD_BASE_SOURCE_DIR[leader]}/${combatCardBaseSourceFile(n)}`,
        `cards/combat/${leader}/${n}-base.jpg`,
        'combat-card-base',
      )
    }
  }

  console.log('\nTechnology cards — real per-FACTION art, one file per printed copy:')
  for (const entry of TECHNOLOGY_ART_ENTRIES) {
    const dir = technologySourceDir(entry.leader)
    for (let copyIndex = 0; copyIndex < entry.sourceFiles.length; copyIndex++) {
      await copyOne(
        `main/${dir}/${entry.sourceFiles[copyIndex]}`,
        // `technologyArtPath` is the single source of truth for the public layout — its leading
        // `/assets/` is stripped here because `copyOne` takes a path relative to `public/assets/`.
        technologyArtPath(entry.leader, entry.printedName, copyIndex).replace('/assets/', ''),
        'technology-card',
      )
    }
    // ...and the pre-Brood-War printings, for the handful of designs the expansion reprinted
    // under the same name. Different source tree, `-base` in the public name.
    for (let copyIndex = 0; copyIndex < (entry.baseSourceFiles?.length ?? 0); copyIndex++) {
      await copyOne(
        `${technologyBaseSourceDir(entry.leader)}/${entry.baseSourceFiles[copyIndex]}`,
        technologyArtPath(entry.leader, entry.printedName, copyIndex, 'base').replace('/assets/', ''),
        'technology-card-base',
      )
    }
  }

  console.log('\nResource cards — per-(planet, area) real art + depleted variants (Bug C):')
  for (const { sourceBaseName } of RESOURCE_ART_ENTRIES) {
    const slug = resourceArtSlug(sourceBaseName)
    await copyOne(
      `main/shared/cards/Resources/${sourceBaseName}.jpg`,
      `resources/cards/${slug}.jpg`,
      'resource-card',
    )
    await copyOne(
      `main/shared/cards/Resources/${sourceBaseName}_depleted.jpg`,
      `resources/cards/${slug}-depleted.jpg`,
      'resource-card',
    )
  }

  // --- Transport coin model (real-transport-asset task) — the shared coin8.obj, one copy (no
  // per-leader/per-race variant of the MODEL itself, only of the texture below). NOT a byte
  // copy — see copyObjStrippingLineElements's doc comment (invisible-transport-coin bug fix):
  // the source carries a stray OBJ `l` line-element that makes three.js's OBJLoader parse it as
  // a Mesh-less LineSegments object, so the source text is cleaned before being written out. ---
  console.log('\nTransport model — coin8.obj (stray OBJ line-element stripped, see comment above):')
  await copyObjStrippingLineElements('main/shared/models/coin8.obj', 'models/coin8.obj', 'transport-model')

  // --- Transport art, per LEADER (real-transport-asset task) — replaces RouteMarkerToken's old
  // neutral placeholder hex-prism with the real per-leader transport.jpg (verified 672x280, two
  // round faces side by side, for all six leaders). ---
  console.log('\nTransport art — per-LEADER coin texture (untouched):')
  for (const leader of LEADER_SLUGS) {
    const dest = transportArt(leader).replace(/^\/assets\//, '')
    await copyOne(transportArtSourceFile(leader), dest, 'transport-art')
  }

  // --- Base markers, per LEADER (building-modal task) — each leader's own real
  // marker/modules/base.jpg (src/scene/map/tokens/baseMarkerAssets.ts is the single source of
  // truth for the per-leader source dir / public path). ---
  console.log('\nBase markers — per-LEADER (untouched):')
  for (const leader of LEADER_SLUGS) {
    const dest = baseMarkerArt(leader).replace(/^\/assets\//, '')
    await copyOne(baseMarkerArtSourceFile(leader), dest, 'base-marker')
  }

  // --- Installation tokens (Brood War, #100) — src/scene/map/tokens/installationMarkerAssets.ts is
  // the single source of truth for which scans ship and where. ---
  console.log('\nInstallation tokens (untouched):')
  for (const job of installationArtJobs()) {
    await copyOne(job.src, job.url.replace(/^\/assets\//, ''), 'installation')
  }

  // --- Brood War board tokens (conquest-point, guard, mind-control) —
  // src/scene/map/tokens/boardTokenAssets.ts is the single source of truth. ---
  console.log('\nBoard tokens (untouched):')
  for (const job of boardTokenArtJobs()) {
    await copyOne(job.src, job.url.replace(/^\/assets\//, ''), 'board-token')
  }

  // --- Faction worker markers, per LEADER (building-modal task) — the building modal's own
  // per-faction worker icon (src/hud/build/buildAssets.ts), a NEW `markers/workers/<leader>.jpg`
  // namespace distinct from the pre-existing shared `markers/special/worker.png` copy above
  // (WORKER_RESOURCE_FILES) — that copy step is left untouched. ---
  console.log('\nFaction worker markers — per-LEADER building-modal icon (untouched):')
  for (const leader of LEADER_SLUGS) {
    const dest = factionWorkerArt(leader).replace(/^\/assets\//, '')
    await copyOne(factionWorkerArtSourceFile(leader), dest, 'faction-worker')
  }

  // --- Building markers, per LEADER x per FILE (building-modal task) — the per-race building
  // marker jpgs, copied per leader (src/hud/build/buildAssets.ts's RACE_BUILDING_MARKER_FILES /
  // buildingMarkerFilesForLeader — filenames are identical within a race, but still copied per
  // leader to keep the public namespace consistent with every other per-faction asset family
  // above). ---
  console.log('\nBuilding markers — per-LEADER x per-FILE (untouched):')
  for (const leader of LEADER_SLUGS) {
    for (const file of buildingMarkerFilesForLeader(leader)) {
      const dest = buildingMarkerArt(leader, file).replace(/^\/assets\//, '')
      await copyOne(buildingMarkerSourceFile(leader, file), dest, 'building-marker')
    }
  }

  // --- Module markers, per LEADER x per FILE (doc 09 §3.3/§3.4) — every ModuleType's marker
  // jpg (src/hud/build/moduleMarkerIcons.ts's moduleMarkerFile /
  // buildAssets.ts's moduleMarkerFilesForLeader), skipping Zerg's absent Supply module. RAW copy —
  // confirmed TWO-SIDED scans (same family as the building markers, see moduleMarkerIcons.ts's
  // trailing doc comment). The parking-canvas 3D model's PackedMarker (buildModels.tsx) still
  // paints this untouched original; the flat tile now uses the PROCESSED front-face icon produced
  // by the "Module/base front-face icons" step further down instead. ---
  console.log('\nModule markers — per-LEADER x per-FILE (untouched, RAW two-sided scan — see moduleMarkerIcons.ts):')
  for (const leader of LEADER_SLUGS) {
    for (const file of moduleMarkerFilesForLeader(leader)) {
      const dest = moduleMarkerArt(leader, file).replace(/^\/assets\//, '')
      const srcRel = moduleMarkerSourceFile(leader, file)
      if (extname(srcRel) === extname(dest)) {
        await copyOne(srcRel, dest, 'module-marker')
      } else {
        // aldaris's Offensive module ships only as a .png (buildAssets.ts's
        // MODULE_MARKER_SOURCE_OVERRIDE): re-encode it so the public file is a real .jpg.
        const destPath = resolve(PUBLIC_ASSETS, dest)
        await mkdir(dirname(destPath), { recursive: true })
        await sharp(resolve(ASSETS_SRC, srcRel))
          .flatten({ background: '#000000' })
          .jpeg({ quality: 90 })
          .toFile(destPath)
        console.log(`  [module-marker] ${srcRel} -> public/assets/${dest} (re-encoded)`)
      }
    }
  }

  // --- Resource-cost marker (building-modal task) — the shared crystal/gas cost-icon strip,
  // one file, no per-leader/per-race variant (src/hud/build/buildAssets.ts). ---
  console.log('\nResource-cost marker — shared (untouched):')
  {
    const dest = RESOURCE_COST_MARKERS_ART.replace(/^\/assets\//, '')
    await copyOne(RESOURCE_COST_MARKERS_SOURCE_FILE, dest, 'resource-cost-marker')
  }

  // --- Depletion marker art [Iteration 12, R-C] — the shared partial(yellow)/full(red) two-face
  // scan, one file, no per-leader/per-race variant, exactly the same shape as the resource-cost
  // marker just above (resourcemarkers.jpg is already copied to this same directory). Public path
  // + source path are hardcoded here (also hardcoded, independently, in
  // src/scene/map/tokens/DepletionMarker.tsx's own url constants — the same "no shared constant
  // module" precedent square.obj's `MODEL_FILES` entry above already sets for `BaseMarker.tsx`'s
  // own `SQUARE_MODEL_URL`). ---
  console.log('\nDepletion marker art — shared (untouched):')
  await copyOne(
    'main/shared/marker/planetary/resources/depletemarkers.jpg',
    'markers/planetary/resources/depletemarkers.jpg',
    'depletion-marker',
  )

  // --- Player-card art [Iteration 16] — two more shared, no-per-leader-variant files, exactly the
  // same untouched-copy shape as the two marker scans above. Both paths are spelled out in
  // `src/hud/left/playerCardArt.ts` (the runtime resolver) and asserted against these constants by
  // `playerCardArt.test.ts`, so the two can't drift.
  //   - conquestpoint-empty.png: the blank conquest-point token the card's top-middle number sits
  //     on. `conquestpoint.jpg`/`-processed.png` next to it in the source tree are the NUMBERED and
  //     already-cropped variants — deliberately not used: the card draws its own live count over
  //     the empty token.
  //   - Events back 1.jpg: the event deck's card back, behind the "event cards drawn this round"
  //     count. The three `Events back <n>.jpg` files are the three event-deck STAGES; the card
  //     shows a per-round count with no stage in it, so one back is copied, not three. ---
  console.log('\nPlayer-card art — shared (untouched):')
  await copyOne(
    'main/shared/marker/planetary/conquestpoint-empty.png',
    'markers/planetary/conquestpoint-empty.png',
    'conquest-point',
  )
  await copyOne('main/shared/cards/event/Backs/Events back 1.jpg', 'cards/event/back.jpg', 'event-card-back')

  // --- Processed marker icons (iteration 4, Stream A) — front-face-only, background-keyed PNGs
  // derived from the three raw two-sided scans just above, via buildArtCrop.mjs's geometry +
  // sharp's actual pixel work. Written BESIDE the raw copies (new `-icon`/`-front` filenames),
  // never replacing them. ---
  console.log('\nWorker icons — processed (hand cut where one exists, else silhouette cutout):')
  for (const leader of LEADER_SLUGS) {
    const src = resolve(ASSETS_SRC, factionWorkerArtSourceFile(leader))
    const dest = resolve(PUBLIC_ASSETS, factionWorkerIconArt(leader).replace(/^\/assets\//, ''))
    await processWorkerIcon(src, dest, leader)
    console.log(`  [worker-icon] ${leader} -> public/assets/${factionWorkerIconArt(leader).replace(/^\/assets\//, '')}`)
  }

  console.log('\nTransport icons — processed (left coin face, alpha-keyed):')
  for (const leader of LEADER_SLUGS) {
    const src = resolve(ASSETS_SRC, transportArtSourceFile(leader))
    const dest = resolve(PUBLIC_ASSETS, transportIconArt(leader).replace(/^\/assets\//, ''))
    await processTransportIcon(src, dest)
    console.log(`  [transport-icon] ${leader} -> public/assets/${transportIconArt(leader).replace(/^\/assets\//, '')}`)
  }

  console.log('\nBuilding front-face icons — processed (front band only, trimmed, alpha-keyed):')
  for (const leader of LEADER_SLUGS) {
    for (const file of buildingMarkerFilesForLeader(leader)) {
      const src = resolve(ASSETS_SRC, buildingMarkerSourceFile(leader, file))
      const dest = resolve(PUBLIC_ASSETS, buildingMarkerFrontArt(leader, file).replace(/^\/assets\//, ''))
      await processBuildingFrontIcon(src, dest, file)
      console.log(
        `  [building-front] ${leader}/${file} -> public/assets/${buildingMarkerFrontArt(leader, file).replace(/^\/assets\//, '')}`,
      )
    }
  }

  // --- [Iteration 16] Stage-1 FIRST-track building tiles, cropped out of each leader's FACTION
  // SHEET. The box prints no placeable marker for Barracks / Gateway / Spawning Pool at stage 1 —
  // that building is installed free at faction choice and never purchased — so there is no source
  // jpg for the loop above to process. The art exists only as the first building bay drawn on
  // `playarea-<leader>.jpg`. See src/hud/build/firstBuildingCrop.ts's header for the full account
  // and for how the six rects were measured. Output lands in the SAME
  // `markers/buildings/<leader>/<stem>1-front.png` name every other building tile resolves through,
  // so no consumer needs a stage-1 special case. ---
  // --- [Iteration 16] Player-card icons — alpha-keyed, so they sit on the card's translucent panel
  // instead of bringing a black rectangle with them (maintainer: "the conquest point, order, mineral
  // and gas assets have black backgrounds — remove those"). Every job's crop rect and public path
  // live in src/hud/left/playerCardArt.ts; this loop only applies the recipe. ---
  console.log('\nPlayer-card icons — processed (measured crop, alpha-keyed):')
  for (const job of playerCardIconJobs()) {
    const src = resolve(PUBLIC_ASSETS, job.sourceArt.replace(/^\/assets\//, ''))
    const destRel = job.publicPath.replace(/^\/assets\//, '')
    await processPlayerCardIcon(src, resolve(PUBLIC_ASSETS, destRel), job.crop)
    console.log(`  [playercard-icon] ${job.sourceArt} -> public/assets/${destRel}`)
  }

  console.log('\nStage-1 FIRST-track building tiles — cropped from each faction sheet:')
  for (const leader of LEADER_SLUGS) {
    const src = resolve(ASSETS_SRC, firstBuildingSourceFile(leader))
    const destRel = firstBuildingArtPath(leader).replace(/^\/assets\//, '')
    const maskPath = resolve(PUBLIC_ASSETS, firstBuildingMaskArt(leader).replace(/^\/assets\//, ''))
    await processFirstBuildingTile(
      src,
      resolve(PUBLIC_ASSETS, destRel),
      firstBuildingCropRect(leader),
      maskPath,
    )
    console.log(`  [building-stage1] ${leader} -> public/assets/${destRel}`)
  }

  // --- Module/base front-face icons — processed (doc 09 §3.4/§11.2 known-item, resolved: see
  // src/hud/build/moduleBaseFrontCrop.ts's header for the full measurement). Uses a HAND-VERIFIED
  // crop rect per (leader, file) — not detected at copy time — because this family's seam is a
  // leader-colored border band, not the buildings' near-black gap, and an earlier detector retry
  // against it produced unreliable per-leader results (see that module's header). Every module
  // file `moduleMarkerFilesForLeader` names, plus every leader's `base.jpg`, has an entry; a
  // (leader, file) pair without one is skipped here (logged, not thrown) and stays on the raw
  // two-sided scan — `BuildingModal.tsx`'s tiles already degrade to that path for exactly this
  // case, matching the "never guess a crop" rule this table's header explains. ---
  console.log('\nModule/base front-face icons — processed (hand-verified crop, trimmed, alpha-keyed):')
  for (const leader of LEADER_SLUGS) {
    const jobs = [
      ...moduleMarkerFilesForLeader(leader).map((file) => ({
        fileName: file,
        srcRel: moduleMarkerSourceFile(leader, file),
        destUrl: moduleMarkerFrontArt(leader, file),
      })),
      {
        fileName: 'base.jpg',
        srcRel: baseMarkerArtSourceFile(leader),
        destUrl: baseMarkerFrontArt(leader),
      },
    ]
    for (const { fileName, srcRel, destUrl } of jobs) {
      const rect = moduleBaseFrontCropRect(leader, fileName)
      const destRel = destUrl.replace(/^\/assets\//, '')
      if (!rect) {
        console.warn(
          `  [module-base-front] SKIPPED (no moduleBaseFrontCrop.ts entry yet): ${leader}/${fileName} — `
          + 'flat tile falls back to the raw scan',
        )
        continue
      }
      const src = resolve(ASSETS_SRC, srcRel)
      const dest = resolve(PUBLIC_ASSETS, destRel)
      await processModuleBaseFrontIcon(src, dest, rect)
      console.log(`  [module-base-front] ${leader}/${fileName} -> public/assets/${destRel}`)
    }
  }

  console.log('\nDone.')
}

// Only auto-run when this file is the actual entry point (`node scripts/prep-assets.mjs`), NOT
// when it's `import`ed for its exports (e.g. `stripObjLineElements`, from
// `coinModel.test.ts`) — otherwise a test importing that one pure helper would trigger the
// entire asset-copy pipeline as a side effect.
if (resolve(process.argv[1] ?? '') === __filename) {
  main().catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
}
