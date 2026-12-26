/**
 * Per-LEADER transport-token art (`RouteMarkerToken`'s real coin model, replacing the old
 * neutral hex-prism placeholder). Every base-game leader prints its own faction-colored
 * transport marker.
 *
 * Leader-slug resolution itself is NOT duplicated here — callers derive it from
 * `PlayerSummary.heroArt` (or `RouteMarkerState.heroArt`) via `leaderSlugFromHeroArt`
 * (`src/state/factions.ts`), the one place that mapping lives.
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
