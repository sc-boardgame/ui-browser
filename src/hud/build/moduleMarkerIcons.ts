/**
 * Pure `(race, ModuleType) -> marker jpg filename` lookup for the Modules section of the
 * Buildings/Modules page — the module-art sibling of `buildTrackIcons.ts`'s building-marker
 * tables, kept in its own tested module per that doc's instruction ("put the table in one tested
 * module beside `buildTrackIcons.ts`").
 *
 * Six `ModuleType`s: the base game's three plus Brood War's three (`MOD-BW-110`).
 */
import type { Race } from '../../engine/types'

/**
 * Local mirror of the wire `ModuleType` (`sc-console/core`) — see this file's header for why it
 * isn't imported directly.
 */
export type ModuleType =
  'SUPPLY' | 'AIR_SUPPORT' | 'RESEARCH_AND_DEVELOPMENT' | 'DEFENSIVE' | 'ASSIST' | 'OFFENSIVE'

/**
 * The six module tracks (the base game's three, then Brood War's), in a fixed display order —
 * mirrors `projectView.ts`'s own local (non-exported) `MODULE_TYPES` constant; kept as a
 * SEPARATE copy here (not imported) because that one lives in the projection layer, not the
 * asset layer, and this module must stay importable from `scripts/prep-assets.mjs` (plain Node
 * ESM, no bundler) the same way `buildAssets.ts`'s tables already are.
 */
export const MODULE_TYPES: readonly ModuleType[] = [
  'SUPPLY',
  'AIR_SUPPORT',
  'RESEARCH_AND_DEVELOPMENT',
  'DEFENSIVE',
  'ASSIST',
  'OFFENSIVE',
]

/**
 * `ModuleType` -> its marker jpg filename under `marker/modules/`, resolved to a public path by
 * `buildAssets.ts`'s `buildingMarkerArt`-shaped convention at render time.
 */
const MODULE_MARKER_FILE: Readonly<Record<ModuleType, string>> = {
  SUPPLY: 'supplymodule.jpg',
  AIR_SUPPORT: 'airsupportmodule.jpg',
  RESEARCH_AND_DEVELOPMENT: 'goldmodule.jpg',
  DEFENSIVE: 'defensivemodule.jpg',
  ASSIST: 'assistmodule.jpg',
  OFFENSIVE: 'offensivemodule.jpg',
}

/** `ModuleType` -> a printed display label for the Modules page tile. */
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
 * NOT SINGLE-FACED — measured, don't assume: every file `MODULE_MARKER_FILE` resolves to, and
 * `base.jpg` (`baseMarkerAssets.ts`), is a raw two-sided scan just like the building-marker jpgs
 * `buildTrackIcons.ts`/`buildAssets.ts` already crop — a top SQUARE face (cost/art on a
 * colour-bar-bordered card) stacked over a bottom HEXAGONAL face (the same icon plus a
 * level/cost badge), confirmed by actually decoding pixels (`sharp` + this repo's own
 * `rowLuminanceMeans`) and by eye, not assumed from the "1024x1024" size alone.
 */
