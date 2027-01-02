/**
 * The in-game chat as this browser knows it. `messages` stays `undefined` on a server without a chat.
 *
 * Its text is the players' own: show it as plain text, and keep it out of the event feed and of
 * bug reports, which are published.
 */
import { create } from 'zustand'
import type { ChatMessage } from 'sc-console/core'
import { SPECTATOR } from '../console/connectionConfig'

export type { ChatMessage }

const STORAGE_KEY = 'sc-ui.chat-read'
const GAMES_KEPT = 20

/** The newest message read, by game address. */
type ReadMarks = [game: string, id: number][]

function storedMarks(): ReadMarks {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    return Array.isArray(value) ? (value as ReadMarks) : []
  } catch {
    return []
  }
}

interface ChatStore {
  game: string
  messages: readonly ChatMessage[] | undefined
  /** Id of the newest message this player has seen. */
  readTo: number
  open: boolean
  /** Ids of the messages sent from here. All spectators write under the same name. */
  sent: readonly number[]
  /** Starts over for the game at this address. */
  enter: (game: string) => void
  setMessages: (messages: readonly ChatMessage[]) => void
  setOpen: (open: boolean) => void
  markRead: () => void
}

export const useChatStore = create<ChatStore>((set, get) => ({
  game: '',
  messages: undefined,
  readTo: 0,
  open: false,
  sent: [],
  enter: (game) => {
    const mark = storedMarks().find(([address]) => address === game)
    set({ game, messages: undefined, readTo: Number(mark?.[1]) || 0, open: false, sent: [] })
  },
  setMessages: (messages) => set({ messages }),
  setOpen: (open) => set({ open }),
  markRead: () => {
    const { game, messages, readTo } = get()
    const newest = messages?.at(-1)?.id ?? 0
    if (newest <= readTo) return
    set({ readTo: newest })
    try {
      const others = storedMarks().filter(([address]) => address !== game)
      const marks: ReadMarks = [[game, newest], ...others.slice(0, GAMES_KEPT - 1)]
      localStorage.setItem(STORAGE_KEY, JSON.stringify(marks))
    } catch {
      // Private browsing: read messages count as new again after a reload.
    }
  },
}))

/** How many messages others wrote since the chat was last looked at. */
export function unreadCount(
  { messages, readTo, sent }: Pick<ChatStore, 'messages' | 'readTo' | 'sent'>,
  ownSeats: readonly string[],
): number {
  const own = (m: ChatMessage) =>
    m.from === SPECTATOR ? sent.includes(m.id) : ownSeats.includes(m.from)
  return (messages ?? []).filter((m) => m.id > readTo && !own(m)).length
}
