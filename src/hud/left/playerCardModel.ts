/**
 * [Iteration 16, player cards] Pure `(PlayerSummary, Catalog) -> what the card renders` derivations
 * for the two parts of `PlayerCard.tsx` that are more than "print this number": the MODULE FIELD
 * grid and the BUILDINGS column.
 *
 * Kept out of the component (and unit-tested here) for the reason this codebase keeps stating: a
 * derivation living in JSX is a derivation nothing can pin. Every function is total — an
 * unrecognized race, an absent catalog map, a building name with no printed marker art, all degrade
 * to a rendered-but-artless entry or an empty list, never a throw and never a guessed default.
 *
 * Neither function reads legality, and neither is allowed to: what a player HAS bought is a public
 * fact off `PlayerSummary.moduleCounts`/`buildingLevels`; what he MAY buy is `liveStore.legal`'s
 * answer and nobody else's (`docs/ui-element-hookup-guide.md` §3.1).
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
 *
 * **A type bought twice takes TWO fields**, which is the whole reason this returns a flat list of
 * fields rather than a per-type count: `moduleCounts` is `{SUPPLY: 2}` and the card must draw two
 * Supply markers side by side, not one with a `×2`.
 *
 * When the catalog carries no `moduleSpaceLimit` for the race (a stub/partial catalog — never a
 * meaningful state, just an absent one), the grid falls back to exactly the number of modules the
 * player actually owns: every real module still renders, and no empty field is invented for a
 * capacity nobody can see. A player who owns MORE modules than the printed limit (which the rules
 * forbid, but the client never enforces) gets a grid long enough to show them all rather than a
 * silently truncated one.
 */
export function moduleFields(player: PlayerSummary, catalog: Catalog): ModuleField[] {
  const leaderSlug = leaderSlugFromHeroArt(player.heroArt)
  const counts = player.moduleCounts ?? {}

  const owned: { type: ModuleType; art: string }[] = []
  for (const type of MODULE_TYPES) {
    const count = counts[type] ?? 0
    for (let i = 0; i < count; i += 1) owned.push({ type, art: moduleArt(player.race, leaderSlug, type) })
  }

  const printedLimit = catalog.moduleSpaceLimit?.[player.race]
  const fieldCount = Math.max(printedLimit ?? owned.length, owned.length)

  return Array.from({ length: fieldCount }, (_unused, index) => {
    const filled = owned[index]
    return filled
      ? { key: `module-field-${index}`, type: filled.type, art: filled.art, label: MODULE_DISPLAY_NAME[filled.type] }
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
  /** Whether this track is built at all (`level >= 1`). Both states render a tile with REAL art —
   *  this only says whether that art is shown in full colour or greyed out (`PlayerCard.css`). */
  built: boolean
  /** The front-face art for this tile: the level actually built, or — for an unbuilt track — that
   *  building's STAGE 1, which the caller greys out. Every (track, stage) a base-game race prints
   *  resolves, including the three FIRST-track stage 1s the box ships no marker for (they are
   *  cropped from the faction sheet — see `firstBuildingCrop.ts`), so in practice this is never
   *  `''`. It can still be `''` for an unrecognized building name, and the caller renders a bare
   *  frame rather than a broken `<img>` if so. */
  art: string
  /** Hover/`aria` text — the maintainer's ask: the building name plus its stage number. This is the
   *  ONLY place the name appears; the tile itself never renders text (see `PlayerCard.tsx`). A row
   *  that isn't built says so rather than claiming a stage it doesn't have. */
  label: string
}

/**
 * The card's Buildings column for `player`: **one row per building track his race prints, always** —
 * Barracks / Factory / Starport for Terran, and the protoss/zerg equivalents — in the catalog's own
 * track order (FIRST → SECOND → THIRD), each showing the front face of the level he currently has.
 *
 * This deliberately does NOT filter to built tracks. It did at first, and that was wrong in the way
 * only live play shows: a player begins with just the free FIRST-track building (`SetupApplier
 * .applyFactionChosen`), so the column rendered exactly ONE row for most of a real game — the
 * maintainer's report. The column is a fixed three-slot readout of the three tracks, like the module
 * grid beside it, not a variable-length list of what happens to exist.
 *
 * Returns `[]` when the catalog carries no track roster for the player's race (mock/stub catalogs),
 * rather than inventing track names from `buildingLevels`' bare `FIRST`/`SECOND`/`THIRD` keys —
 * those are ids, not printed names, and the card would rather show nothing than show `SECOND`.
 */
export function buildingRows(player: PlayerSummary, catalog: Catalog): BuildingRow[] {
  const leaderSlug = leaderSlugFromHeroArt(player.heroArt)
  const levels = player.buildingLevels ?? {}
  const tracks = catalog.buildTracks?.[player.race] ?? []

  return tracks.map((track) => {
    const level = levels[track.track] ?? 0
    const built = level >= 1
    // An UNBUILT track still draws real art — its own stage 1, greyed out by the caller. That is
    // what makes the column read as "these are your three buildings and this is how far along each
    // is" rather than as a row of anonymous empty boxes, and it is the maintainer's ask verbatim
    // ("when the first stage of a building is not built yet, show stage 1 greyed out").
    //
    // `buildingTileFileForLevel`, not `buildingMarkerFileForLevel`: the latter correctly reports no
    // art for a FIRST-track stage 1, because the box prints no placeable marker for the free
    // starting building. The former adds the faction-sheet crop that covers exactly that case (see
    // `firstBuildingCrop.ts`) — without it, every player's Barracks/Gateway/Spawning Pool tile is
    // blank for most of a real game, which is the defect that prompted this.
    const file = buildingTileFileForLevel(track.buildingName, built ? level : 1)
    return {
      track: track.track,
      name: track.buildingName,
      level,
      built,
      art: file ? buildingMarkerFrontArt(leaderSlug, file) : '',
      label: built ? `${track.buildingName} (stage ${level})` : `${track.buildingName} (not built)`,
    }
  })
}

/**
 * `(player, catalog)` -> that player's race's printed module-space cap, or `undefined` when the
 * running catalog doesn't carry one. Exposed separately from `moduleFields` (which already applies
 * it) purely so a caller can tell "3 fields because Zerg prints 3" apart from "3 fields because
 * this player happens to own 3 and the catalog is silent" — the card uses it for its module row's
 * `aria-label`.
 */
export function moduleSpaceLimitFor(player: PlayerSummary, catalog: Catalog): number | undefined {
  return catalog.moduleSpaceLimit?.[player.race]
}

/** Re-exported so `PlayerCard.tsx` (and this module's own tests) need only this module for the
 *  module grid, rather than reaching into `hud/build/**` for one constant each. */
export { MODULE_TYPES, MODULE_DISPLAY_NAME }
export type { ModuleType }
