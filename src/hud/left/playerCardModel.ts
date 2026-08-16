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
import { buildingMarkerFileForLevel } from '../build/buildTrackIcons'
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

/** One building this player has actually built, as the card's Buildings column shows it. */
export interface BuiltBuilding {
  /** Stable React key — the track, which is unique per player and stable as the level climbs. */
  track: BuildingTrackId
  /** Printed building name, e.g. `'Barracks'` (from `Catalog.buildTracks`, never derived). */
  name: string
  /** The level currently built (≥ 1 — a track at 0 is not in this list at all). */
  level: number
  /** That exact (building, level)'s front-face marker art, or `''` when none was ever printed.
   *  The one real case is a FIRST-track level 1 (Barracks / Gateway / Spawning Pool): it is
   *  installed for free at faction choice and never purchased, so no marker exists — see
   *  `buildingMarkerFileForLevel`. The caller renders a text tile for `''`. */
  art: string
  /** Hover/`aria` text — the maintainer's ask, verbatim: the building name plus its stage number. */
  label: string
}

/**
 * The buildings `player` has built, one per building track, in the catalog's own track order
 * (FIRST → SECOND → THIRD). A track absent from `buildingLevels`, or sitting at level 0, is
 * OMITTED — the card shows what has been built, not an empty slot per unbuilt track.
 *
 * Returns `[]` when the catalog carries no track roster for the player's race (mock/stub catalogs),
 * rather than inventing track names from `buildingLevels`' bare `FIRST`/`SECOND`/`THIRD` keys —
 * those are ids, not printed names, and the card would rather show nothing than show `SECOND`.
 */
export function builtBuildings(player: PlayerSummary, catalog: Catalog): BuiltBuilding[] {
  const leaderSlug = leaderSlugFromHeroArt(player.heroArt)
  const levels = player.buildingLevels ?? {}
  const tracks = catalog.buildTracks?.[player.race] ?? []

  const out: BuiltBuilding[] = []
  for (const track of tracks) {
    const level = levels[track.track] ?? 0
    if (level < 1) continue
    const file = buildingMarkerFileForLevel(track.buildingName, level)
    out.push({
      track: track.track,
      name: track.buildingName,
      level,
      // Same processed-front-face-preferred resolution the Build overlay's own track tabs use; the
      // raw scan is never a sensible fallback here (it is a two-sided card, not an icon), so an
      // absent crop file resolves to `''` and the caller draws a text tile instead.
      art: file ? buildingMarkerFrontArt(leaderSlug, file) : '',
      label: `${track.buildingName} (stage ${level})`,
    })
  }
  return out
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
