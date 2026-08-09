/**
 * EventNotices — the top-right event notifier (maintainer request). Every event the server sends
 * appears here as a red message box for {@link NOTICE_DISMISS_MS}, newest at the top.
 *
 * Thin, exactly like `LiveToasts.tsx`: the queue is `eventNotices.ts`, this owns the subscription,
 * the formatting and the per-notice timer.
 *
 * ## ⚠ "New since I started watching" is the whole correctness problem
 *
 * `consoleStore.eventTail` is not a stream — it is an accumulating, capped, **localStorage-rehydrated**
 * array (see its own doc comment, and `eventNotices.ts`'s header). Subscribing naively and notifying
 * on anything that appears would fire a burst of notices for last session's events on every page
 * load, and would re-fire them on any resubscribe.
 *
 * So the watermark: on mount, record the highest `seq` the tail already holds and announce nothing
 * for it. From then on only entries with a strictly greater `seq` become notices, and the watermark
 * advances past everything it has seen. Consequences worth stating because each is deliberate:
 *
 *  - **A reload announces nothing**, however full the rehydrated tail is. Correct: those events did
 *    not just happen, and a notice claims they did.
 *  - **Seq is the identity, not array position.** `appendEvent` already dedups and enforces
 *    monotonicity (`consoleStore.ts`), and the cap prunes from the FRONT — so positions shift under
 *    a subscriber for reasons that are not new events. A watermark over `seq` is immune to both.
 *  - **A feed reset** (`connect()` to another game wipes the tail) makes the tail shorter and its
 *    seqs restart. That is caught by the tail's own length dropping below what was last seen, which
 *    resets the watermark and clears the queue — otherwise a new game's first events would be
 *    silently swallowed as "not newer than" the previous game's.
 *
 * ## Formatting
 *
 * `formatEvent(event, fmtCtx)` — the SAME function and the same `fmtCtx` shape the console's
 * `EventFeed` uses (`{ viewer, catalog }`), assembled from the two sources `live/**` is allowed to
 * reach (see the effect's own note on the import boundary). Not re-derived:
 * redaction is server-side and formatter-aware already, so a second phrasing here would be a second
 * place for "you drew" vs "player2 drew" to be got wrong.
 */
import { useEffect, useRef } from 'react'
import { formatEvent } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { getLiveSession } from '../sessionRegistry'
import { NOTICE_DISMISS_MS, useEventNoticeStore, type EventNotice } from './eventNotices'
import './LiveHud.css'

function NoticeItem({ notice, onDismiss }: { notice: EventNotice; onDismiss: (id: number) => void }) {
  useEffect(() => {
    const id = window.setTimeout(() => onDismiss(notice.id), NOTICE_DISMISS_MS)
    return () => window.clearTimeout(id)
  }, [notice.id, onDismiss])

  // `role="status"` (a polite live region), not `alert`: this is narration of something that has
  // already happened, and `alert` interrupts a screen-reader user mid-sentence for every event.
  return (
    <div className="live-event-notice" role="status">
      {notice.text}
    </div>
  )
}

export function EventNotices() {
  const eventTail = useConsoleStore((s) => s.eventTail)
  const activeSeat = useConsoleStore((s) => s.activeSeat)
  const notices = useEventNoticeStore((s) => s.notices)
  const dismiss = useEventNoticeStore((s) => s.dismiss)

  // The watermark, and the tail length it was taken at — see this file's header. A ref, not state:
  // it must not re-render anything, and it is read and written inside the effect that owns it.
  const seenRef = useRef<{ seq: number; tailLength: number } | null>(null)

  useEffect(() => {
    const push = useEventNoticeStore.getState().push
    const clear = useEventNoticeStore.getState().clear
    const highestSeq = eventTail.at(-1)?.seq ?? 0

    // First run: adopt whatever is already there without announcing it.
    if (seenRef.current === null) {
      seenRef.current = { seq: highestSeq, tailLength: eventTail.length }
      return
    }

    // A feed reset — the tail got SHORTER, which `appendEvent` alone can never do (its cap prunes
    // only while appending, so length is non-decreasing between resets). Start over, and drop any
    // notice still on screen from the game that just ended.
    if (eventTail.length < seenRef.current.tailLength) {
      seenRef.current = { seq: highestSeq, tailLength: eventTail.length }
      clear()
      return
    }

    // ⚠ The session comes from `live/sessionRegistry`, NOT from `useConsole()`. `live/**` may
    // import `consoleStore`/`connectionConfig` and no other `console/**` module — the boundary
    // `importBoundary.test.ts` enforces, and which this file failed on its first draft. The
    // registry exists for exactly this: `liveGestures.ts` and `CommandChooser.tsx` reach the one
    // live session the same way. `viewer` comes off the STORE (a real subscription, so a seat
    // change re-renders); `catalog` is a session-owned mutable field, and `formatEvent` degrades to
    // raw ids while it is undefined — the same graceful degrade `EventFeed` documents.
    const fmtCtx = { viewer: activeSeat, catalog: getLiveSession()?.catalog }
    const lastSeen = seenRef.current.seq
    // In arrival order, so the newest ends up pushed LAST and therefore sits at the top of the
    // queue — `push` prepends. Pushing a batch in reverse would invert the maintainer's rule for
    // exactly the burst case the rule is about.
    for (const entry of eventTail) {
      if (entry.seq <= lastSeen) continue
      // `LoggedEvent` is `{seq, event}` — the wire event is the INNER field, exactly as
      // `EventFeed` destructures it. Passing the wrapper compiles nowhere and would format nothing.
      push(formatEvent(entry.event, fmtCtx))
    }
    seenRef.current = { seq: Math.max(lastSeen, highestSeq), tailLength: eventTail.length }
  }, [eventTail, activeSeat])

  if (notices.length === 0) return null

  return (
    <div className="live-event-notices" aria-label="Recent events">
      {notices.map((notice) => (
        <NoticeItem key={notice.id} notice={notice} onDismiss={dismiss} />
      ))}
    </div>
  )
}
