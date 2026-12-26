/**
 * Pure "Available" arithmetic for the parking modal's Requested/Available readout. Resources
 * yielded by the current STAGED worker assignment: one worker on a card yields one resource of
 * that card's type — the same arithmetic `sc-console/core`'s `tallyLine` uses
 * (`buildPaymentOptions`/`toWire`'s per-option summing), just against the ui-shaped staging map
 * + projected cards instead of the core payment editor.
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
