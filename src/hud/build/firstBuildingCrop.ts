/** The one building tile in this game that has no marker art, and where it comes from instead. */
import { RACE_BY_SLUG } from '../../state/factions.ts'
import type { LeaderSlug } from '../../state/factions.ts'
import type { Race } from '../../engine/types'
import { BUILD_ASSET_LEADER_DIR } from './buildAssets.ts'

/** A crop rectangle as fractions of the source image's own width/height, `[0, 1]` each. */
export interface FirstBuildingCropRect {
  x0: number
  y0: number
  x1: number
  y1: number
}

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

/**
 * The measured first-bay rect per leader.
 *
 * The first cut took only the bay's inner panel, which came out portrait (~1.3:1) and boxy, and
 * the column looked like one screenshot stacked on two markers.
 */
export const FIRST_BUILDING_CROP: Readonly<Record<LeaderSlug, FirstBuildingCropRect>> = {
  // Terran: bays sit at the far left of the sheet; both leaders' sheets are the same layout at
  // ~6550×5025 and ~6600×5055, so the same fractions serve both.
  arcturusmengsk: { x0: 0.0886, y0: 0.2439, x1: 0.3686, y1: 0.4246 },
  jimraynor: { x0: 0.0886, y0: 0.2439, x1: 0.3686, y1: 0.4246 },
  // Protoss: the left-hand Archon/Dark-Archon panel pushes the bays right. `aldaris`'s sheet is a
  // 1024×1024 letterboxed reduction with a yellow band above it, so its vertical offset is its own
  // measurement and deliberately does NOT match `tassadar`'s.
  tassadar: { x0: 0.2143, y0: 0.2416, x1: 0.4571, y1: 0.429 },
  aldaris: { x0: 0.2143, y0: 0.4286, x1: 0.4571, y1: 0.572 },
  // Zerg: trapezoid bays, further right again. `theovermind`'s sheet is the second 1024×1024
  // letterboxed reduction (green band above), hence its own vertical offset.
  queenofblades: { x0: 0.2857, y0: 0.2486, x1: 0.4929, y1: 0.388 },
  theovermind: { x0: 0.2857, y0: 0.4186, x1: 0.4929, y1: 0.525 },
}

/** `leader` -> that leader's measured first-bay crop. Total: every base-game leader has an entry,
 *  asserted exhaustively by `firstBuildingCrop.test.ts`. */
export function firstBuildingCropRect(leader: LeaderSlug): FirstBuildingCropRect {
  return FIRST_BUILDING_CROP[leader]
}

/** `leader` -> the public path `scripts/prep-assets.mjs` writes that crop to. Deliberately inside
 *  the EXISTING `markers/buildings/<leader>/` namespace, under the same `<stem><level>-front.png`
 *  name `buildingMarkerFrontArt` composes, so no consumer needs a special case for stage 1. */
export function firstBuildingArtPath(leader: LeaderSlug): string {
  const stem = FIRST_TRACK_STEM[RACE_BY_SLUG[leader]]
  return `/assets/markers/buildings/${leader}/${stem}1-front.png`
}

/**
 * `leader` -> the already-processed STAGE 2 marker of that same building, whose alpha channel is
 * used as the stage-1 tile's SHAPE.
 *
 * ⚠️ This is the fix for the second "cropped wrong" report, and it is worth understanding rather
 * than copying.
 */
export function firstBuildingMaskArt(leader: LeaderSlug): string {
  const stem = FIRST_TRACK_STEM[RACE_BY_SLUG[leader]]
  return `/assets/markers/buildings/${leader}/${stem}2-front.png`
}
