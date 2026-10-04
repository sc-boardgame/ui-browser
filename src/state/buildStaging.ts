/**
 * Pure reducer for the build-payment STAGING map (Iteration 4, doc .../iteration4/03 §3) — which
 * ui resource-card id has how many workers staged onto it, uncommitted, while a build is being
 * composed. Extracted from `buildStagingStore.ts` (the thin zustand wrapper) exactly the way the
 * build cart already splits `buildComposition.ts` (pure) from `buildStore.ts` (reactive) — so the
 * one rule this reducer enforces is unit-testable as plain data-in/data-out.
 *
 * **Reversal (iteration 4 follow-up):** the original decision here was "no upper clamp — the
 * server validates," reasoning that "you can't stage more than `workers.available`" is a
 * client-side rule and therefore not this module's business. Live use reported the visible
 * consequence: an unbounded number of workers could be dragged onto resource cards. The
 * maintainer's call is that refusing to let the player drag out a worker they do not physically
 * have is a UI *affordance* limit (like a disabled button), not a rules judgement — so this
 * module now enforces exactly one upper bound: **the total staged across every card must never
 * exceed `available` (the caller's `workers.available`)**. `IllegalResourcePayment` /
 * `InsufficientWorkers` / `IncorrectResourcePayment` remain the server's authority over whether a
 * given staged distribution is a LEGAL payment for the build being composed — this reducer only
 * stops the player from staging more workers than the pool contains, which is a fact of the
 * client's own already-known state, not a rules question.
 *
 * **Still deliberately NOT enforced: a per-card capacity clamp — but NOT for the reason this
 * comment used to give.** The old claim here was that `ResourceCardState` carries no capacity
 * field to check against. That premise is now STALE and was factually wrong even when written for
 * the live case: `projectView.ts` maps `value: def?.capacity ?? 0`, i.e. `ResourceCardState.value`
 * IS the card's printed capacity, and `workersPlaced` is already the server-committed count on
 * that specific card — both have been readable from here the whole time.
 *
 * The real reason to still not clamp is the one rulesEngine PR #6 (sc-boardgame/ui-browser#9)
 * settled: staging past printed capacity is not always illegal. It's a LEGAL, consequential move
 * up to two steps over (`FORCE MINE`, `sc-console/core`'s `classifyPayment` — one step
 * PARTIALLY_DEPLETEs the card, a second FULLY_DEPLETEs and removes it) and only becomes illegal
 * beyond that, or immediately for a permanent resource (RES-BG-060, which can never be force
 * mined), or on a card already FULLY_DEPLETED (CORE-BG-130). Which of those bands a given staged
 * count falls into is the SERVER's rules judgement to enforce via rejection, exactly the pool-clamp
 * reasoning above already establishes for `available` — clamping it here would be inventing a
 * client-side rulebook, the one thing this module (and the sibling console payment editor) is
 * built to avoid.
 *
 * What WAS a genuine gap — not the clamp, the SILENCE — is now fixed: the old code left the player
 * with zero indication that a staged assignment was about to force-mine or destroy a card,
 * including a force mine caused purely by server-side `workersPlaced` this module never looked at.
 * `ResourceModal`'s `'staging'` mode now calls `live/paymentClassification.ts`'s `classifyStaging`
 * (which reads exactly `value`/`workersPlaced`/`depletionState` off the same `ResourceCardState`)
 * and renders the consequence via `resourceModalPolicy.ts`'s `stagingForceMineHint` — surfaced,
 * never enforced. If the engine ever needs a HARDER limit than "show it and let the server
 * reject," add it here explicitly; today it doesn't.
 *
 * 2nd follow-up — "always allow, but show it's illegal" (the maintainer's decision, also governing
 * the parking→map placement gesture): the pool clamp above refuses the RESULT of a stage attempt
 * that would overdraw the pool — it never gates the GESTURE. `ResourceModal`'s pool token stays a
 * real drag source regardless of `available` (only dimmed when exhausted, see `DraggableWorker`'s
 * `exhausted` prop); this is the one place THAT refusal actually happens, on drop. The very same
 * principle is why a force-mine/illegal staged assignment is now surfaced rather than blocked.
 */
import type { ResourceCost, ResourceType } from '../engine/types'

/** `staged[cardId] + delta`, clamped at 0 (can't stage a negative worker count) and, only for a
 *  positive `delta`, refused once the total already staged across every card has reached
 *  `available` — see the module header for exactly which limit this is (the pool, not a per-card
 *  capacity) and why. Returns a NEW object (never mutates `staged`); a count that reaches 0
 *  removes the key entirely rather than keeping a `0` entry around, so `Object.keys(staged)` is
 *  always exactly "cards with at least one worker staged". */
export function stageWorker(
  staged: Readonly<Record<string, number>>,
  cardId: string,
  delta: 1 | -1,
  available: number,
): Record<string, number> {
  if (delta > 0 && totalStaged(staged) >= available) return { ...staged } // pool exhausted — no-op
  const current = staged[cardId] ?? 0
  const next = Math.max(0, current + delta)
  const { [cardId]: _omitted, ...rest } = staged
  return next === 0 ? rest : { ...rest, [cardId]: next }
}

