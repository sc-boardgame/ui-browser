/**
 * The in-game chat: a tab at the right screen edge with the number of new messages, and the window
 * it opens. New messages only ever change that number, so they never cover the board.
 */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
} from 'react'
import { SPECTATOR } from '../../console/connectionConfig'
import { useConsoleStore } from '../../console/consoleStore'
import { useIsLiveMode } from '../../live/liveReact'
import { sendChat } from '../../live/sendChat'
import { unreadCount, useChatStore, type ChatMessage } from '../../state/chatStore'
import { factionColorFromHeroArt } from '../../state/factions'
import { useGameStore } from '../../state/gameStore'
import { namePlayers, playerNameFrom, usePlayerNamesStore } from '../../state/playerNames'
import { useVisibleArea } from './useVisibleArea'
import './ChatWindow.css'

/** The server's limit. */
const MAX_LENGTH = 300
/** Messages of one player this close together share one heading. */
const SAME_BREATH_MS = 120_000
/** Counts as "at the end" of the chat, in px. */
const NEAR_END = 40

const CLOCK = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' })

export function ChatWindow() {
  const live = useIsLiveMode()
  const available = useChatStore((s) => s.messages !== undefined)
  const open = useChatStore((s) => s.open)
  if (!live || !available) return null
  return open ? <OpenChat /> : <ChatTab />
}

function ChatTab() {
  const seats = useConsoleStore((s) => s.seats)
  const unread = useChatStore((s) => unreadCount(s, seats))
  const setOpen = useChatStore((s) => s.setOpen)
  const news = unread === 1 ? '1 new message' : `${unread} new messages`
  return (
    <button
      type="button"
      className="chat-tab"
      aria-label={unread > 0 ? `Chat, ${news}` : 'Chat'}
      onClick={() => setOpen(true)}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 5h16v11H11l-5 4v-4H4z" />
      </svg>
      {unread > 0 && (
        <span key={unread} className="chat-tab__count">
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </button>
  )
}

function OpenChat() {
  const messages = useChatStore((s) => s.messages) ?? []
  const setOpen = useChatStore((s) => s.setOpen)
  const markRead = useChatStore((s) => s.markRead)
  const listRef = useRef<HTMLOListElement>(null)
  const atEnd = useRef(true)
  const area = useVisibleArea()
  const newest = messages.at(-1)?.id

  useEffect(markRead, [newest, markRead])

  // Follows the talk, unless the player has scrolled up to read.
  useLayoutEffect(() => {
    const list = listRef.current
    if (list && atEnd.current) list.scrollTop = list.scrollHeight
  }, [newest, area.height])

  const onScroll = () => {
    const list = listRef.current
    if (list) atEnd.current = list.scrollHeight - list.scrollTop - list.clientHeight < NEAR_END
  }

  // The game listens for keys and for presses outside its panels; what happens in here is neither.
  const onKeyDown = (e: KeyboardEvent) => {
    e.stopPropagation()
    if (e.key === 'Escape') setOpen(false)
  }

  return (
    <section
      className="chat-window"
      role="dialog"
      aria-label="Chat"
      style={
        { '--chat-top': `${area.top}px`, '--chat-height': `${area.height}px` } as CSSProperties
      }
      onKeyDown={onKeyDown}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <header className="chat-window__header">
        <h2>Chat</h2>
        <button type="button" aria-label="Close chat" onClick={() => setOpen(false)}>
          ×
        </button>
      </header>
      <ol ref={listRef} className="chat-window__messages" role="log" onScroll={onScroll}>
        {messages.length === 0 && <li className="chat-window__empty">No messages yet</li>}
        {messages.map((message, i) => (
          <Message key={message.id} message={message} before={messages[i - 1]} />
        ))}
      </ol>
      <Composer onSent={() => (atEnd.current = true)} />
    </section>
  )
}

function Message({ message, before }: { message: ChatMessage; before: ChatMessage | undefined }) {
  const spectator = message.from === SPECTATOR
  const sentHere = useChatStore((s) => s.sent.includes(message.id))
  const ownSeat = useConsoleStore((s) => s.seats.length === 1 && s.seats[0] === message.from)
  const mine = spectator ? sentHere : ownSeat
  const name = usePlayerNamesStore((s) => playerNameFrom(s.names, message.from))
  const heroArt = useGameStore((s) => s.players.find((p) => p.id === message.from)?.heroArt)
  const at = Date.parse(message.at)
  // Two messages of spectators can come from two people.
  const goesOn =
    !spectator && before?.from === message.from && at - Date.parse(before.at) < SAME_BREATH_MS
  return (
    <li
      className={`chat-message${mine ? ' chat-message--mine' : ''}${spectator ? ' chat-message--spectator' : ''}`}
      style={{ '--chat-player': heroArt && factionColorFromHeroArt(heroArt) } as CSSProperties}
    >
      {!goesOn && (
        <div className="chat-message__head">
          <b>{mine ? 'You' : spectator ? 'Spectator' : name}</b>
          {mine && spectator && <span className="chat-message__tag">Spectator</span>}
          {message.ai && <span className="chat-message__tag">AI</span>}
          {!Number.isNaN(at) && <time dateTime={message.at}>{CLOCK.format(at)}</time>}
        </div>
      )}
      {/* An AI knows its opponents only by seat. */}
      <p>{message.ai ? namePlayers(message.text) : message.text}</p>
    </li>
  )
}

function Composer({ onSent }: { onSent: () => void }) {
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // On a phone this would bring up the keyboard over the chat the player wants to read first.
  useEffect(() => {
    if (window.matchMedia?.('(pointer: fine)').matches) inputRef.current?.focus()
  }, [])

  const send = async (e: FormEvent) => {
    e.preventDefault()
    if (sending || text.trim() === '') return
    setSending(true)
    onSent()
    const failed = await sendChat(text)
    if (failed === null) setText('')
    setProblem(failed)
    setSending(false)
    inputRef.current?.focus()
  }

  return (
    <form className="chat-window__composer" onSubmit={(e) => void send(e)}>
      {problem && <p role="alert">{problem}</p>}
      <input
        ref={inputRef}
        value={text}
        maxLength={MAX_LENGTH}
        placeholder="Message"
        aria-label="Message"
        autoComplete="off"
        enterKeyHint="send"
        onChange={(e) => {
          setText(e.target.value)
          setProblem(null)
        }}
      />
      <button type="submit" disabled={sending || text.trim() === ''}>
        Send
      </button>
    </form>
  )
}
