/**
 * The `/join` bootstrap: binds `consumeJoin` to the real browser and runs it ONCE, at module
 * evaluation time.
 *
 * **Why module-evaluation time and not a React effect.** Two consumers read
 * `sc-console:connection` before any effect can fire:
 *
 *   - `ConsoleProvider` reads it during its first RENDER and builds the one `GameSession` from
 *     the `baseUrl` it finds there (a later write would be ignored until a `connect()`);
 *   - `consoleStore` reads it at MODULE scope, to rehydrate the persisted event tail for
 *     "whatever `baseUrl` connectionConfig currently names".
 *
 * Writing the handoff first means both of those see the joined game, and the event-tail bleed
 * guard lands on the right side by itself: rejoining the same game keeps its narration, joining a
 * different one starts empty. Doing it from an effect would give the joining player a session
 * pointed at the previous game's origin.
 *
 * **This module must therefore be imported before `./App` in `main.tsx`, and must not (even
 * transitively) import `consoleStore` or anything React.** ES module evaluation is depth-first in
 * import-declaration order, so the import position in `main.tsx` is load-bearing, not cosmetic —
 * `entryOrder.test.ts` asserts it so a re-ordered import block fails a test instead of quietly
 * regressing the handoff. `connectionConfig` is safe to depend on here: its only import is a
 * `type`, so it has no side effects of its own.
 *
 * Rejected alternative: adding a router (react-router or similar) purely to own this one path.
 * The app has no routes at all and needs none — a `location.pathname` check in the entry is the
 * honest expression of "there is exactly one non-root URL in this application", and a router
 * would also mount too late to satisfy the ordering above.
 */
import { consumeJoin, type JoinOutcome } from './consumeJoin'

function browserOutcome(): JoinOutcome {
  // No DOM (SSR-ish builds, a test importing this module): there is nothing to join.
  if (typeof window === 'undefined' || typeof window.location === 'undefined') {
    return { kind: 'none' }
  }
  return consumeJoin({
    path: window.location.pathname,
    fragment: window.location.hash,
    store: typeof localStorage === 'undefined' ? null : localStorage,
    // `replaceState`, never an assignment to `location.href`: rewriting the CURRENT history entry
    // is what removes the token-bearing URL from the back-stack. A navigation would push a second
    // entry and leave the first one — fragment intact — one Back press away.
    replaceUrl: (url) => window.history.replaceState(null, '', url),
    log: (message, detail) => console.info(message, detail),
  })
}

/** The result of the one-and-only handoff consumption for this page load. */
export const joinOutcome: JoinOutcome = browserOutcome()
