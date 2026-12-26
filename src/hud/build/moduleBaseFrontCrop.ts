/**
 * Hand-verified per-(leader, file) FRONT-FACE crop table for the module-marker and base-marker
 * scans (`marker/modules/*.jpg`, including `base.jpg` — `baseMarkerAssets.ts`) — the flat
 * `<ImageTile>` companion to `scripts/buildArtCrop.mjs`'s `BUILDING_FRONT_OVERRIDE` for
 * buildings, closing the gap `moduleMarkerIcons.ts`'s trailing doc comment and
 * `docs/design/ui-design/10-known-limitations.md`'s "module/base marker art needs its own crop
 * pass" entry both flag: the Buildings/Modules and Base pages' flat purchase tiles used to show
 * the raw, uncropped, two-sided scan (a doubled-looking square-then-hexagon image), because
 * `buildArtCrop.mjs`'s existing seam detector is tuned for the building markers' near-BLACK gap
 * and does not fire on this family's seam — a leader's own colour-bar hue, not black (measured
 * luminance ~28-97 depending on leader, never remotely close to `SEAM_LUMINANCE_THRESHOLD`'s
 * 16).
 */
import type { LeaderSlug } from '../../state/factions.ts'

export interface ModuleBaseFrontCropEntry {
  /** Which leader's copy of `fileName` this entry describes (module/base art is per-LEADER, not
   *  shared within a race like the building markers — see `buildAssets.ts`'s header). */
  leader: LeaderSlug
  /** `marker/modules/<fileName>` under that leader's asset dir — one of
   *  `moduleMarkerFilesForLeader(leader)`'s entries, or `'base.jpg'`. */
  fileName: string
  /** The real source image's height in pixels, AS MEASURED (`sharp(...).metadata()`) — asserted
   *  against the actual file at prep-assets time and by this module's own test, so a source-asset
   *  change that invalidates `top`/`height` below fails loudly instead of silently mis-cropping. */
  sourceHeight: number
  /** Row the FRONT (upper/square/"landed") band starts at, in the source file's own pixel space
   *  (i.e. already scaled for `jimraynor/airsupportmodule.jpg`'s 2048-tall outlier — see header). */
  top: number
  /** Height of the FRONT band, same pixel space as `top`. */
  height: number
}

