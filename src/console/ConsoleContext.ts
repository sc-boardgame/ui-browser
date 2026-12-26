import { createContext } from 'react'
import type { GameSession } from 'sc-console/core'

/** The provider-owned actions layered over the single `GameSession` instance (doc 02 §2.4) — thin
 *  wrappers that map typed transport errors to store notices instead of throwing/crashing. See
 *  `sessionActions.ts` for `addSeat`/`switchSeat`/`setHotseat`/`resync`'s implementations;
 *  `connect` lives in `ConsoleProvider.tsx` (it owns the mutable session ref). */
export interface ConsoleActions {
  /** Reconstruct the session against a new base URL; clears seats/view/feed. */
  connect: (baseUrl: string) => void
  /** Resolve+register a seat token; persists it (with the resolved player) to connectionConfig. */
  addSeat: (token: string) => Promise<void>
  /** Switch the active seat (full per-seat re-bootstrap); resets view/feed. */
  switchSeat: (player: string) => Promise<void>
  /** Toggle hotseat auto-switching. */
  setHotseat: (on: boolean) => void
  /** Force a full re-bootstrap; resets view/feed. */
  resync: () => Promise<void>
  /** Retry restoring the saved seat now instead of waiting for the next attempt. */
  retryConnect: () => void
  /** Stop restoring the saved seat and show the sample board. */
  leaveConnectGate: () => void
}

export interface ConsoleContextValue {
  /** The current `GameSession` instance. Reassigned (a new object) by `connect()` — always read
   *  this from context/`useConsole()` rather than caching it across a `connect()` call. */
  session: GameSession
  actions: ConsoleActions
}

export const ConsoleContext = createContext<ConsoleContextValue | null>(null)
