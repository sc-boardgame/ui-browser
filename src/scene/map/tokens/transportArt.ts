/**
 * Per-LEADER transport-token art (`RouteMarkerToken`'s real coin model, replacing the old
 * neutral hex-prism placeholder). Every base-game leader prints its own faction-colored
 * transport marker (source: `../assets/main/<race>/<leader>/marker/special/transport.jpg`,
 * verified 672x280 for all six leaders — two ROUND token faces side by side, the same layout
 * family as the pre-existing `hero`/`conquest` special markers, NOT `hexagon.obj`'s stacked
 * double-hex-cap layout used by `orderMarkerAssets.ts` — see `useTransportModel.ts`'s header
 * comment for how `coin8.obj`'s authored UVs map onto that side-by-side layout).
 *
 * Mirrors `src/state/cardBackArt.ts` / `orderMarkerAssets.ts`'s shape: a per-leader source-dir
 * table `scripts/prep-assets.mjs` copies from, plus a pure `(leaderSlug) -> public url`
 * resolver the renderer calls. Leader-slug resolution itself is NOT duplicated here — callers
 * derive it from `PlayerSummary.heroArt` (or `RouteMarkerState.heroArt`) via
 * `leaderSlugFromHeroArt` (`src/state/factions.ts`), the one place that mapping lives.
 */
import type { LeaderSlug } from '../../../state/factions.ts'

/** `<race>/<leader>` under `../assets/main/` — identical layout to `ORDER_MARKER_LEADER_DIR` /
 *  `CARD_BACK_SOURCE_DIR`. */
export const TRANSPORT_ART_SOURCE_DIR: Readonly<Record<LeaderSlug, string>> = {
  arcturusmengsk: 'terran/arcturusmengsk',
  jimraynor: 'terran/jimraynor',
  aldaris: 'protoss/aldaris',
  tassadar: 'protoss/tassadar',
  queenofblades: 'zerg/queenofblades',
  theovermind: 'zerg/theovermind',
}

/** The source file `scripts/prep-assets.mjs` copies for `leader`'s transport coin art. */
export function transportArtSourceFile(leader: LeaderSlug): string {
  return `main/${TRANSPORT_ART_SOURCE_DIR[leader]}/marker/special/transport.jpg`
}

/** `leaderSlug` -> the public asset path `scripts/prep-assets.mjs` copies that leader's
 *  `transport.jpg` to. Pure, total, never throws (every `LeaderSlug` has an entry). */
export function transportArt(leaderSlug: LeaderSlug): string {
  return `/assets/markers/special/transport/${leaderSlug}.jpg`
}
