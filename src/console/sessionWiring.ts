/**
 * sessionWiring — the callback → store wiring described in doc 02 §2.3 ("the heart of Stream B"),
 * factored as a plain function (not inline in a component) so it is unit-testable with a real
 * `GameSession` constructed against a fake `ServerClientLike`/`streamFactory` (the
 * ui-console/src/core/session/session.test.ts pattern) — no React rendering, no network.
 *
 * `wireSession` does two things to a freshly-constructed `GameSession`:
 *  1. Registers `session.on({...})` — each callback does one cheap, discrete `consoleStore`
 *     update (no per-frame work; SSE bursts are already debounced upstream by the session).
 *  2. Installs the view-refresh policy: `onEvent` marks the view stale and schedules a coalesced
 *     refetch (one microtask per burst) that only actually calls `session.view()` while EITHER the
 *     panel is open and showing a view-backed screen (i.e. not 'status', which needs no view) OR
 *     the live map wants a current view (hookup Phase 3, doc 02 §2.4 — "the panel needs it OR the
 *     live map is on"; without this widening the map goes stale whenever the panel is closed).
 *     This module stays the single owner of "when do we refetch" for BOTH consumers: it already
 *     writes `consoleStore.view`/`viewSeq`, which `src/live/liveWiring.ts` subscribes to and
 *     re-projects/re-seeds from when live — see that module for the rest of the re-seed loop.
 */
import type { GameSession } from 'sc-console/core'
import { useConsoleStore, type ConsoleStore } from './consoleStore'

/**
 * Whether the live map currently wants a fresh view — `mapLive && activeSeat !== null`, read
 * directly off `consoleStore`'s own fields. This is deliberately a re-expression of
 * `src/live/liveMode.ts`'s `isLiveMode` policy rather than an import of it: the import boundary is
 * `live → console`, never the reverse (`src/live/importBoundary.test.ts` enforces `console/**`
 * staying free of any `live/**` import). Exported so `src/live/liveMode.test.ts` can assert the
 * two predicates never drift apart.
 */
export function liveMapWantsView(s: Pick<ConsoleStore, 'mapLive' | 'activeSeat'>): boolean {
  return s.mapLive && s.activeSeat !== null
}

/**
 * Ask the server which game it is actually serving (`GET /api/meta`, public — no seat token
 * needed) and reconcile the console's event feed against the answer (`consoleStore.syncGameId` →
 * `feedGameIdentity.ts`). A different game than the persisted feed's wipes it; the same game is a
 * no-op.
 *
 * **Call this before a seat stream can start.** `eventTail`/`lastSeq` are rehydrated from
 * `localStorage` synchronously at store-creation time, keyed on `baseUrl` alone — and one server
 * serves many games at one base URL, each restarting its journal at seq 1. Until this resolves,
 * `appendEvent`'s monotonic guard is holding a previous game's `lastSeq` and will drop every event
 * the new game delivers. `ConsoleProvider` therefore AWAITS this before `restoreConnection` re-adds
 * any seat token (an `addSeat` is what bootstraps the stream), and `sessionActions.addSeat` awaits
 * it again before adding the FIRST seat, which covers a token pasted into the connect bar against
 * a session that has none yet.
 *
 * Never throws: an unreachable/erroring server leaves the feed exactly as it was (the connection
 * state and notice callbacks already report the outage), so a transient failure degrades to
 * today's behaviour rather than to a wiped log.
 */
export async function syncGameIdentity(session: GameSession): Promise<void> {
  try {
    const { gameId } = await session.meta()
    useConsoleStore.getState().syncGameId(gameId)
  } catch {
    // Best-effort — see above.
  }
}

/** The session that owns the store; a view still on its way from a replaced one is dropped. */
let wiredSession: GameSession | undefined

/** Wires one `GameSession`'s callbacks into `consoleStore`. Call once per constructed session
 *  (`ConsoleProvider` calls this at mount and again after every `connect()` reconstruction). */
export function wireSession(session: GameSession): void {
  wiredSession = session
  let refreshQueued = false

  const scheduleViewRefresh = (): void => {
    if (refreshQueued) return
    refreshQueued = true
    queueMicrotask(() => {
      refreshQueued = false
      if (wiredSession !== session) return
      const state = useConsoleStore.getState()
      const panelWantsView = state.open && state.screen !== 'status'
      if (!panelWantsView && !liveMapWantsView(state)) return
      session
        .view()
        .then(({ seq, view }) => {
          if (wiredSession === session) useConsoleStore.getState().setView(view, seq)
        })
        .catch(() => {
          // Best-effort: a failed refetch surfaces via the connection-state/notice callbacks
          // already wired below, so it isn't re-reported here.
        })
    })
  }

  session.on({
    onEvent: (seq, event, seat) => {
      // ⚠ `seat` is the THIRD callback argument and it was being dropped. `SessionCallbacks.onEvent`
      // is `(seq, event, seat)` (`sc-console`'s `session.ts`, emitted with `seat.player`), and
      // without it every feed line was later formatted with whatever seat happened to be ACTIVE at
      // render time — so with two seats in one browser a line recorded under seat A read as "you …"
      // once seat B took over, and re-worded itself on every switch. See `FeedEvent`'s own comment.
      useConsoleStore.getState().appendEvent({ seq, event, receivedAt: Date.now(), seat })
      // The view is now stale server-side; redraw "on demand" (doc 02 §2.3) rather than fold
      // the event client-side.
      scheduleViewRefresh()
    },
    onConnectionState: (state) => useConsoleStore.getState().setConnectionState(state),
    onTurnChange: (currentPlayer) => {
      const store = useConsoleStore.getState()
      const previousSeat = store.activeSeat
      store.setCurrentPlayer(currentPlayer)
      // A hotseat auto-switch changes the active seat under the hood — mirror it.
      store.syncSeatMeta(session)
      if (session.activeSeat !== previousSeat) {
        // Hotseat just switched the active seat: the view is per-seat-redacted, so drop it and
        // refresh on demand. The event feed is a single accumulating, seq-deduped log across every
        // seat's stream for this connection (bug #2) — it must NOT be reset or reloaded here, else
        // the switched-to seat would show only its own (gappy) history instead of the full log.
        store.resetView()
        scheduleViewRefresh()
      }
    },
    onNotice: (line) => useConsoleStore.getState().pushNotice(line),
  })
}
