/**
 * eventNotices — the top-right event notifier's queue (maintainer request: *"every time an event is
 * sent to the client, write the message there in a 'redish' message box ... If multiple messages
 * occur at once, make the new message appear at the top and existing messages will be moved
 * down."*, then adapted: *"only the message at the bottom disappears after [2.5] seconds -> then the
 * next message at the bottom after [2.5] seconds and so on."*).
 *
 * Deliberately a SIBLING of `liveToasts.ts`, not an extension of it. The two look similar and answer
 * different questions, and merging them would make both worse:
 *
 * | | `liveToasts` | this |
 * |---|---|---|
 * | Says | *your* submit was rejected | *something happened* in the game |
 * | Source | one command's outcome, pushed by the gesture that sent it | the server's event stream, every entry |
 * | Silent when | the submit succeeded — the board moving IS the feedback | never |
 * | Lives | top-centre, ~6s each | top-right, drained one per {@link NOTICE_DISMISS_MS} |
 *
 * A toast is about the player's own action failing; a notice is narration. One queue would have to
 * carry both meanings and every consumer would then have to ask which kind it was holding.
 *
 * ## ⚠ Why this store exists at all, rather than rendering `consoleStore.eventTail` directly
 *
 * Three reasons, and the first is a real defect avoided:
 *
 *  1. **`eventTail` is REHYDRATED FROM localStorage on load** (`consoleStore.ts`'s own doc comment
 *     on that field). Rendering the tail's last N entries as timed notices would fire a burst of
 *     stale notifications for events from a previous session every time the page opens. A notice is
 *     an announcement that something *just* happened; replaying it is a lie about when.
 *  2. **`eventTail` is capped** (`EVENT_TAIL_CAP`) and prunes from the front, so an element leaving
 *     it is not an event ending — a subscriber diffing the array would see churn that means nothing.
 *  3. Notices need their own identity, so the drain can name exactly which one it is removing and
 *     React can key them — state the tail does not carry. (The LIFETIME is not per-notice: one
 *     timer drains the queue from the bottom, `EventNotices.tsx`'s `useDrainOldest`.)
 *
 * So `EventNotices.tsx` subscribes to the tail, admits only entries whose `seq` is genuinely NEW
 * since it started watching, and pushes them here. This module stays pure queue mechanics with no
 * knowledge of events, formatting or timers — the same split `liveToasts.ts` uses.
 *
 * ## Ordering, and the cap
 *
 * `push` PREPENDS. The maintainer's rule — *"the new message appear at the top and existing messages
 * will be moved down"* — is therefore a property of the array itself rather than of a `flex-direction`
 * somewhere, so it holds for any renderer and is testable without a DOM.
 *
 * `MAX_NOTICES` bounds the queue, and the drain makes it MORE reachable rather than less: notices now
 * leave one per interval instead of each expiring on its own clock, so a fold that emits a dozen
 * events in one frame queues them all. Without a cap that is a column of notices taller than the
 * viewport, covering the board it is narrating. The OLDEST are dropped — they are next to be drained
 * anyway, and the newest is the one the player is looking at.
 */
import { create } from 'zustand'

/** How long the BOTTOM notice stays before the queue drains it — and therefore the interval at
 *  which the whole queue empties, one notice at a time (`EventNotices.tsx`'s `useDrainOldest`).
 *  The maintainer's number, stated once: 2s originally, then 2.5s. */
export const NOTICE_DISMISS_MS = 2500

/** The most notices shown at once — see this file's header on why the oldest are dropped. */
export const MAX_NOTICES = 6

export interface EventNotice {
  /** Stable identity for React keys and for `dismiss`. NOT the event's `seq`: two notices can share
   *  a seq if the server ever re-sends one, and a key collision drops a render. */
  id: number
  /** The formatted, human-readable line — `formatEvent`'s output, the same text the console's event
   *  feed shows. Formatting happens at the push site, so this module needs no catalog or viewer. */
  text: string
  /** Whose event it is, for the faction badge. */
  player: string | null
}

interface EventNoticeStore {
  /** Newest FIRST. See this file's header. */
  notices: EventNotice[]
  push: (text: string, player?: string | null) => void
  dismiss: (id: number) => void
  /** Drops everything — used when the feed is reset (a new game/connection), so notices from the
   *  old one cannot outlive it on screen. */
  clear: () => void
}

let nextId = 1

export const useEventNoticeStore = create<EventNoticeStore>((set) => ({
  notices: [],
  push: (text, player = null) =>
    set((s) => ({ notices: [{ id: nextId++, text, player }, ...s.notices].slice(0, MAX_NOTICES) })),
  dismiss: (id) => set((s) => ({ notices: s.notices.filter((n) => n.id !== id) })),
  clear: () => set({ notices: [] }),
}))
