/**
 * Hand-verified per-(leader, file) FRONT-FACE crop table for the module-marker and base-marker
 * scans (`marker/modules/*.jpg`, including `base.jpg` — `baseMarkerAssets.ts`) — the flat
 * `<ImageTile>` companion to `scripts/buildArtCrop.mjs`'s `BUILDING_FRONT_OVERRIDE` for buildings,
 * closing the gap `moduleMarkerIcons.ts`'s trailing doc comment and
 * `docs/design/ui-design/10-known-limitations.md`'s "module/base marker art needs its own crop
 * pass" entry both flag: the Buildings/Modules and Base pages' flat purchase tiles used to show the
 * raw, uncropped, two-sided scan (a doubled-looking square-then-hexagon image), because
 * `buildArtCrop.mjs`'s existing seam detector is tuned for the building markers' near-BLACK gap and
 * does not fire on this family's seam — a leader's own colour-bar hue, not black (measured
 * luminance ~28-97 depending on leader, never remotely close to `SEAM_LUMINANCE_THRESHOLD`'s 16).
 *
 * WHY A HAND TABLE, NOT A NEW DETECTOR (even though this family turned out to be MORE measurable
 * than buildings, not less — see below): a prior pass tried a higher luminance-threshold retry
 * against this exact family and got unreliable, wildly different band heights per leader (76-314px,
 * two leaders with none detected at all — see the known-limitations entry this resolves). Per this
 * codebase's own established rule for exactly this failure mode (`buildArtCrop.mjs`'s own header:
 * "painting a two-sided scan straight onto a model's UVs is the exact failure this repo hit three
 * times"), the fix ships as a hand-verified, checked-in table (mirrors `planetManifest.ts` /
 * `cardArtManifest.ts` / `resourceArtManifest.ts`'s precedent) — not a live detector wired into
 * `prep-assets.mjs`'s pipeline, even though the underlying measurement (below) turned out clean.
 *
 * MEASURED, per file (`rowLuminanceMeans`, the same pure buffer->array transform
 * `buildArtCrop.mjs` exports, reused here only as a MEASUREMENT tool — not shipped as a runtime
 * detector, see above): every one of the 22 real module/base files this table covers has the SAME
 * shape — a few rows of near-black letterbox padding, then a ~50-row FLAT colour-bar border (the
 * leader's own print colour, e.g. jimraynor's ~28.3 luminance blue, aldaris's ~94 luminance tan),
 * then the top (square) face's art, then a SECOND flat border run at (empirically) the SAME
 * luminance as the first — within 0.02-0.15 luminance units of each other in every single file,
 * i.e. essentially exact — separating it from the bottom (hexagon) face's art, then bottom padding.
 * That means, UNLIKE buildings, this family's seam is trivially locatable by finding the pair of
 * flat, matching-luminance row-runs — it just isn't BLACK, so the existing detector's threshold
 * never had a chance. Visually confirmed (not just numerically) for one file per race — terran
 * (`arcturusmengsk/supplymodule.jpg`), protoss (`aldaris/base.jpg`, `tassadar/goldmodule.jpg`),
 * zerg (`theovermind/base.jpg`) — plus the resolution outlier below: every crop below the border
 * shows a single, complete, un-doubled face with no bleed from the other one.
 *
 * FRONT = the UPPER (square) band, matching `BUILDING_FRONT_BAND`'s precedent exactly. Rationale
 * carried over from `useBaseMarkerModel.ts`'s own header (base.jpg's authored-UV account): the
 * image's top half is the "landed" view (the token's normal resting face — what a player looks at
 * on the table), the bottom half is a "flipped" view carrying an extra badge (a "2"/level/cost
 * marker) — the same relationship buildings' upper/lower bands have (upper = the plain identifying
 * face, lower = a cost-badge variant). The upper band is therefore the natural "this is what it is"
 * icon for a purchase tile, same as `TrackTab`'s building icon.
 *
 * RESOLUTION OUTLIER (same class of finding as `buildArtCrop.mjs`'s `barracks2.jpg` note):
 * `jimraynor/airsupportmodule.jpg` is 2048x2048, not the 1024x1024 every other file here is
 * (verified with `sharp(...).metadata()`, not assumed). Its crop is recorded at ITS OWN real
 * pixel scale below (top/height roughly double every other jimraynor entry's), not derived by
 * scaling a 1024 baseline — every entry in this table is independently measured against the real
 * file's own dimensions, which is also why `sourceHeight` is recorded per entry: `prep-assets.mjs`
 * and this module's own test both assert the real file's height still matches it, so a future
 * source-asset change (a re-scan, a different crop) fails LOUDLY instead of silently applying a
 * now-wrong rectangle.
 *
 * Deliberately does NOT import `scripts/buildArtCrop.mjs` (a plain, untyped `.mjs` outside every
 * `tsconfig.*.json`'s `include`) — that would pull an unchecked module into this file's (and its
 * test's) tsc project graph for no real benefit, since this table needs none of that module's
 * scaling/detection machinery (see "resolution outlier" above: every entry is recorded at its own
 * real scale, no `REFERENCE_HEIGHT` normalization needed). `scripts/prep-assets.mjs` — already a
 * plain Node ESM script with no tsc project of its own — imports this table directly instead
 * (the existing, one-directional convention every other manifest here already follows: scripts
 * import from `src/`, never the reverse).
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

// Measured 2026-07-26 (see header) against every module/base file `RACE_BUILDING`-equivalent
// coverage requires: `moduleMarkerFilesForLeader(leader)` (the three base-game `ModuleType`s,
// skipping Zerg's absent Supply module) plus `'base.jpg'`, for all six leaders — 22 files total,
// matching this table's entry count exactly (`moduleBaseFrontCrop.test.ts` pins that count).
// Brood War's Defensive/Assist/Offensive markers (2026-10-04, issue #103) were checked against each
// leader's `goldmodule.jpg` band and share its layout exactly, so they reuse that leader's rect
// (aldaris's Offensive source is a `.png`; its public name stays `offensivemodule.jpg`). 40 total.
export const MODULE_BASE_FRONT_CROP: readonly ModuleBaseFrontCropEntry[] = [
  // --- terran: arcturusmengsk (border luminance ~41.1) ---
  { leader: 'arcturusmengsk', fileName: 'supplymodule.jpg', sourceHeight: 1024, top: 65, height: 449 },
  { leader: 'arcturusmengsk', fileName: 'airsupportmodule.jpg', sourceHeight: 1024, top: 65, height: 449 },
  { leader: 'arcturusmengsk', fileName: 'goldmodule.jpg', sourceHeight: 1024, top: 65, height: 449 },
  { leader: 'arcturusmengsk', fileName: 'defensivemodule.jpg', sourceHeight: 1024, top: 65, height: 449 },
  { leader: 'arcturusmengsk', fileName: 'assistmodule.jpg', sourceHeight: 1024, top: 65, height: 449 },
  { leader: 'arcturusmengsk', fileName: 'offensivemodule.jpg', sourceHeight: 1024, top: 65, height: 449 },
  { leader: 'arcturusmengsk', fileName: 'base.jpg', sourceHeight: 1024, top: 64, height: 450 },

  // --- terran: jimraynor (border luminance ~28.3) — airsupportmodule.jpg is the 2048 outlier ---
  { leader: 'jimraynor', fileName: 'supplymodule.jpg', sourceHeight: 1024, top: 64, height: 449 },
  { leader: 'jimraynor', fileName: 'airsupportmodule.jpg', sourceHeight: 2048, top: 130, height: 897 },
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
  { leader: 'tassadar', fileName: 'airsupportmodule.jpg', sourceHeight: 1024, top: 63, height: 451 },
  { leader: 'tassadar', fileName: 'goldmodule.jpg', sourceHeight: 1024, top: 63, height: 450 },
  { leader: 'tassadar', fileName: 'defensivemodule.jpg', sourceHeight: 1024, top: 63, height: 450 },
  { leader: 'tassadar', fileName: 'assistmodule.jpg', sourceHeight: 1024, top: 63, height: 450 },
  { leader: 'tassadar', fileName: 'offensivemodule.jpg', sourceHeight: 1024, top: 63, height: 450 },
  { leader: 'tassadar', fileName: 'base.jpg', sourceHeight: 1024, top: 63, height: 452 },

  // --- zerg: queenofblades (border luminance ~36.7) — no supplymodule.jpg (MOD-BG-020) ---
  { leader: 'queenofblades', fileName: 'airsupportmodule.jpg', sourceHeight: 1024, top: 63, height: 452 },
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
  { leader: 'theovermind', fileName: 'airsupportmodule.jpg', sourceHeight: 1024, top: 63, height: 450 },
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
 * isn't in the table (a file added later without a fresh measurement pass — see this module's
 * header). Callers degrade to the raw two-sided scan on `undefined`, never guess a crop.
 */
export function moduleBaseFrontCropRect(
  leader: LeaderSlug,
  fileName: string,
): ModuleBaseFrontCropEntry | undefined {
  return BY_LEADER_FILE.get(`${leader}|${fileName}`)
}
