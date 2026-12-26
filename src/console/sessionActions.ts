/**
 * sessionActions — the seat/hotseat/resync action wrappers over an already-constructed
 * `GameSession` (doc 02 §2.4). Thin adapters: everything here is already implemented on the
 * session; this module only (a) maps its typed transport errors
 * (ui-console/src/core/transport/errors.ts) to a `consoleStore` notice instead of letting them
 * crash the caller, and (b) applies the "reset the view on redaction change" policy from §2.3
 * (force a fresh view whenever the active seat's redaction changes: the first `addSeat`, any
 * `switchSeat`, and `resync`). The event feed is deliberately NOT reset by any of these — see
 * `resetViewForSeatChange` below (bug #2).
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
import {
  loadConnection,
  saveConnection,
  type ConsoleConnection,
  type KeyValueStore,
} from './connectionConfig'
import { diagnoseConnectionError, isConnectionError } from './connectionDiagnosis'
import { syncGameIdentity } from './sessionWiring'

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
 * Reset the per-seat VIEW for a seat change (redaction differs per seat, so the previously-shown
 * view is invalid under the new seat) — `refreshViewFresh` (below) then re-fetches it. Deliberately
 * does NOT touch the event feed: `eventTail` is a single, monotonic, seq-deduped accumulation
 * across every seat's stream for the whole connection (bug #2 — "Log tab incomplete across seat
 * switches"), so it must survive a seat switch/resync rather than being cleared or reloaded from
 * the new seat's own (gappy) per-seat history. Used by every seat-change path (first `addSeat`,
 * `switchSeat`, `resync`).
 */
function resetViewForSeatChange(): void {
  useConsoleStore.getState().resetView()
}

/** Force a fresh view for the (new) active seat — the per-seat-redaction reset from doc 02 §2.3.
 *  Best-effort: a failure here still surfaces as a notice. */
async function refreshViewFresh(session: GameSession): Promise<void> {
  try {
    const { seq, view } = await session.view({ fresh: true })
    useConsoleStore.getState().setView(view, seq)
  } catch (err) {
    useConsoleStore.getState().pushNotice(noticeForError(err, 'failed to refresh view'))
  }
}

/**
 * How an `addSeat` attempt ended. The distinction exists for `restoreConnection`, which must
 * decide whether to DROP a persisted token: a server that said "401" has answered the question,
 * a server the browser could not reach has not. Before this existed, a CORS misconfiguration or a
 * pod restart during page load erased the seat a player had just been handed by the manager, and
 * the only symptom was an empty console.
 */
export type SeatOutcome =
  /** The server resolved the token to a player. */
  | 'added'
  /** The server answered, and refused (401/403/version mismatch/bad request). The token is dead. */
  | 'rejected'
  /** The server could not be reached at all (network down, CORS, pod restarting). Say nothing
   *  about the token's validity — it may well work on the next try. */
  | 'unreachable'

/**
 * Register a seat token. On success: persists it (with the resolved player name) to
 * `connectionConfig` (§01.5), syncs seat meta, and — ONLY if this was the first seat (the session
 * auto-bootstrapped and activated it) — resets the view and forces a fresh one. Adding a
 * second/third seat while another stays active does not touch the current view/feed.
 *
 * Never throws: a failure becomes a store notice and a `SeatOutcome` the caller may ignore.
 */
export async function addSeat(
  session: GameSession,
  token: string,
  store?: KeyValueStore,
): Promise<SeatOutcome> {
  const wasFirstSeat = session.activeSeat === null
  try {
    // The first seat is what BOOTSTRAPS the event stream (GameSession.addSeat auto-activates it),
    // so this is the last moment at which the feed can still be reconciled against the game the
    // server is actually serving before `appendEvent`'s monotonic guard starts judging incoming
    // seqs against a possibly-previous game's `lastSeq`. Awaited, and a no-op when the feed already
    // belongs to this game — see `syncGameIdentity`.
    if (wasFirstSeat) await syncGameIdentity(session)
    const player = await session.addSeat(token)
    const conn = loadConnection(store)
    const seats = [...conn.seats.filter((s) => s.token !== token), { token, player }]
    // The FIRST seat added also becomes the session's auto-activated active seat (see
    // GameSession.addSeat) — persist that so a reload restores the same active seat, not just the
    // seat list.
    const activeSeat = wasFirstSeat ? player : conn.activeSeat
    saveConnection({ ...conn, seats, activeSeat }, store)
    useConsoleStore.getState().syncSeatMeta(session)
    if (wasFirstSeat) {
      resetViewForSeatChange()
      await refreshViewFresh(session)
    }
    return 'added'
  } catch (err) {
    useConsoleStore.getState().pushNotice(noticeForError(err, 'failed to add seat'))
    // A 5xx is the server starting up or failing, not a verdict on the token.
    const serverDown = err instanceof HttpStatusError && err.status >= 500
    return serverDown || isConnectionError(err) ? 'unreachable' : 'rejected'
  }
}

