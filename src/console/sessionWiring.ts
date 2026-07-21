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
 *     refetch (one microtask per burst) that only actually calls `session.view()` while the panel
 *     is open and showing a view-backed screen (i.e. not 'status', which needs no view).
 */
import type { GameSession } from 'sc-console/core'
import { useConsoleStore } from './consoleStore'

/** Wires one `GameSession`'s callbacks into `consoleStore`. Call once per constructed session
 *  (`ConsoleProvider` calls this at mount and again after every `connect()` reconstruction). */
export function wireSession(session: GameSession): void {
  let refreshQueued = false

  const scheduleViewRefresh = (): void => {
    if (refreshQueued) return
    refreshQueued = true
    queueMicrotask(() => {
      refreshQueued = false
      const { open, screen } = useConsoleStore.getState()
      if (!open || screen === 'status') return
      session
        .view()
        .then(({ seq, view }) => {
          useConsoleStore.getState().setView(view, seq)
        })
        .catch(() => {
          // Best-effort: a failed refetch surfaces via the connection-state/notice callbacks
          // already wired below, so it isn't re-reported here.
        })
    })
  }

  session.on({
    onEvent: (seq, event) => {
      useConsoleStore.getState().appendEvent({ seq, event, receivedAt: Date.now() })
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
