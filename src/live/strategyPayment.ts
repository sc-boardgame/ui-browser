/**
 * strategyPayment, Stream I-a: the Industrial Strategy card's cost, read from the card's own
 * TYPED catalog effect. Pure, no React/store access, colocated-tested exactly like
 * `commandBridge.ts`'s matchers and `buildStepFlow.ts`'s page derivation.
 *
 * Lives in `live/` (not `hud/`) because it reads `CatalogIndex.eventCardDef`, straight off the
 * raw wire catalog `sc-console/core` exposes — `hud/` may not import that package directly.
 */
import type { CatalogIndex, EventCardId } from 'sc-console/core'
import type { ResourceCost } from '../engine/types'

/** The Industrial Strategy card's printed payment, resolved for one specific card instance. */
export interface IndustrialStrategyCost {
  /** The exact cost `EventCardDecider`'s no-discount `classifyPayment` checks against. */
  cost: ResourceCost
  /** How many conquest points the payment grants — shown alongside the cost so the tile reads
   *  "N conquest point(s) — cost" rather than a bare cost with no payoff named. */
  conquestPoints: number
}

/** Resolve `card`'s printed Industrial Strategy cost off the raw wire catalog. */
export function industrialStrategyCost(
  catalog: CatalogIndex | undefined,
  card: EventCardId,
): IndustrialStrategyCost | null {
  const def = catalog?.eventCardDef(card)
  const effect = def?.effects.find(
    (e) => e.kind === 'OffersConquestPointForResourceCostAtRegroupingOpen',
  )
  if (!effect?.cost) return null
  return {
    cost: { crystal: effect.cost.mineral, gas: effect.cost.gas },
    conquestPoints: effect.conquestPoints ?? 0,
  }
}
