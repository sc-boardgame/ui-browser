/**
 * legalCache — the PURE freshness rule for `liveStore`'s legal-command cache (`legal`/`legalSeq`/
 * `legalSeat`). Extracted next to `liveMode.ts`, following this repo's "pure module + colocated
 * test" convention, so the one decision that gates EVERY map affordance — "is the cached legal set
 * still the right answer for who we are and where the game is?" — is unit-testable with no store,
 * no session and no network.
 *
 * ## The defect this exists to make impossible (reported from real play after Iteration 5)
 *
 * `legal-commands` is answered **per seat**: the server redacts it to the requesting seat's token,
 * and in a turn-based phase exactly one seat has anything at all (the other gets `[]`). The cache
 * used to be keyed on the event sequence ALONE — `refreshLegal` ran only when
 * `consoleStore.lastSeq > legalSeq` — with no record of WHICH SEAT the cached set had been fetched
 * for. In a hotseat session that is wrong in the most damaging possible way:
 *
 * ```
 *  seq 94  player2 submits PlaceOrder      → lastSeq 94 → refetch legal AS PLAYER2 → []  (it is
 *                                             now player1's turn, so player2 is offered nothing)
 *          setLegal([], 94)                → legalSeq = 94
 *  ~25ms   GameSession's turn check fires  → hotseat switches the active seat to player1
 *          onTurnChange → resetView + a fresh view fetch → viewSeq moves 94 → undefined → 94
 *          evaluate() runs … and `lastSeq (94) > legalSeq (94)` is FALSE, so NOTHING refetches.
 * ```
 *
 * The map is now player1's, but `liveStore.legal` is the EMPTY set that was fetched for player2 —
 * and it stays that way until some later event happens to push `lastSeq` past 94 *while player1 is
 * still active*. Meanwhile the console panel (`DoMenu`, which keeps its own separate fetch and
 * re-fetches on a seat change) shows the right thing. That is the exact shape of the report: "via
 * the console it works", planet clicks inert, the Build overlay's Next-step greyed and its
 * Buildings/Modules pages empty (all four read `legal`) while the overlay's PAGE still tracks the
 * server correctly (that reads `wireView`, which is refreshed on a different, seat-aware path) —
 * and "sometimes when advancing to another player it does work", which is precisely the case where
 * the next event lands with the right seat active.
 *
 * The fix is one added dimension: the cache records the seat it was fetched for, and a seat change
 * is a refetch trigger in its own right — never something a sequence number can mask. This module
 * is that rule, and nothing else; the wiring (`liveWiring.ts`) owns the network and the store.
 */

/** What the cache currently holds, identity-wise. `legalSeat === null` means "nothing usable is
 *  cached" — the initial state and the state `liveStore.invalidateLegal()` restores. */
export interface LegalCacheKey {
  /** The `consoleStore.lastSeq` the cached set was fetched at (`0` = never fetched). */
  legalSeq: number
  /** The seat the cached set was fetched AS — `null` when there is no usable cache. */
  legalSeat: string | null
}

/** The live inputs the rule is evaluated against — the two `consoleStore` fields that decide
 *  whether the cache still answers the question the map is asking. */
export interface LegalCacheInputs {
  /** `consoleStore.activeSeat` — whose redacted view/legal set the map is currently showing. */
  activeSeat: string | null
  /** `consoleStore.lastSeq` — the newest event seq observed on any seat's stream. */
  lastSeq: number | undefined
}

/**
 * Whether the cached legal set describes a DIFFERENT seat than the one the map is showing — the
 * "this data is not ours" test, kept separate from {@link shouldRefetchLegal} because the two
 * answers drive different actions: a foreign cache must be DISCARDED immediately (a seat may never
 * be offered another seat's commands — submitting one earns a `403`, since the server checks the
 * command's `player` against the bearer token), whereas a merely out-of-date one may safely keep
 * serving affordances for the ~1 RTT until its refetch lands.
 */
export function legalCacheBelongsToAnotherSeat(
  cache: LegalCacheKey,
  inputs: LegalCacheInputs,
): boolean {
  return cache.legalSeat !== inputs.activeSeat
}

/**
 * Whether `session.legalCommands()` should be re-fetched right now.
 *
 *  - No active seat ⇒ `false`. There is nobody to fetch as; live mode is off anyway.
 *  - A different seat than the cache's ⇒ `true`, unconditionally. This is the case the
 *    sequence-only rule missed (see the module header): a hotseat switch changes the whole answer
 *    without moving a single seq.
 *  - Same seat ⇒ `true` only once `lastSeq` has actually advanced past `legalSeq`, which is the
 *    original coalescing behaviour and is deliberately unchanged: one refetch per burst of events,
 *    never one per event.
 */
export function shouldRefetchLegal(cache: LegalCacheKey, inputs: LegalCacheInputs): boolean {
  if (inputs.activeSeat === null) return false
  if (legalCacheBelongsToAnotherSeat(cache, inputs)) return true
  return inputs.lastSeq !== undefined && inputs.lastSeq > cache.legalSeq
}
