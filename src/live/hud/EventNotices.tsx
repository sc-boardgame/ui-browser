/**
 * EventNotices — the top-right event notifier (maintainer request). Every event the server sends
 * appears here as a red message box, newest at the top; the queue drains from the BOTTOM, one
 * notice every {@link NOTICE_DISMISS_MS}.
 *
 * Thin, exactly like `LiveToasts.tsx`: the queue is `eventNotices.ts`, this owns the subscription,
 * the formatting and the queue's single drain timer (`useDrainOldest` below — read its note before
 * changing anything about the timing, the dependency is load-bearing).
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
import { useConsoleStore } from '../../console/consoleStore'
import { useGameStore } from '../../state/gameStore'
import { getLiveSession } from '../sessionRegistry'
import { eventLogText } from './eventLogText'
import { NOTICE_DISMISS_MS, useEventNoticeStore, type EventNotice } from './eventNotices'
import { namePlayers } from '../../state/playerNames'
import './LiveHud.css'

/** Presentational only — the expiry timer is the QUEUE's, not the item's. See `useDrainOldest`. */
function NoticeItem({ notice }: { notice: EventNotice }) {
  // `role="status"` (a polite live region), not `alert`: this is narration of something that has
  // already happened, and `alert` interrupts a screen-reader user mid-sentence for every event.
  const badge = useGameStore((s) => s.players.find((p) => p.id === notice.player)?.heroArt)
  return (
    <div className="live-event-notice" role="status">
      {badge ? <img src={badge} alt="" draggable={false} /> : null}
      <span>{namePlayers(notice.text)}</span>
    </div>
  )
}

/**
 * ⚠ ONE timer for the whole queue, draining from the BOTTOM — maintainer adaptation: *"only the
 * message at the bottom disappears after 2 seconds -> then the next message at the bottom after 2
 * seconds and so on."* (the interval itself was then raised to 2.5s — one constant,
 * {@link NOTICE_DISMISS_MS}, which is why that adjustment touched no logic)
 *
 * The first version gave every notice its own timer, started when it was pushed. That is the
 * obvious design and it produces the wrong behaviour for a burst: five events arriving together
 * start five timers together and all five vanish at once, two seconds later. What was asked for is
 * a QUEUE DRAINED AT A STEADY CADENCE — the bottom one goes, two seconds later the next bottom one,
 * and so on — so a burst is readable one line at a time instead of flashing and disappearing.
 *
 * **The dependency is the OLDEST notice's id, and that is the whole mechanism.** A new message
 * arriving on top does not change who is at the bottom, so the effect does not re-run and the
 * bottom message's two seconds are not restarted by traffic above it. The effect re-runs exactly
 * when the bottom slot changes hands — i.e. after a removal — which re-arms the next interval. A
 * dependency on the array (or its length) instead would reset the countdown on every arrival, and a
 * steady stream of events would keep the oldest notice on screen forever.
 *
 * `id` rather than the object: identity is stable across the store's immutable array rewrites, so
 * the effect does not churn when an unrelated notice is added or removed.
 */
function useDrainOldest(oldestId: number | undefined, dismiss: (id: number) => void): void {
  useEffect(() => {
    if (oldestId === undefined) return
    const timer = window.setTimeout(() => dismiss(oldestId), NOTICE_DISMISS_MS)
    return () => window.clearTimeout(timer)
  }, [oldestId, dismiss])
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
    // ⚠ NOT the active seat — the seat that DELIVERED each event (`FeedEvent.seat`). Same defect
    // the console feed carried and the same fix: `formatEvent` phrases by viewer, this tail is one
    // log across every seat's stream, so formatting with whoever is active now attributes a line
    // recorded under another seat to the current one. A pre-fix persisted entry has no seat and
    // formats with `viewer: null`, naming every player explicitly rather than guessing.
    const catalog = getLiveSession()?.catalog
    const lastSeen = seenRef.current.seq
    // In arrival order, so the newest ends up pushed LAST and therefore sits at the top of the
    // queue — `push` prepends. Pushing a batch in reverse would invert the maintainer's rule for
    // exactly the burst case the rule is about.
    for (const entry of eventTail) {
      if (entry.seq <= lastSeen) continue
      // ⚠ ACTIVE SEAT ONLY, and this is REQUIRED rather than a nicety. Dedup is per seat now
      // (`consoleStore.appendEvent`), so with two seats held the same event arrives TWICE — once
      // per seat's redaction. Without this the notifier would announce every event twice, in two
      // phrasings. It is also the same rule the console feed applies, for the same reason: a notice
      // about the other seat's private view is not this player's to see.
      if (activeSeat !== null && entry.seat !== activeSeat) continue
      // `LoggedEvent` is `{seq, event}` — the wire event is the INNER field, exactly as
      // `EventFeed` destructures it. Passing the wrapper compiles nowhere and would format nothing.
      const line = eventLogText(entry.event, { viewer: entry.seat ?? null, catalog })
      if (line) push(line.text, line.player)
    }
    seenRef.current = { seq: Math.max(lastSeen, highestSeq), tailLength: eventTail.length }
  }, [eventTail, activeSeat])

  // The queue is newest-FIRST, so the oldest — the one at the bottom of the column, and the one
  // whose turn it is to go — is the last element.
  useDrainOldest(notices.at(-1)?.id, dismiss)

  if (notices.length === 0) return null

  return (
    <div className="live-event-notices" aria-label="Recent events">
      {notices.map((notice) => (
        <NoticeItem key={notice.id} notice={notice} />
      ))}
    </div>
  )
}
