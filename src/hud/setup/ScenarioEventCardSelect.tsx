/** Desperate Alliance's last step of Setup (`SCEN-BW-410`): four of six Event cards for the game. */
import { useEffect, useState } from 'react'
import type { CardId, Catalog, ScenarioEventCardChoice } from '../../engine/types'
import { Card } from '../common/Card'
import { useViewportSize } from '../common/useViewportSize'
import { SUBMIT_GUARD_MS } from './FactionSelect'
import { PickerBar } from './PickerBar'
import { PickerHeader } from './PickerHeader'
import { cardRowWidthPx } from './leadershipCardSizes'
import { toggleEventCard } from './scenarioEventCards'
import './ScenarioEventCardSelect.css'

export interface ScenarioEventCardSelectProps {
  choice: ScenarioEventCardChoice
  catalog: Catalog
  onCommit: (cards: readonly CardId[]) => boolean
  /** Puts the cards aside to look at the map. */
  onShowMap: () => void
}

export function ScenarioEventCardSelect({
  choice,
  catalog,
  onCommit,
  onShowMap,
}: ScenarioEventCardSelectProps) {
  const { offered, picks, taken } = choice
  const choosing = offered.length > 0
  const [picked, setPicked] = useState<readonly CardId[]>([])
  const [submitting, setSubmitting] = useState(false)
  useEffect(() => {
    if (!submitting) return
    const timer = setTimeout(() => setSubmitting(false), SUBMIT_GUARD_MS)
    return () => clearTimeout(timer)
  }, [submitting])

  const cards = choosing ? offered : taken
  const viewport = useViewportSize()
  const width = cardRowWidthPx(viewport.width, viewport.height, cards.length)
  const left = picks - picked.length
  const prompt = !choosing
    ? { title: 'Your cards for this game', detail: 'Waiting for the other player.' }
    : left > 0
      ? { title: `Pick ${left}${picked.length > 0 ? ' more' : ''}`, detail: undefined }
      : { title: 'Take these cards?', detail: 'This is final.' }

  return (
    <div className="leadership-select event-select">
      <PickerHeader
        eyebrow="Setup"
        title={`Choose ${picks} Event cards`}
        detail="You play one per round, all Stage I cards first. The others leave the game."
      />
      <div className="leadership-select__cards" role="group" aria-label="Event cards">
        {cards.map((id) => {
          const name = catalog.cards[id]?.name
          return (
            <button
              key={id}
              type="button"
              className="event-select__card"
              style={{ width }}
              aria-pressed={picked.includes(id)}
              aria-label={name}
              disabled={!choosing}
              // A press would focus the card, which enlarges it over its neighbours before the click.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setPicked((now) => toggleEventCard(now, id, picks))}
            >
              <Card id={id} width={width} enlargeAnchor="prompt" />
              <span className="event-select__name">{name}</span>
            </button>
          )
        })}
      </div>
      <PickerBar title={prompt.title} detail={prompt.detail} active={choosing}>
        <div className="picker-bar__actions">
          <button type="button" className="picker-bar__secondary" onClick={onShowMap}>
            Map
          </button>
          {choosing && (
            <button
              type="button"
              className="faction-picker__action"
              disabled={left > 0 || submitting}
              onClick={() => {
                if (onCommit(picked)) setSubmitting(true)
              }}
            >
              {submitting ? 'Confirming…' : 'Confirm'}
            </button>
          )}
        </div>
      </PickerBar>
    </div>
  )
}
