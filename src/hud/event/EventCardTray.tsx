/**
 * EventCardTray — the centred row of the local player's own playable event cards, plus its R5
 * show/hide toggle. **Display and selection only** — no submit path of any kind, and no `legal`
 * read gates which card is clickable.
 */
import { useCallback, useEffect, useRef } from 'react'
import type { CardId } from '../../engine/types'
import { Card } from '../common/Card'
import { eventTrayCardWidthPx } from '../common/cardSizes'
import { useViewportSize } from '../common/useViewportSize'
import { pressable } from '../common/pressable'
import {
  useEventCardHand,
  useEventCardStagingOpen,
  useSelectedEventCardUsesAnotherSurface,
  useSelectedEventCardWantsTheBoard,
} from '../../live/liveReact'
import { useEventCardPlayStore } from '../../live/hud/eventCardPlayStore'
import { usePieceOwedToMap } from '../../live/hud/useEventCardTrayOpen'
import { useEventCardComposeStore } from '../../live/hud/eventCardComposeStore'
import { eventCardTrayVisibility } from '../../live/hud/eventCardTrayVisibility'
import './EventCardTray.css'

export function EventCardTray() {
  const { cards, pending, phaseOpen } = useEventCardHand()
  const viewport = useViewportSize()
  const cardWidth = eventTrayCardWidthPx(viewport.width, viewport.height)
  const selectedCardId = useEventCardPlayStore((s) => s.selectedCardId)
  const trayHidden = useEventCardPlayStore((s) => s.trayHidden)
  const select = useEventCardPlayStore((s) => s.select)
  const clearSelection = useEventCardPlayStore((s) => s.clearSelection)
  const setHidden = useEventCardPlayStore((s) => s.setHidden)
  // A plain boolean, on purpose: `hud/` may never see a `Command`, so the whole plan stays
  // behind this hook.
  const planWantsBoard = useSelectedEventCardWantsTheBoard()
  /**
   * *"When clicking that event card to execute it, it does not disappear — it stays highlighted
   * blocking the map and partly the staging area."*
   *
   * `eventCardPlanWantsTheBoard` is true for `target` and `branch` plans only, and that
   * classifier is right about what it describes: those are the plans whose affordance IS the
   * board.
   */
  const stagingOpen = useEventCardStagingOpen()
  const wantsBoard = planWantsBoard || stagingOpen
  const piecesOwed = usePieceOwedToMap()
  const boardFirst = wantsBoard || piecesOwed
  /**
   * *"when clicking an event card to execute it … either a staging area opens, or the inventory
   * opens, or something similar, prompting me to do something - however the event card stays
   * enlarged in the center of the screen, blocking me from doing the action.
   */
  const usesAnotherSurface = useSelectedEventCardUsesAnotherSurface()
  const clearCompose = useEventCardComposeStore((s) => s.clear)

  const containerRef = useRef<HTMLDivElement | null>(null)

  // A hide from a previous round never leaks into this one. A piece that has to go onto the map
  // first keeps the cards away.
  const wasOpenRef = useRef(false)
  useEffect(() => {
    if (phaseOpen && !wasOpenRef.current) setHidden(boardFirst)
    wasOpenRef.current = phaseOpen
  }, [phaseOpen, boardFirst, setHidden])

  // Nothing left to select once the phase closes (declined, played, or the round moved on).
  useEffect(() => {
    if (!phaseOpen) clearSelection()
  }, [phaseOpen, clearSelection])

  useEffect(() => {
    if (selectedCardId === null) return
    const stillSelectable =
      pending !== null ? pending === selectedCardId : cards.includes(selectedCardId)
    if (!stillSelectable) clearSelection()
  }, [selectedCardId, pending, cards, clearSelection])

  // Hides the row on the way into a state that needs the map and brings it back on the way out. Both
  // directions matter: no toggle is offered while a card is selected, so a hide that outlived its
  // reason would strand the player.
  const wasWantingBoardRef = useRef(false)
  useEffect(() => {
    if (boardFirst === wasWantingBoardRef.current) return
    wasWantingBoardRef.current = boardFirst
    setHidden(boardFirst)
  }, [boardFirst, setHidden])

  // The composition's clear-down. `eventCardComposeStore` holds a PARTIAL selection — two of
  // four areas clicked — which is meaningful only for the card it was begun on.
  useEffect(() => {
    clearCompose()
  }, [selectedCardId, clearCompose])

  /**
   * ⚠ THE CLICK-AWAY EFFECT THAT LIVED HERE IS DELETED — maintainer, from live play: *"After
   * clicking the event card to execute it, clicking anywhere outside of the button area reverts
   * it and I have to click the event card again — this should not be.
   *
   * **Nothing replaces it, because a replacement already exists.**
   */

  const clickCard = useCallback((id: CardId) => select(id), [select])

  // The one self-gate: unconditionally mounted by `HudOverlay`, renders nothing at all outside
  // `PLAY_EVENT_CARDS` (which is unconditionally the case outside live mode — see
  // `useEventCardHand`'s header) — mirrors `SetupStaging.tsx`'s own `if (!frame || ...) return null`.
  if (!phaseOpen) return null

  const visibility = eventCardTrayVisibility(phaseOpen, selectedCardId, trayHidden)
  // **The code disagrees and the code wins**: `eventCardTrayVisibility` answers `'row'` — row
  // shown, `trayHidden` deliberately IGNORED — the moment a card is selected, and that rule is
  // correct on its own terms. So setting the bit alone would leave the cards on screen for
  // exactly the case R2 is about.
  const showRow = visibility !== 'absent' && !wantsBoard

  return (
    <div className="event-card-tray" ref={containerRef}>
      {showRow && (
        <div className="event-card-tray__stack">
          {pending !== null && (
            <p className="event-card-tray__pending-note">
              The card you just drew must be resolved first.
            </p>
          )}
          <div
            className="event-card-tray__row"
            role="group"
            aria-label={
              pending !== null
                ? 'Drawn event card awaiting resolution'
                : `Event cards in hand (${cards.length})`
            }
          >
            {/*
             * The drawn card leads the row and is the only selectable thing while it is
             * pending; the hand cards below it render unavailable rather than disappearing.
             */}
            {pending !== null && (
              <div
                key={pending}
                className={`event-card-tray__card event-card-tray__card--drawn${selectedCardId === pending ? ' event-card-tray__card--selected' : ''}`}
                {...pressable(() => clickCard(pending))}
              >
                <Card
                  id={pending}
                  width={cardWidth}
                  enlargeOnHover={false}
                  forceEnlarged={selectedCardId === pending && !usesAnotherSurface}
                  enlargeAnchor="eventTray"
                />
              </div>
            )}
            {cards.length === 0 && pending === null ? (
              <p className="event-card-tray__empty">You have no event cards.</p>
            ) : (
              cards.map((id) => (
                <div
                  key={id}
                  className={`event-card-tray__card${selectedCardId === id ? ' event-card-tray__card--selected' : ''}${pending !== null ? ' event-card-tray__card--unavailable' : ''}`}
                  aria-disabled={pending !== null || undefined}
                  {...(pending !== null ? {} : pressable(() => clickCard(id)))}
                >
                  <Card
                    id={id}
                    width={cardWidth}
                    enlargeOnHover={false}
                    forceEnlarged={selectedCardId === id && !usesAnotherSurface}
                    enlargeAnchor="eventTray"
                  />
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}
