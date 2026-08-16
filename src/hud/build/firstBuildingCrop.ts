/**
 * [Iteration 16, player cards] The one building tile in this game that has no marker art, and where
 * it comes from instead.
 *
 * ## The gap
 *
 * Every race's FIRST building track opens at stage 1 — Barracks / Gateway / Spawning Pool — and
 * that building is INSTALLED FOR FREE at faction choice (`SetupApplier.applyFactionChosen` seeds
 * `buildingLevels: {FIRST: 1}`). It is never purchased, so the box never printed a placeable marker
 * for it: there is no `barracks1.jpg` / `gate1.jpg` / `spawningpool1.jpg` anywhere in the asset
 * tree (verified across `assets/main/**`, `assets/!New/**` and `assets/old-replaced/**`), and
 * `buildTrackIcons.ts`'s `buildingMarkerFileForLevel` correctly returns `''` for it.
 *
 * Nothing in the UI needed that art before: the Build overlay and the Inventory both show the NEXT
 * PURCHASABLE level (`buildingsModulesRoster.ts`'s `builtLevel + 1`), so a fresh player's Buildings
 * page shows Barracks **2**. The player card is the first surface that has to render what a player
 * HAS, which for that track is stage 1 for most of a real game.
 *
 * ## Where the art actually is
 *
 * On the faction sheet. Each `playarea-<leader>.jpg` prints the three building bays across the top,
 * and the FIRST bay is not an empty slot like the other two — it has the stage-1 building drawn
 * into it, with its own stage badge. That is the printed, correct, in-game depiction of exactly the
 * building this tile needs, so this module records where it sits and `scripts/prep-assets.mjs`
 * crops it out into the SAME `markers/buildings/<leader>/<stem>1-front.png` namespace every other
 * building tile already resolves through. Consumers therefore need to know nothing about any of
 * this — `buildingTileFileForLevel` returns a filename and `buildingMarkerFrontArt` turns it into a
 * path, exactly as for stages 2 and 3.
 *
 * ## The table
 *
 * PROPORTIONAL rects (fractions of the source image's own width/height), not pixels, because the
 * six sheets are not one size: four are ~6600×5050 scans and two (`aldaris`, `theovermind`) are
 * 1024×1024 letterboxed reductions with a coloured band above the sheet. A pixel table would need
 * two unrelated coordinate systems; a proportional one needs one, and survives a re-scan at a
 * different resolution.
 *
 * Hand-measured per leader, each crop rendered and eyeballed before being written down — the same
 * discipline `moduleBaseFrontCrop.ts` and `BUILDING_FRONT_OVERRIDE` follow, and for the same
 * reason: this repo has been burned three times by a generalized detector producing a silently
 * WRONG crop rather than a loud failure. The three races' sheets genuinely disagree on layout (the
 * terran bays sit left, the protoss ones are pushed right by the Archon panel, the zerg ones are
 * trapezoids further right again), and the two 1024×1024 sheets disagree with their own same-race
 * siblings on the vertical offset, so all six entries are independent measurements.
 */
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
 * The measured first-bay rect per leader. See this module's header for how these were taken and why
 * they are proportional.
 *
 * ⚠️ WHAT THESE FRAME, AND WHY IT MATTERS — the first cut got this wrong and the maintainer caught
 * it ("Barrack & Gateway assets are cropped wrong"). The tile these feed sits directly above that
 * track's own stage-2 and stage-3 markers in the card's Buildings column, and those are the PRINTED
 * marker's front face: a WIDE TRAPEZOID, about 2:1, holding the building over a shelf. A stage-1
 * crop framed any other way does not read as the same object at an earlier stage — it reads as a
 * different kind of thing. The first cut took only the bay's inner panel, which came out portrait
 * (~1.3:1) and boxy, and the column looked like one screenshot stacked on two markers.
 *
 * So each rect frames the WHOLE first bay — its coloured outer frame, the building, and the shelf
 * below it — at roughly the printed markers' own proportions (measured: terran 2.02, protoss 1.69,
 * zerg 1.94). Every one was rendered side by side against that leader's own stage-2 marker before
 * being written down; that comparison, not the numbers, is the acceptance test.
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
 * than copying. The first two attempts both got the CONTENT roughly right and the FORM wrong,
 * because the faction sheet and the printed marker are not the same kind of picture:
 *
 *     measured, real markers:   aspect 2.21-2.22, opaque fraction 0.65-0.66  (a trapezoid on alpha)
 *     measured, my stage-1:     aspect 1.70-2.02, opaque fraction 1.00       (a solid rectangle)
 *
 * A rectangle of faction-sheet stacked above two trapezoids on transparency does not read as the
 * same object at an earlier stage, however well the building inside it is framed — which is exactly
 * the maintainer's *"look at the other building assets and see what the differences between them
 * is, it should be mostly exactly the same"*.
 *
 * So the stage-1 tile is now given the stage-2 marker's own alpha as a mask, and resized to that
 * marker's exact dimensions. Same shape, same aspect, same transparency, same rendered size — the
 * two differ only in the pixels inside the trapezoid, which is the whole point. Using each race's
 * OWN stage-2 marker (rather than one shared mask) costs nothing and keeps a race whose printed
 * trapezoid differs from another's honest.
 *
 * Stage 2 of the FIRST track specifically: it is the same building one stage on, so its printed
 * outline is the one a stage-1 marker would have had if the box had shipped one.
 */
export function firstBuildingMaskArt(leader: LeaderSlug): string {
  const stem = FIRST_TRACK_STEM[RACE_BY_SLUG[leader]]
  return `/assets/markers/buildings/${leader}/${stem}2-front.png`
}
