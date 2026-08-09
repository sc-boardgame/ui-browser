/**
 * EventFeed — the live event-narration feed (doc 03 §3.5): renders `consoleStore.eventTail`
 * through `formatEvent(event, fmtCtx)` — where the `viewer` is **the seat that RECEIVED that
 * event** (`FeedEvent.seat`), not the seat that happens to be active now. That distinction is the
 * subject of `EventFeed.perSeatViewer.test.tsx`: this feed is one log across every seat's stream by
 * design, and phrasing it all as the active seat re-attributed history on every seat switch.
 * `catalog` is `session.catalog`, as the terminal's `fmtCtx(ctx)` builds it (`tui/context.ts`),
 * rebuilt here with no Node code. Redaction is server-side and formatter-aware already (e.g.
 * "you drew your starting hand" vs. "player2 drew their starting hand") — no client hiding logic.
 *
 * Auto-scrolls to the newest line unless the user has scrolled up, standard log-view behavior.
 */
import { useEffect, useRef } from 'react'
import { formatEvent } from 'sc-console/core'
import { useConsole } from './useConsole'
import { useConsoleStore } from './consoleStore'
import { padSeq } from './browserAnsi'
import './EventFeed.css'

/** How close to the bottom (px) still counts as "stuck to the bottom" after a manual scroll. */
const STICK_THRESHOLD_PX = 24

export function EventFeed() {
  const { session } = useConsole()
  const eventTail = useConsoleStore((s) => s.eventTail)
  const seats = useConsoleStore((s) => s.seats)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const stickToBottomRef = useRef(true)

  const onScroll = () => {
    const el = containerRef.current
    if (!el) return
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
    stickToBottomRef.current = distanceFromBottom <= STICK_THRESHOLD_PX
  }

  useEffect(() => {
    const el = containerRef.current
    if (!el || !stickToBottomRef.current) return
    el.scrollTop = el.scrollHeight
  }, [eventTail.length])

  // ⚠ NOT one `fmtCtx` for the whole tail. `formatEvent` phrases by viewer ("you" vs the player's
  // name, "your" vs "their"), and this feed is deliberately ONE log across every seat's stream — so
  // a single ctx built from the ACTIVE seat re-attributed every historical line to whoever happened
  // to be active, and re-worded them on each seat switch. Each entry now formats with the seat that
  // actually received it (`FeedEvent.seat`); an entry from a pre-fix persisted tail has none and
  // formats with `viewer: null`, which names every player explicitly rather than guessing.
  const catalog = session.catalog
  // The seat label is shown only when more than one seat is held — with a single seat every line
  // would carry the same tag, which is noise, and the mis-attribution it exists to make legible
  // cannot happen.
  const showSeat = seats.length > 1

  return (
    <div className="console-events">
      <div className="console-events__header">events</div>
      <div className="console-events__scroll" ref={containerRef} onScroll={onScroll}>
        {eventTail.length === 0 ? (
          <div className="console-events__empty">(no events yet)</div>
        ) : (
          eventTail.map(({ seq, event, seat }) => (
            <div className="console-events__line" key={seq}>
              <span className="console-events__seq">{padSeq(seq)}</span>
              {showSeat && <span className="console-events__seat">{seat ?? '—'}</span>}
              <span className="console-events__text">
                {formatEvent(event, { viewer: seat ?? null, catalog })}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
