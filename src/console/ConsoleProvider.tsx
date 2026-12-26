/**
 * ConsoleProvider — owns the ONE `GameSession` instance for the ui-browser console panel (hookup
 * Phase 2, Stream B), mirroring `src/engine/EngineProvider.tsx`'s StrictMode-safe single-instance
 * pattern for `MockEngineClient`: a `useRef` holds the one session, constructed lazily on first
 * render (guarded so React's dev double-render never constructs a second one) and reconstructed
 * only by `connect(baseUrl)`.
 *
 * The base URL is always "known" from the very first render — it defaults to `''` (same-origin),
 * loaded from `connectionConfig` (Stream A) — so, unlike `EngineProvider`, this provider renders
 * children UNCONDITIONALLY: the console is usable before any seat is added, for public reads like
 * `status()`/`loadCatalog()` (doc 02 §2.1).
 *
 * Teardown: a real unmount closes the session (stops its stream). GameSession.close() is
 * ONE-WAY — there is no "reopen" — so a naive `useEffect(() => { ...; return () =>
 * session.close() }, [])` would break under React's dev StrictMode, which deliberately fires
 * setup→cleanup→setup once on every initial mount to catch effects that don't tear down cleanly:
 * the simulated cleanup would permanently set the session's internal `closed` flag before a user
 * could ever add a seat, silently disabling its hotseat/turn-change debounce for the rest of the
 * dev session. The close is deferred to a microtask, which the synchronous StrictMode remount
 * (its second `setup` call, which always runs before any microtask can flush) cancels; a genuine
 * unmount has no following setup to cancel it, so the deferred close goes through.
 *
 * Independent of EngineProvider/gameStore/uiStore/MockEngineClient by design (Phase 2 README
 * "scope guards"): the console owns its own session and its own store.
 *
 * hookup Phase 3: the unification this file used to mark as a TODO now exists. `ConsoleProvider`
 * is mounted at the App root (src/App.tsx), above `EngineProvider`, so BOTH the console panel and
 * the map/HUD share this one `GameSession`. `EngineProvider` reads it via `useConsole()` and, once
 * a seat is active (live mode — src/live/liveMode.ts), seeds `gameStore` from a
 * `SessionEngineClient` (src/live/SessionEngineClient.ts) that projects this session's real wire
 * view/catalog into the exact shape the render tree already consumes, instead of
 * `MockEngineClient`'s fixtures. See docs/design/ui-design/12-live-map.md for the full as-built
 * detail (§12.3 covers this provider hoist specifically).
 */
import { useEffect, useMemo, useRef } from 'react'
import type { ReactNode } from 'react'
import { GameSession } from 'sc-console/core'
import type { EventStreamLike, ServerClientLike, StreamFactoryOptions } from 'sc-console/core'
import { useConsoleStore } from './consoleStore'
import { loadConnection, saveConnection, type ConsoleConnection } from './connectionConfig'
import { syncGameIdentity, wireSession } from './sessionWiring'
import { installWakeResync } from './wakeResync'
import * as actions from './sessionActions'
import { startRestoreLoop, type RestoreLoop } from './restoreLoop'
import { ConsoleContext, type ConsoleContextValue } from './ConsoleContext'

export interface ConsoleProviderProps {
  children: ReactNode
  /** Test-only injection points, mirroring `GameSessionOptions` — a fake client/streamFactory
   *  lets a test construct a real `GameSession` with no network (the
   *  ui-console/src/core/session/session.test.ts pattern). Unused by the real app. */
  client?: ServerClientLike
  streamFactory?: (client: ServerClientLike, opts: StreamFactoryOptions) => EventStreamLike
}

function buildSession(
  baseUrl: string,
  adminToken: string | undefined,
  client?: ServerClientLike,
  streamFactory?: (client: ServerClientLike, opts: StreamFactoryOptions) => EventStreamLike,
): GameSession {
  const session = new GameSession({ baseUrl, adminToken, client, streamFactory })
  wireSession(session)
  return session
}

