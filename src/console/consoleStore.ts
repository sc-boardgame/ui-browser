/**
 * consoleStore — the zustand slice the ui-browser console panel renders from (hookup Phase 2,
 * Stream B — see docs/agents/tasks/hookup1-plan/hookup1-phase2/02-console-session-and-state.md
 * §2.2). Holds ONLY what React must render for the panel: connection/seat projection off the
 * `GameSession`, the current (re-fetched-on-demand) view, a capped event-narration tail, and
 * panel chrome. The authoritative game state stays server-side — no client-side event folding
 * (design ch. 4, FR-3.3).
 *
 * `ConsoleProvider` (./ConsoleProvider.tsx) is the only place that pushes into the
 * connection/seat/view/event fields, via `sessionWiring.ts`'s callback wiring and
 * `sessionActions.ts`'s seat/hotseat/resync wrappers; `screen`/`open` are set by the UI (Stream
 * C/D) directly. Narrow-selector convention: `useConsoleStore(s => s.connectionState)`, never
 * destructure the whole store.
 *
 * Import ALL wire-shaped types from `sc-console/core` — never re-declare a wire type (design
 * ch. 8: no second wire mirror). `ScreenKey` below is NOT a wire type — it is a `ui-browser`-local
 * UI concept (which panel screen is showing), owned here.
 *
 * THIS SHAPE IS FROZEN for Streams C and D (the Stream B contract). Stream D's menu/editor UI
 * slice is added ONLY at the marked extension point below, as additional fields/setters — nothing
 * above that comment may be reshaped.
 */
import { create } from 'zustand'
import type { GameSession, LoggedEvent, PlayerView, StreamState } from 'sc-console/core'

/** Which panel screen is currently showing (Stream C renders each via the matching `core`
 *  `build*` function). 'status' needs no view — it renders from the connection/notices/status
 *  fields directly; every other screen is view-backed (re-rendered from `view` on refresh). */
export type ScreenKey = 'status' | 'board' | 'planet' | 'player' | 'hand' | 'battle' | 'setup'

/** Ring-buffer caps — keep the store from growing unbounded across a long game. */
export const EVENT_TAIL_CAP = 200
export const NOTICE_CAP = 20

export interface ConsoleStore {
  // ---- panel chrome ----
  /** Is the floating panel visible? Stream C's vertical toggle button flips this. */
  open: boolean
  toggleOpen: () => void

  // ---- connection & seats (projected from the session; see syncSeatMeta) ----
  /** Not itself a session getter (GameSession has no `.baseUrl`) — tracked here by
   *  `ConsoleProvider`/`connect()` alongside session (re)construction. */
  baseUrl: string
  connectionState: StreamState
  seats: string[]
  activeSeat: string | null
  hotseat: boolean
  lastSeq: number | undefined
  /** The server's current-turn player, from `onTurnChange` (a hotseat auto-switch fires this
   *  too, since the active seat changes under the hood). */
  currentPlayer: string | null
  /** Ring buffer of `onNotice` lines, capped at `NOTICE_CAP`. */
  notices: string[]

  // ---- the current view (re-fetched on staleness) + the active seat's event tail ----
  view: PlayerView | undefined
  viewSeq: number | undefined
  /** Capped tail of the active seat's event log, capped at `EVENT_TAIL_CAP`. */
  eventTail: LoggedEvent[]

  // ---- which screen the panel shows ----
  screen: ScreenKey
  screenArg: string | undefined

  // ============================================================================================
  // EXTENSION POINT (Stream D): the legal-command drill-down path, pending-command state, and the
  // payment / card-set / retreat / starting-forces editor state all belong here as ADDITIONAL
  // fields + setters. Nothing ABOVE this comment may be reshaped to make room for it — Stream B's
  // shape above is frozen.
  // ============================================================================================

  // ---- setters (called by ConsoleProvider's session-callback wiring + action wrappers + UI) ----
  setBaseUrl: (baseUrl: string) => void
  setConnectionState: (state: StreamState) => void
  /** Appends one event to the tail (capped). The session already guarantees `onEvent` fires
   *  exactly once per newly-inserted event (seq-dedup'd), so no de-dup is done here. */
  appendEvent: (e: LoggedEvent) => void
  setView: (view: PlayerView, seq: number) => void
  /** Replace the whole event tail (capped at `EVENT_TAIL_CAP`). Used on a seat change to repopulate
   *  the feed with the NEW active seat's OWN redacted history from the session's per-seat log — so
   *  switching to a held seat shows that seat's events, not a blank feed. */
  setEventTail: (tail: readonly LoggedEvent[]) => void
  pushNotice: (line: string) => void
  setCurrentPlayer: (player: string | null) => void
  /** Pull activeSeat/seats/hotseat/lastSeq off the session. Called after any seat/hotseat op and
   *  from `onTurnChange` (a hotseat auto-switch changes the active seat under the hood). */
  syncSeatMeta: (session: GameSession) => void
  /** Clears `view`/`viewSeq`/`eventTail` — called on seat switch / resync / first `addSeat`
   *  (per-seat redaction means a seat switch invalidates everything previously shown). */
  resetSeatProjection: () => void
  setScreen: (screen: ScreenKey, arg?: string) => void
}

export const useConsoleStore = create<ConsoleStore>((set) => ({
  open: false,
  baseUrl: '',
  connectionState: 'idle',
  seats: [],
  activeSeat: null,
  hotseat: false,
  lastSeq: undefined,
  currentPlayer: null,
  notices: [],
  view: undefined,
  viewSeq: undefined,
  eventTail: [],
  screen: 'status',
  screenArg: undefined,

  toggleOpen: () => set((s) => ({ open: !s.open })),

  setBaseUrl: (baseUrl) => set({ baseUrl }),

  setConnectionState: (state) => set({ connectionState: state }),

  appendEvent: (e) =>
    set((s) => {
      const eventTail = [...s.eventTail, e]
      if (eventTail.length > EVENT_TAIL_CAP) {
        eventTail.splice(0, eventTail.length - EVENT_TAIL_CAP)
      }
      return { eventTail }
    }),

  setView: (view, seq) => set({ view, viewSeq: seq }),

  setEventTail: (tail) =>
    set(() => {
      const eventTail =
        tail.length > EVENT_TAIL_CAP ? tail.slice(tail.length - EVENT_TAIL_CAP) : [...tail]
      return { eventTail }
    }),

  pushNotice: (line) =>
    set((s) => {
      const notices = [...s.notices, line]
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

  resetSeatProjection: () => set({ view: undefined, viewSeq: undefined, eventTail: [] }),

  setScreen: (screen, arg) => set({ screen, screenArg: arg }),
}))
