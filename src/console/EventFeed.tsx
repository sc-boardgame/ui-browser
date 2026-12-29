/**
 * EventFeed — the live event-narration feed: renders `consoleStore.eventTail` through
 * `formatEvent(event, fmtCtx)` — where the `viewer` is **the seat that RECEIVED that event**
 * (`FeedEvent.seat`), not the seat that happens to be active now. That distinction is the
 * subject of `EventFeed.perSeatViewer.test.tsx`: this feed is one log across every seat's stream
 * by design, and phrasing it all as the active seat re-attributed history on every seat switch.
 */
import { useEffect, useRef } from 'react'
import { formatEvent } from 'sc-console/core'
import { useConsole } from './useConsole'
import { useConsoleStore } from './consoleStore'
import { padSeq } from './browserAnsi'
import { useNamePlayers } from '../state/playerNames'
import './EventFeed.css'

/** How close to the bottom (px) still counts as "stuck to the bottom" after a manual scroll. */
const STICK_THRESHOLD_PX = 24

export function EventFeed() {
  const { session } = useConsole()
  const eventTail = useConsoleStore((s) => s.eventTail)
  const activeSeat = useConsoleStore((s) => s.activeSeat)
  const namePlayers = useNamePlayers()
  const containerRef = useRef<HTMLDivElement | null>(null)
  const stickToBottomRef = useRef(true)

  const onScroll = () => {
    const el = containerRef.current
    if (!el) return
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
    stickToBottomRef.current = distanceFromBottom <= STICK_THRESHOLD_PX
  }

  /**
   * ⚠ THE FEED IS FILTERED TO THE ACTIVE SEAT — maintainer, correcting an earlier attempt at
   * this: *"you prefixed the event log message with the player it belongs to — what I want: Only
   * the event log entries that belong to the currently selected seat should be shown!!"*
   */
  const catalog = session.catalog
  const visible = activeSeat === null ? eventTail : eventTail.filter((e) => e.seat === activeSeat)

  useEffect(() => {
    const el = containerRef.current
    if (!el || !stickToBottomRef.current) return
    el.scrollTop = el.scrollHeight
  }, [visible.length])

  return (
    <div className="console-events">
      <div className="console-events__header">events</div>
      <div className="console-events__scroll" ref={containerRef} onScroll={onScroll}>
        {visible.length === 0 ? (
          <div className="console-events__empty">(no events yet)</div>
        ) : (
          visible.map(({ seq, event, seat }) => (
            <div className="console-events__line" key={seq}>
              <span className="console-events__seq">{padSeq(seq)}</span>
              <span className="console-events__text">
                {namePlayers(formatEvent(event, { viewer: seat ?? null, catalog }))}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
