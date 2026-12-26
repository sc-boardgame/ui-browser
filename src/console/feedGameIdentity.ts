/**
 * feedGameIdentity — the PURE rule deciding what the console's event feed must do when the
 * server names the game it is actually serving. Extracted next to
 * `refreshPolicy.ts`/`legalCache.ts`, following this repo's "pure module + colocated test"
 * convention, so the one decision that can silently kill the Log tab is unit-testable with no
 * store, no session and no network.
 */

/** What the feed currently holds, identity-wise. */
export interface FeedGameIdentity {
  /**
   * The `gameId` the current `eventTail` belongs to — `undefined` when unknown, which happens
   * for a never-attributed feed (a fresh store) and for a tail persisted by a build that
   * predates this fix.
   */
  gameId: string | undefined
  /** Whether there is anything in the tail worth arguing about. */
  hasEvents: boolean
}

/** What to do with the feed now that the server has named its current game. */
export type FeedGameAction = 'keep' | 'adopt' | 'clear'

/** Reconcile the feed's stored game identity against the one the server reports. */
export function reconcileFeedGame(stored: FeedGameIdentity, currentGameId: string): FeedGameAction {
  if (stored.gameId === currentGameId) return 'keep'
  if (stored.gameId === undefined && !stored.hasEvents) return 'adopt'
  return 'clear'
}
