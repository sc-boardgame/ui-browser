/**
 * Pure asset-path helpers for the upcoming building/construction modal's marker art. This
 * module only resolves paths (+ supplies the source lists `scripts/prep-assets.mjs` copies
 * from) — the modal component itself is built separately.
 *
 * Covers four art families, all sourced from `../assets/main/<race>/<leader>/marker/`:
 *   - the per-leader worker-marker jpg (`special/worker.jpg`) — a DIFFERENT file/namespace from
 *     the pre-existing shared `markers/special/worker.png` (`WORKER_RESOURCE_FILES` in
 *     `scripts/prep-assets.mjs`, Arcturus's own worker art reused as a race-generic compact-panel
 *     icon since iteration 3). `factionWorkerArt` below is the building modal's own per-faction
 *     worker icon, copied to a new `markers/workers/<leader>.jpg` namespace so it never collides
 *     with or overwrites that pre-existing copy step.
 *   - the per-race building-marker jpgs (`buildings/<file>.jpg`) — verified on disk (`ls`) to be
 *     IDENTICAL within a race (both terran leaders share the same 8 filenames, both protoss the
 *     same 7, both zerg the same 6), unlike the worker/base/order/transport/combat-card families
 *     above, which are genuinely distinct per leader. Building art is still copied per LEADER
 *     (not deduped to one shared per-race file) so `buildingMarkerArt`'s public path stays keyed
 *     the same way every other per-faction asset in this codebase is (`<leader>/<file>`), and so
 *     a future leader-specific re-export doesn't require a namespace change.
 *   - the shared resource-cost marker jpg (`main/shared/marker/planetary/resources/
 *     resourcemarkers.jpg`) — one file, no per-leader/per-race variant, the printed
 *     crystal/gas-cost icon strip used to show a buildable's price.
 *   - the per-race module-marker jpgs (`modules/<file>.jpg`, doc 09 §3.3/§3.4) — every
 *     `ModuleType`'s filename, Brood War's three included (`moduleMarkerIcons.ts`'s `moduleMarkerFile`), skipping
 *     Zerg's absent Supply module. RAW copy only (see `moduleMarkerIcons.ts`'s trailing doc
 *     comment for why a processed front-face icon isn't produced yet — these are confirmed
 *     TWO-SIDED scans, same as the building markers, just with per-leader colour-bar hues the
 *     existing crop's black-seam detector doesn't fire on).
 *

 * Mirrors `src/scene/map/tokens/transportArt.ts` / `baseMarkerAssets.ts`'s shape: hand-maintained
 * source-dir/file tables plus pure resolvers. Unlike those two (which take an already-validated
 * `LeaderSlug`), `factionWorkerArt`/`buildingMarkerArt` accept a plain `string` and validate
 * internally — same defensive shape as `leaderSlugFromHeroArt`/`orderMarkerLeaderSlug` — because
 * the modal is expected to call these directly off wire/view data that hasn't necessarily been
 * narrowed to `LeaderSlug` yet. Both are total and never throw: an unrecognized leader slug falls
 * back to `DEFAULT_LEADER_SLUG`, matching every other per-leader resolver in this codebase.
 */
import { DEFAULT_LEADER_SLUG, LEADER_SLUGS, RACE_BY_SLUG } from '../../state/factions.ts'
import type { LeaderSlug } from '../../state/factions.ts'
import type { Race } from '../../engine/types'
import { MODULE_TYPES, moduleMarkerFile } from './moduleMarkerIcons.ts'

const LEADER_SLUG_SET: ReadonlySet<string> = new Set(LEADER_SLUGS)

/** `leaderSlug` -> a real `LeaderSlug`, degrading to `DEFAULT_LEADER_SLUG` for anything
 *  unrecognized/empty. Never throws. Local to this module (mirrors `leaderSlugFromHeroArt`'s
 *  shape in `src/state/factions.ts`, but this module's callers already hold a leader slug
 *  string, not a `heroArt` path, so there's no basename-stripping step to share). */
