/**
 * A centred, backdropped copy of the SAME `<PlayerCard>`, at `variant="large"`. Not a different
 * component and not a different set of facts: the whole value of the large view is that it is
 * the card you were already reading, bigger — a second layout would be a second thing to keep in
 * sync with every future change to the first.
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

  if (!player) return null

  return (
    // The click target is the WHOLE overlay — backdrop and card alike — so a second click
    // anywhere dismisses. The nested `<button>` below is kept even though the root now handles
    // the same click: it is what gives this dialog a real, focusable, screen-reader-announced
    // Close control, which a click handler on a `<div>` is not.
    <div
      className="player-card-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`${player.name} — details`}
      onClick={closeLargeCard}
    >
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
