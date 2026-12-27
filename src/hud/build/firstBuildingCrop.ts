/** The one building tile in this game that has no marker art, and where it comes from instead. */
import { RACE_BY_SLUG } from '../../state/factions.ts'
import type { LeaderSlug } from '../../state/factions.ts'
import type { Race } from '../../engine/types'
import { BUILD_ASSET_LEADER_DIR } from './buildAssets.ts'

/** Each race's FIRST track's marker-file stem — the same stems `buildTrackIcons.ts`'s
 *  `BUILDING_MARKER_STEM` records for stages 2/3, restated here for the ONE stage that table can't
 *  resolve. Kept keyed by race (not by leader) for the same reason `RACE_BUILDING_MARKER_FILES` is:
 *  the filenames are identical within a race, only the pixels differ. */
export const FIRST_TRACK_STEM: Readonly<Record<Race, string>> = {
  terran: 'barracks',
  protoss: 'gate',
  zerg: 'spawningpool',
}

/** The stage-1 marker FILENAME this module synthesizes for a race — e.g. `'barracks1.jpg'`. The
 *  `.jpg` extension is nominal: no such source jpg exists, and only the derived `-front.png`
 *  (`buildingMarkerFrontArt`) is ever produced. Spelled with the extension anyway so it flows
 *  through `buildingMarkerFrontArt`'s existing stem-swap unchanged. */
export function firstTrackStage1File(race: Race): string {
  return `${FIRST_TRACK_STEM[race]}1.jpg`
}

/** `leader` -> the faction sheet `scripts/prep-assets.mjs` crops that leader's stage-1 FIRST-track
 *  building out of. */
export function firstBuildingSourceFile(leader: LeaderSlug): string {
  return `main/${BUILD_ASSET_LEADER_DIR[leader]}/playarea-${leader}.jpg`
}

/** `leader` -> the public path `scripts/prep-assets.mjs` writes that crop to. Deliberately inside
 *  the EXISTING `markers/buildings/<leader>/` namespace, under the same `<stem><level>-front.png`
 *  name `buildingMarkerFrontArt` composes, so no consumer needs a special case for stage 1. */
export function firstBuildingArtPath(leader: LeaderSlug): string {
  const stem = FIRST_TRACK_STEM[RACE_BY_SLUG[leader]]
  return `/assets/markers/buildings/${leader}/${stem}1-front.png`
}
