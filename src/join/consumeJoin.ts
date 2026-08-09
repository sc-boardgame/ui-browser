/**
 * consumeJoin — the one-shot effect behind the `/join` entry (contracts.md §3.1).
 *
 * Everything the browser actually touches is a parameter: the path, the fragment, the key/value
 * store and the URL rewriter. That is what lets the whole flow — including "the fragment is gone
 * afterwards" — be asserted in the repo's DOM-free Node test environment, the same way
 * `connectSubmit`/`connectionDiagnosis` are. `bootstrap.ts` is the only place that binds these to
 * the real `location`/`localStorage`/`history`.
 *
 * Three properties this function exists to guarantee:
 *
 * 1. **The fragment is stripped no matter what happens.** The `replaceUrl` call is in a `finally`:
 *    a parse failure, a full `localStorage`, a thrown coercion — none of them may leave a bearer
 *    token sitting in the address bar, in the back-stack, or in whatever the player pastes into a
 *    bug report. This is the single most important line in the module.
 * 2. **Nothing here logs the token.** The success log goes through `redactConnection`; the failure
 *    messages are built from `JoinRejection`, never from the fragment's values.
 * 3. **It runs BEFORE React (and before `consoleStore`) reads storage.** See `bootstrap.ts`.
 */
import {
  clearEventTail,
  loadConnection,
  redactConnection,
  saveConnection,
  type KeyValueStore,
} from '../console/connectionConfig'
import { mergeJoinHandoffSet, parseJoinFragmentSet, type JoinRejection } from './joinHandoff'

/** The path the manager's `buildPlayUrl` sends players to. */
export const JOIN_PATH = '/join'

export type JoinOutcome =
  /** Not a `/join` navigation — the app boots normally, untouched. */
  | { kind: 'none' }
  /**
   * The handoff was accepted and persisted; the app boots into the game view.
   *
   * `player` is the seat the app lands on — the first the link carried. `players` is every seat it
   * carried, which for a host holding several is the whole hotseat set.
   */
  | { kind: 'joined'; player: string; players: string[]; baseUrl: string }
  /** Nothing usable arrived. The app shows `JoinFailed` instead of an empty console. */
  | { kind: 'failed'; reason: JoinRejection; message: string }

export interface JoinEnvironment {
  /** `location.pathname`. */
  path: string
  /** `location.hash` (leading `#` optional). */
  fragment: string
  /** Where the connection is persisted; `null` when storage is unavailable (private mode). */
  store: KeyValueStore | null
  /** Rewrites the current history entry in place — `history.replaceState`, never a navigation. */
  replaceUrl: (url: string) => void
  /** Redacted-only diagnostics sink. Defaults to a no-op so tests stay silent. */
  log?: (message: string, detail: unknown) => void
}

/** `/join` and `/join/`, tolerating a base path prefix (`/app/join`) if this app is ever hosted
 *  under one. Anything else is not a join navigation. */
export function isJoinPath(path: string): boolean {
  return /(^|\/)join\/?$/.test(path)
}

/** Where the browser should sit once the handoff is consumed: the same location minus the `join`
 *  segment, minus the fragment, and minus any query (the contract says there is never one — and
 *  if something appended one anyway, it has no business surviving). */
function landingUrl(path: string): string {
  const stripped = path.replace(/join\/?$/, '')
  return stripped === '' ? '/' : stripped
}

function messageFor(reason: JoinRejection, detail: string): string {
  if (reason === 'absent') {
    return (
      'This join link has already been used, or it was opened without its handoff data. ' +
      'The link carries your seat once and only once: ui-browser removes it from the address bar ' +
      'the instant it is read, so it never lands in your browser history — which also means ' +
      'reloading or bookmarking this page cannot work. Go back to the game browser and press ' +
      'Play on your game to get a fresh link.'
    )
  }
  return (
    `This join link could not be read — ${detail}. It was probably truncated or edited in ` +
    'transit (copying a link out of a chat window is the usual culprit). Go back to the game ' +
    'browser and press Play on your game to get a fresh one.'
  )
}

/**
 * Read, validate, persist and strip a `/join` handoff.
 *
 * Returns `{ kind: 'none' }` for every other path, so the caller can run this unconditionally at
 * startup without a router.
 */
export function consumeJoin(env: JoinEnvironment): JoinOutcome {
  if (!isJoinPath(env.path)) return { kind: 'none' }

  try {
    const parsed = parseJoinFragmentSet(env.fragment)
    if (!parsed.ok) {
      return { kind: 'failed', reason: parsed.reason, message: messageFor(parsed.reason, parsed.detail) }
    }

    const before = loadConnection(env.store)
    const merged = mergeJoinHandoffSet(before, parsed.handoff)
    // A different game means a different event journal. `loadEventTail` already refuses a tail
    // stored under another `baseUrl`, but clearing it here keeps the persisted blob from carrying
    // a previous game's narration around until the next `connect()` happens to drop it.
    if (before.baseUrl !== merged.baseUrl) clearEventTail(env.store)
    saveConnection(merged, env.store)

    // The ONLY sanctioned way to put a connection somewhere a human can read it (contracts §3.3).
    env.log?.('join: connection accepted', redactConnection(merged))
    return {
      kind: 'joined',
      player: parsed.handoff.seats[0]!.player,
      players: parsed.handoff.seats.map((seat) => seat.player),
      baseUrl: parsed.handoff.baseUrl,
    }
  } finally {
    // See the header comment: the token leaves the URL even if everything above went wrong.
    env.replaceUrl(landingUrl(env.path))
  }
}
