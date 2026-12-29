/**
 * eventNotices — the top-right event notifier's queue (maintainer request: *"every time an event
 * is sent to the client, write the message there in a 'redish' message box... If multiple
 * messages occur at once, make the new message appear at the top and existing messages will be
 * moved down."*, then adapted: *"only the message at the bottom disappears after [2.5] seconds
 * -> then the next message at the bottom after [2.5] seconds and so on."*).
 */
import { create } from 'zustand'

/**
 * How long the BOTTOM notice stays before the queue drains it — and therefore the interval at
 * which the whole queue empties, one notice at a time (`EventNotices.tsx`'s `useDrainOldest`).
 */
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
  /** The event's number in the game. */
  seq?: number
}

interface EventNoticeStore {
  /** Newest FIRST. */
  notices: EventNotice[]
  push: (text: string, player?: string | null, seq?: number) => void
  dismiss: (id: number) => void
  /** Drops everything — used when the feed is reset (a new game/connection), so notices from the
   *  old one cannot outlive it on screen. */
  clear: () => void
}

let nextId = 1

export const useEventNoticeStore = create<EventNoticeStore>((set) => ({
  notices: [],
  push: (text, player = null, seq) =>
    set((s) => ({
      notices: [{ id: nextId++, text, player, seq }, ...s.notices].slice(0, MAX_NOTICES),
    })),
  dismiss: (id) => set((s) => ({ notices: s.notices.filter((n) => n.id !== id) })),
  clear: () => set({ notices: [] }),
}))
