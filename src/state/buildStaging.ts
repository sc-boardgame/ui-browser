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
 * Deliberately NOT enforced: a per-card capacity. `ResourceCardState` (engine/types.ts) carries no
 * "how many worker slots does this card have" field — only `workersPlaced` (workers already
 * committed by the server) — so there is no real capacity to check here. Inventing one would be
 * exactly the kind of rules judgement the original module header warned against; if the engine
 * ever exposes a real per-card slot count, clamp against it here too, but not before.
 *
 * 2nd follow-up — "always allow, but show it's illegal" (the maintainer's decision, also governing
 * the parking→map placement gesture): this clamp refuses the RESULT of a stage attempt that would
 * overdraw the pool — it never gates the GESTURE. `ResourceModal`'s pool token stays a real drag
 * source regardless of `available` (only dimmed when exhausted, see `DraggableWorker`'s
 * `exhausted` prop); this is the one place the refusal actually happens, on drop.
 */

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
  return Object.values(staged).reduce((sum, n) => sum + n, 0)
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