function resolveLeaderSlug(leaderSlug: string | undefined): LeaderSlug {
  if (!leaderSlug) return DEFAULT_LEADER_SLUG
  return LEADER_SLUG_SET.has(leaderSlug) ? (leaderSlug as LeaderSlug) : DEFAULT_LEADER_SLUG
}

/** `<race>/<leader>` under `../assets/main/` — identical layout to `TRANSPORT_ART_SOURCE_DIR` /
 *  `BASE_MARKER_SOURCE_DIR` / `ORDER_MARKER_LEADER_DIR` / `CARD_BACK_SOURCE_DIR`. */
export const BUILD_ASSET_LEADER_DIR: Readonly<Record<LeaderSlug, string>> = {
  arcturusmengsk: 'terran/arcturusmengsk',
  jimraynor: 'terran/jimraynor',
  aldaris: 'protoss/aldaris',
  tassadar: 'protoss/tassadar',
  queenofblades: 'zerg/queenofblades',
  theovermind: 'zerg/theovermind',
}

// --- per-faction worker marker ---

/** The source file `scripts/prep-assets.mjs` copies for `leader`'s building-modal worker icon. */
export function factionWorkerArtSourceFile(leader: LeaderSlug): string {
  return `main/${BUILD_ASSET_LEADER_DIR[leader]}/marker/special/worker.jpg`
}

/** `leaderSlug` -> the public asset path `scripts/prep-assets.mjs` copies that leader's
 *  building-modal worker icon to. Never throws (see header — falls back to
 *  `DEFAULT_LEADER_SLUG` for an unrecognized/empty slug). */
export function factionWorkerArt(leaderSlug: string | undefined): string {
  return `/assets/markers/workers/${resolveLeaderSlug(leaderSlug)}.jpg`
}

// --- per-race building markers, copied per leader ---

/** The building-marker filenames printed for each race — IDENTICAL within a race (verified with
 *  `ls` against both leaders' `marker/buildings/` dirs), so this table is keyed by `Race`, not
 *  `LeaderSlug`, even though the files are copied per leader below. */
export const RACE_BUILDING_MARKER_FILES: Readonly<Record<Race, readonly string[]>> = {
  terran: [
    'barracks2.jpg',
    'barracks3.jpg',
    'factory1.jpg',
    'factory2.jpg',
    'factory3.jpg',
    'starport1.jpg',
    'starport2.jpg',
    'starport3.jpg',
  ],
  protoss: ['gate2.jpg', 'gate3.jpg', 'robo1.jpg', 'robo2.jpg', 'stargate1.jpg', 'stargate2.jpg', 'stargate3.jpg'],
  zerg: ['queensnest1.jpg', 'queensnest2.jpg', 'spawningpool2.jpg', 'spawningpool3.jpg', 'spire1.jpg', 'spire2.jpg'],
}

/** The building-marker filenames `leader`'s race prints (see `RACE_BUILDING_MARKER_FILES`) —
 *  the list `scripts/prep-assets.mjs` iterates per leader to copy every building marker. */
export function buildingMarkerFilesForLeader(leader: LeaderSlug): readonly string[] {
  return RACE_BUILDING_MARKER_FILES[RACE_BY_SLUG[leader]]
}

/** The source file `scripts/prep-assets.mjs` copies for `leader`'s `fileName` building marker
 *  (e.g. `buildingMarkerSourceFile('aldaris', 'gate2.jpg')`). */
export function buildingMarkerSourceFile(leader: LeaderSlug, fileName: string): string {
  return `main/${BUILD_ASSET_LEADER_DIR[leader]}/marker/buildings/${fileName}`
}

/** `(leaderSlug, fileName)` -> the public asset path `scripts/prep-assets.mjs` copies that
 *  building marker to (e.g. `buildingMarkerArt('aldaris', 'gate2.jpg')` ->
 *  `/assets/markers/buildings/aldaris/gate2.jpg`). Never throws (see header — an unrecognized/
 *  empty `leaderSlug` falls back to `DEFAULT_LEADER_SLUG`; `fileName` is passed through as-is,
 *  same as `orderMarkerArt`'s `kind` parameter). */
