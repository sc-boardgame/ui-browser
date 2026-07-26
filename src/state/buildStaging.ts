/**
 * Pure reducer for the build-payment STAGING map (Iteration 4, doc .../iteration4/03 §3) — which
 * ui resource-card id has how many workers staged onto it, uncommitted, while a build is being
 * composed. Extracted from `buildStagingStore.ts` (the thin zustand wrapper) exactly the way the
 * build cart already splits `buildComposition.ts` (pure) from `buildStore.ts` (reactive) — so the
 * one rule this reducer enforces is unit-testable as plain data-in/data-out.
 *
 * **No upper clamp.** `sc-console/core`'s own `inc` documents why: "No upper clamp — the server
 * validates." Staging more than `workers.available` is not this module's business — the UI only
 * shows the numbers; `IllegalResourcePayment` / `InsufficientWorkers` / `IncorrectResourcePayment`
 * are the server's authority. Writing that limit here would be a client-side rule (hookup guide
 * §3.1) — don't. The only clamp is at 0 (can't stage a negative worker count).
 */

/** `staged[cardId] + delta`, clamped at 0 (no upper clamp — see the module header). Returns a
 *  NEW object (never mutates `staged`); a count that reaches 0 removes the key entirely rather
 *  than keeping a `0` entry around, so `Object.keys(staged)` is always exactly "cards with at
 *  least one worker staged". */
export function stageWorker(
  staged: Readonly<Record<string, number>>,
  cardId: string,
  delta: 1 | -1,
): Record<string, number> {
  const current = staged[cardId] ?? 0
  const next = Math.max(0, current + delta)
  const { [cardId]: _omitted, ...rest } = staged
  return next === 0 ? rest : { ...rest, [cardId]: next }
}
