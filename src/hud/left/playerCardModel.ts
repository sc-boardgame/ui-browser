/**
 * Pure `(PlayerSummary, Catalog) -> what the card renders` derivations for the two parts of
 * `PlayerCard.tsx` that are more than "print this number": the MODULE FIELD grid and the
 * BUILDINGS column.
 *
 * Every function is total — an unrecognized race, an absent catalog map, a building name with no
 * printed marker art, all degrade to a rendered-but-artless entry or an empty list, never a
 * throw and never a guessed default.
 */
import type { BuildingTrackId, Catalog, PlayerSummary, Race } from '../../engine/types'
import { leaderSlugFromHeroArt } from '../../state/factions'
import type { LeaderSlug } from '../../state/factions'
import { buildingMarkerFrontArt, moduleMarkerArt, moduleMarkerFrontArt } from '../build/buildAssets'
import { buildingTileFileForLevel } from '../build/buildTrackIcons'
import { moduleBaseFrontCropRect } from '../build/moduleBaseFrontCrop'
import { MODULE_DISPLAY_NAME, MODULE_TYPES, moduleMarkerFile } from '../build/moduleMarkerIcons'
import type { ModuleType } from '../build/moduleMarkerIcons'

/** One field of the card's module grid — a printed module SPACE (`MOD-BG-010`), occupied or not. */
export interface ModuleField {
  /** Stable React key. Encodes the field's position, never its contents, so a module bought into
   *  an empty field doesn't remount the whole row. */
  key: string
  /** The module type standing on this field, or `null` for an empty field. */
  type: ModuleType | null
  /** The occupying module's marker art, or `''` for an empty field / a race that prints no marker
   *  for that type (Zerg's absent Supply module, `MOD-BG-020`). The caller renders the field's
   *  empty frame for `''` rather than a broken image. */
  art: string
  /** Hover/`aria` text: the module's printed display name, or `'Empty module space'`. */
  label: string
}

/**
 * The card's module grid for `player`: one entry per module SPACE the player's race prints
 * (`Catalog.moduleSpaceLimit[race]` — Protoss 5, Terran 5, Zerg 3), occupied fields first, in
 * `MODULE_TYPES` order, then empty fields.
 */
export function moduleFields(player: PlayerSummary, catalog: Catalog): ModuleField[] {
  const leaderSlug = leaderSlugFromHeroArt(player.heroArt)
  const counts = player.moduleCounts ?? {}

  const owned: { type: ModuleType; art: string }[] = []
  for (const type of MODULE_TYPES) {
    const count = counts[type] ?? 0
    for (let i = 0; i < count; i += 1)
      owned.push({ type, art: moduleArt(player.race, leaderSlug, type) })
  }

  const printedLimit = catalog.moduleSpaceLimit?.[player.race]
  const fieldCount = Math.max(printedLimit ?? owned.length, owned.length)

  return Array.from({ length: fieldCount }, (_unused, index) => {
    const filled = owned[index]
    return filled
      ? {
          key: `module-field-${index}`,
          type: filled.type,
          art: filled.art,
          label: MODULE_DISPLAY_NAME[filled.type],
        }
      : { key: `module-field-${index}`, type: null, art: '', label: 'Empty module space' }
  })
}

/** A module type's front-face marker art for one leader, or `''` when that race prints none.
 *  Mirrors `BuildingModal.tsx`'s own resolution exactly — prefer the processed front-face crop, fall
 *  back to the raw two-sided scan when `moduleBaseFrontCrop.ts`'s hand-verified table has no rect
 *  for that (leader, file) and `prep-assets.mjs` therefore never produced the `-front.png`. */
function moduleArt(race: Race, leaderSlug: LeaderSlug, type: ModuleType): string {
  const file = moduleMarkerFile(race, type)
  if (!file) return ''
  return moduleBaseFrontCropRect(leaderSlug, file)
    ? moduleMarkerFrontArt(leaderSlug, file)
    : moduleMarkerArt(leaderSlug, file)
}

/** One row of the card's Buildings column — one per building TRACK the player's race prints,
 *  whether or not he has built it. */
export interface BuildingRow {
  /** Stable React key — the track, which is unique per player and stable as the level climbs. */
  track: BuildingTrackId
  /** Printed building name, e.g. `'Barracks'` (from `Catalog.buildTracks`, never derived). */
  name: string
  /** The level currently built, or `0` for a track he has not built at all. */
  level: number
  /** The highest level this building has: 2 for some, 3 for most. */
  maxLevel: number
  /** Whether this track is built at all (`level >= 1`). Both states render a tile with REAL art —
   *  this only says whether that art is shown in full colour or greyed out (`PlayerCard.css`). */
  built: boolean
  /**
   * The front-face art for this tile: the level actually built, or — for an unbuilt track — that
   * building's STAGE 1, which the caller greys out.
   */
  art: string
  /**
   * Hover/`aria` text — the maintainer's ask: the building name plus its stage number. This is
   * the ONLY place the name appears; the tile itself never renders text (see `PlayerCard.tsx`).
   */
  label: string
}

/**
 * The card's Buildings column for `player`: **one row per building track his race prints,
 * always** — Barracks / Factory / Starport for Terran, and the protoss/zerg equivalents — in the
 * catalog's own track order (FIRST → SECOND → THIRD), each showing the front face of the level
 * he currently has.
 *
 * This deliberately does NOT filter to built tracks.
 */
export function buildingRows(player: PlayerSummary, catalog: Catalog): BuildingRow[] {
  const leaderSlug = leaderSlugFromHeroArt(player.heroArt)
  const levels = player.buildingLevels ?? {}
  const tracks = catalog.buildTracks?.[player.race] ?? []

  return tracks.map((track) => {
    const level = levels[track.track] ?? 0
    const built = level >= 1
    // An UNBUILT track still draws real art — its own stage 1, greyed out by the caller.
    //
    // `buildingTileFileForLevel`, not `buildingMarkerFileForLevel`: the latter correctly reports
    // no art for a FIRST-track stage 1, because the box prints no placeable marker for the free
    // starting building.
    const file = buildingTileFileForLevel(track.buildingName, built ? level : 1)
    return {
      track: track.track,
      name: track.buildingName,
      level,
      maxLevel: maxLevelOf(track.buildingName, player.race, catalog),
      built,
      art: file ? buildingMarkerFrontArt(leaderSlug, file) : '',
      label: built ? `${track.buildingName} (stage ${level})` : `${track.buildingName} (not built)`,
    }
  })
}

/** Falls back to 3 when the catalog doesn't list the building. */
function maxLevelOf(buildingName: string, race: Race, catalog: Catalog): number {
  const levels = Object.values(catalog.buildings ?? {})
    .filter((b) => b.race === race && b.printedName === buildingName)
    .map((b) => b.level)
  return levels.length > 0 ? Math.max(...levels) : 3
}

/**
 * `(player, catalog)` -> that player's race's printed module-space cap, or `undefined` when the
 * running catalog doesn't carry one.
 */
export function moduleSpaceLimitFor(player: PlayerSummary, catalog: Catalog): number | undefined {
  return catalog.moduleSpaceLimit?.[player.race]
}

/** Re-exported so `PlayerCard.tsx` (and this module's own tests) need only this module for the
 *  module grid, rather than reaching into `hud/build/**` for one constant each. */
export { MODULE_TYPES, MODULE_DISPLAY_NAME }
export type { ModuleType }
