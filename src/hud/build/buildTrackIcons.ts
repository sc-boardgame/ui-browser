/**
 * Pure mapping from a building track's printed name to the building-marker jpg that represents it
 * in the build modal's tabs (the top-level "which of my three tracks" selector). The filenames are
 * the level-3 (or highest available) marker art for each of the nine base-game buildings across
 * the three races, per the feature brief — resolved to a public asset path by
 * `buildAssets.ts`'s `buildingMarkerArt(leaderSlug, fileName)` at render time.
 *
 * Kept as a pure, tested lookup (not inlined in the component) so the track→icon contract can't
 * silently drift: `buildTrackIcons.test.ts` pins every known building name to its file. Total and
 * never throws — an unrecognized building name returns `''` (the component then falls back to the
 * track's text label rather than requesting a broken image path), matching this codebase's
 * degrade-gracefully convention.
 *
 * `buildingMarkerFileForLevel` (doc `09-build-overlay-step-flow.md` §3.2) is the level-aware
 * sibling this map's single-icon lookup can't serve: the Buildings page needs the marker for the
 * LEVEL actually on offer (`legal-commands`' `PurchaseBuildingOrModule`), not just the track's
 * highest tier. The on-disk filenames are stem+level (e.g. `barracks2.jpg`, `barracks3.jpg`) and
 * the stem is genuinely NOT derivable from the printed name — `Robotics Bay -> robo` (not
 * `roboticsbay`) already proves that above, and `Queen's Nest -> queensnest` / `Spawning Pool ->
 * spawningpool` / `Gateway -> gate` are three more — so `BUILDING_MARKER_STEM` below is a
 * hand-verified table (cross-checked against `RACE_BUILDING_MARKER_FILES`, itself verified with
 * `ls` per `buildAssets.ts`'s own header, and against `on-disk existence in
 * `buildTrackIcons.test.ts`).
 */
import { RACE_BUILDING_MARKER_FILES } from './buildAssets.ts'
import type { Race } from '../../engine/types'

/** Printed building name (`BuildingTrack.buildingName`) -> its marker jpg filename under
 *  `marker/buildings/` (resolved to a path via `buildingMarkerArt`). Covers all nine base-game
 *  track buildings (three per race). */
const BUILDING_MARKER_FILE: Readonly<Record<string, string>> = {
  // terran
  Barracks: 'barracks3.jpg',
  Factory: 'factory3.jpg',
  Starport: 'starport3.jpg',
  // protoss
  Gateway: 'gate3.jpg',
  'Robotics Bay': 'robo2.jpg',
  Stargate: 'stargate3.jpg',
  // zerg
  'Spawning Pool': 'spawningpool3.jpg',
  "Queen's Nest": 'queensnest2.jpg',
  Spire: 'spire2.jpg',
}

/** `buildingName` -> its building-marker jpg filename, or `''` when unrecognized (never throws —
 *  the caller falls back to a text label for an empty result). */
export function buildingMarkerFile(buildingName: string): string {
  return BUILDING_MARKER_FILE[buildingName] ?? ''
}

/**
 * Printed building name -> `{ race, stem }`, the per-(building, level) file-naming key. Hand-
 * verified against the actual source tree (`ls assets/main/<race>/<leader>/marker/buildings/`, one
 * leader per race — filenames are identical across a race's two leaders, only the pixel content
 * differs, per `buildAssets.ts`'s own header):
 *
 * ```
 * terran/jimraynor/marker/buildings/    barracks{2,3} factory{1,2,3} starport{1,2,3}
 * protoss/aldaris/marker/buildings/     gate{2,3} robo{1,2} stargate{1,2,3}
 * zerg/theovermind/marker/buildings/    queensnest{1,2} spawningpool{2,3} spire{1,2}
 * ```
 *
 * None of the nine stems is a mechanical transform of the printed name (`Robotics Bay -> robo`,
 * `Queen's Nest -> queensnest`, `Spawning Pool -> spawningpool`, `Gateway -> gate` are the four
 * that prove it) — this table is the one place that mapping is spelled out.
 */
const BUILDING_MARKER_STEM: Readonly<Record<string, { race: Race; stem: string }>> = {
  // terran
  Barracks: { race: 'terran', stem: 'barracks' },
  Factory: { race: 'terran', stem: 'factory' },
  Starport: { race: 'terran', stem: 'starport' },
  // protoss
  Gateway: { race: 'protoss', stem: 'gate' },
  'Robotics Bay': { race: 'protoss', stem: 'robo' },
  Stargate: { race: 'protoss', stem: 'stargate' },
  // zerg
  'Spawning Pool': { race: 'zerg', stem: 'spawningpool' },
  "Queen's Nest": { race: 'zerg', stem: 'queensnest' },
  Spire: { race: 'zerg', stem: 'spire' },
}

/**
 * `(buildingName, level)` -> the building-marker jpg filename for that EXACT level, or `''` when
 * either the building name is unrecognized or that (building, level) has no marker art on disk —
 * chiefly a `BuildingType.FIRST`-track level 1 (Barracks/Gateway/Spawning Pool): that building is
 * pre-installed for free at faction choice (`SetupApplier.applyFactionChosen`) and never actually
 * purchased via `PurchaseBuildingOrModule`, so no marker art was ever printed for it. Never
 * throws — the caller falls back to the track's text label for an empty result, the same
 * degrade-gracefully shape `buildingMarkerFile` already has. Cross-checked against
 * `RACE_BUILDING_MARKER_FILES` (never assumes a `stem+level` file exists) rather than assuming
 * every level in [1, 3] resolves.
 */
export function buildingMarkerFileForLevel(buildingName: string, level: number): string {
  const entry = BUILDING_MARKER_STEM[buildingName]
  if (!entry) return ''
  const file = `${entry.stem}${level}.jpg`
  return RACE_BUILDING_MARKER_FILES[entry.race].includes(file) ? file : ''
}
