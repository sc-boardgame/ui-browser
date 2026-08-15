/**
 * The flex-spacer middle region: event cards currently in play (docs
 * .../05-component-specs.md §2.5). Read-only — display + hover-enlarge via <Card>.
 *
 * [Iteration 14, M4] Width source swapped from the flat `CARD_W_INPLAY` constant to the
 * viewport-derived `inPlayCardWidthPx` (`bottomCardSizes.ts`) — call-site plumbing only,
 * still the pre-existing `window.innerWidth`/`innerHeight` read with no resize listener
 * (matching this component's pre-Iteration-14 behaviour: it already didn't re-measure on
 * resize). No overflow/hover/click rework here — that is M7's.
 */
import { useGameStore } from '../../state/gameStore'
import { useUiScale } from '../../state/uiScale'
import { Card } from '../common/Card'
import { inPlayCardWidthPx } from '../common/bottomCardSizes'
import './EventCardsInPlay.css'

export function EventCardsInPlay() {
  const eventCardsInPlay = useGameStore((s) => s.localPlayer.eventCardsInPlay)
  const uiScale = useUiScale()
  const scaledCardWidth = inPlayCardWidthPx(
    typeof window === 'undefined' ? 1280 : window.innerWidth,
    typeof window === 'undefined' ? 720 : window.innerHeight,
    uiScale,
  )

  return (
    <div className="hud-event-cards" aria-label="Event cards in play">
      {eventCardsInPlay.map((id) => (
        <Card key={id} id={id} width={scaledCardWidth} />
      ))}
    </div>
  )
}
