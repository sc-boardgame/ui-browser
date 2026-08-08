/**
 * The flex-spacer middle region: event cards currently in play (docs
 * .../05-component-specs.md §2.5). Read-only — display + hover-enlarge via <Card>.
 */
import { useGameStore } from '../../state/gameStore'
import { useUiScale, scaledPx } from '../../state/uiScale'
import { Card } from '../common/Card'
import { CARD_W_INPLAY } from '../common/cardSizes'
import './EventCardsInPlay.css'

export function EventCardsInPlay() {
  const eventCardsInPlay = useGameStore((s) => s.localPlayer.eventCardsInPlay)
  const uiScale = useUiScale()
  const scaledCardWidth = scaledPx(CARD_W_INPLAY, uiScale)

  return (
    <div className="hud-event-cards" aria-label="Event cards in play">
      {eventCardsInPlay.map((id) => (
        <Card key={id} id={id} width={scaledCardWidth} />
      ))}
    </div>
  )
}
