/**
 * Resolve a player-owned token's visuals from that player's FACTION, not their seat. Faction
 * identity is derived from `PlayerSummary.heroArt` (see `state/factions.ts` for why heroArt,
 * not `colorIndex`/`leader`, is the right identity key in both mock and live mode) — two
 * players on the same faction now render the same color, and a faction's color no longer
 * shifts with seating order. Centralizes the ownerId -> color (and, via `makeOwnerVisuals`,
 * ownerId -> unit model url + race) lookup used by planet tokens and the drag layer.
 */
import type { PlayerSummary, Race } from '../../engine/types'
import {
  factionColorFromHeroArt,
  heroTokenArtFromHeroArt,
  leaderSlugFromHeroArt,
  RACE_BY_SLUG,
  unitModelUrlFromHeroArt,
} from '../../state/factions'
import { mindControlArt } from './tokens/boardTokenAssets'

function heroArtById(players: PlayerSummary[]): Map<string, string | undefined> {
  return new Map(players.map((p) => [p.id as string, p.heroArt]))
}

export function makeColorOf(players: PlayerSummary[]): (ownerId: string) => string {
  const byId = heroArtById(players)
  return (ownerId: string) => factionColorFromHeroArt(byId.get(ownerId))
}

export interface OwnerVisuals {
  color: string
  /** The owner's race-REPRESENTATIVE model url (marine/zealot/zergling default) —
   *  callers that know the specific unit type of a group should instead resolve via
   *  `tokens/unitModels.ts`'s `unitModelUrl(group.unitDefId, race)`, using the `race` field
   *  below, and use this only as that function's fallback. */
  unitModelUrl: string
  race: Race
  /** The owner's hero-token art — what a hero unit stands on (ui-browser#101). */
  heroTokenArt: string
  /** The mind-control marker drawn beside a unit THIS player controls by Mind Control (Brood War
   *  `KEY-BW-260`) — Aldaris' or Tassadar's own printing (`boardTokenAssets.ts`). */
  mindControlArt: string
}

/** Like `makeColorOf`, but also resolves the owner's race (and its race-representative unit
 *  model url, kept as the default/fallback) — for rendering real unit models on the map. */
export function makeOwnerVisuals(players: PlayerSummary[]): (ownerId: string) => OwnerVisuals {
  const byId = heroArtById(players)
  return (ownerId: string) => {
    const heroArt = byId.get(ownerId)
    return {
      color: factionColorFromHeroArt(heroArt),
      unitModelUrl: unitModelUrlFromHeroArt(heroArt),
      race: RACE_BY_SLUG[leaderSlugFromHeroArt(heroArt)],
      heroTokenArt: heroTokenArtFromHeroArt(heroArt),
      mindControlArt: mindControlArt(leaderSlugFromHeroArt(heroArt)),
    }
  }
}
