/**
 * The ONE place client construction happens for the map/HUD side. `MockEngineClient` is now the
 * OFFLINE DEFAULT — not the only implementation — used whenever live mode is off: no server
 * connection, no active seat, or the "Map: mock" opt-out.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { EngineClient } from './engineClient'
import { MockEngineClient } from './mockClient'
import { useGameStore } from '../state/gameStore'
import { EngineContext } from './EngineContext'
import { useConsole } from '../console/useConsole'
import { useConsoleStore } from '../console/consoleStore'
import { isLiveMode } from '../live/liveMode'
import { SessionEngineClient } from '../live/SessionEngineClient'
import { wireLive } from '../live/liveWiring'
import { ConnectingScreen } from '../shell/ConnectingScreen'

const LOAD_RETRY_MS = 2000

export function EngineProvider({ children }: { children: ReactNode }) {
  // The ambient session, owned by `ConsoleProvider`.
  const { session } = useConsole()

  // Stable across StrictMode's double-invoke of effects in dev — same pattern as before Phase 3.
  const mockClientRef = useRef<EngineClient>(undefined)
  if (!mockClientRef.current) {
    mockClientRef.current = new MockEngineClient()
  }

  // Rebuilt only when `session`'s IDENTITY changes (a `connect(baseUrl)` reconstructs the
  // GameSession) — memoized so the bootstrap effect below doesn't re-fire on every render.
  const sessionClient = useMemo(() => new SessionEngineClient(session), [session])

  const live = useConsoleStore((s) => isLiveMode({ activeSeat: s.activeSeat, mapLive: s.mapLive }))
  const client: EngineClient = live ? sessionClient : mockClientRef.current

  const gate = useConsoleStore((s) => s.connectGate)
  const waiting = gate !== null && !live

  const seed = useGameStore((s) => s.seed)
  const [seeded, setSeeded] = useState(false)

  useEffect(() => {
    // A saved seat is still connecting: seeding the sample game now would flash the wrong board.
    if (waiting) return
    let cancelled = false
    let retry: ReturnType<typeof setTimeout> | undefined
    const load = (): void => {
      Promise.all([client.getView(), client.getCatalog()])
        .then(([view, catalog]) => {
          if (cancelled) return
          seed(view, catalog)
          setSeeded(true)
        })
        .catch((err: unknown) => {
          if (cancelled) return
          console.error('Loading the game failed, retrying', err)
          retry = setTimeout(load, LOAD_RETRY_MS)
        })
    }
    load()
    return () => {
      cancelled = true
      clearTimeout(retry)
    }
  }, [client, seed, waiting])

  // Also demonstrates the events seam without doing anything with it yet.
  useEffect(() => {
    const unsubscribe = client.subscribeEvents(() => {
      // TODO: apply redacted events to gameStore once the real transport lands.
    })
    return unsubscribe
  }, [client])

  // The live re-seed loop — independent of which client is currently SELECTED above; `wireLive`
  // itself no-ops whenever `isLiveMode` is false, and re-seeding is idempotent-by-overwrite, so
  // an extra run from React's dev StrictMode double-invoke is harmless (no one-shot ref guard
  // needed here, unlike ConsoleProvider's session close/restore).
  useEffect(() => wireLive(session), [session])

  if (waiting) return <ConnectingScreen gate={gate} />
  if (!seeded) return live ? <ConnectingScreen gate="connecting" /> : null

  return <EngineContext.Provider value={client}>{children}</EngineContext.Provider>
}
