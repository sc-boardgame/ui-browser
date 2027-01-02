/**
 * consoleStore — the zustand slice the ui-browser console panel renders from. Holds ONLY what
 * React must render for the panel: connection/seat projection off the `GameSession`, the current
 * (re-fetched-on-demand) view, a capped event-narration tail, and panel chrome.
 *
 * `ConsoleProvider` (./ConsoleProvider.tsx) is the only place that pushes into the
 * connection/seat/view/event fields, via `sessionWiring.ts`'s callback wiring and
 * `sessionActions.ts`'s seat/hotseat/resync wrappers; `screen`/`open` are set by the UI
 * directly.
 */
import { create } from 'zustand'
import type { Command, GameSession, LoggedEvent, PlayerView, StreamState } from 'sc-console/core'
import {
  SPECTATOR,
  clearEventTail,
  loadConnection,
  loadEventTail,
  saveConnection,
  saveEventTail,
} from './connectionConfig'
import { reconcileFeedGame } from './feedGameIdentity'

/**
 * Which panel screen is currently showing. 'status' needs no view — it renders from the
 * connection/notices/status fields directly; every other screen is view-backed (re-rendered from
 * `view` on refresh).
 */
export type ScreenKey =
  | 'status'
  | 'board'
  | 'planet'
  | 'player'
  | 'hand'
  | 'battle'
  | 'setup'
  | 'research'
  | 'eventcards'
  | 'legalcmd'

/** Ring-buffer caps — keep the store from growing unbounded across a long game. */
/**
 * ⚠ This cap counts entries, and the tail holds **one entry per (event, seat)** — not one per
 * event.
 *
 * Before it, a seat only ever received events from the stretches during which it was active, so
 * the tail held roughly one copy per event and 200 meant 200.
 */
export const EVENT_TAIL_CAP = 1000
export const NOTICE_CAP = 20

/** Why the board is held back for a saved seat: still connecting, its server starting again, retrying, or seat turned down. */
export type ConnectGate = 'connecting' | 'waking' | 'unreachable' | 'refused'

export interface ConsoleNotice {
  line: string
  /** How often it has come up; a repeat counts here instead of adding another line. */
  count: number
}

export interface ConsoleStore {
  // ---- panel chrome ----
  /** Is the floating panel visible? */
  open: boolean
  /** Flips `open` and persists it to `connectionConfig` (best-effort; a no-op with no ambient
   *  `localStorage`, e.g. under test) so a reload restores the panel to how it was left. */
  toggleOpen: () => void
  /** Sets `mapLive` and persists it to `connectionConfig` (same best-effort pattern as
   *  `toggleOpen`) — the "Map: live/mock" toggle in `ConnectBar`. */
  setMapLive: (on: boolean) => void

  // ---- connection & seats (projected from the session; see syncSeatMeta) ----
  /** Not itself a session getter (GameSession has no `.baseUrl`) — tracked here by
   *  `ConsoleProvider`/`connect()` alongside session (re)construction. */
  baseUrl: string
  /** Non-null while a saved seat has no live game yet; `EngineProvider` then hides the board. */
  connectGate: ConnectGate | null
  connectionState: StreamState
  /** The connection was lost because the game was suspended, and its server is starting again. */
  waking: boolean
  seats: string[]
  activeSeat: string | null
  hotseat: boolean
  lastSeq: number | undefined
  /**
   * The persisted "Map: live/mock" opt-out — default `true`. Live mode itself is
   * `src/live/liveMode.ts`'s `isLiveMode({activeSeat, mapLive})`; this field is just the
   * manual-override half of that policy.
   */
  mapLive: boolean
  /** The server's current-turn player, from `onTurnChange` (a hotseat auto-switch fires this
   *  too, since the active seat changes under the hood). */
  currentPlayer: string | null
  /** The latest different notices, oldest first, capped at `NOTICE_CAP`. */
  notices: ConsoleNotice[]

  // ---- the current view (re-fetched on staleness) + the accumulated event tail ----
  view: PlayerView | undefined
  viewSeq: number | undefined
  /**
   * A single, monotonic, seq-deduped tail accumulated from EVERY seat's stream over the life of
   * this connection (bug #2 — the console holds all seats, so the Log tab shows one gap-free
   * history) — capped at `EVENT_TAIL_CAP`. Cleared ONLY by `connect` (`resetSeatProjection`); a
   * seat switch/resync/hotseat auto-switch must NOT clear or reload it (see `resetView`).
   */
  eventTail: FeedEvent[]
  /**
   * Which GAME `eventTail` belongs to (`GET /api/meta`'s `gameId`), or `undefined` when the feed
   * has never been attributed. Set by `syncGameId`, which the provider calls once per
   * constructed session BEFORE any seat stream starts.
   */
  gameId: string | undefined

