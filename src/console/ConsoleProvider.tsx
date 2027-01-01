/**
 * ConsoleProvider — owns the ONE `GameSession` instance for the ui-browser console panel,
 * mirroring `src/engine/EngineProvider.tsx`'s StrictMode-safe single-instance pattern for
 * `MockEngineClient`: a `useRef` holds the one session, constructed lazily on first render
 * (guarded so React's dev double-render never constructs a second one) and reconstructed only by
 * `connect(baseUrl)`.
 */
import { useEffect, useMemo, useRef } from 'react'
import type { ReactNode } from 'react'
import { EventStream, GameSession } from 'sc-console/core'
import type {
  ServerClient,
  EventStreamLike,
  ServerClientLike,
  StreamFactoryOptions,
} from 'sc-console/core'
import { useConsoleStore } from './consoleStore'
import { loadConnection, saveConnection, type ConsoleConnection } from './connectionConfig'
import { syncGameIdentity, wireSession } from './sessionWiring'
import { installLettingGo, installWaking } from './suspendedGame'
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

/** The stream of the newest session, to be stopped without ending the session. */
let openStream: EventStreamLike | undefined

const defaultStreamFactory = (client: ServerClientLike, opts: StreamFactoryOptions) =>
  (openStream = new EventStream(client as ServerClient, opts))

function buildSession(
  baseUrl: string,
  adminToken: string | undefined,
  client?: ServerClientLike,
  streamFactory?: (client: ServerClientLike, opts: StreamFactoryOptions) => EventStreamLike,
): GameSession {
  const session = new GameSession({
    baseUrl,
    adminToken,
    client,
    streamFactory: streamFactory ?? defaultStreamFactory,
  })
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

  // Nothing in this client polls: the view refresh and the legal-command refetch are both driven
  // by the event seq advancing, so an SSE feed that dies silently freezes everything at once
  // until a manual reload.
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

  useEffect(() => {
    const stopWaking = installWaking(() => sessionRef.current!.resync())
    // The wake-up above connects again when the page is looked at.
    const stopLettingGo = installLettingGo(() => openStream?.stop())
    return () => {
      stopWaking()
      stopLettingGo()
    }
  }, [])

  // Restore persisted seats/activeSeat/hotseat/open onto the freshly-built session above — the
  // restore half of the reload-survival fix. This is async (re-adding a seat token round-trips
  // to the server), so — unlike `sessionRef`'s synchronous guarded-construction-in-render above
  // — it has to run from an effect.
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
          // `resetSeatProjection` above already emptied the feed AND its `gameId`; this
          // re-attributes it to whatever game the new base URL is serving, so the tail this
          // connection persists can be recognized (or correctly discarded) on the next page
          // load.
          void syncGameIdentity(sessionRef.current)
        },
        // The `SeatOutcome` is dropped here on purpose: it exists for `restoreConnection`'s
        // "did the SERVER refuse this, or was it just unreachable?" decision, and the UI already
        // learns about either failure through the notices strip.
        addSeat: async (token: string) => {
          const session = sessionRef.current!
          if ((await actions.addSeat(session, token)) === 'added') actions.followTurns(session)
        },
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
