/** The foot of a player's large card: how many cards are left to draw, and the discard pile. */
import type { PlayerSummary } from '../../engine/types'
import { cardBackArtFromHeroArt } from '../../state/cardBackArt'
import { useDiscardPileStore } from '../../state/discardPileStore'
import { useGameStore } from '../../state/gameStore'
import { cardFace } from '../common/cardFace'
import { cardImageSizing } from '../common/cardSrcSet'
import { statText } from '../common/statText'
import { PileArrow } from './PileArrow'
import './piles.css'

const PICTURE_PX = 64

export function PlayerPiles({ player }: { player: PlayerSummary }) {
  const cards = useGameStore((s) => s.catalog.cards)
  const openPile = useDiscardPileStore((s) => s.openPile)
  const top = player.discardPile?.at(-1)
  const topCard = top === undefined ? undefined : cards[top]
  const face = topCard && cardFace(topCard)
  const discarded = player.discardPile?.length
  return (
    <div className="player-piles">
      <div
        className="player-piles__pile"
        aria-label={`Draw pile: ${statText(player.drawPileSize)}`}
      >
        <img
          className="player-piles__card"
          src={cardBackArtFromHeroArt(player.heroArt)}
          alt=""
          draggable={false}
        />
        <span>Draw pile</span>
        <b>{statText(player.drawPileSize)}</b>
      </div>
      <button
        type="button"
        className="player-piles__pile player-piles__pile--open"
        aria-label={`Discard pile: ${statText(discarded)}. Press to look through it.`}
        onClick={(e) => {
          // Anywhere else on the large card closes it.
          e.stopPropagation()
          openPile(player.id)
        }}
      >
        {face?.kind === 'art' ? (
          <img
            className="player-piles__card"
            src={face.src}
            {...cardImageSizing(face.src, PICTURE_PX)}
            alt=""
            draggable={false}
          />
        ) : (
          <span className="player-piles__card player-piles__card--none" />
        )}
        <span>Discard pile</span>
        <b>{statText(discarded)}</b>
        <PileArrow />
      </button>
    </div>
  )
}
