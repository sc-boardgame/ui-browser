/**
 * Pure `(race, ModuleType) -> marker jpg filename` lookup for the Modules section of the
 * Buildings/Modules page (doc `09-build-overlay-step-flow.md` §3.3) — the module-art sibling of
 * `buildTrackIcons.ts`'s building-marker tables, kept in its own tested module per that doc's
 * instruction ("put the table in one tested module beside `buildTrackIcons.ts`").
 *
 * Six `ModuleType`s: the base game's three plus Brood War's three (`MOD-BW-110`). The catalog
 * only lists the Brood War three under a Brood War ruleset (`projectCatalog.ts`'s
 * `availableUnder`), so a base game never renders them:
 *
 *   SUPPLY                    -> supplymodule.jpg
 *   AIR_SUPPORT               -> airsupportmodule.jpg
 *   RESEARCH_AND_DEVELOPMENT  -> goldmodule.jpg (maintainer-confirmed; not a printed "R&D" name)
 *   DEFENSIVE                 -> defensivemodule.jpg (Brood War, `MOD-BW-120`)
 *   ASSIST                    -> assistmodule.jpg (Brood War, `MOD-BW-130`)
 *   OFFENSIVE                 -> offensivemodule.jpg (Brood War, `MOD-BW-140`; aldaris's source
 *                                file is a `.png`, see `buildAssets.ts`'s `moduleMarkerSourceFile`)
 *
 * Zerg ships no `supplymodule.jpg` at all (verified with `ls` against both
 * `zerg/theovermind|queenofblades/marker/modules/`) — matching `MOD-BG-020` (Zerg have no Supply
 * module in the real rules). That is a REAL SIGNAL this resolver must encode, not paper over:
 * `moduleMarkerFile('zerg', 'SUPPLY')` returns `''` rather than a guessed/fallback filename, same
 * degrade-gracefully shape `buildTrackIcons.ts`'s `buildingMarkerFileForLevel` has — the caller
 * falls back to a text label.
 *
 * `ModuleType` below is a LOCAL copy of the wire `sc-console/core` type's six members
 * (`projectView.ts`'s import, mirrored) — this module lives under `src/hud/build/**`, which
 * `importBoundary.test.ts`'s "phase-wide rule" forbids from importing `sc-console/core` directly
 * (only the projected `gameStore` shape may cross that boundary), so the literal strings are
 * spelled out locally rather than imported.
 */
import type { Race } from '../../engine/types'

/** Local mirror of the wire `ModuleType` (`sc-console/core`) — see this file's header for why it
 *  isn't imported directly. */
export type ModuleType =
  | 'SUPPLY'
  | 'AIR_SUPPORT'
  | 'RESEARCH_AND_DEVELOPMENT'
  | 'DEFENSIVE'
  | 'ASSIST'
  | 'OFFENSIVE'

/** The six module tracks (the base game's three, then Brood War's), in a fixed display order —
 *  mirrors `projectView.ts`'s own local (non-exported) `MODULE_TYPES` constant; kept as a SEPARATE copy here (not imported) because
 *  that one lives in the projection layer, not the asset layer, and this module must stay
 *  importable from `scripts/prep-assets.mjs` (plain Node ESM, no bundler) the same way
 *  `buildAssets.ts`'s tables already are. If the set of `ModuleType`s ever changes, update both
 *  (and `projectBattle.ts`'s copy). */
export const MODULE_TYPES: readonly ModuleType[] = [
  'SUPPLY',
  'AIR_SUPPORT',
  'RESEARCH_AND_DEVELOPMENT',
  'DEFENSIVE',
  'ASSIST',
  'OFFENSIVE',
]

/** `ModuleType` -> its marker jpg filename under `marker/modules/`, resolved to a public path by
 *  `buildAssets.ts`'s `buildingMarkerArt`-shaped convention at render time. Every base-game race
 *  prints this same filename for a type it offers at all (verified with `ls` across all six
 *  leader dirs) — the only per-race exception is Zerg's absent Supply module, handled by
 *  `MODULE_MARKER_MISSING` below rather than by varying this table per race. */
