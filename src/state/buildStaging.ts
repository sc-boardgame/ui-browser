/**
 * Pure reducer for the build-payment STAGING map — which ui resource-card id has how many
 * workers staged onto it, uncommitted, while a build is being composed. Extracted from
 * `buildStagingStore.ts` (the thin zustand wrapper) exactly the way the build cart already
 * splits `buildComposition.ts` (pure) from `buildStore.ts` (reactive) — so the one rule this
 * reducer enforces is unit-testable as plain data-in/data-out.
 */
import type { ResourceCost, ResourceType } from '../engine/types'

/**
 * `staged[cardId] + delta`, clamped at 0 (can't stage a negative worker count) and, only for a
 * positive `delta`, refused once the total already staged across every card has reached
 * `available` — see the module header for exactly which limit this is (the pool, not a per-card
 * capacity) and why.
 */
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

// ── Resource tokens (Brood War, `RES-BW-105`) ──
// A marked round resource token rides in the SAME staging map as the workers, under one
// synthetic key per type.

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
  return Object.entries(staged).reduce(
    (sum, [key, n]) => (isTokenStagingKey(key) ? sum : sum + n),
    0,
  )
}

/** Only the token entries of `staged` — what a whole-map replacement of the workers keeps. */
export function tokenEntries(staged: Readonly<Record<string, number>>): Record<string, number> {
  const result: Record<string, number> = {}
  for (const [key, n] of Object.entries(staged))
    if (isTokenStagingKey(key) && n > 0) result[key] = n
  return result
}

/** Only the worker entries of `staged`. */
export function workerEntries(staged: Readonly<Record<string, number>>): Record<string, number> {
  const result: Record<string, number> = {}
  for (const [key, n] of Object.entries(staged))
    if (!isTokenStagingKey(key) && n > 0) result[key] = n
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
 * `staged` minus exactly `spent` per card. The counterpart to `stageWorker`'s per-drag inc/dec,
 * run ONCE after a build's payment has been ACCEPTED.
 *
 * Deliberately NOT `clear`: that stays reserved for the genuine reset cases.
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
