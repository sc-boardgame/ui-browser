/**
 * ResearchCardPicker — a special Research order's purchased cards, face up, for the
 * SPECIAL_CAPABILITY choice (sc-boardgame/ui-browser#90): *"instead of using the buttonarea the
 * cards should be shown and be clickable (with confirm / decline)"*.
 *
 * Laid out like `OpponentPlayAreaPicker` (a centred row of `<Card>`s at the event-tray width), but
 * a click only PICKS a card; the Commands bar's Confirm takes it to hand and its Decline draws an
 * Event card instead (`CommandsArea.tsx`, `live/specialResearch.ts`). Renders `null` unless `legal`
 * offers a card to take. Mounted unconditionally in `HudOverlay.tsx`.
 */
import { useEffect } from 'react'
import { Card } from '../common/Card'
import { eventTrayCardWidthPx } from '../common/cardSizes'
import { useViewportSize } from '../common/useViewportSize'
import { pressable } from '../common/pressable'
import { useSpecialResearchCards } from '../../live/liveReact'
import { clearSpecialResearchPick, toggleSpecialResearchPick } from '../../live/liveGestures'
import './ResearchCardPicker.css'

export function ResearchCardPicker() {
  const cards = useSpecialResearchCards()
  const open = cards !== null
  const viewport = useViewportSize()
  const cardWidth = eventTrayCardWidthPx(viewport.width, viewport.height)

  // A pick never outlives the step it was made in.
  useEffect(() => {
    if (!open) clearSpecialResearchPick()
  }, [open])

  if (!cards) return null

  return (
    <div className="research-card-picker" aria-label="Purchased technology cards">
      <h3 className="research-card-picker__title">The cards you bought</h3>
      <div className="research-card-picker__row" role="group">
        {cards.map(({ id, picked }) => (
          <div
            key={id}
            className={`research-card-picker__card${picked ? ' research-card-picker__card--picked' : ''}`}
            aria-pressed={picked}
            {...pressable(() => toggleSpecialResearchPick(id))}
          >
            <Card id={id} width={cardWidth} enlargeOnHover={false} />
          </div>
        ))}
      </div>
    </div>
  )
}
