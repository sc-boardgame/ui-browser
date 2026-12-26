/**
 * legalCache — the PURE freshness rule for `liveStore`'s legal-command cache
 * (`legal`/`legalSeq`/ `legalSeat`). Extracted next to `liveMode.ts`, following this repo's
 * "pure module + colocated test" convention, so the one decision that gates EVERY map affordance
 * — "is the cached legal set still the right answer for who we are and where the game is?" — is
 * unit-testable with no store, no session and no network.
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
 * answers drive different actions: a foreign cache must be DISCARDED immediately (a seat may
 * never be offered another seat's commands — submitting one earns a `403`, since the server
 * checks the command's `player` against the bearer token), whereas a merely out-of-date one may
 * safely keep serving affordances for the ~1 RTT until its refetch lands.
 */
export function legalCacheBelongsToAnotherSeat(
  cache: LegalCacheKey,
  inputs: LegalCacheInputs,
): boolean {
  return cache.legalSeat !== inputs.activeSeat
}

/**
 * Whether `session.legalCommands` should be re-fetched right now.
 * - No active seat ⇒ `false`.
 * - A different seat than the cache's ⇒ `true`, unconditionally.
 * - Same seat ⇒ `true` only once `lastSeq` has actually advanced past `legalSeq`, which is the
 *   original coalescing behaviour and is deliberately unchanged: one refetch per burst of
 *   events, never one per event.
 */
export function shouldRefetchLegal(cache: LegalCacheKey, inputs: LegalCacheInputs): boolean {
  if (inputs.activeSeat === null) return false
  if (legalCacheBelongsToAnotherSeat(cache, inputs)) return true
  return inputs.lastSeq !== undefined && inputs.lastSeq > cache.legalSeq
}
