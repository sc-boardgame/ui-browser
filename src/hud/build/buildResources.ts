/**
 * Pure "Available" arithmetic for the parking modal's Requested/Available readout (Iteration 4,
 * doc .../iteration4/03 §5). Resources yielded by the current STAGED worker assignment: one
 * worker on a card yields one resource of that card's type — the same arithmetic
 * `sc-console/core`'s `tallyLine` uses (`buildPaymentOptions`/`toWire`'s per-option summing), just
 * against the ui-shaped staging map + projected cards instead of the core payment editor.
 *
 * Pure — takes the staged map and the projected resource cards, computes nothing about legality
 * or capacity (the server validates the payment; see hookup guide §3.1 — no client-side
 * rulebook). An unrecognized card id (stale after a re-seed) is ignored rather than thrown on,
 * matching this codebase's degrade-gracefully convention (`buildCost.ts`'s house style).
 */
import type { ResourceCardState, ResourceCost } from '../../engine/types'

export function availableFromStaging(
  staged: Readonly<Record<string, number>>,
  cards: readonly ResourceCardState[],
): ResourceCost {
  const typeById = new Map(cards.map((c) => [c.id, c.type]))
  let crystal = 0
  let gas = 0
  for (const [cardId, count] of Object.entries(staged)) {
    if (count <= 0) continue
    const type = typeById.get(cardId)
    if (!type) continue // unknown/stale ui card id — ignored, never thrown on
    if (type === 'crystal') crystal += count
    else gas += count
  }
  return { crystal, gas }
}
