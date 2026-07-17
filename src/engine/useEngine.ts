import { useContext } from 'react'
import type { EngineClient } from './engineClient'
import { EngineContext } from './EngineContext'

/** Read the wired EngineClient (see EngineProvider.tsx). Throws outside the provider. */
export function useEngine(): EngineClient {
  const client = useContext(EngineContext)
  if (!client) {
    throw new Error('useEngine() called outside <EngineProvider>')
  }
  return client
}
