/**
 * wakeResync — **when the tab comes back, assume the stream did not.**
 *
 * [live device defects] Two reports, one cause:
 *
 * > sometimes on mobile, when an order is revealed, the flip animation just doesn't play and the
 * > order isn't "visually" revealed. This also blocks from clicking the order again to execute it
 * > … a refresh of the site fixes the issue
 *
 * > Can't purchase gateway level 2 via ui right now. Error says no legal command but it IS a legal
 * > command (sc-boardgame/ui-browser#62 — the same purchase then went through from the console)
 *
 * Both are the SSE feed having died silently. Nothing in this client polls: `sessionWiring.ts`
 * refreshes the view when an event arrives, and `live/liveWiring.ts` refetches `legalCommands()`
 * only once `consoleStore.lastSeq` advances (`live/legalCache.ts`). So a stream that stops
 * delivering freezes everything at once — the board, the order-reveal join
 * (`live/projection/orderRevealSignal.ts` needs the `OrderRevealed` event for the planet), and the
 * legal set the Inventory resolves its drags against. The console panel kept working throughout
 * because `DoMenu` fetches `legalCommands()` itself on every open, which is exactly the asymmetry
 * #62 and its follow-up describe.
 *
 * The transport now defends itself twice over: the server writes a keepalive comment every 15s an
 * idle connection has nothing to send, and `sc-console`'s `EventStream` treats 60s of silence as
 * death and reconnects. This module is the third piece, and it exists because that watchdog is a
 * *timeout*: it cannot know the tab was asleep. A phone that has been in a pocket for ten minutes
 * would otherwise show a frozen board for up to a full window after the player looks at it again.
 * The browser already knows the moment that happens, so react to it instead of waiting.
 *
 * ## What counts as waking up
 *
 *  - **`visibilitychange` → visible**, having been hidden for at least
 *    {@link WAKE_RESYNC_MIN_HIDDEN_MS}. The threshold is the whole reason this is a policy and not
 *    two lines inline: on a phone `visibilitychange` also fires for a glance at the notification
 *    shade or a passing call banner, and re-bootstrapping the session on every one of those would
 *    be its own kind of churn. A blink is not a sleep.
 *  - **`online`**, unconditionally. It fires only on a real transition from offline, so there is no
 *    blink case to filter, and the connection that spanned the outage is dead by definition.
 *  - **`pageshow` with `persisted`**, unconditionally — a restore from the back/forward cache. The
 *    document is resumed wholesale, sockets and all, and `visibilitychange` does not necessarily
 *    fire with it. iOS Safari uses that cache aggressively.
 *
 * ## What it does NOT do
 *
 * It never reads or writes a store, and it never decides anything is stale. `GameSession.resync()`
 * re-fetches the view and restarts the stream from this seat's own log, so the server backfills
 * whatever was missed and the ordinary `onEvent` path updates everything downstream exactly as it
 * would have live. A resync that turns out to have been unnecessary costs one request and delivers
 * no events — which is what makes the "when in doubt, resync" policy above affordable.
 */

/**
 * How long the document must have been hidden before becoming visible again counts as waking up
 * rather than blinking. Three seconds: comfortably longer than a glance at a notification, far
 * shorter than the time it takes a player to read the board and reach for a tile.
 */
export const WAKE_RESYNC_MIN_HIDDEN_MS = 3000

/**
 * Whether a `visibilitychange` back to visible should resync, given how long the document was
 * hidden. `undefined` means "we never saw it go hidden" — the listener was installed while the
 * document was already hidden, or the pair was lost to a bfcache restore — and is treated as a
 * wake: the whole point of this module is that a missed resync is worse than a spare one.
 */
export function shouldResyncAfterHidden(hiddenForMs: number | undefined): boolean {
  if (hiddenForMs === undefined) return true
  return hiddenForMs >= WAKE_RESYNC_MIN_HIDDEN_MS
}

/** Everything this module needs from the environment, injectable so its test needs no fake timers. */
export interface WakeResyncDeps {
  now?: () => number
}

/**
 * Binds the three wake signals above to `resync` and returns a disposer.
 *
 * `resync` is called, never awaited: a failure is the session's own to report (its connection-state
 * and notice callbacks are already wired in `sessionWiring.ts`), and there is nothing useful this
 * module could do with the error that would not amount to a second, competing report.
 */
export function installWakeResync(resync: () => void, deps: WakeResyncDeps = {}): () => void {
  const now = deps.now ?? (() => Date.now())
  let hiddenAt: number | undefined

  const onVisibility = (): void => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = now()
      return
    }
    const hiddenFor = hiddenAt === undefined ? undefined : now() - hiddenAt
    hiddenAt = undefined
    if (shouldResyncAfterHidden(hiddenFor)) resync()
  }
  const onOnline = (): void => resync()
  const onPageShow = (e: PageTransitionEvent): void => {
    if (e.persisted) resync()
  }

  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('online', onOnline)
  window.addEventListener('pageshow', onPageShow)
  return () => {
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('online', onOnline)
    window.removeEventListener('pageshow', onPageShow)
  }
}