/** Sum of every card's staged count — the quantity the pool-exhaustion check compares against
 *  `available`. Not exported: an implementation detail of the one clamp this module enforces. */
function totalStaged(staged: Readonly<Record<string, number>>): number {
  return stagedWorkerTotal(staged)
}

// ── Resource tokens (Brood War, `RES-BW-105`) ────────────────────────────────────────────────
//
// A marked round resource token rides in the SAME staging map as the workers, under one synthetic
// key per type. That is deliberate: every payment composer already returns the `spent` map it drew
// on and every accepted submit already `consume`s exactly that map, so a token spent by a payment
// leaves the staging the same way a spent worker does — with no second bookkeeping path to keep in
// step across the dozen submit sites. The keys can never collide with a ui resource-card id
// (`res-<planet>-<n>` | `default-*` | `granted-*`), and every reader that means "workers" filters
// them out through `isTokenStagingKey`.

/** The staging-map key a marked resource token of `type` is counted under. */
export const TOKEN_STAGING_KEY: Readonly<Record<ResourceType, string>> = {
  crystal: 'token:crystal',
  gas: 'token:gas',
}

/** True for a resource-token key, false for a worker's resource-card id. */
export function isTokenStagingKey(key: string): boolean {
  return key === TOKEN_STAGING_KEY.crystal || key === TOKEN_STAGING_KEY.gas
}

/** How many resource tokens of each type are marked for the current payment. */
export function stagedTokens(staged: Readonly<Record<string, number>>): ResourceCost {
  return {
    crystal: Math.max(0, staged[TOKEN_STAGING_KEY.crystal] ?? 0),
    gas: Math.max(0, staged[TOKEN_STAGING_KEY.gas] ?? 0),
  }
}

/** Workers staged across every card — the tokens are not workers and never count against the pool. */
export function stagedWorkerTotal(staged: Readonly<Record<string, number>>): number {
  return Object.entries(staged).reduce((sum, [key, n]) => (isTokenStagingKey(key) ? sum : sum + n), 0)
}

/** Only the token entries of `staged` — what a whole-map replacement of the workers keeps. */
export function tokenEntries(staged: Readonly<Record<string, number>>): Record<string, number> {
  const result: Record<string, number> = {}
  for (const [key, n] of Object.entries(staged)) if (isTokenStagingKey(key) && n > 0) result[key] = n
  return result
}

/** Only the worker entries of `staged`. */
export function workerEntries(staged: Readonly<Record<string, number>>): Record<string, number> {
  const result: Record<string, number> = {}
  for (const [key, n] of Object.entries(staged)) if (!isTokenStagingKey(key) && n > 0) result[key] = n
  return result
}

/** Mark (`+1`) or unmark (`-1`) one resource token of `type`. Marking stops at `held` (the tokens the
 *  player actually has, `Player.resourceTokens`): like the worker pool clamp, a token you don't
 *  have can't be picked up. Same no-zero-entries convention as `stageWorker`. */
export function stageToken(
  staged: Readonly<Record<string, number>>,
  type: ResourceType,
  delta: 1 | -1,
  held: number,
): Record<string, number> {
  const key = TOKEN_STAGING_KEY[type]
  const current = staged[key] ?? 0
  const next = Math.max(0, Math.min(Math.max(0, held), current + delta))
  if (delta > 0 && next <= current) return { ...staged }
  const { [key]: _omitted, ...rest } = staged
  return next === 0 ? rest : { ...rest, [key]: next }
}

/**
 * `staged` minus exactly `spent` per card (Iteration 4 live-defect fix — docs .../iteration4/03
 * §6's original reasoning is superseded, see `live/buildPayment.ts`'s header for the full story).
 * The counterpart to `stageWorker`'s per-drag inc/dec, run ONCE after a build's payment has been
 * ACCEPTED. `spent` is `buildPayment.ts`'s `stagedToPaymentWire`'s own `spent` map — exactly the
 * ui-card ids/amounts the composed payment drew on, always a subset of `staged` by construction.
 * Removes only those; every worker staged beyond what the cost needed is left exactly where the
 * player put it — this is the maintainer's fix for "the server rejects because we pay more than
 * the unit actually costs."
 *
 * Deliberately NOT `clear()`: that stays reserved for the genuine reset cases (the build overlay
 * closing — doc 03 §9's "closing and reopening the build overlay does not resurrect stale staged
 * workers"). This reducer is total even if a caller ever passed a `spent` entry bigger than what's
 * actually staged (shouldn't happen — `spent` is a subset of `staged` by construction — but this
 * stays fact-in/fact-out rather than trusting the caller): clamped at 0, same "no lingering zero
 * entries" convention as `stageWorker`. Returns a NEW object; never mutates `staged`.
 */
export function consumeStaged(
  staged: Readonly<Record<string, number>>,
  spent: Readonly<Record<string, number>>,
): Record<string, number> {
  const result: Record<string, number> = { ...staged }
  for (const [cardId, amount] of Object.entries(spent)) {
    if (amount <= 0) continue
    const next = Math.max(0, (result[cardId] ?? 0) - amount)
    if (next === 0) delete result[cardId]
    else result[cardId] = next
  }
  return result
}