export function buildingMarkerArt(leaderSlug: string | undefined, fileName: string): string {
  return `/assets/markers/buildings/${resolveLeaderSlug(leaderSlug)}/${fileName}`
}

// --- processed icons (iteration 4, Stream A — see scripts/buildArtCrop.mjs / doc
// docs/agents/tasks/iteration4/02-marker-art-processing.md) ---
//
// The three families above are the RAW two-sided marker scans (`factionWorkerArt`,
// `buildingMarkerArt`) — real, full-quality JPGs, copied byte-for-byte. They are NOT
// icons: the worker file is a marker blob plus a stray print-reference swatch, and the
// building files are a colour bar + TWO stacked trapezoid faces (front + back). Below are
// the resolvers for the OFFLINE-PROCESSED, front-face-only, background-keyed PNGs
// `scripts/prep-assets.mjs` derives from those same sources (via `buildArtCrop.mjs`) — new
// `-icon`/`-front` filenames, copied BESIDE the raw ones, never replacing them (the map's
// existing transport-coin texture path and every resolver above keep pointing at the
// untouched originals).

/** `leaderSlug` -> the public path of that leader's PROCESSED worker icon (trimmed to content,
 *  background-keyed to alpha, resized to fit 256x256) — used by the build modal's flat worker
 *  tile and the staging's flat worker marker. Never throws (see header). */
export function factionWorkerIconArt(leaderSlug: string | undefined): string {
  return `/assets/markers/workers/${resolveLeaderSlug(leaderSlug)}-icon.png`
}

/** `leaderSlug` -> the public path of that leader's PROCESSED transport icon (the coin's LEFT
 *  face only, background-keyed to alpha, resized to fit 256x256) — used by the build modal's flat
 *  transport tile. Distinct from `transportArt` (`src/scene/map/tokens/transportArt.ts`), which
 *  still resolves the untouched two-face original the map's textured coin needs. Never throws. */
export function transportIconArt(leaderSlug: string | undefined): string {
  return `/assets/markers/special/transport/${resolveLeaderSlug(leaderSlug)}-icon.png`
}

/** `(leaderSlug, fileName)` -> the public path of that building marker's PROCESSED front-face-only
 *  icon (the colour bar dropped, the back face cropped away, trimmed + background-keyed +
 *  resized to fit 512x512) — e.g. `buildingMarkerFrontArt('aldaris', 'gate3.jpg')` ->
 *  `/assets/markers/buildings/aldaris/gate3-front.png`. Used by the build modal's track tabs.
 *  Never throws (see header — falls back to `DEFAULT_LEADER_SLUG`; `fileName`'s extension is
 *  swapped for the `-front.png` suffix, whatever the source extension was). */
export function buildingMarkerFrontArt(leaderSlug: string | undefined, fileName: string): string {
  const stem = fileName.replace(/\.[^./]+$/, '')
  return `/assets/markers/buildings/${resolveLeaderSlug(leaderSlug)}/${stem}-front.png`
}

// --- module markers, copied per leader (doc 09 §3.3/§3.4) ---
//
// RAW two-sided scans, same `main/<race>/<leader>/marker/modules/*.jpg` family `base.jpg`
// (`baseMarkerAssets.ts`) already comes from — confirmed two-sided by actually decoding pixels,
// NOT assumed from the file size (see `moduleMarkerIcons.ts`'s trailing doc comment for the full
// measurement). Unlike the building markers, no processed `-front.png` is produced yet for this
// family (that needs its own per-leader hand-measurement pass, flagged in that same comment) —
// these resolvers only cover the raw copy, mirroring `buildingMarkerArt`'s own raw-copy-first
// history (its `buildingMarkerFrontArt` sibling was added in a LATER pass, iteration 4 Stream A).

/** `leader`'s race-appropriate module-marker filenames, in `MODULE_TYPES` order, skipping any
 *  type that race prints no art for (currently only Zerg's Supply module — `moduleMarkerFile`'s
 *  own `MOD-BG-020` exception, not duplicated here). */