const MODULE_MARKER_FILE: Readonly<Record<ModuleType, string>> = {
  SUPPLY: 'supplymodule.jpg',
  AIR_SUPPORT: 'airsupportmodule.jpg',
  RESEARCH_AND_DEVELOPMENT: 'goldmodule.jpg',
  DEFENSIVE: 'defensivemodule.jpg',
  ASSIST: 'assistmodule.jpg',
  OFFENSIVE: 'offensivemodule.jpg',
}

/** `ModuleType` -> a printed display label for the Modules page tile (doc 09 §3.1's "printed
 *  name" requirement — the wire contract carries no printed name for a module type at all, only
 *  the bare enum, so this is the one place a human-readable label is spelled out). */
export const MODULE_DISPLAY_NAME: Readonly<Record<ModuleType, string>> = {
  SUPPLY: 'Supply Module',
  AIR_SUPPORT: 'Air Support Module',
  RESEARCH_AND_DEVELOPMENT: 'Research & Development Module',
  DEFENSIVE: 'Defensive Module',
  ASSIST: 'Assist Module',
  OFFENSIVE: 'Offensive Module',
}

/** `(race, moduleType)` pairs with NO marker art on disk — currently just Zerg's Supply module
 *  (`MOD-BG-020`: Zerg have no Supply module at all, so no marker was ever printed for it). Kept
 *  as an explicit exception set (rather than, say, a per-race copy of `MODULE_MARKER_FILE`) so the
 *  one deviation is visible in one place instead of implied by omission. */
const MODULE_MARKER_MISSING: ReadonlySet<string> = new Set([raceModuleKey('zerg', 'SUPPLY')])

function raceModuleKey(race: Race, moduleType: ModuleType): string {
  return `${race}:${moduleType}`
}

/**
 * `(race, moduleType)` -> the module-marker jpg filename, or `''` when that race prints no marker
 * art for that type (currently only Zerg's Supply module) or `moduleType` is unrecognized. Never
 * throws — the caller falls back to a text label for an empty result, matching
 * `buildTrackIcons.ts`'s degrade-gracefully convention.
 */
export function moduleMarkerFile(race: Race, moduleType: ModuleType): string {
  if (MODULE_MARKER_MISSING.has(raceModuleKey(race, moduleType))) return ''
  return MODULE_MARKER_FILE[moduleType] ?? ''
}

