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
 * Dismissal is A CLICK ANYWHERE, Escape, or pressing the originating card again
 * (`toggleLargeCard`). Nothing in here traps anyone, because there is nothing in here to act on:
 * it is a readout.
 *
 * ⚠️ The click-anywhere part supersedes an earlier decision in this file, which deliberately kept
 * clicks on the CARD from dismissing — the stated reason was that a touch device starts every
 * scroll with a touch, so a card-wide close target would make an enlarged card unreadable. That
 * reasoning does not hold here and should not have been applied: this card does not scroll. It is
 * sized to fit the viewport on both axes (`PlayerCardOverlay.css`'s `min(90vw, 118vh, 560px)`), so
 * there is no gesture a player needs to make on it that a dismissal could swallow. Maintainer:
 * *"clicking anywhere again in the large player card view should close it again."*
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
    // The click target is the WHOLE overlay — backdrop and card alike — so a second click anywhere
    // dismisses. The nested `<button>` below is kept even though the root now handles the same
    // click: it is what gives this dialog a real, focusable, screen-reader-announced Close control,
    // which a click handler on a `<div>` is not. Both call the same idempotent action, so the click
    // that hits the button and then bubbles here closes exactly once.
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
