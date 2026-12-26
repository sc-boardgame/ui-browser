/**
 * OpponentPlayAreaPicker — R-A's opponents'-play-area picker. Above each of the event cards,
 * show the players name.
 *
 * Serves **Saboteur**, **Informant** (`ChooseOpponentsEventCardChoice`) and **The End Draws
 * Near** (`ExecuteAnotherEventCardChoice`) — all three project to the `'inPlayCard'` target kind
 * (`live/eventCardTargets.ts`), so this is the ONE surface for all three, never a per-card
 * special case.
 */
import type { CardId } from '../../engine/types'
import { Card } from '../common/Card'
import { eventTrayCardWidthPx } from '../common/cardSizes'
import { useViewportSize } from '../common/useViewportSize'
import { pressable } from '../common/pressable'
import { useOpponentEventCardTargets } from '../../live/liveReact'
import { eventCardCommandForInPlayCard } from '../../live/eventCardTargeting'
import { submitEventCardOption } from '../../live/liveGestures'
import { EVENT_CARD_SURFACE_ATTR } from '../../live/hud/eventCardSurfaces'
import './OpponentPlayAreaPicker.css'

function submitInPlayCard(id: CardId): void {
  const command = eventCardCommandForInPlayCard(id)
  if (!command) return // withdrawn between render and click — a miss submits nothing
  void submitEventCardOption(command)
}

export function OpponentPlayAreaPicker() {
  const blocks = useOpponentEventCardTargets()
  const viewport = useViewportSize()
  const cardWidth = eventTrayCardWidthPx(viewport.width, viewport.height)

  if (blocks.length === 0) return null

  return (
    <div
      className="opponent-play-area-picker"
      aria-label="Opponents' play areas"
      {...{ [EVENT_CARD_SURFACE_ATTR]: '' }}
    >
      {blocks.map((block) => (
        <div key={block.playerId} className="opponent-play-area-picker__player">
          <h3 className="opponent-play-area-picker__name">{block.name}</h3>
          <div
            className="opponent-play-area-picker__row"
            role="group"
            aria-label={`${block.name}'s in-play event cards`}
          >
            {block.cards.map(({ id, enabled }) => (
              <div
                key={id}
                className={`opponent-play-area-picker__card${enabled ? '' : ' opponent-play-area-picker__card--disabled'}`}
                aria-disabled={enabled ? undefined : true}
                {...(enabled ? pressable(() => submitInPlayCard(id)) : {})}
              >
                <Card id={id} width={cardWidth} enlargeOnHover={false} />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
