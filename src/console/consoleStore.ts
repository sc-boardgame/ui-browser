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
import type { Command, GameSession, LoggedEvent, PlayerView, StreamState } from 'sc-console/core'
import { clearEventTail, loadConnection, loadEventTail, saveConnection, saveEventTail } from './connectionConfig'
import { reconcileFeedGame } from './feedGameIdentity'

/** Which panel screen is currently showing (Stream C renders each via the matching `core`
 *  `build*` function). 'status' needs no view — it renders from the connection/notices/status
 *  fields directly; every other screen is view-backed (re-rendered from `view` on refresh).
 *  `'research'`/`'eventcards'` (iteration 5, doc 04 §4.4/§4.5's Option A — separate screens, NOT
 *  folded into `'player'`) dispatch to `core`'s new `buildResearch`/`buildEventCards`.
 *
 *  `'legalcmd'` (console-tabs task): shows the currently-legal commands for the active seat, via
 *  `core`'s `buildLegalCommands(legal, view, catalog)`. Unlike every screen above, its input isn't
 *  reachable from `view` alone — `legal` lives in `useLiveStore` (the map-bridge's coalesced
 *  legal-command cache), so `ScreenView` threads it through as an extra argument to
 *  `buildScreenLines` rather than this store growing a `legal` field of its own (this store stays
 *  the frozen Stream B shape; `legal` already has a documented home in `liveStore.ts`). */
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
 * event. Every held seat streams the same events, each redacted for its own viewer (see
 * `appendEvent`), so a two-seat hotseat consumes it twice as fast as a single-seat session, and
 * `EventFeed` — which filters to the active seat — shows each player only `cap / seats` of history.
 *
 * Raised 200 → 1000 alongside the sc-console fix that made the per-seat backfill real
 * (`GameSession.bootstrap` resuming from each seat's own `log.lastSeq`). Before it, a seat only ever
 * received events from the stretches during which it was active, so the tail held roughly one copy
 * per event and 200 meant 200. Now that each seat genuinely receives everything, 200 would have
 * meant ~100 events of visible history per player in a two-seat game — turning the gappy log that
 * fix removed into a *truncated* one, which reads as the same bug.
 *
 * 1000 matches `sc-console`'s own `EventLog` default capacity, so the browser tail and the session's
 * per-seat logs run out at the same depth instead of one silently clipping the other.
 */
export const EVENT_TAIL_CAP = 1000
export const NOTICE_CAP = 20

/** Why the board is held back for a saved seat: still connecting, retrying, or seat turned down. */
export type ConnectGate = 'connecting' | 'unreachable' | 'refused'

export interface ConsoleStore {
  // ---- panel chrome ----
  /** Is the floating panel visible? Stream C's vertical toggle button flips this. */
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
  seats: string[]
  activeSeat: string | null
  hotseat: boolean
  lastSeq: number | undefined
  /**
   * The persisted "Map: live/mock" opt-out (hookup Phase 3, doc 02 §2.2) — default `true`. Live
   * mode itself is `src/live/liveMode.ts`'s `isLiveMode({activeSeat, mapLive})`; this field is
   * just the manual-override half of that policy. Same persistence pattern as `toggleOpen`.
   */
  mapLive: boolean
  /** The server's current-turn player, from `onTurnChange` (a hotseat auto-switch fires this
   *  too, since the active seat changes under the hood). */
  currentPlayer: string | null
  /** Ring buffer of `onNotice` lines, capped at `NOTICE_CAP`. */
  notices: string[]

  // ---- the current view (re-fetched on staleness) + the accumulated event tail ----
  view: PlayerView | undefined
  viewSeq: number | undefined
  /** A single, monotonic, seq-deduped tail accumulated from EVERY seat's stream over the life of
   *  this connection (bug #2 — the console holds all seats, so the Log tab shows one gap-free
   *  history) — capped at `EVENT_TAIL_CAP`. Cleared ONLY by `connect()` (`resetSeatProjection`); a
   *  seat switch/resync/hotseat auto-switch must NOT clear or reload it (see `resetView`).
   *
   *  Reload-survival: write-through persisted to `connectionConfig` on every `appendEvent`
   *  (best-effort, same no-op-with-no-ambient-`localStorage` pattern as `open`/`mapLive`) and
   *  rehydrated once at store-creation time (below) for whatever `baseUrl` `connectionConfig`
   *  currently names — so a page RELOAD against the same server restores the feed, while a
   *  genuine `connect()` to a different (or the same) base URL still starts empty, same as
   *  before this fix. */
  eventTail: FeedEvent[]
  /**
   * Which GAME `eventTail` belongs to (`GET /api/meta`'s `gameId`), or `undefined` when the feed
   * has never been attributed. Set by `syncGameId`, which the provider calls once per constructed
   * session BEFORE any seat stream starts.
   *
   * One server serves many games over its life, all at the same `baseUrl`, and each game's journal
   * restarts at seq 1 — so without this the rehydrated tail of a PREVIOUS game both showed stale
   * narration and wedged `appendEvent`'s monotonic guard shut against every event of the new one.
   * See `feedGameIdentity.ts`. Deliberately keyed on the game, not the seat: a hotseat/seat switch
   * stays inside one game and must keep the accumulating feed (bug #2).
   */
  gameId: string | undefined

  // ---- which screen the panel shows ----
  screen: ScreenKey
  screenArg: string | undefined

  // ============================================================================================
  // EXTENSION POINT (Stream D): the legal-command drill-down path, pending-command state, and the
  // payment / card-set / retreat / starting-forces editor state all belong here as ADDITIONAL
  // fields + setters. Nothing ABOVE this comment may be reshaped to make room for it — Stream B's
  // shape above is frozen.
  // ============================================================================================

  /**
   * hookup Phase 3, M4 (doc 04 §4.1): the confirm/editor handoff MAILBOX. A fully-formed `Command`
   * a map gesture picked (via `src/live/confirmHandoff.ts`'s `openConfirmFor`) or the chooser
   * popover's "open in console" row, awaiting `DoMenu`'s existing `ConfirmSend`/editor flow. This
   * is deliberately NOT menu navigation state — `DoMenu`'s `menuReducer` stays component-local per
   * Stream D's original decision; this is a one-shot imperative channel `DoMenu` consumes and
   * clears (on send-success or back/cancel), not a second source of truth for "what's showing".
   */
  pendingConfirm: Command | null
  /** Set the mailbox (a picked command) or clear it (`null`, on send/back). */
  setPendingConfirm: (cmd: Command | null) => void

  // ---- setters (called by ConsoleProvider's session-callback wiring + action wrappers + UI) ----
  setBaseUrl: (baseUrl: string) => void
  setConnectionState: (state: StreamState) => void
  /**
   * Appends one event to the tail (capped) and advances `lastSeq` to it — the ONLY place
   * `lastSeq` moves on an event (seat ops separately sync it via `syncSeatMeta`). Seq-deduped and
   * monotonic: an event whose `seq` is <= the newest seq already in the tail is ignored (a safety
   * net for a resync/re-bootstrap re-delivering a seq the tail already has — events otherwise
   * arrive strictly increasing). This is what makes `eventTail` safe to accumulate across seat
   * switches (bug #2): every active seat's stream feeds the SAME tail, so a duplicate delivered by
   * a fresh per-seat bootstrap is dropped instead of appended twice. Also write-through persists
   * the (post-cap) tail to `connectionConfig` under the CURRENT `baseUrl` (best-effort — see
   * `eventTail`'s own doc comment above), so the same dedup/monotonic guard still holds after a
   * reload rehydrates `lastSeq` from storage.
   */
  appendEvent: (e: FeedEvent) => void
  /**
   * Reconcile the feed against the game the server says it is actually serving (`session.meta()`'s
   * `gameId`) — `feedGameIdentity.ts`'s `reconcileFeedGame` is the rule, this is the effect.
   *
   * A DIFFERENT game (or a tail from before this field existed, which cannot be proven to be this
   * game's) wipes `eventTail`, `lastSeq`, the persisted blob, and the state derived from them that
   * would otherwise be misleading: `view`/`viewSeq` (the previous game's board) and
   * `pendingConfirm` (a command built against a game that no longer exists — sending it would be
   * rejected at best). The SAME game is a no-op, which is what makes this safe to call on every
   * session construction and every first `addSeat`.
   *
   * This is NOT a seat-change hook: a hotseat switch or `switchSeat` leaves `gameId` alone and so
   * resolves to `'keep'`, preserving the cross-seat accumulation the feed is documented to have
   * (bug #2). Only a new GAME clears it.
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
   * redaction means a seat switch invalidates the previously-shown view). Deliberately does NOT
   * touch `eventTail`: the event feed is a single, monotonic, seq-deduped accumulation across
   * every seat's stream for the whole connection (bug #2) — it must survive a seat switch, not be
   * cleared or reloaded from the new seat's own (gappy) per-seat history.
   */
  resetView: () => void
  /** Clears `view`/`viewSeq`/`eventTail`/`lastSeq`/`gameId` — called ONLY by `connect()` (a new
   *  base URL / fresh session starts a fresh feed). NOT used for seat switch/resync/hotseat — see
   *  `resetView`. Also clears the persisted tail (`connectionConfig`'s `clearEventTail`,
   *  best-effort) so a reload after this point — or a future reconnect back to the SAME base URL —
   *  doesn't resurrect the old feed. `lastSeq`/`gameId` go with it: a `lastSeq` left over from the
   *  previous connection is the same wedge `syncGameId` exists to prevent, and an unreset `gameId`
   *  would make the next `syncGameId` answer `'keep'` for a feed that no longer exists. */
  resetSeatProjection: () => void
  setScreen: (screen: ScreenKey, arg?: string) => void
}

/**
 * One entry in the console's event feed: `sc-console`'s own `LoggedEvent`, plus **which seat's
 * stream delivered it**.
 *
 * ## Why the seat has to be stored, and cannot be read at render time
 *
 * Events are redacted SERVER-SIDE, per viewer, and `formatEvent` phrases them by viewer too —
 * `who()` says "you" when `viewer === player`, `poss()` says "your" vs "their"
 * (`ui-console/src/core/format/event.ts`). The feed, meanwhile, is deliberately ONE tail across
 * every seat's stream (see `eventTail`'s own comment — that cross-seat accumulation is bug #2's
 * fix and is not being undone here).
 *
 * Put together, formatting the whole tail with the CURRENTLY active seat — which is what shipped —
 * mis-attributes every line: an event recorded while seat A was streaming reads as "you …" once
 * seat B becomes active, and **the same historical line re-words itself on every seat switch**.
 * Reported from live play with two seats in one browser.
 *
 * The delivering seat is knowable and was simply being dropped: `SessionCallbacks.onEvent` is
 * `(seq, event, seat)` and `sessionWiring.ts` took only the first two arguments. It is captured
 * now, and each line is formatted with its OWN viewer.
 *
 * ## Optional, deliberately
 *
 * A tail rehydrated from `localStorage` that was persisted before this field existed has no seat,
 * and there is no way to recover one. Those entries format with `viewer: null`, which makes
 * `formatEvent` name every player explicitly and say "you" about nobody — the honest degrade. The
 * alternative (assume the active seat) is exactly the mis-attribution this fixes.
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
  // Reload-survival rehydration (best-effort; see `eventTail`'s own doc comment above): read
  // whatever tail `connectionConfig` has persisted for the base URL it CURRENTLY names. This runs
  // once, at store-creation time — the same moment `ConsoleProvider` separately reads
  // `loadConnection()` to build its initial `GameSession` and calls `setBaseUrl` with that SAME
  // value, so the two reads agree on "the current connection" without this module needing to
  // observe `setBaseUrl` itself. `loadEventTail` already returns `null` (not a stale tail) when
  // the persisted `baseUrl` doesn't match, so a fresh/never-connected browser and a browser
  // pointed at a different server both correctly start empty here.
  const persistedTail = loadEventTail(loadConnection().baseUrl)

  return {
    open: false,
    baseUrl: '',
    connectGate: null,
    connectionState: 'idle',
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
        // each redacted for its own viewer; a tail-wide "seq <= newest" guard kept whichever copy
        // arrived first and dropped the other, so the losing seat's view of that event did not
        // exist at all. Filtering that tail would then show each seat a log with holes in it,
        // decided by network timing — which is worse than the mixing it replaced.
        //
        // ⚠ "Every seat streams the same events" is a GUARANTEE THIS FILE DOES NOT MAKE — it is
        // `sc-console`'s, in `GameSession.bootstrap`, which resumes each seat's stream from that
        // seat's OWN `log.lastSeq` so activating a seat backfills whatever it missed, re-redacted
        // for it by the server. It was NOT true when this per-seat dedup first landed: only the
        // active seat had a stream, so each event reached the tail exactly once under whoever
        // happened to be active, and the filter showed each player a log full of holes — the
        // maintainer's *"the event log is partly redacted"*. Both halves are needed; neither is
        // sufficient. If a future change makes the session stream only the active seat again, this
        // dedup silently stops mattering and the holes come straight back.
        //
        // Per seat, each stream is still strictly monotonic and still deduped against a resync or
        // re-bootstrap re-delivering a seq it already sent, which is what this guard was for.
        const newestForSeat = s.eventTail.reduce<number | undefined>(
          (acc, x) => (x.seat === e.seat ? (acc === undefined || x.seq > acc ? x.seq : acc) : acc),
          undefined,
        )
        if (newestForSeat !== undefined && e.seq <= newestForSeat) return {} // dedup / out-of-order
        const eventTail = [...s.eventTail, e]
        if (eventTail.length > EVENT_TAIL_CAP) {
          eventTail.splice(0, eventTail.length - EVENT_TAIL_CAP)
        }
        // Write-through, best-effort (see `eventTail`'s doc comment above): keyed on the CURRENT
        // `baseUrl` so a later reload restores exactly this feed, and `lastSeq` is persisted
        // alongside so a reload's dedup guard picks up right where this one left off even though
        // the cap may have already dropped the event that seq belonged to.
        // `gameId` rides along so a later page load can tell whether this tail belongs to the game
        // the server is then serving (see `syncGameId` / `feedGameIdentity.ts`).
        // `lastSeq` stays the newest seq seen on ANY seat — it is a staleness signal for `DoMenu`,
        // not a dedup cursor any more, and must not go backwards when the second seat's copy of an
        // older seq lands after a newer one from the first.
        const lastSeq = s.lastSeq !== undefined && s.lastSeq > e.seq ? s.lastSeq : e.seq
        scheduleTailSave()
        return { eventTail, lastSeq }
      }),

    syncGameId: (gameId) =>
      set((s) => {
        switch (reconcileFeedGame({ gameId: s.gameId, hasEvents: s.eventTail.length > 0 }, gameId)) {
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