/**
 * NOT SINGLE-FACED — measured, don't assume (doc 09 §3.4): every file `MODULE_MARKER_FILE`
 * resolves to, and `base.jpg` (`baseMarkerAssets.ts`), is a raw two-sided scan just like the
 * building-marker jpgs `buildTrackIcons.ts`/`buildAssets.ts` already crop — a top SQUARE face
 * (cost/art on a colour-bar-bordered card) stacked over a bottom HEXAGONAL face (the same icon
 * plus a level/cost badge), confirmed by actually decoding pixels (`sharp` + this repo's own
 * `rowLuminanceMeans`) and by eye, not assumed from the "1024x1024" size alone. E.g.
 * `terran/jimraynor/marker/modules/supplymodule.jpg` (1024 tall): rows 0-8 are letterboxed
 * near-black padding, rows ~16-64 are a flat colour-bar border (mean luminance 28.3, matching
 * `COLOR_BAR_REFERENCE_ROWS`'s building-marker role), the top (square) face's art runs to about
 * row 511, then a SECOND flat border-luminance band (rows 512-566, again 28.3) separates it from
 * the bottom (hexagon) face's art, which runs to the bottom padding. So: two-sided, confirmed.
 *
 * UNLIKE the building-marker family, though, `buildArtCrop.mjs`'s existing `detectSeam` (tuned for
 * a near-BLACK seam, `SEAM_LUMINANCE_THRESHOLD = 16`) does NOT fire here — this family's seam is
 * the leader's own colour-bar hue (measured 28.3 for jimraynor's blue, but a different flat value
 * per leader/race — protoss's aldaris/tassadar didn't cross a 35-luminance retry threshold at
 * all, and zerg's queenofblades produced THREE wildly different candidate bands (78px, 238px,
 * 256px tall) at that same threshold depending on file). That is exactly the failure mode the
 * order-marker work hit three times (this module's header + doc 09 §3.4): guessing a single
 * generalized threshold/band across leaders risks a silently WRONG crop, not a loud failure.
 *
 * So, scoped to doc 09 §3.2-§3.4 (this stream's remit — NOT the Base page, §4, owned elsewhere):
 * the RAW two-sided module-marker scans are copied per leader (`moduleMarkerFilesForLeader`/
 * `moduleMarkerSourceFile`/`moduleMarkerArt` in `buildAssets.ts`, wired into
 * `scripts/prep-assets.mjs` beside the building-marker copy step), exactly like
 * `buildingMarkerArt`'s own raw copy predates `buildingMarkerFrontArt`'s processed one.
 *
 * **UPDATE (Iteration 5 follow-up to Stream 8 — the flat-tile gap flagged below, resolved).** The
 * hand-measurement pass this comment used to flag as future work is done:
 * `src/hud/build/moduleBaseFrontCrop.ts` records a hand-verified per-(leader, file) front-band
 * crop for every module marker AND `base.jpg` (22 files total), measured the same way
 * `BUILDING_FRONT_OVERRIDE` was — see that module's header for the full account, including why the
 * result is a checked-in table rather than a live detector even though (surprisingly) this
 * family's border-band seam turned out MORE reliably measurable than the buildings' near-black
 * one, not less. `buildAssets.ts`'s `moduleMarkerFrontArt` / `baseMarkerAssets.ts`'s
 * `baseMarkerFrontArt` are the processed-icon path resolvers (mirroring `buildingMarkerFrontArt`
 * exactly), wired into `scripts/prep-assets.mjs`'s own "Module/base front-face icons" step, and
 * `BuildingModal.tsx`'s `BuildingsModulesPage`/`BasePage` now render those instead of the raw
 * two-sided scan (falling back to the raw scan only if a future file is ever added without a
 * fresh measurement pass — see `BuildingModal.tsx`'s own comments at each call site).
 *
 * **UPDATE (Iteration 5, Stream 8 part C — doc 09 §3/§4/§11.2 known-item, resolved).** The warning
 * above turned out to only apply to a FLAT `<img>`/`<ImageTile>` — a 3D MODEL is a different case,
 * and this codebase already had the correct answer for it, just for a sibling asset: `base.jpg`
 * (this exact two-sided-scan shape) is already painted onto `square.obj` for the map's `BaseMarker`
 * (`scene/map/tokens/BaseMarker.tsx`/`useBaseMarkerModel.ts`), because `square.obj` is AUTHORED
 * with a packed UV that maps its top (+Y) and bottom (−Y) REAL geometric faces onto the two halves
 * of exactly this kind of image — trusting that authored UV (not reassigning a full-bleed one) is
 * the fix, proven working there already. `hud/build/buildModels.tsx`'s `PackedMarker` (doc 09 §3.4)
 * reuses that exact approach — `useBaseMarkerModel` verbatim — for `square.obj` (modules AND base)
 * and, independently verified by inspecting `Trapezoid.obj`'s own `vt` coordinates, for
 * `Trapezoid.obj` (buildings) too: a ~9%-of-height band near v=1 is excluded from BOTH its real
 * faces' UV, matching this file's own measured colour-bar height (`rows ~16-64 of 1024` here;
 * `COLOR_BAR_REFERENCE_ROWS = 85/1024` for buildings) almost exactly. So the PARKING-CANVAS 3D
 * MODEL for all three families now paints the RAW scan correctly — see `buildModels.tsx`'s own
 * header for the full account. The warning above still stands for exactly what it always meant: a
 * FLAT tile (`ImageTile`, no packed-UV geometry to exploit) still shows the raw, uncropped,
 * doubled-looking scan for modules/base (buildings alone have a real crop, `buildingMarkerFrontArt`)
 * — an accepted, documented visual gap, not a defect, tracked in `10-known-limitations.md`.
 */
