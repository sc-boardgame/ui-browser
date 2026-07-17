/**
 * The ONE place MockEngineClient is instantiated (see 01-integration-context.md §3).
 * On mount, bootstraps `gameStore` from `getView()` + `getCatalog()`. Exposes the
 * client via `useEngine()` so components can (eventually) call `sendCommand` /
 * `getLegalCommands` without importing `mockClient` directly. Swapping to a real
 * HTTP/SSE client later means changing the `new MockEngineClient()` line only.
 */
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { EngineClient } from './engineClient'
import { MockEngineClient } from './mockClient'
import { useGameStore } from '../state/gameStore'
import { EngineContext } from './EngineContext'

export function EngineProvider({ children }: { children: ReactNode }) {
  // Stable across StrictMode's double-invoke of effects in dev.
  const clientRef = useRef<EngineClient>(undefined)
  if (!clientRef.current) {
    clientRef.current = new MockEngineClient()
  }
  const client = clientRef.current

  const seed = useGameStore((s) => s.seed)
  const [seeded, setSeeded] = useState(false)

  useEffect(() => {
    let cancelled = false
    Promise.all([client.getView(), client.getCatalog()]).then(([view, catalog]) => {
      if (cancelled) return
      seed(view, catalog)
      setSeeded(true)
    })
    return () => {
      cancelled = true
    }
  }, [client, seed])

  // Also demonstrates the events seam (yields nothing from the mock) without doing
  // anything with it yet — future event handling plugs in here.
  useEffect(() => {
    const unsubscribe = client.subscribeEvents(() => {
      // TODO: apply redacted events to gameStore once the real transport lands.
    })
    return unsubscribe
  }, [client])

  if (!seeded) return null

  return <EngineContext.Provider value={client}>{children}</EngineContext.Provider>
}
