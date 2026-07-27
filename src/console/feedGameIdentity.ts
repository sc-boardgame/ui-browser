/**
 * feedGameIdentity — the PURE rule deciding what the console's event feed must do when the server
 * names the game it is actually serving. Extracted next to `refreshPolicy.ts`/`legalCache.ts`,
 * following this repo's "pure module + colocated test" convention, so the one decision that can
 * silently kill the Log tab is unit-testable with no store, no session and no network.
 *
 * ## The defect this exists to make impossible (reported from real play)
 *
 * `consoleStore.eventTail` is write-through persisted to `localStorage` and rehydrated at
 * store-creation time, so a page RELOAD restores the feed instead of coming back empty. That
 * persisted blob was guarded by `baseUrl` alone — "is this the same server?" — which is NOT the
 * same question as "is this the same GAME". A locally-run server hands out a brand-new game (a new
 * `gameId`, and an event journal that starts again at **seq 1**) on every `POST /admin/bootstrap`
 * or restart, all at the same base URL. So after starting a second game:
 *
 * ```
 *   store creation  → loadEventTail('http://localhost:7070') → the PREVIOUS game's 200 events,
 *                     lastSeq 417                              (defect B2: the log is not cleared)
 *   seq 1 arrives   → appendEvent: 1 <= 417 → dropped
 *   seq 2 arrives   → appendEvent: 2 <= 417 → dropped
 *   …every event of the new game, forever                      (defect B1: the log gets nothing)
 * ```
 *
 * `appendEvent`'s monotonic seq guard is correct in itself — it is what makes one tail safe to
 * accumulate across every seat's stream (bug #2), since a per-seat re-bootstrap re-delivers seqs
 * the tail already holds. It just has no way to know that a seq it is comparing against belongs to
 * a game that no longer exists. The fix is to give the persisted tail the identity it was always
 * missing, and to reconcile it against the live server's `GET /api/meta` before the guard can bite.
 *
 * The identity is `gameId`, deliberately, and NOT the seat: a hotseat/seat switch stays inside one
 * game and MUST keep the feed (it is documented to accumulate across seats), while a new game is
 * exactly the case that must wipe it.
 */

/** What the feed currently holds, identity-wise. */
export interface FeedGameIdentity {
  /** The `gameId` the current `eventTail` belongs to — `undefined` when unknown, which happens for
   *  a never-attributed feed (a fresh store) and for a tail persisted by a build that predates
   *  this fix. */
  gameId: string | undefined
  /** Whether there is anything in the tail worth arguing about. */
  hasEvents: boolean
}

/**
 * What to do with the feed now that the server has named its current game.
 *
 *  - `'keep'`  — same game: leave the tail and `lastSeq` exactly as they are.
 *  - `'adopt'` — nothing is at stake (an empty, unattributed feed): just record the id, so the
 *                next `appendEvent` persists the tail under a game that can be recognized later.
 *  - `'clear'` — a DIFFERENT game (or an unattributed tail that already has events, which cannot
 *                be proven to belong to this one): wipe the tail, `lastSeq`, and the view derived
 *                from it, then record the id.
 */
export type FeedGameAction = 'keep' | 'adopt' | 'clear'

/**
 * Reconcile the feed's stored game identity against the one the server reports.
 *
 * The unattributed-but-non-empty case resolves to `'clear'` on purpose. It is reachable exactly
 * once per browser — a tail persisted before this fix shipped, which carries no `gameId` and so
 * cannot be shown to belong to the running game. Wrongly keeping it reproduces the reported defect
 * (a wedged, never-appending feed); wrongly clearing it costs one reload's worth of scrollback.
 */
export function reconcileFeedGame(stored: FeedGameIdentity, currentGameId: string): FeedGameAction {
  if (stored.gameId === currentGameId) return 'keep'
  if (stored.gameId === undefined && !stored.hasEvents) return 'adopt'
  return 'clear'
}
