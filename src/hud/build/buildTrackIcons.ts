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
 */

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