export function moduleMarkerFilesForLeader(leader: LeaderSlug): readonly string[] {
  const race = RACE_BY_SLUG[leader]
  return MODULE_TYPES.map((type) => moduleMarkerFile(race, type)).filter((file) => file !== '')
}

/** Module markers whose source file on disk doesn't carry the public `.jpg` name, keyed
 *  `<leader>|<public fileName>`. Aldaris's Offensive module ships only as a `.png`;
 *  `scripts/prep-assets.mjs` re-encodes it to the public `.jpg` so every leader keeps the same
 *  public filename. */
const MODULE_MARKER_SOURCE_OVERRIDE: Readonly<Record<string, string>> = {
  'aldaris|offensivemodule.jpg': 'offensivemodule.png',
}

/** The source file `scripts/prep-assets.mjs` copies for `leader`'s `fileName` module marker
 *  (e.g. `moduleMarkerSourceFile('aldaris', 'goldmodule.jpg')`). */
export function moduleMarkerSourceFile(leader: LeaderSlug, fileName: string): string {
  const sourceName = MODULE_MARKER_SOURCE_OVERRIDE[`${leader}|${fileName}`] ?? fileName
  return `main/${BUILD_ASSET_LEADER_DIR[leader]}/marker/modules/${sourceName}`
}

/** `(leaderSlug, fileName)` -> the public asset path `scripts/prep-assets.mjs` copies that module
 *  marker to (e.g. `moduleMarkerArt('aldaris', 'goldmodule.jpg')` ->
 *  `/assets/markers/modules/aldaris/goldmodule.jpg`). Never throws (see header — an unrecognized/
 *  empty `leaderSlug` falls back to `DEFAULT_LEADER_SLUG`; `fileName` is passed through as-is). */
export function moduleMarkerArt(leaderSlug: string | undefined, fileName: string): string {
  return `/assets/markers/modules/${resolveLeaderSlug(leaderSlug)}/${fileName}`
}

/** `(leaderSlug, fileName)` -> the public path of that module marker's PROCESSED front-face-only
 *  icon (doc `10-known-limitations.md`'s "module/base marker art needs its own crop pass", closed
 *  by `moduleBaseFrontCrop.ts`'s hand-verified crop table — see that module's header for the full
 *  measurement). Mirrors `buildingMarkerFrontArt` exactly: back face + colour bar dropped, trimmed
 *  to content bbox, background-keyed to alpha, resized to fit 512x512 — e.g.
 *  `moduleMarkerFrontArt('aldaris', 'goldmodule.jpg')` ->
 *  `/assets/markers/modules/aldaris/goldmodule-front.png`. Never throws (falls back to
 *  `DEFAULT_LEADER_SLUG`), but this resolver alone does NOT guarantee the processed file actually
 *  exists — a caller that needs to know that should check `moduleBaseFrontCropRect(leader,
 *  fileName)` first (`undefined` there means `prep-assets.mjs` never produced this path, and the
 *  caller should fall back to `moduleMarkerArt`'s raw scan instead — see `BuildingModal.tsx`). */
export function moduleMarkerFrontArt(leaderSlug: string | undefined, fileName: string): string {
  const stem = fileName.replace(/\.[^./]+$/, '')
  return `/assets/markers/modules/${resolveLeaderSlug(leaderSlug)}/${stem}-front.png`
}

// --- shared resource-cost marker (no per-leader/per-race variant) ---

/** The source file `scripts/prep-assets.mjs` copies for the shared resource-cost marker strip. */
export const RESOURCE_COST_MARKERS_SOURCE_FILE = 'main/shared/marker/planetary/resources/resourcemarkers.jpg'

/** The public asset path the shared resource-cost marker strip (crystal/gas price icons) is
 *  copied to — one file, shared by every leader/race, so this is a constant, not a resolver. */
export const RESOURCE_COST_MARKERS_ART = '/assets/markers/planetary/resources/resourcemarkers.jpg'
