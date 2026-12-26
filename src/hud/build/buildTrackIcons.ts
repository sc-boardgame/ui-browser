/**
 * Pure mapping from a building track's printed name to the building-marker jpg for a specific
 * level: the Buildings page needs the marker for the LEVEL actually on offer (`legal-commands`'
 * `PurchaseBuildingOrModule`), not just the track's highest tier.
 */
import { RACE_BUILDING_MARKER_FILES } from './buildAssets.ts'
import { FIRST_TRACK_STEM, firstTrackStage1File } from './firstBuildingCrop.ts'
import type { Race } from '../../engine/types'

/** Printed building name -> `{ race, stem }`, the per-(building, level) file-naming key. */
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
 * chiefly a `BuildingType.FIRST`-track level 1 (Barracks/Gateway/Spawning Pool): that building
 * is pre-installed for free at faction choice (`SetupApplier.applyFactionChosen`) and never
 * actually purchased via `PurchaseBuildingOrModule`, so no marker art was ever printed for it.
 */
export function buildingMarkerFileForLevel(buildingName: string, level: number): string {
  const entry = BUILDING_MARKER_STEM[buildingName]
  if (!entry) return ''
  const file = `${entry.stem}${level}.jpg`
  return RACE_BUILDING_MARKER_FILES[entry.race].includes(file) ? file : ''
}

/**
 * `(buildingName, level)` -> the filename for a flat 2D TILE of that building at that level,
 * resolved through `buildingMarkerFrontArt`.
 */
export function buildingTileFileForLevel(buildingName: string, level: number): string {
  const direct = buildingMarkerFileForLevel(buildingName, level)
  if (direct !== '') return direct
  const entry = BUILDING_MARKER_STEM[buildingName]
  if (!entry || level !== 1) return ''
  return entry.stem === FIRST_TRACK_STEM[entry.race] ? firstTrackStage1File(entry.race) : ''
}