  // ---- which screen the panel shows ----
  screen: ScreenKey
  screenArg: string | undefined

  // ============================================================================================
  // EXTENSION POINT: the legal-command drill-down path, pending-command state, and the payment /
  // card-set / retreat / starting-forces editor state all belong here as ADDITIONAL fields +
  // setters.

  /**
   * hookup Phase 3, M4: the confirm/editor handoff MAILBOX. A fully-formed `Command` a map
   * gesture picked (via `src/live/confirmHandoff.ts`'s `openConfirmFor`) or the chooser
   * popover's "open in console" row, awaiting `DoMenu`'s existing `ConfirmSend`/editor flow.
   */
  pendingConfirm: Command | null
  /** Set the mailbox (a picked command) or clear it (`null`, on send/back). */
  setPendingConfirm: (cmd: Command | null) => void

  // ---- setters (called by ConsoleProvider's session-callback wiring + action wrappers + UI) ----
  setBaseUrl: (baseUrl: string) => void
  setConnectionState: (state: StreamState) => void
  /**
   * Appends one event to the tail (capped) and advances `lastSeq` to it — the ONLY place
   * `lastSeq` moves on an event (seat ops separately sync it via `syncSeatMeta`).
   */
  appendEvent: (e: FeedEvent) => void
  /**
   * Reconcile the feed against the game the server says it is actually serving (`session.meta`'s
   * `gameId`) — `feedGameIdentity.ts`'s `reconcileFeedGame` is the rule, this is the effect.
   */
  syncGameId: (gameId: string) => void
  setView: (view: PlayerView, seq: number) => void
  pushNotice: (line: string) => void
  setCurrentPlayer: (player: string | null) => void
  /** Pull activeSeat/seats/hotseat/lastSeq off the session. Called after any seat/hotseat op and
   *  from `onTurnChange` (a hotseat auto-switch changes the active seat under the hood). */
  syncSeatMeta: (session: GameSession) => void
  /**
   * Clears ONLY `view`/`viewSeq` — called on seat switch / resync / first `addSeat` (per-seat
   * redaction means a seat switch invalidates the previously-shown view).
   */
  resetView: () => void
  /**
   * Clears `view`/`viewSeq`/`eventTail`/`lastSeq`/`gameId` — called ONLY by `connect` (a new
   * base URL / fresh session starts a fresh feed). NOT used for seat switch/resync/hotseat — see
   * `resetView`.
   */
  resetSeatProjection: () => void
  setScreen: (screen: ScreenKey, arg?: string) => void
}

/**
 * One entry in the console's event feed: `sc-console`'s own `LoggedEvent`, plus **which seat's
 * stream delivered it**.
 */
export interface FeedEvent extends LoggedEvent {
  /** The seat whose stream delivered this event — the viewer its redaction and phrasing belong to.
   *  Absent only for entries rehydrated from a pre-fix persisted tail. */
  seat?: string
}

const TAIL_SAVE_DELAY_MS = 250
let tailSaveTimer: ReturnType<typeof setTimeout> | undefined

/** Persist the event tail once per burst: writing all of it on every event froze long replays. */
function scheduleTailSave(): void {
  tailSaveTimer ??= setTimeout(flushEventTail, TAIL_SAVE_DELAY_MS)
}

function cancelTailSave(): void {
  clearTimeout(tailSaveTimer)
  tailSaveTimer = undefined
}

/** Write a pending tail now; also runs when the page is hidden or closed. */
export function flushEventTail(): void {
  if (tailSaveTimer === undefined) return
  cancelTailSave()
  const { baseUrl, gameId, lastSeq, eventTail } = useConsoleStore.getState()
  saveEventTail({ baseUrl, gameId, lastSeq, eventTail })
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushEventTail)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushEventTail()
  })
}

