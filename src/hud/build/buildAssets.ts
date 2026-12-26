/**
 * Pure asset-path helpers for the upcoming building/construction modal's marker art. This module
 * only resolves paths (+ supplies the source lists `scripts/prep-assets.mjs` copies from) — the
 * modal component itself is built separately.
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
  protoss: [
    'gate2.jpg',
    'gate3.jpg',
    'robo1.jpg',
    'robo2.jpg',
    'stargate1.jpg',
    'stargate2.jpg',
    'stargate3.jpg',
  ],
  zerg: [
    'queensnest1.jpg',
    'queensnest2.jpg',
    'spawningpool2.jpg',
    'spawningpool3.jpg',
    'spire1.jpg',
    'spire2.jpg',
  ],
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

/**
 * `(leaderSlug, fileName)` -> the public asset path `scripts/prep-assets.mjs` copies that
 * building marker to (e.g. `buildingMarkerArt('aldaris', 'gate2.jpg')` ->
 * `/assets/markers/buildings/aldaris/gate2.jpg`). Never throws.
 */
export function buildingMarkerArt(leaderSlug: string | undefined, fileName: string): string {
  return `/assets/markers/buildings/${resolveLeaderSlug(leaderSlug)}/${fileName}`
}

// processed icons ---
//
// They are NOT icons: the worker file is a marker blob plus a stray print-reference swatch, and
// the building files are a colour bar + TWO stacked trapezoid faces (front + back).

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

/**
 * `(leaderSlug, fileName)` -> the public path of that building marker's PROCESSED
 * front-face-only icon (the colour bar dropped, the back face cropped away, trimmed +
 * background-keyed + resized to fit 512x512) — e.g. `buildingMarkerFrontArt('aldaris',
 * 'gate3.jpg')` -> `/assets/markers/buildings/aldaris/gate3-front.png`. Used by the build
 * modal's track tabs.
 */
export function buildingMarkerFrontArt(leaderSlug: string | undefined, fileName: string): string {
  const stem = fileName.replace(/\.[^./]+$/, '')
  return `/assets/markers/buildings/${resolveLeaderSlug(leaderSlug)}/${stem}-front.png`
}

// module markers, copied per leader ---
//
// RAW two-sided scans, same `main/<race>/<leader>/marker/modules/*.jpg` family `base.jpg`
// (`baseMarkerAssets.ts`) already comes from — confirmed two-sided by actually decoding pixels,
// NOT assumed from the file size.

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

/**
 * `(leaderSlug, fileName)` -> the public path of that module marker's PROCESSED front-face-only
 * icon. Mirrors `buildingMarkerFrontArt` exactly: back face + colour bar dropped, trimmed to
 * content bbox, background-keyed to alpha, resized to fit 512x512 — e.g.
 * `moduleMarkerFrontArt('aldaris', 'goldmodule.jpg')` ->
 * `/assets/markers/modules/aldaris/goldmodule-front.png`.
 */
export function moduleMarkerFrontArt(leaderSlug: string | undefined, fileName: string): string {
  const stem = fileName.replace(/\.[^./]+$/, '')
  return `/assets/markers/modules/${resolveLeaderSlug(leaderSlug)}/${stem}-front.png`
}

// --- shared resource-cost marker (no per-leader/per-race variant) ---

/** The source file `scripts/prep-assets.mjs` copies for the shared resource-cost marker strip. */
export const RESOURCE_COST_MARKERS_SOURCE_FILE =
  'main/shared/marker/planetary/resources/resourcemarkers.jpg'

/** The public asset path the shared resource-cost marker strip (crystal/gas price icons) is
 *  copied to — one file, shared by every leader/race, so this is a constant, not a resolver. */
export const RESOURCE_COST_MARKERS_ART = '/assets/markers/planetary/resources/resourcemarkers.jpg'
