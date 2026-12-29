/**
 * EventNotices — the top-right event notifier (maintainer request). Every event the server sends
 * appears here as a red message box, newest at the top; the queue drains from the BOTTOM, one
 * notice every {@link NOTICE_DISMISS_MS}. A click or tap on a notice removes it at once.
 */
import { useEffect, useRef, type MouseEvent } from 'react'
import { useConsoleStore } from '../../console/consoleStore'
import { useGameStore } from '../../state/gameStore'
import { getLiveSession } from '../sessionRegistry'
import { eventLogText } from './eventLogText'
import { NOTICE_DISMISS_MS, useEventNoticeStore, type EventNotice } from './eventNotices'
import { namePlayers } from '../../state/playerNames'
import './LiveHud.css'

/** Presentational only — the expiry timer is the QUEUE's, not the item's. See `useDrainOldest`. */
function NoticeItem({
  notice,
  onDismiss,
}: {
  notice: EventNotice
  onDismiss: (id: number, e: MouseEvent) => void
}) {
  // `role="status"` (a polite live region), not `alert`: this is narration of something that has
  // already happened, and `alert` interrupts a screen-reader user mid-sentence for every event.
  const badge = useGameStore((s) => s.players.find((p) => p.id === notice.player)?.heroArt)
  return (
    <div className="live-event-notice" role="status">
      {badge ? <img src={badge} alt="" draggable={false} /> : null}
      <span>{namePlayers(notice.text)}</span>
      <button
        type="button"
        className="live-event-notice__dismiss"
        aria-label="Dismiss"
        // Not a click-away: an open menu or a selected card stays as it is.
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => onDismiss(notice.id, e)}
      />
    </div>
  )
}

/**
 * ⚠ ONE timer for the whole queue, draining from the BOTTOM — maintainer adaptation: *"only the
 * message at the bottom disappears after 2 seconds -> then the next message at the bottom after
 * 2 seconds and so on."*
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

  // The watermark, and the tail length it was taken at. A ref, not state: it must not re-render
  // anything, and it is read and written inside the effect that owns it.
  const seenRef = useRef<{ seq: number; tailLength: number; seat: string | null } | null>(null)

  useEffect(() => {
    const push = useEventNoticeStore.getState().push
    const clear = useEventNoticeStore.getState().clear
    const reset = {
      seq: eventTail.at(-1)?.seq ?? 0,
      tailLength: eventTail.length,
      seat: activeSeat,
    }

    // First run: adopt whatever is already there without announcing it.
    if (seenRef.current === null) {
      seenRef.current = reset
      return
    }

    // A feed reset — the tail got SHORTER, which `appendEvent` alone can never do (its cap prunes
    // only while appending, so length is non-decreasing between resets). Start over, and drop any
    // notice still on screen from the game that just ended.
    if (eventTail.length < seenRef.current.tailLength) {
      seenRef.current = reset
      clear()
      return
    }

    // The notices on screen say "you" to the seat that was left. The new seat gets them again in
    // its own words, once its copies of these events arrive.
    if (seenRef.current.seat !== activeSeat) {
      const oldest = useEventNoticeStore.getState().notices.at(-1)?.seq
      if (oldest !== undefined) seenRef.current.seq = oldest - 1
      seenRef.current.seat = activeSeat
      clear()
    }

    // ⚠ The session comes from `live/sessionRegistry`, NOT from `useConsole`. `live/**` may
    // import `consoleStore`/`connectionConfig` and no other `console/**` module — the boundary
    // `importBoundary.test.ts` enforces, and which this file failed on its first draft.
    const catalog = getLiveSession()?.catalog
    const lastSeen = seenRef.current.seq
    let newest = lastSeen
    // In arrival order, so the newest ends up pushed LAST and therefore sits at the top of the
    // queue — `push` prepends.
    for (const entry of eventTail) {
      if (entry.seq <= lastSeen) continue
      // ⚠ ACTIVE SEAT ONLY, and this is REQUIRED rather than a nicety. Dedup is per seat now
      // (`consoleStore.appendEvent`), so with two seats held the same event arrives TWICE — once
      // per seat's redaction.
      if (activeSeat !== null && entry.seat !== activeSeat) continue
      newest = Math.max(newest, entry.seq)
      // `LoggedEvent` is `{seq, event}` — the wire event is the INNER field, exactly as
      // `EventFeed` destructures it. Passing the wrapper compiles nowhere and would format nothing.
      const line = eventLogText(entry.event, { viewer: entry.seat ?? null, catalog })
      if (line) push(line.text, line.player, entry.seq)
    }
    seenRef.current = { seq: newest, tailLength: eventTail.length, seat: activeSeat }
  }, [eventTail, activeSeat])

  // The queue is newest-FIRST, so the oldest — the one at the bottom of the column, and the one
  // whose turn it is to go — is the last element.
  useDrainOldest(notices.at(-1)?.id, dismiss)

  /** The older notices a small screen has no room for go too, or one would take the freed place. */
  const dismissClicked = (id: number, e: MouseEvent) => {
    const rows = e.currentTarget.closest('.live-event-notices')?.children ?? []
    const hidden = notices.filter((_, i) => rows[i] && getComputedStyle(rows[i]).display === 'none')
    for (const old of hidden) dismiss(old.id)
    dismiss(id)
  }

  if (notices.length === 0) return null

  return (
    <div className="live-event-notices" aria-label="Recent events">
      {notices.map((notice) => (
        <NoticeItem key={notice.id} notice={notice} onDismiss={dismissClicked} />
      ))}
    </div>
  )
}
