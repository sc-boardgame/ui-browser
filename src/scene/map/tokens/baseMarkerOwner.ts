/**
 * Pure owner -> leader-slug resolution for the base marker (`BaseMarker.tsx`). A planet's
 * `base?.ownerId` (`PlanetState.base`, `src/engine/types.ts`) names a PLAYER, not a leader — this
 * file is the one place that turns "whose base is this" into "which leader's `base.jpg` do we
 * paint on it", chaining a `players` lookup into the already-tested `leaderSlugFromHeroArt`
 * (`src/state/factions.ts`) — the exact same resolution shape `RouteMarkerToken`'s caller already
 * uses for transport art (`leaderSlugFromHeroArt(marker.heroArt)`).
 *
 * Kept three-independent (no React/three import) so it's directly unit-testable without a
 * renderer, mirroring `zAxisMarkerGeometry.ts` / `baseMarkerGeometry.ts`'s own precedent of
 * extracting non-visual logic out of a token component.
 *
 * Never throws: an `ownerId` with no matching entry in `players` (a defensive-only case — the
 * view model should never point `base.ownerId` at a nonexistent player) degrades the same way
 * `leaderSlugFromHeroArt(undefined)` already does, to `DEFAULT_LEADER_SLUG`.
 */
import type { PlayerId, PlayerSummary } from '../../../engine/types'
import { leaderSlugFromHeroArt, type LeaderSlug } from '../../../state/factions'

/** `players` + a planet's `base.ownerId` -> that owner's leader slug, resolved via the owner's
 *  own `heroArt` field (never `PlayerSummary.leader`/`.race` — see `factions.ts`'s header for why
 *  `heroArt` is the one reliable cross-mode leader identifier). */
export function resolveBaseMarkerLeaderSlug(players: PlayerSummary[], ownerId: PlayerId): LeaderSlug {
  const owner = players.find((p) => p.id === ownerId)
  return leaderSlugFromHeroArt(owner?.heroArt)
}
