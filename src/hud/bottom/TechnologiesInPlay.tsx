/**
 * The bottom bar's technology-in-play strip, sitting beside `<EventCardsInPlay>` (Iteration 6,
 * Stream H3 — docs `.../iteration6/10-technology-purchase.md` §9). Read-only — display +
 * hover-enlarge via `<Card>`, the same shape `<EventCardsInPlay>` already has.
 *
 * A NEW sibling component rather than a widened `EventCardsInPlay` (doc 10 §9.2 item 4): that
 * component's name, `aria-label` and doc comment are all event-specific, and two lists with
 * different semantics reading through one component is how a display grows a `kind` prop it
 * shouldn't need. The shared model both reuse is `<Card>` itself.
 *
 * **No placement gesture here, and no client-side rulebook.** `localPlayer.playAreaTechnologies`
 * is the server's own authoritative list (wire `Player.playAreaTechnologies`, doc 10 §9.1) — this
 * component renders exactly what it says and never inspects a technology's `outcome`/
 * `TechnologyOutcome` to decide whether a card belongs here. A technology appears here purely as
 * a CONSEQUENCE of a purchase, observed on the next re-seed like every other state change (no
 * client-side event-folding, hookup guide §2.4) — buying it (the Technology page, doc 10 §3-§7)
 * is the whole interaction.
 */
import { useGameStore } from '../../state/gameStore'
import { useUiScale, scaledPx } from '../../state/uiScale'
import { Card } from '../common/Card'
import { CARD_W_INPLAY } from '../common/cardSizes'
import './TechnologiesInPlay.css'

export function TechnologiesInPlay() {
  const playAreaTechnologies = useGameStore((s) => s.localPlayer.playAreaTechnologies)
  const uiScale = useUiScale()
  const scaledCardWidth = scaledPx(CARD_W_INPLAY, uiScale)

  return (
    <div className="hud-technologies-in-play" aria-label="Technologies in play">
      {playAreaTechnologies.map((id) => (
        <Card key={id} id={id} width={scaledCardWidth} />
      ))}
    </div>
  )
}