// Measured 2026-07-26 against every module/base file `RACE_BUILDING`-equivalent coverage
// requires: `moduleMarkerFilesForLeader(leader)` (the three base-game `ModuleType`s, skipping
// Zerg's absent Supply module) plus `'base.jpg'`, for all six leaders — 22 files total, matching
// this table's entry count exactly (`moduleBaseFrontCrop.test.ts` pins that count).
export const MODULE_BASE_FRONT_CROP: readonly ModuleBaseFrontCropEntry[] = [
  // --- terran: arcturusmengsk (border luminance ~41.1) ---
  {
    leader: 'arcturusmengsk',
    fileName: 'supplymodule.jpg',
    sourceHeight: 1024,
    top: 65,
    height: 449,
  },
  {
    leader: 'arcturusmengsk',
    fileName: 'airsupportmodule.jpg',
    sourceHeight: 1024,
    top: 65,
    height: 449,
  },
  {
    leader: 'arcturusmengsk',
    fileName: 'goldmodule.jpg',
    sourceHeight: 1024,
    top: 65,
    height: 449,
  },
  {
    leader: 'arcturusmengsk',
    fileName: 'defensivemodule.jpg',
    sourceHeight: 1024,
    top: 65,
    height: 449,
  },
  {
    leader: 'arcturusmengsk',
    fileName: 'assistmodule.jpg',
    sourceHeight: 1024,
    top: 65,
    height: 449,
  },
  {
    leader: 'arcturusmengsk',
    fileName: 'offensivemodule.jpg',
    sourceHeight: 1024,
    top: 65,
    height: 449,
  },
  { leader: 'arcturusmengsk', fileName: 'base.jpg', sourceHeight: 1024, top: 64, height: 450 },

  // --- terran: jimraynor (border luminance ~28.3) — airsupportmodule.jpg is the 2048 outlier ---
  { leader: 'jimraynor', fileName: 'supplymodule.jpg', sourceHeight: 1024, top: 64, height: 449 },
  {
    leader: 'jimraynor',
    fileName: 'airsupportmodule.jpg',
    sourceHeight: 2048,
    top: 130,
    height: 897,
  },
  { leader: 'jimraynor', fileName: 'goldmodule.jpg', sourceHeight: 1024, top: 64, height: 449 },
  {
    leader: 'jimraynor',
    fileName: 'defensivemodule.jpg',
    sourceHeight: 1024,
    top: 64,
    height: 449,
  },
  { leader: 'jimraynor', fileName: 'assistmodule.jpg', sourceHeight: 1024, top: 64, height: 449 },
  {
    leader: 'jimraynor',
    fileName: 'offensivemodule.jpg',
    sourceHeight: 1024,
    top: 64,
    height: 449,
  },
  { leader: 'jimraynor', fileName: 'base.jpg', sourceHeight: 1024, top: 64, height: 449 },

  // --- protoss: aldaris (border luminance ~94.0) ---
  { leader: 'aldaris', fileName: 'supplymodule.jpg', sourceHeight: 1024, top: 63, height: 452 },
  { leader: 'aldaris', fileName: 'airsupportmodule.jpg', sourceHeight: 1024, top: 63, height: 452 },
  { leader: 'aldaris', fileName: 'goldmodule.jpg', sourceHeight: 1024, top: 63, height: 452 },
  { leader: 'aldaris', fileName: 'defensivemodule.jpg', sourceHeight: 1024, top: 63, height: 452 },
  { leader: 'aldaris', fileName: 'assistmodule.jpg', sourceHeight: 1024, top: 63, height: 452 },
  { leader: 'aldaris', fileName: 'offensivemodule.jpg', sourceHeight: 1024, top: 63, height: 452 },
  { leader: 'aldaris', fileName: 'base.jpg', sourceHeight: 1024, top: 63, height: 452 },

  // --- protoss: tassadar (border luminance ~97.1) ---
  { leader: 'tassadar', fileName: 'supplymodule.jpg', sourceHeight: 1024, top: 63, height: 451 },
  {
    leader: 'tassadar',
    fileName: 'airsupportmodule.jpg',
    sourceHeight: 1024,
    top: 63,
    height: 451,
  },
  { leader: 'tassadar', fileName: 'goldmodule.jpg', sourceHeight: 1024, top: 63, height: 450 },
  { leader: 'tassadar', fileName: 'defensivemodule.jpg', sourceHeight: 1024, top: 63, height: 450 },
  { leader: 'tassadar', fileName: 'assistmodule.jpg', sourceHeight: 1024, top: 63, height: 450 },
  { leader: 'tassadar', fileName: 'offensivemodule.jpg', sourceHeight: 1024, top: 63, height: 450 },
  { leader: 'tassadar', fileName: 'base.jpg', sourceHeight: 1024, top: 63, height: 452 },

  // --- zerg: queenofblades (border luminance ~36.7) — no supplymodule.jpg (MOD-BG-020) ---
  {
    leader: 'queenofblades',
    fileName: 'airsupportmodule.jpg',
    sourceHeight: 1024,
    top: 63,
    height: 452,
  },
  { leader: 'queenofblades', fileName: 'goldmodule.jpg', sourceHeight: 1024, top: 63, height: 452 },
  {
    leader: 'queenofblades',
    fileName: 'defensivemodule.jpg',
    sourceHeight: 1024,
    top: 63,
    height: 452,
  },
  {
    leader: 'queenofblades',
    fileName: 'assistmodule.jpg',
    sourceHeight: 1024,
    top: 63,
    height: 452,
  },
  {
    leader: 'queenofblades',
    fileName: 'offensivemodule.jpg',
    sourceHeight: 1024,
    top: 63,
    height: 452,
  },
  { leader: 'queenofblades', fileName: 'base.jpg', sourceHeight: 1024, top: 63, height: 452 },

  // --- zerg: theovermind (border luminance ~78.9) — no supplymodule.jpg (MOD-BG-020) ---
  {
    leader: 'theovermind',
    fileName: 'airsupportmodule.jpg',
    sourceHeight: 1024,
    top: 63,
    height: 450,
  },
  { leader: 'theovermind', fileName: 'goldmodule.jpg', sourceHeight: 1024, top: 63, height: 450 },
  {
    leader: 'theovermind',
    fileName: 'defensivemodule.jpg',
    sourceHeight: 1024,
    top: 63,
    height: 450,
  },
  { leader: 'theovermind', fileName: 'assistmodule.jpg', sourceHeight: 1024, top: 63, height: 450 },
  {
    leader: 'theovermind',
    fileName: 'offensivemodule.jpg',
    sourceHeight: 1024,
    top: 63,
    height: 450,
  },
  { leader: 'theovermind', fileName: 'base.jpg', sourceHeight: 1024, top: 63, height: 450 },
] as const

const BY_LEADER_FILE: ReadonlyMap<string, ModuleBaseFrontCropEntry> = new Map(
  MODULE_BASE_FRONT_CROP.map((e) => [`${e.leader}|${e.fileName}`, e]),
)

/**
 * `(leader, fileName)` -> the hand-verified FRONT-band crop entry, or `undefined` when this pair
 * isn't in the table. Callers degrade to the raw two-sided scan on `undefined`, never guess a
 * crop.
 */
export function moduleBaseFrontCropRect(
  leader: LeaderSlug,
  fileName: string,
): ModuleBaseFrontCropEntry | undefined {
  return BY_LEADER_FILE.get(`${leader}|${fileName}`)
}
