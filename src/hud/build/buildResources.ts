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
import { TOKEN_STAGING_KEY } from '../../state/buildStaging'

export function availableFromStaging(
  staged: Readonly<Record<string, number>>,
  cards: readonly ResourceCardState[],
): ResourceCost {
  const typeById = new Map(cards.map((c) => [c.id, c.type]))
  let crystal = 0
  let gas = 0
  for (const [cardId, count] of Object.entries(staged)) {
    if (count <= 0) continue
    // A marked resource token (`RES-BW-105`) yields one resource of its own type, like a worker.
    if (cardId === TOKEN_STAGING_KEY.crystal) {
      crystal += count
      continue
    }
    if (cardId === TOKEN_STAGING_KEY.gas) {
      gas += count
      continue
    }
    const type = typeById.get(cardId)
    if (!type) continue // unknown/stale ui card id — ignored, never thrown on
    if (type === 'crystal') crystal += count
    else gas += count
  }
  return { crystal, gas }
}

/**
 * The resource overview's **Auto** toggle (maintainer: *"a toggle button … that auto-allocates
 * workers to resource fields depending on what units / buildings / cards are dragged into the
 * staging area"*): the staged-worker map that pays `cost` without the player dragging a single
 * worker.
 *
 * The rule, in order:
 *  1. Only a card's **normal** headroom is ever used — `value - workersPlaced`, the workers it can
 *     take before a further one would force mine it (`classifyPayment`'s `'NORMAL'` band in
 *     `sc-console/core`). Force mining partially or fully depletes a card for good, so it stays a
 *     choice the player makes by hand; a fully depleted card has no headroom at all.
 *  2. The default (permanent) resource first, then the planet cards in ascending id order — the
 *     same deterministic order `live/buildPayment.ts`'s `stagedToPaymentWire` draws a payment in,
 *     so the workers this places are exactly the ones that payment will spend.
 *  3. Never more workers than the pool holds (`available`, `localPlayer.workers.available`):
 *     minerals are filled first, then gas from what is left.
 *
 * When the headroom or the pool runs out the result simply covers less than `cost`; the staging's
 * Available readout then shows the shortfall exactly as it does for a hand-placed staging. Pure.
 */
export function autoAllocateWorkers(
  cost: ResourceCost,
  cards: readonly ResourceCardState[],
  available: number,
): Record<string, number> {
  const staged: Record<string, number> = {}
  let pool = Math.max(0, available)
  for (const type of ['crystal', 'gas'] as const) {
    let need = Math.max(0, cost[type])
    const ofType = cards
      .filter((c) => c.type === type)
      .sort((a, b) => {
        if (!!a.isDefault !== !!b.isDefault) return a.isDefault ? -1 : 1
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
      })
    for (const card of ofType) {
      if (need <= 0 || pool <= 0) break
      const headroom =
        card.depletionState === 'FULLY_DEPLETED' ? 0 : Math.max(0, card.value - card.workersPlaced)
      const take = Math.min(headroom, need, pool)
      if (take <= 0) continue
      staged[card.id] = take
      need -= take
      pool -= take
    }
  }
  return staged
}
