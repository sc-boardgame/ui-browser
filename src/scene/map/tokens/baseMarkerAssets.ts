/**
 * Per-LEADER base-marker art (`main/<race>/<leader>/marker/modules/base.jpg`) — the token
 * painted on a player's own `Base` entities on the map. Mirrors `transportArt.ts`'s shape
 * exactly (itself modeled on `src/state/cardBackArt.ts` / `orderMarkerAssets.ts`): a per-leader
 * source-dir table `scripts/prep-assets.mjs` copies from, plus a pure `(leaderSlug) -> public
 * url` resolver the renderer calls.
 */
import type { LeaderSlug } from '../../../state/factions.ts'

/** `<race>/<leader>` under `../assets/main/` — identical layout to `TRANSPORT_ART_SOURCE_DIR` /
 *  `ORDER_MARKER_LEADER_DIR` / `CARD_BACK_SOURCE_DIR`. */
export const BASE_MARKER_SOURCE_DIR: Readonly<Record<LeaderSlug, string>> = {
  arcturusmengsk: 'terran/arcturusmengsk',
  jimraynor: 'terran/jimraynor',
  aldaris: 'protoss/aldaris',
  tassadar: 'protoss/tassadar',
  queenofblades: 'zerg/queenofblades',
  theovermind: 'zerg/theovermind',
}

/** The source file `scripts/prep-assets.mjs` copies for `leader`'s base-marker art. */
export function baseMarkerArtSourceFile(leader: LeaderSlug): string {
  return `main/${BASE_MARKER_SOURCE_DIR[leader]}/marker/modules/base.jpg`
}

/** `leaderSlug` -> the public asset path `scripts/prep-assets.mjs` copies that leader's
 *  `base.jpg` to. Pure, total, never throws (every `LeaderSlug` has an entry). */
export function baseMarkerArt(leaderSlug: LeaderSlug): string {
  return `/assets/markers/bases/${leaderSlug}.jpg`
}

/**
 * `leaderSlug` -> the public path of that leader's PROCESSED front-face-only `base.jpg` icon —
 * the Build modal's flat Base-page tile (`BuildingModal.tsx`'s `BasePage`) uses this, NOT
 * `baseMarkerArt`'s raw two-sided scan; the map's 3D `BaseMarker` keeps using the raw art
 * unchanged.
 */
export function baseMarkerFrontArt(leaderSlug: LeaderSlug): string {
  return `/assets/markers/bases/${leaderSlug}-front.png`
}
