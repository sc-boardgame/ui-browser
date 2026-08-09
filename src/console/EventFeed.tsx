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
  const activeSeat = useConsoleStore((s) => s.activeSeat)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const stickToBottomRef = useRef(true)

  const onScroll = () => {
    const el = containerRef.current
    if (!el) return
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
    stickToBottomRef.current = distanceFromBottom <= STICK_THRESHOLD_PX
  }

  /**
   * ⚠ THE FEED IS FILTERED TO THE ACTIVE SEAT — maintainer, correcting an earlier attempt at this:
   * *"you prefixed the event log message with the player it belongs to — what I want: Only the
   * event log entries that belong to the currently selected seat should be shown!!"*
   *
   * The first fix stopped the MIS-ATTRIBUTION (every line was phrased for whoever was active, so
   * history re-worded itself on each seat switch) but left both seats' events interleaved and
   * labelled. Labelling makes the mixing legible; it does not remove it. This does.
   *
   * With the filter in place the `viewer` for every surviving line is, by construction, the active
   * seat — but each still formats with its OWN `entry.seat` rather than a shared ctx. That is not
   * redundant: it is what makes the two rules independent, so a future change to the filter cannot
   * silently reintroduce lines phrased for the wrong viewer.
   *
   * `activeSeat === null` (no seat held) shows everything: there is no seat to filter to, and an
   * empty panel would read as broken rather than as "nothing selected".
   *
   * ⚠ An entry with no `seat` — a tail persisted before that field existed — matches no seat and is
   * therefore not shown. Deliberate: it was redacted for whichever seat was active when it was
   * received, which is exactly what must not leak. Self-healing, since every new event carries one.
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
                {formatEvent(event, { viewer: seat ?? null, catalog })}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
