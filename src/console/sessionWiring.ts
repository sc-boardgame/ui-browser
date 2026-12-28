/**
 * sessionWiring — the callback → store wiring described in doc 02 §2.3, factored as a plain
 * function (not inline in a component) so it is unit-testable with a real `GameSession`
 * constructed against a fake `ServerClientLike`/`streamFactory` (the
 * ui-console/src/core/session/session.test.ts pattern) — no React rendering, no network.
 * 1. Registers `session.on({...})` — each callback does one cheap, discrete `consoleStore`
 *   update (no per-frame work; SSE bursts are already debounced upstream by the session).
 * 2. Installs the view-refresh policy: `onEvent` marks the view stale and schedules a coalesced
 *   refetch (one microtask per burst) that only actually calls `session.view` while EITHER the
 *   panel is open and showing a view-backed screen (i.e. not 'status', which needs no view) OR
 *   the live map wants a current view.
 */
import type { GameSession } from 'sc-console/core'
import { useChatStore } from '../state/chatStore'
import { useClockStore } from '../state/clockStore'
import { useConsoleStore, type ConsoleStore } from './consoleStore'

/**
 * Whether the live map currently wants a fresh view — `mapLive && activeSeat !== null`, read
 * directly off `consoleStore`'s own fields.
 */
export function liveMapWantsView(s: Pick<ConsoleStore, 'mapLive' | 'activeSeat'>): boolean {
  return s.mapLive && s.activeSeat !== null
}

/**
 * Ask the server which game it is actually serving (`GET /api/meta`, public — no seat token
 * needed) and reconcile the console's event feed against the answer (`consoleStore.syncGameId` →
 * `feedGameIdentity.ts`). A different game than the persisted feed's wipes it; the same game is
 * a no-op.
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
  useChatStore.getState().enter(useConsoleStore.getState().baseUrl)
  useClockStore.getState().setClocks(null)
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
        .catch(() => {})
    })
  }

  session.on({
    onEvent: (seq, event, seat) => {
      // ⚠ `seat` is the THIRD callback argument and it was being dropped.
      useConsoleStore.getState().appendEvent({ seq, event, receivedAt: Date.now(), seat })
      // The view is now stale server-side; redraw "on demand" rather than fold the event
      // client-side.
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
    onClocks: (clocks) => useClockStore.getState().setClocks(clocks),
    onChat: (messages) => useChatStore.getState().setMessages(messages),
    onNotice: (line) => useConsoleStore.getState().pushNotice(line),
  })
}
