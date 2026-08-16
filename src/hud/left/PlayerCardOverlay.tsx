/**
 * [Iteration 16 follow-up] The player card's LARGE VIEW — maintainer: *"add a 'large view'. When
 * clicking a player card it should appear bigger (and on mobile WITH buildings and modules)."*
 *
 * A centred, backdropped copy of the SAME `<PlayerCard>`, at `variant="large"`. Not a different
 * component and not a different set of facts: the whole value of the large view is that it is the
 * card you were already reading, bigger — a second layout would be a second thing to keep in sync
 * with every future change to the first.
 *
 * ## The mobile half of the ask
 *
 * On a phone the rail's cards drop their buildings and modules (they do not fit legibly at a phone's
 * card width). The large view is where those come back, and that falls out of the variant rather
 * than needing its own logic: `PlayerCard.css`'s phone rule hides those two rows for
 * `:not(.player-card--large)`, so the large card keeps them at every viewport. See that rule for the
 * full reasoning.
 *
 * ## Which cards open it
 *
 * Opponent cards. The viewer's OWN card is already the Inventory toggle — an earlier, explicit
 * maintainer instruction ("pressing the own player card should open the inventory") — and one
 * gesture cannot do both. Opponents have no inventory to open, so the two asks partition cleanly by
 * whose card it is rather than contradicting each other. `PlayerCard.tsx` is where that split lives.
 *
 * Dismissal is click-away, Escape, or pressing the same card again (`toggleLargeCard`) — three ways
 * out, because this surface has no business trapping anyone: it is a readout with no action in it.
 */
import { useEffect } from 'react'
import { useGameStore } from '../../state/gameStore'
import { usePlayerCardStore } from '../../state/playerCardStore'
import { PlayerCard } from './PlayerCard'
import './PlayerCardOverlay.css'

export function PlayerCardOverlay() {
  const enlargedPlayerId = usePlayerCardStore((s) => s.enlargedPlayerId)
  const closeLargeCard = usePlayerCardStore((s) => s.closeLargeCard)
  const players = useGameStore((s) => s.players)
  // Re-read from the store rather than holding a snapshot — a card left open across a view refresh
  // shows current numbers, which for a live game is the point of looking at it.
  const player = players.find((p) => p.id === enlargedPlayerId)

  useEffect(() => {
    if (!player) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeLargeCard()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [player, closeLargeCard])

  // A stale id (the player left, or the view no longer lists them) closes rather than rendering an
  // empty frame — the same "absent is absent" rule the card itself follows for its own fields.
  if (!player) return null

  return (
    <div className="player-card-overlay" role="dialog" aria-modal="true" aria-label={`${player.name} — details`}>
      {/* The backdrop owns dismissal, not the card: a click that lands ON the card must not close
          it, or the enlarged card would be unreadable on a touch device where every scroll starts
          with a touch. */}
      <button
        type="button"
        className="player-card-overlay__backdrop"
        aria-label="Close"
        onClick={closeLargeCard}
      />
      <div className="player-card-overlay__card">
        <PlayerCard player={player} variant="large" />
      </div>
    </div>
  )
}
