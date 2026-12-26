/**
 * The `/join` bootstrap: binds `consumeJoin` to the real browser and runs it ONCE, at module
 * evaluation time.
 * - `ConsoleProvider` reads it during its first RENDER and builds the one `GameSession` from the
 *   `baseUrl` it finds there (a later write would be ignored until a `connect`);
 * - `consoleStore` reads it at MODULE scope, to rehydrate the persisted event tail for "whatever
 *   `baseUrl` connectionConfig currently names".
 *
 * **This module must therefore be imported before `./App` in `main.tsx`, and must not (even
 * transitively) import `consoleStore` or anything React.**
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