export function ConsoleProvider({ children, client, streamFactory }: ConsoleProviderProps) {
  // Stable across StrictMode's double-invoke of render in dev — same pattern as
  // EngineProvider.tsx's clientRef. `initialConnRef` captures the SAME loaded connection the
  // session below was built from, so the restore effect (below) replays exactly what this mount
  // saw — not a second, potentially-changed read of storage.
  const sessionRef = useRef<GameSession>(undefined)
  const initialConnRef = useRef<ConsoleConnection>(undefined)
  if (!sessionRef.current) {
    const conn = loadConnection()
    initialConnRef.current = conn
    useConsoleStore.getState().setBaseUrl(conn.baseUrl)
    if (conn.seats.length > 0 && conn.mapLive !== false) {
      useConsoleStore.setState({ connectGate: 'connecting' })
    }
    sessionRef.current = buildSession(conn.baseUrl, conn.adminToken, client, streamFactory)
  }

  // See the header comment: defers the real close past a same-tick StrictMode remount.
  const pendingCloseRef = useRef(false)
  const restoreLoopRef = useRef<RestoreLoop>(undefined)
  useEffect(() => {
    pendingCloseRef.current = false
    return () => {
      pendingCloseRef.current = true
      queueMicrotask(() => {
        if (!pendingCloseRef.current) return
        restoreLoopRef.current?.stop()
        sessionRef.current?.close()
      })
    }
  }, [])

  // [live device defects: an order that never flips and cannot be re-clicked; a purchase refused
  // as "no legal command" that the console then made — sc-boardgame/ui-browser#62] Nothing in this
  // client polls: the view refresh and the legal-command refetch are both driven by the event seq
  // advancing, so an SSE feed that dies silently freezes everything at once until a manual reload.
  // `sc-console`'s `EventStream` now detects that on a timeout; this reacts to the browser telling
  // us the tab woke up, which is when a player is actually looking at the frozen board. See
  // `wakeResync.ts` for which signals count and why a blink is filtered out.
  //
  // Reads `sessionRef` at FIRE time rather than closing over the session: `actions.connect()`
  // replaces the instance, and a listener pinned to the old one would resync a closed session
  // forever. `resync()` throws synchronously when no seat is active (`GameSession.bootstrap` ->
  // `requireActiveSeat`), which is the ordinary state before anyone connects — hence the try, not
  // a store read to pre-check it.
  useEffect(
    () =>
      installWakeResync(() => {
        restoreLoopRef.current?.retryNow()
        try {
          void sessionRef.current?.resync().catch(() => {})
        } catch {
          // no active seat — nothing to resync, and nothing to report
        }
      }),
    [],
  )

  // Restore persisted seats/activeSeat/hotseat/open onto the freshly-built session above — the
  // restore half of the reload-survival fix (doc: connectionConfig's stored shape). This is async
  // (re-adding a seat token round-trips to the server), so — unlike `sessionRef`'s synchronous
  // guarded-construction-in-render above — it has to run from an effect. `restoredRef` is the
  // async analog of that same one-shot discipline: React's dev StrictMode double-invokes this
  // effect (setup -> cleanup -> setup) on the initial mount, and without a guard the second setup
  // would re-issue every `addSeat` network call a second time. The ref persists across that
  // double-invoke (only the effect body re-runs, not the component), so the second setup sees
  // `restoredRef.current === true` and skips — exactly one restore per real mount.
  //
  // `syncGameIdentity` runs FIRST and is awaited. `consoleStore` rehydrated the persisted event
  // feed synchronously at module scope, keyed on `baseUrl` alone — but one server serves many
  // games at one base URL and every game's journal restarts at seq 1, so a feed left over from a
  // PREVIOUS game would both be shown and (via `appendEvent`'s monotonic seq guard) swallow every
  // event of the current one. Restoring a seat token is what starts the event stream, so settling
  // the game's identity before that is what keeps the guard from ever judging a new game's seqs
  // against an old game's `lastSeq`. It is best-effort and never throws — an unreachable server
  // just leaves the feed alone and the seats are restored regardless.
  const restoredRef = useRef(false)
  useEffect(() => {
    if (restoredRef.current) return
    restoredRef.current = true
    const conn = initialConnRef.current
    if (!conn) return
    restoreLoopRef.current = startRestoreLoop(sessionRef.current!, conn)
  }, [])

  const contextValue = useMemo<ConsoleContextValue>(
    () => ({
      get session() {
        return sessionRef.current!
      },
      actions: {
        connect: (baseUrl: string) => {
          restoreLoopRef.current?.stop()
          sessionRef.current?.close()
          const conn = loadConnection()
          // The names belong to the game that was joined, not to one typed in by hand.
          const namesUrl = baseUrl === conn.baseUrl ? conn.namesUrl : undefined
          saveConnection({ ...conn, baseUrl, namesUrl })
          useConsoleStore.setState({
            baseUrl,
            seats: [],
            activeSeat: null,
            currentPlayer: null,
            connectionState: 'idle',
            connectGate: null,
          })
          useConsoleStore.getState().resetSeatProjection()
          sessionRef.current = buildSession(baseUrl, conn.adminToken, client, streamFactory)
          // Non-blocking connectivity probe: if the new base URL is unreachable (cross-origin with
          // no CORS, or a same-origin page whose /api proxy is missing), surface an ACTIONABLE
          // diagnosis immediately — the user doesn't need a valid seat token to learn the problem.
          void actions.preflightConnection(sessionRef.current, baseUrl)
          // `resetSeatProjection` above already emptied the feed AND its `gameId`; this re-attributes
          // it to whatever game the new base URL is serving, so the tail this connection persists
          // can be recognized (or correctly discarded) on the next page load. Fire-and-forget: with
          // an empty feed it can only ever 'adopt', and an unreachable server is already diagnosed
          // by the preflight above.
          void syncGameIdentity(sessionRef.current)
        },
        // The `SeatOutcome` is dropped here on purpose: it exists for `restoreConnection`'s
        // "did the SERVER refuse this, or was it just unreachable?" decision, and the UI already
        // learns about either failure through the notices strip.
        addSeat: async (token: string) => void (await actions.addSeat(sessionRef.current!, token)),
        switchSeat: (player: string) => actions.switchSeat(sessionRef.current!, player),
        setHotseat: (on: boolean) => actions.setHotseat(sessionRef.current!, on),
        resync: () => actions.resync(sessionRef.current!),
        retryConnect: () => restoreLoopRef.current?.retryNow(),
        leaveConnectGate: () => {
          restoreLoopRef.current?.stop()
          useConsoleStore.setState({ connectGate: null })
        },
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- actions all read sessionRef.current
    // at call time, not at closure-creation time, so this object's identity can stay stable.
    [client, streamFactory],
  )

  return <ConsoleContext.Provider value={contextValue}>{children}</ConsoleContext.Provider>
}
