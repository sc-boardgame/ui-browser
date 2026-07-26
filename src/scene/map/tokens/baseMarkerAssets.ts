/**
 * Per-LEADER base-marker art (`main/<race>/<leader>/marker/modules/base.jpg`) — the token
 * painted on a player's own `Base` entities on the map. Mirrors `transportArt.ts`'s shape
 * exactly (itself modeled on `src/state/cardBackArt.ts` / `orderMarkerAssets.ts`): a per-leader
 * source-dir table `scripts/prep-assets.mjs` copies from, plus a pure `(leaderSlug) -> public
 * url` resolver the renderer calls. As with those precedents, leader-slug resolution itself is
 * NOT duplicated here — callers derive it from `PlayerSummary.heroArt` (or the equivalent live
 * projection field) via `leaderSlugFromHeroArt` (`src/state/factions.ts`), the one place that
 * mapping lives.
 *
 * Every base-game leader has its own `marker/modules/base.jpg` (verified with `ls` across all
 * six `<race>/<leader>` dirs) — same per-leader-not-per-race key as combat cards, card backs,
 * order markers, and transport art, so this table is intentionally re-stated rather than
 * imported from any of them (each of those modules is scoped to its own asset family, matching
 * `transportArt.ts`'s own precedent of re-stating `<race>/<leader>` locally rather than
 * depending on `src/live/projection/*`).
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

/** `leaderSlug` -> the public path of that leader's PROCESSED front-face-only `base.jpg` icon —
 *  the Build modal's flat Base-page tile (`BuildingModal.tsx`'s `BasePage`) uses this, NOT
 *  `baseMarkerArt`'s raw two-sided scan; the map's 3D `BaseMarker` keeps using the raw art
 *  unchanged (`useBaseMarkerModel.ts` already trusts `square.obj`'s authored packed UV for that
 *  case — see that hook's header — so it never needed a crop). Same recipe as
 *  `buildAssets.ts`'s `moduleMarkerFrontArt` / `buildingMarkerFrontArt`: back face + border
 *  dropped (crop rect from `moduleBaseFrontCrop.ts`'s hand-verified table), trimmed, alpha-keyed,
 *  resized to fit 512x512. Pure, total, never throws — but, like `moduleMarkerFrontArt`, doesn't
 *  itself guarantee the processed file exists; check `moduleBaseFrontCropRect(leaderSlug,
 *  'base.jpg')` first if that matters (see `BuildingModal.tsx`'s `BasePage`). */
export function baseMarkerFrontArt(leaderSlug: LeaderSlug): string {
  return `/assets/markers/bases/${leaderSlug}-front.png`
}
