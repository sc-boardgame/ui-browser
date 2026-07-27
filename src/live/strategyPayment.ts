/**
 * strategyPayment — Iteration 6, Stream I-a (doc `.../iteration6/11-strategy-payment.md` §2–§4):
 * the Industrial Strategy card's cost, read from the card's own TYPED catalog effect. Pure, no
 * React/store access, colocated-tested exactly like `commandBridge.ts`'s matchers and
 * `buildStepFlow.ts`'s page derivation.
 *
 * **The one rule this module exists to hold**: the printed cost (`1 mineral + 1 gas` today) is
 * never a literal and never a name→cost lookup — both are the exact mistake doc 10 §5 warns about
 * for technologies. Instead it is read straight off `EventCardDefJson.effects`'s
 * `OffersConquestPointForResourceCostAtRegroupingOpen` entry
 * (`catalog.eventCardDef(card).effects.find(...)`), the same discipline
 * `paymentEditor.ts:416-423` (`sc-console/core`) already uses server-side-adjacent for this exact
 * effect. A future card with a different printed cost renders correctly with zero code changes
 * here.
 *
 * Lives in `live/**` (not `hud/**`) because it reads `CatalogIndex.eventCardDef`, straight off the
 * raw wire catalog `sc-console/core` exposes — `hud/**` may not import that package directly
 * (hookup guide §4.1). `hud/build/BuildingModal.tsx`'s `StrategyPage` consumes this only through
 * `live/liveReact.ts`'s `useIndustrialStrategyPayment` hook, never directly.
 */
import type { CatalogIndex, EventCardId } from 'sc-console/core'
import type { ResourceCost } from '../engine/types'

/** The Industrial Strategy card's printed payment, resolved for one specific card instance. */
export interface IndustrialStrategyCost {
  /** The exact cost `EventCardDecider`'s no-discount `classifyPayment` checks against (doc 11 §2,
   *  point 2 — there is no discount for this card, so a payment must match this EXACTLY). */
  cost: ResourceCost
  /** How many conquest points the payment grants — shown alongside the cost so the tile reads
   *  "N conquest point(s) — cost" rather than a bare cost with no payoff named. */
  conquestPoints: number
}

/**
 * Resolve `card`'s printed Industrial Strategy cost off the raw wire catalog. Degrades to `null`
 * (never throws, never guesses) when: the catalog hasn't loaded yet (`catalog` is `undefined`,
 * e.g. read before the session's first `loadCatalog()` completes); `card` isn't a known event card
 * id; or (defensively — should not happen for a real `UseIndustrialStrategy` candidate) the
 * resolved card carries no `OffersConquestPointForResourceCostAtRegroupingOpen` effect, or that
 * effect carries no `cost`. Every branch mirrors this codebase's standing "never throw, never
 * invent" convention (`buildCost.ts`'s house style) rather than fabricating a fallback number.
 */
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
