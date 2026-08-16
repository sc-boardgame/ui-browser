/**
 * Pure mapping from a building track's printed name to the building-marker jpg for a specific
 * level (`buildingMarkerFileForLevel`, doc `09-build-overlay-step-flow.md` §3.2): the Buildings
 * page needs the marker for the LEVEL actually on offer (`legal-commands`'
 * `PurchaseBuildingOrModule`), not just the track's highest tier. The on-disk filenames are
 * stem+level (e.g. `barracks2.jpg`, `barracks3.jpg`) and the stem is genuinely NOT derivable from
 * the printed name — `Robotics Bay -> robo` (not `roboticsbay`) already proves that, and `Queen's
 * Nest -> queensnest` / `Spawning Pool -> spawningpool` / `Gateway -> gate` are three more — so
 * `BUILDING_MARKER_STEM` below is a hand-verified table (cross-checked against
 * `RACE_BUILDING_MARKER_FILES`, itself verified with `ls` per `buildAssets.ts`'s own header, and
 * against on-disk existence in `buildTrackIcons.test.ts`).
 */
import { RACE_BUILDING_MARKER_FILES } from './buildAssets.ts'
import { FIRST_TRACK_STEM, firstTrackStage1File } from './firstBuildingCrop.ts'
import type { Race } from '../../engine/types'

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
 * throws — the caller falls back to the track's text label for an empty result. Cross-checked
 * against
 * `RACE_BUILDING_MARKER_FILES` (never assumes a `stem+level` file exists) rather than assuming
 * every level in [1, 3] resolves.
 */
export function buildingMarkerFileForLevel(buildingName: string, level: number): string {
  const entry = BUILDING_MARKER_STEM[buildingName]
  if (!entry) return ''
  const file = `${entry.stem}${level}.jpg`
  return RACE_BUILDING_MARKER_FILES[entry.race].includes(file) ? file : ''
}

/**
 * [Iteration 16] `(buildingName, level)` -> the filename for a flat 2D TILE of that building at that
 * level, resolved through `buildingMarkerFrontArt`. Same answer as `buildingMarkerFileForLevel`
 * above, plus the one case that function correctly cannot answer: a FIRST-track stage 1 (Barracks /
 * Gateway / Spawning Pool), for which the box printed no placeable marker at all — it is the free
 * starting building. `firstBuildingCrop.ts` synthesizes that tile from the leader's faction sheet,
 * into the same `<stem>1-front.png` name; see that module's header for the whole story.
 *
 * **Only the derived `-front.png` exists for a stage-1 FIRST file** — there is no raw jpg behind it.
 * A caller must therefore pair this with `buildingMarkerFrontArt`, never `buildingMarkerArt`, which
 * is why this is a separate function rather than a widening of the one above: the existing callers
 * of that one (the 3D staging marker in `buildModels.tsx`, `StagingCanvas`) resolve the RAW scan and
 * would 404 on a stage-1 file. They are never handed one in practice (a level-1 FIRST building is
 * never purchasable, so it never appears in a `legal` offer), and keeping the two functions apart
 * means that stays true by construction rather than by luck.
 *
 * Returns `''` for an unrecognized building name or a (name, level) with no art either way.
 */
export function buildingTileFileForLevel(buildingName: string, level: number): string {
  const direct = buildingMarkerFileForLevel(buildingName, level)
  if (direct !== '') return direct
  const entry = BUILDING_MARKER_STEM[buildingName]
  if (!entry || level !== 1) return ''
  return entry.stem === FIRST_TRACK_STEM[entry.race] ? firstTrackStage1File(entry.race) : ''
}
