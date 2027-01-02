/**
 * The viewer's own faction identity, in the three values every piece renderer takes
 * (`race`/`color`/`leaderSlug`) — resolved exactly the way `hud/build/BuildOverlay.tsx` already
 * resolves it for the build modals (`players.find(localPlayerId)` → `leaderSlugFromHeroArt` →
 * `RACE_BY_SLUG`/`factionColorFromHeroArt`), rather than a second derivation that could disagree
 * with the build surface about which leader the local player is.
 */
import type { Race } from '../../engine/types'
import { nextZAxisRouteColor } from '../../live/projection/zAxisColors'
import type { ZAxisColorName } from '../../live/projection/zAxisColors'
import { factionColorFromHeroArt, leaderSlugFromHeroArt, RACE_BY_SLUG } from '../../state/factions'
import type { LeaderSlug } from '../../state/factions'
import { useGameStore } from '../../state/gameStore'

export interface SetupPieceVisuals {
  race: Race
  color: string
  leaderSlug: LeaderSlug
  /** The marker a z-axis route placed now will get. */
  zAxisColor: ZAxisColorName
}

export function useSetupPieceVisuals(): SetupPieceVisuals {
  // Two plain reference reads — never a selector that allocates (see `SetupStaging.tsx`'s
  // `NO_PLANETS_IN_HAND` for why that distinction crashed this component once already).
  const players = useGameStore((s) => s.players)
  const localPlayerId = useGameStore((s) => s.localPlayerId)
  const zAxisColor = useGameStore((s) => nextZAxisRouteColor(s.planets))
  const me = players.find((p) => p.id === localPlayerId)
  const leaderSlug = leaderSlugFromHeroArt(me?.heroArt)
  return {
    race: RACE_BY_SLUG[leaderSlug],
    color: factionColorFromHeroArt(me?.heroArt),
    leaderSlug,
    zAxisColor,
  }
}
