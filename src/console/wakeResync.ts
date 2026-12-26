/**
 * wakeResync — **when the tab comes back, assume the stream did not.**
 *
 * Error says no legal command but it IS a legal command (sc-boardgame/ui-browser#62 — the same
 * purchase then went through from the console)
 *
 * Nothing in this client polls: `sessionWiring.ts` refreshes the view when an event arrives, and
 * `live/liveWiring.ts` refetches `legalCommands` only once `consoleStore.lastSeq` advances
 * (`live/legalCache.ts`).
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
