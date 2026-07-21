/**
 * EventFeed — the live event-narration feed (doc 03 §3.5): renders `consoleStore.eventTail`
 * through `formatEvent(event, fmtCtx)`, where `fmtCtx = { viewer: session.activeSeat, catalog:
 * session.catalog }` — exactly what the terminal's `fmtCtx(ctx)` builds (`tui/context.ts`),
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

  const fmtCtx = { viewer: session.activeSeat, catalog: session.catalog }

  return (
    <div className="console-events">
      <div className="console-events__header">events</div>
      <div className="console-events__scroll" ref={containerRef} onScroll={onScroll}>
        {eventTail.length === 0 ? (
          <div className="console-events__empty">(no events yet)</div>
        ) : (
          eventTail.map(({ seq, event }) => (
            <div className="console-events__line" key={seq}>
              <span className="console-events__seq">{padSeq(seq)}</span>
              <span className="console-events__text">{formatEvent(event, fmtCtx)}</span>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
