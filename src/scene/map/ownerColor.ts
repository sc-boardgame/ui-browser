/**
 * Resolve a player-owned token's visuals from that player's FACTION, not their seat. Faction
 * identity is derived from `PlayerSummary.heroArt` (see `state/factions.ts` for why heroArt,
 * not `colorIndex`/`leader`, is the right identity key in both mock and live mode) — two
 * players on the same faction now render the same color, and a faction's color no longer
 * shifts with seating order. Centralizes the ownerId -> color (and, via `makeOwnerVisuals`,
 * ownerId -> unit model url) lookup used by planet tokens and the drag layer.
 */
import type { PlayerSummary } from '../../engine/types'
import { factionColorFromHeroArt, unitModelUrlFromHeroArt } from '../../state/factions'

function heroArtById(players: PlayerSummary[]): Map<string, string | undefined> {
  return new Map(players.map((p) => [p.id as string, p.heroArt]))
}

export function makeColorOf(players: PlayerSummary[]): (ownerId: string) => string {
  const byId = heroArtById(players)
  return (ownerId: string) => factionColorFromHeroArt(byId.get(ownerId))
}

export interface OwnerVisuals {
  color: string
  unitModelUrl: string
}

/** Like `makeColorOf`, but also resolves the owner's race-appropriate unit model url — for
 *  rendering real unit models on the map (consumed by a later stream). */
export function makeOwnerVisuals(players: PlayerSummary[]): (ownerId: string) => OwnerVisuals {
  const byId = heroArtById(players)
  return (ownerId: string) => {
    const heroArt = byId.get(ownerId)
    return {
      color: factionColorFromHeroArt(heroArt),
      unitModelUrl: unitModelUrlFromHeroArt(heroArt),
    }
  }
}
