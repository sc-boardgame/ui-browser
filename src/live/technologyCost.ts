/**
 * technologyCost — what a technology on offer COSTS this player, read off the offered command's
 * own payment.
 */
import { idKey, resourceTokensOf, workerAssignmentsOf } from 'sc-console/core'
import type { Command, PaymentWire, PurchaseTechnology } from 'sc-console/core'
import type { ResourceCardState, ResourceCost, ResourceType } from '../engine/types'
import { matchPurchaseTechnology, purchasableTechnologiesFromLegal } from './commandBridge'
import type { ProjectionIndex } from './projection/projectView'
import { useGameStore } from '../state/gameStore'
import { useLiveStore } from './liveStore'

/**
 * One technology the server is offering right now: the `techName` the offered command carries
 * VERBATIM plus the cost read off that same command's own payment. `cost: undefined` means "the
 * offer's payment could not be typed" — render no cost rather than a wrong one.
 */
export interface TechnologyOffer {
  techName: string
  cost: ResourceCost | undefined
}

/** ui resource-card id → its `ResourceType`, from the viewer's own projected cards. */
function typeByUiCardId(cards: readonly ResourceCardState[]): Map<string, ResourceType> {
  const byId = new Map<string, ResourceType>()
  for (const c of cards) byId.set(c.id, c.type)
  return byId
}

/**
 * `idKey(wire ResourceCardId)` → the `ResourceType` of the card it names, for every one of the
 * viewer's own resource cards. The join described in this module's header: `ProjectionIndex`
 * carries ui id → wire id, the projected cards carry ui id → type.
 */
export function resourceTypeByWireCardKey(
  cards: readonly ResourceCardState[],
  index: ProjectionIndex,
): Map<string, ResourceType> {
  const uiTypes = typeByUiCardId(cards)
  const byKey = new Map<string, ResourceType>()
  for (const [uiId, wireId] of index.resourceCardIdByUiId) {
    const type = uiTypes.get(uiId)
    if (type) byKey.set(idKey(wireId), type)
  }
  return byKey
}

/**
 * Sum an offered `PaymentWire` into a `ResourceCost` — the cost the engine itself pre-filled.
 * `undefined` when ANY entry can't be typed (never a partial sum — see the header). An EMPTY
 * payment is `{0, 0}`, a real answer.
 */
export function costFromOfferedPayment(
  payment: PaymentWire | undefined,
  typeByKey: ReadonlyMap<string, ResourceType>,
): ResourceCost | undefined {
  let crystal = 0
  let gas = 0
  for (const entry of workerAssignmentsOf(payment)) {
    const type = typeByKey.get(idKey(entry.key))
    if (type === undefined) return undefined
    if (type === 'crystal') crystal += entry.value
    else gas += entry.value
  }
  // ⚠ The TOKEN half counts too (`RES-BW-105`, the engine's BW2 refactor).
  for (const entry of resourceTokensOf(payment)) {
    if (entry.key === 'MINERAL') crystal += entry.value
    else if (entry.key === 'GAS') gas += entry.value
  }
  return { crystal, gas }
}

/**
 * Every technology currently on offer, in `legal`'s own order, with the cost each offer's own
 * payment names. The ENTIRE Technology page tile list plus its price column — `legal` is the
 * only source, never the catalog.
 */
export function technologyOffersFromLegal(
  legal: readonly Command[],
  cards: readonly ResourceCardState[],
  index: ProjectionIndex,
): TechnologyOffer[] {
  const typeByKey = resourceTypeByWireCardKey(cards, index)
  return purchasableTechnologiesFromLegal(legal).map((techName) => {
    const offered = matchPurchaseTechnology(legal, { technologyId: techName }).candidates[0] as
      PurchaseTechnology | undefined
    return { techName, cost: costFromOfferedPayment(offered?.payment, typeByKey) }
  })
}

/** The offers above, flattened to the `techName → ResourceCost` map `hud/build/buildCost.ts`'s
 *  `itemCost` consumes for a parked `kind: 'technology'` item. An offer whose cost couldn't be
 *  typed is OMITTED (rather than entered as a zero), so `technologyCost`'s own "unknown degrades to
 *  `{0,0}`" fallback stays the single place that decision is made. */
export function technologyCostMap(
  offers: readonly TechnologyOffer[],
): Record<string, ResourceCost> {
  const map: Record<string, ResourceCost> = {}
  for (const offer of offers) {
    if (offer.cost) map[offer.techName] = offer.cost
  }
  return map
}

// ── the impure store reads (mirroring `placementDrag.ts`'s own `costOfBuilding`/`costOfModule`) ──

/**
 * The current offers, straight off the live stores — `[]` when there is no projection/legal set
 * yet.
 */
export function currentTechnologyOffers(): TechnologyOffer[] {
  const { legal, index } = useLiveStore.getState()
  if (!legal || !index) return []
  return technologyOffersFromLegal(legal, useGameStore.getState().localPlayer.resourceCards, index)
}

/**
 * The cost the CURRENT legal set offers for `techName`, `{0, 0}` when it is not on offer (or its
 * payment couldn't be typed) — the same degrade-gracefully contract `buildCost.ts`'s
 * `buildingCost`/`moduleCost` have for an unrecognized id, and the reason a technology drag
 * never throws at drag-start.
 */
export function offeredTechnologyCost(techName: string): ResourceCost {
  const offer = currentTechnologyOffers().find((o) => o.techName === techName)
  return offer?.cost ?? { crystal: 0, gas: 0 }
}
