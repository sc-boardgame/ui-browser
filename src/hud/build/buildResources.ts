/**
 * Pure "Available" arithmetic for the parking modal's Requested/Available readout. Resources
 * yielded by the current STAGED worker assignment: one worker on a card yields one resource of
 * that card's type — the same arithmetic `sc-console/core`'s `tallyLine` uses
 * (`buildPaymentOptions`/`toWire`'s per-option summing), just against the ui-shaped staging map
 * + projected cards instead of the core payment editor.
 */
import type { ResourceCardState, ResourceCost } from '../../engine/types'
import { TOKEN_STAGING_KEY } from '../../state/buildStaging'
import type { PlacedItem } from './buildComposition'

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
 * Whether a special Build order's discount (`SPO-BG-060`) can come off `item`: a unit, base,
 * transport, building or module, but never a worker or a technology.
 */
export function takesSpecialOrderDiscount(item: Pick<PlacedItem, 'kind'>): boolean {
  return item.kind !== 'worker' && item.kind !== 'technology'
}

/**
 * `cost` with a special Build order's discount (`SPO-BG-060`): one mineral or gas less on one thing
 * it builds. A mineral, unless only the gas can't be paid in full. `discountable` is the part of
 * `cost` the discount may come off.
 */
export function withSpecialOrderDiscount(
  cost: ResourceCost,
  discountable: ResourceCost,
  payable: ResourceCost,
): ResourceCost {
  const onlyGasShort = payable.crystal >= cost.crystal && payable.gas < cost.gas
  if (discountable.gas > 0 && (onlyGasShort || discountable.crystal === 0))
    return { ...cost, gas: cost.gas - 1 }
  if (discountable.crystal > 0) return { ...cost, crystal: cost.crystal - 1 }
  return cost
}

const headroomOf = (card: ResourceCardState): number =>
  card.depletionState === 'FULLY_DEPLETED' ? 0 : Math.max(0, card.value - card.workersPlaced)

/** How much of each resource the cards still have room for. */
export function resourceHeadroom(cards: readonly ResourceCardState[]): ResourceCost {
  const total = { crystal: 0, gas: 0 }
  for (const card of cards) total[card.type] += headroomOf(card)
  return total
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
      const take = Math.min(headroomOf(card), need, pool)
      if (take <= 0) continue
      staged[card.id] = take
      need -= take
      pool -= take
    }
  }
  return staged
}