export const useConsoleStore = create<ConsoleStore>((set) => {
  // Reload-survival rehydration: read whatever tail `connectionConfig` has persisted for the
  // base URL it CURRENTLY names.
  const persistedTail = loadEventTail(loadConnection().baseUrl)

  return {
    open: false,
    baseUrl: '',
    connectGate: null,
    connectionState: 'idle',
    waking: false,
    seats: [],
    activeSeat: null,
    hotseat: false,
    lastSeq: persistedTail?.lastSeq,
    mapLive: true,
    currentPlayer: null,
    notices: [],
    view: undefined,
    viewSeq: undefined,
    eventTail: persistedTail?.eventTail ?? [],
    gameId: persistedTail?.gameId,
    screen: 'status',
    screenArg: undefined,
    pendingConfirm: null,

    setPendingConfirm: (cmd) => set({ pendingConfirm: cmd }),

    toggleOpen: () =>
      set((s) => {
        const open = !s.open
        saveConnection({ ...loadConnection(), open })
        return { open }
      }),

    setMapLive: (on) =>
      set(() => {
        saveConnection({ ...loadConnection(), mapLive: on })
        return { mapLive: on }
      }),

    setBaseUrl: (baseUrl) => set({ baseUrl }),

    setConnectionState: (state) => set({ connectionState: state }),

    appendEvent: (e) =>
      set((s) => {
        // ⚠ DEDUP IS PER SEAT, not across the whole tail — and that is load-bearing now that the
        // feed is FILTERED to the active seat (`EventFeed`). Every seat streams the same events,
        // each redacted for its own viewer; a tail-wide "seq <= newest" guard kept whichever
        // copy arrived first and dropped the other, so the losing seat's view of that event did
        // not exist at all.
        const newestForSeat = s.eventTail.reduce<number | undefined>(
          (acc, x) => (x.seat === e.seat ? (acc === undefined || x.seq > acc ? x.seq : acc) : acc),
          undefined,
        )
        if (newestForSeat !== undefined && e.seq <= newestForSeat) return {} // dedup / out-of-order
        const eventTail = [...s.eventTail, e]
        if (eventTail.length > EVENT_TAIL_CAP) {
          eventTail.splice(0, eventTail.length - EVENT_TAIL_CAP)
        }
        // Write-through, best-effort: keyed on the CURRENT `baseUrl` so a later reload restores
        // exactly this feed, and `lastSeq` is persisted alongside so a reload's dedup guard
        // picks up right where this one left off even though the cap may have already dropped
        // the event that seq belonged to.
        const lastSeq = s.lastSeq !== undefined && s.lastSeq > e.seq ? s.lastSeq : e.seq
        scheduleTailSave()
        return { eventTail, lastSeq }
      }),

    syncGameId: (gameId) =>
      set((s) => {
        switch (
          reconcileFeedGame({ gameId: s.gameId, hasEvents: s.eventTail.length > 0 }, gameId)
        ) {
          case 'keep':
            return {}
          case 'adopt':
            return { gameId }
          case 'clear':
            cancelTailSave()
            clearEventTail() // best-effort; the stale blob must not outlive the game it came from.
            return {
              gameId,
              eventTail: [],
              lastSeq: undefined,
              view: undefined,
              viewSeq: undefined,
              pendingConfirm: null,
            }
        }
      }),

    setView: (view, seq) => set({ view, viewSeq: seq }),

    pushNotice: (line) =>
      set((s) => {
        const count = (s.notices.find((n) => n.line === line)?.count ?? 0) + 1
        const notices = [...s.notices.filter((n) => n.line !== line), { line, count }]
        if (notices.length > NOTICE_CAP) notices.splice(0, notices.length - NOTICE_CAP)
        return { notices }
      }),

    setCurrentPlayer: (player) => set({ currentPlayer: player }),

    syncSeatMeta: (session) =>
      set({
        activeSeat: session.activeSeat,
        seats: session.seatPlayers,
        hotseat: session.hotseatEnabled,
        lastSeq: session.lastSeq,
      }),

    resetView: () => set({ view: undefined, viewSeq: undefined }),

    resetSeatProjection: () =>
      set(() => {
        cancelTailSave()
        clearEventTail() // best-effort; see `resetSeatProjection`'s own doc comment above.
        return {
          view: undefined,
          viewSeq: undefined,
          eventTail: [],
          lastSeq: undefined,
          gameId: undefined,
        }
      }),

    setScreen: (screen, arg) => set({ screen, screenArg: arg }),
  }
})

/** This page watches the game without a seat. */
export function useSpectating(): boolean {
  return useConsoleStore((s) => s.activeSeat === SPECTATOR)
}