/** Switch the active seat (full per-seat re-bootstrap on the session), persist it as the
 *  `activeSeat` to restore on the next reload, and reset the view. */
export async function switchSeat(
  session: GameSession,
  player: string,
  store?: KeyValueStore,
): Promise<void> {
  try {
    await session.setActiveSeat(player)
    useConsoleStore.getState().syncSeatMeta(session)
    saveConnection({ ...loadConnection(store), activeSeat: player }, store)
    resetViewForSeatChange()
    await refreshViewFresh(session)
  } catch (err) {
    useConsoleStore.getState().pushNotice(noticeForError(err, 'failed to switch seat'))
  }
}

/** Toggle hotseat auto-switching (synchronous — no transport call) and persist it. */
export function setHotseat(session: GameSession, on: boolean, store?: KeyValueStore): void {
  session.hotseatEnabled = on
  useConsoleStore.getState().syncSeatMeta(session)
  saveConnection({ ...loadConnection(store), hotseat: on }, store)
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

/** Force a full re-bootstrap (FR-3.5) and reset the view. */
export async function resync(session: GameSession): Promise<void> {
  try {
    await session.resync()
    useConsoleStore.getState().syncSeatMeta(session)
    resetViewForSeatChange()
    await refreshViewFresh(session)
  } catch (err) {
    useConsoleStore.getState().pushNotice(noticeForError(err, 'resync failed'))
  }
}

/** `refused` means the server turned down every saved seat, `none` that there was none to restore. */
export type RestoreOutcome = 'none' | 'connected' | 'unreachable' | 'refused'

/**
 * Replay a persisted `ConsoleConnection` onto a FRESHLY-CONSTRUCTED `GameSession` — the restore
 * half of the reload-survival fix (the save half already exists: `addSeat`/`switchSeat`/
 * `setHotseat` above, plus `connect()`/`toggleOpen` elsewhere). Called once from `ConsoleProvider`
 * on mount with the same `conn` its session was built from.
 *
 * Order matters: every saved seat token is re-added first (via the existing `addSeat` action, so
 * each one re-resolves to a player, syncs the store, and re-persists itself exactly as it did the
 * first time it was added) — this is what re-establishes `session`'s seat registry after a reload
 * started from nothing. Only THEN is the saved `activeSeat` restored, since `GameSession.addSeat`
 * auto-activates whichever seat is added first, which may not be the seat that was actually active
 * when the page was closed; a `switchSeat` corrects that if needed. `hotseat` is restored last
 * (idempotent, no transport call). `open`/`mapLive` have no session dependency and are restored
 * immediately (mirroring each other — hookup Phase 3 doc 02 §2.2's "Map: live/mock" toggle).
 *
 * Resilience: a seat token the server REFUSES (401/403 — rotated, or a game that was rebuilt)
 * rejects inside `addSeat`, which already turns that into a notice instead of throwing; this
 * function drops it from the persisted seat list so a dead token doesn't keep silently failing on
 * every future reload. The loop is sequential and never aborts early: one bad token does not stop
 * the remaining seats from being restored.
 *
 * **A seat is dropped only when the SERVER refused it, never when the server could not be
 * reached** (`SeatOutcome` makes the two distinguishable). The difference is the whole ballgame
 * for a player arriving from the manager's `/join` handoff: their seat has just been written to
 * storage and has never been used, so a game pod that is still rolling, a momentary network
 * failure, or a wrong CORS allow-list on the game would otherwise ERASE the credential they were
 * handed — turning a transient, self-healing condition into "go back to the game browser and
 * claim again", with an empty console and no explanation in between.
 */
export async function restoreConnection(
  session: GameSession,
  conn: ConsoleConnection,
  store?: KeyValueStore,
): Promise<RestoreOutcome> {
  if (conn.open !== undefined) useConsoleStore.setState({ open: conn.open })
  if (conn.mapLive !== undefined) useConsoleStore.setState({ mapLive: conn.mapLive })

  if (conn.seats.length === 0) return 'none'

  const survivingSeats: ConsoleConnection['seats'] = []
  for (const seat of conn.seats) {
    // Keep the seat unless the server itself refused it: 'unreachable' says nothing about the
    // token, so the persisted copy is the player's only way back once the server returns.
    if ((await addSeat(session, seat.token, store)) !== 'rejected') survivingSeats.push(seat)
  }
  if (survivingSeats.length !== conn.seats.length) {
    // Prune the refused seat(s) — addSeat's own failure path deliberately leaves storage untouched
    // (it never had a resolved player to persist), so this is the one place that removes a dead
    // token.
    saveConnection({ ...loadConnection(store), seats: survivingSeats }, store)
  }

  if (
    conn.activeSeat !== undefined &&
    conn.activeSeat !== session.activeSeat &&
    session.seatPlayers.includes(conn.activeSeat)
  ) {
    await switchSeat(session, conn.activeSeat, store)
  }

  if (conn.hotseat) setHotseat(session, true, store)

  if (session.activeSeat !== null) return 'connected'
  return survivingSeats.length > 0 ? 'unreachable' : 'refused'
}
