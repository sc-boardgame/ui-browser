/**
 * projectInPlay — each player's face-up play area, for the in-play panel beside every player card
 * (`hud/inplay/PlayerInPlayPanel.tsx`): permanent technologies, Leadership cards, and the units
 * held off-board on those Leadership cards.
 *
 * Every input here is PUBLIC for every viewer — `PlayerView` leaves `Player.playAreaTechnologies`,
 * `Player.leadershipCardsInPlayArea`, `Player.armedLeadershipCards` and every `Unit.location`
 * untouched — so this is safe to populate for every seat, exactly like `eventCardsInPlay`.
 *
 * DISPLAY ONLY: which card may receive a unit, or which held units may leave a card, is never read
 * from here. That answer is the legal set's (`live/commandBridge.ts`).
 */
import type { PlayerView as WirePlayerView } from 'sc-console/core'
import { cardId, leadershipCardKey, unitDefId } from '../../engine/types'
import type { CardHeldUnits, CardId } from '../../engine/types'
import { uiLeadershipCardId } from './projectCatalog'

export interface PlayerInPlay {
  playAreaTechnologies: CardId[]
  leadershipCardsInPlay: CardId[]
  cardHeldUnits: CardHeldUnits[]
}

interface WireLeadershipCardId {
  faction: string
  stage: string
  index: number
}

function uiCardFor(id: WireLeadershipCardId): CardId {
  return cardId(
    uiLeadershipCardId(
      id.faction as Parameters<typeof uiLeadershipCardId>[0],
      id.stage as Parameters<typeof uiLeadershipCardId>[1],
      id.index,
    ),
  )
}

/** One entry per player in `wire.state.players`, keyed by the wire `PlayerId`. */
export function projectPlayersInPlay(wire: WirePlayerView): Map<string, PlayerInPlay> {
  const state = wire.state

  // Held units, grouped per (owner, card) and then per unit type, in one pass over the units.
  const heldByOwner = new Map<string, Map<string, { id: WireLeadershipCardId; types: Map<string, number> }>>()
  for (const entry of state.units) {
    const loc = entry.value.location
    if (loc?.['@kind'] !== 'HeldOnLeadershipCard') continue
    const owner = entry.value.id.owner
    const key = leadershipCardKey(loc.card)
    let perOwner = heldByOwner.get(owner)
    if (!perOwner) {
      perOwner = new Map()
      heldByOwner.set(owner, perOwner)
    }
    let perCard = perOwner.get(key)
    if (!perCard) {
      perCard = { id: loc.card, types: new Map() }
      perOwner.set(key, perCard)
    }
    perCard.types.set(entry.value.id.type, (perCard.types.get(entry.value.id.type) ?? 0) + 1)
  }

  const out = new Map<string, PlayerInPlay>()
  for (const entry of state.players) {
    const p = entry.value
    const leadership: CardId[] = []
    const seen = new Set<string>()
    const addLeadership = (id: WireLeadershipCardId) => {
      const key = leadershipCardKey(id)
      if (seen.has(key)) return
      seen.add(key)
      leadership.push(uiCardFor(id))
    }
    for (const id of p.leadershipCardsInPlayArea ?? []) addLeadership(id)
    for (const armed of p.armedLeadershipCards ?? []) addLeadership(armed.key)

    const cardHeldUnits: CardHeldUnits[] = []
    for (const [key, held] of [...(heldByOwner.get(p.id) ?? new Map()).entries()].sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    )) {
      // A card holding units is in play by construction; listed anyway so its units always have a
      // card to render on, even on a view that somehow omits it from the play area.
      addLeadership(held.id)
      cardHeldUnits.push({
        card: uiCardFor(held.id),
        cardKey: key,
        units: [...held.types.entries()]
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
          .map(([type, count]) => ({ unitDefId: unitDefId(type), count })),
      })
    }

    out.set(p.id, {
      playAreaTechnologies: (p.playAreaTechnologies ?? []).map((c) => cardId(c)),
      leadershipCardsInPlay: leadership,
      cardHeldUnits,
    })
  }
  return out
}
