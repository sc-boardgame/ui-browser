/**
 * sessionActions — the seat/hotseat/resync action wrappers over an already-constructed
 * `GameSession` (doc 02 §2.4). Thin adapters: everything here is already implemented on the
 * session; this module only (a) maps its typed transport errors
 * (ui-console/src/core/transport/errors.ts) to a `consoleStore` notice instead of letting them
 * crash the caller, and (b) applies the "reset the seat projection on redaction change" policy
 * from §2.3 (force a fresh view + clear the event tail whenever the active seat's redaction
 * changes: the first `addSeat`, any `switchSeat`, and `resync`).
 *
 * `connect(baseUrl)` is NOT here — reconstructing the `GameSession` itself needs the mutable
 * instance `ConsoleProvider` owns (a `useRef`), so that one action lives in ConsoleProvider.tsx.
 * These four are plain functions (not store thunks) so they're unit-testable directly against a
 * fake session (ui-console/src/core/session/session.test.ts's fake-client/streamFactory pattern)
 * with no React rendering.
 */
import {
  ApiVersionError,
  AuthError,
  BadRequestError,
  ForbiddenError,
  HttpStatusError,
  ServerUnreachableError,
  type GameSession,
} from 'sc-console/core'
import { useConsoleStore } from './consoleStore'
import { loadConnection, saveConnection, type KeyValueStore } from './connectionConfig'
import { diagnoseConnectionError, isConnectionError } from './connectionDiagnosis'

/** Map a typed transport error (or anything else) to a human-readable notice line. Never
 *  throws — used at every action wrapper's catch site. */
function noticeForError(err: unknown, fallback: string): string {
  if (err instanceof AuthError) return `auth error: ${err.message}`
  if (err instanceof ForbiddenError) return `forbidden: ${err.message}`
  if (err instanceof ApiVersionError) return `${err.message}`
  // A network/unreachable failure (incl. cross-origin CORS "Failed to fetch") carries no useful
  // detail in its raw "cannot reach <url>" message — replace it with an ACTIONABLE diagnosis keyed
  // on the offending baseUrl (cross-origin-no-CORS vs same-origin-proxy-missing). See
  // connectionDiagnosis.ts.
  if (err instanceof ServerUnreachableError) return diagnoseConnectionError(err.baseUrl, err)
  if (err instanceof BadRequestError) return `${err.message}`
  if (err instanceof HttpStatusError) return `${err.message}`
  if (err instanceof Error) return `${fallback}: ${err.message}`
  return fallback
}

/**
 * Reset the per-seat projection for a seat change, then repopulate the event feed with the NEW
 * active seat's OWN redacted history from the session's per-seat log (§2.3 per-seat redaction).
 * `resetSeatProjection()` alone clears the feed to empty; that's the "feed goes blank on switch" bug
 * — switching to a seat you hold should show THAT seat's events. The session keeps a per-seat
 * `EventLog`, so `session.eventLog()` (the active seat's) is exactly the history to show; the store
 * caps it. Used by every seat-change path (first `addSeat`, `switchSeat`, `resync`).
 */
function resetProjectionToActiveSeat(session: GameSession): void {
  const store = useConsoleStore.getState()
  store.resetSeatProjection()
  store.setEventTail(session.eventLog())
}

/** Force a fresh view for the (new) active seat and reset the tail — the per-seat-redaction
 *  reset from doc 02 §2.3. Best-effort: a failure here still surfaces as a notice. */
async function refreshViewFresh(session: GameSession): Promise<void> {
  try {
    const { seq, view } = await session.view({ fresh: true })
    useConsoleStore.getState().setView(view, seq)
  } catch (err) {
    useConsoleStore.getState().pushNotice(noticeForError(err, 'failed to refresh view'))
  }
}

/**
 * Register a seat token. On success: persists it (with the resolved player name) to
 * `connectionConfig` (§01.5), syncs seat meta, and — ONLY if this was the first seat (the session
 * auto-bootstrapped and activated it) — resets the seat projection and forces a fresh view.
 * Adding a second/third seat while another stays active does not touch the current view/feed.
 */
export async function addSeat(
  session: GameSession,
  token: string,
  store?: KeyValueStore,
): Promise<void> {
  const wasFirstSeat = session.activeSeat === null
  try {
    const player = await session.addSeat(token)
    const conn = loadConnection(store)
    const seats = [...conn.seats.filter((s) => s.token !== token), { token, player }]
    saveConnection({ ...conn, seats }, store)
    useConsoleStore.getState().syncSeatMeta(session)
    if (wasFirstSeat) {
      resetProjectionToActiveSeat(session)
      await refreshViewFresh(session)
    }
  } catch (err) {
    useConsoleStore.getState().pushNotice(noticeForError(err, 'failed to add seat'))
  }
}

/** Switch the active seat (full per-seat re-bootstrap on the session) and reset the projection. */
export async function switchSeat(session: GameSession, player: string): Promise<void> {
  try {
    await session.setActiveSeat(player)
    useConsoleStore.getState().syncSeatMeta(session)
    resetProjectionToActiveSeat(session)
    await refreshViewFresh(session)
  } catch (err) {
    useConsoleStore.getState().pushNotice(noticeForError(err, 'failed to switch seat'))
  }
}

/** Toggle hotseat auto-switching (synchronous — no transport call). */
export function setHotseat(session: GameSession, on: boolean): void {
  session.hotseatEnabled = on
  useConsoleStore.getState().syncSeatMeta(session)
}

/**
 * Cheap, fire-and-forget connectivity probe fired right after `connect(baseUrl)` rebuilds the
 * session — so the user learns the REAL problem (cross-origin-no-CORS vs same-origin-proxy-missing)
 * the moment they set a base URL, WITHOUT needing a valid seat token. Hits the public
 * `GET /api/status` (no auth); only a network/unreachable failure surfaces a notice — an HTTP
 * status error (e.g. no game bootstrapped) proves the server was reached, so it's swallowed.
 * Non-blocking for the happy path: nothing awaits it and a reachable server produces no notice.
 */
export async function preflightConnection(session: GameSession, baseUrl: string): Promise<void> {
  try {
    await session.status()
  } catch (err) {
    if (isConnectionError(err)) {
      useConsoleStore.getState().pushNotice(diagnoseConnectionError(baseUrl, err))
    }
  }
}

/** Force a full re-bootstrap (FR-3.5) and reset the projection. */
export async function resync(session: GameSession): Promise<void> {
  try {
    await session.resync()
    useConsoleStore.getState().syncSeatMeta(session)
    resetProjectionToActiveSeat(session)
    await refreshViewFresh(session)
  } catch (err) {
    useConsoleStore.getState().pushNotice(noticeForError(err, 'resync failed'))
  }
}
