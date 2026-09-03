/**
 * technologyCost — what a technology on offer COSTS this player, read off the offered command's
 * own payment (Iteration 6, Stream H2, doc `.../iteration6/10-technology-purchase.md` §5).
 *
 * ## Why this is not a catalog lookup, and why that is not a style preference
 *
 * **A technology's NAME does not determine its price.** `PurchaseTechnology.techName` is a bare
 * printed design name shared by every physical copy of that design (`CardDef.java`: *"a
 * non-implying bundling tag … never used to infer shared cost or effect"*), and the shipped catalog
 * carries two distinct `Cloaking Field` designs at different costs. The engine prices a purchase
 * from the **lowest-`CardId` matching copy in the player's own technology deck**
 * (`ResearchDecider.classifyTechnologyPurchase`) — and that deck is redacted to empty for every
 * viewer INCLUDING its own owner (`PlayerView.withoutHiddenCards`; `ui-console`'s own
 * `playerTechnologyDeck` says *"expect `undefined` against a real server … production must not
 * depend on it"*). So a `techName → cost` lookup is *wrong*, not merely indirect, and the data it
 * would need to disambiguate against does not exist client-side at all.
 *
 * What DOES exist is the engine's own answer, already published: `legalPurchaseTechnology`
 * pre-fills each offered `PurchaseTechnology` with a `canonicalPayment` for exactly that
 * technology's cost. **Summing that payment IS the cost.** This mirrors `ui-console`'s
 * `technologyCostFor(techName, catalog, { offeredPayment })` (`paymentEditor.ts`), whose first and
 * most authoritative source is the same field, for the same reason. `PurchaseTechnology` carries no
 * discount of any kind (doc 10 §5.0 — `ResearchDecider` calls the NO-discount `classifyPayment`
 * overload, and the command has no `useSpecialDiscount` field at all), so its offered payment is
 * necessarily the exact printed cost and never a discounted one.
 *
 * ## The `{mineral,gas}` → `{crystal,gas}` bridge lives here, and only here
 *
 * The engine's `Cost` is `{mineral, gas}`; this repo's `ResourceCost` is `{crystal, gas}`
 * (`engine/types.ts`) and the player-facing label is "Minerals" (`hud/common/resourceLabels.ts`).
 * Doc 10 §5 asks for exactly one conversion point, inside `live/**` — this module. Nothing here
 * emits `{mineral}` into `hud/**`, and nothing here puts `{crystal}` on a wire payload (the wire
 * payment submitted at release time is composed by `buildPayment.ts`'s `stagedToPaymentWire`, which
 * is untouched by this stream).
 *
 * ## Typing a payment entry without a `CatalogIndex`
 *
 * A `PaymentWire` entry is `{key: ResourceCardId, value: number}` — a card id and an amount, with
 * no resource TYPE on it. `ui-console` types those entries through a `CatalogIndex`
 * (`resourceTypeOf`), which `ui-browser` never keeps around: the catalog is fetched per projection
 * and only its projected UI shape is stored. The two things this repo DOES hold are enough on their
 * own, and are already keyed to each other:
 *  - `gameStore.localPlayer.resourceCards` — every one of the viewer's own cards, with its
 *    `ResourceType`, under a ui id;
 *  - `ProjectionIndex.resourceCardIdByUiId` — that same ui id → the wire `ResourceCardId` it was
 *    projected from (Iteration 4, doc 03 §7; the reverse lookup `stagedToPaymentWire` already uses).
 * Inverting the second and joining on the first types every entry with no new wire dependency and
 * no new field on any store. `idKey` is the join key, exactly as everywhere else that compares
 * composite wire ids.
 *
 * **An entry this join cannot type makes the whole cost `undefined`, never a partial sum.** That is
 * `technologyCostFor`'s own rule (*"only trust the offer when the catalog can type every entry — a
 * partial split would understate the cost, which is precisely the failure mode being fixed"*) and
 * `buildCostOf`'s standing rule that a false cost reads as fact. A `undefined` cost renders NO cost
 * readout rather than a wrong one. It should be unreachable in practice: the canonical payment is
 * drawn from the player's own resource cards, which is exactly the set being joined against.
 *
 * An EMPTY offered payment is `{crystal: 0, gas: 0}` — a genuinely free technology — not
 * "unknown". `legalPurchaseTechnology` always pre-fills the exact-cost assignment, so an empty
 * payment means the exact cost is zero. (`buildPayment.ts`'s header documents the mirror-image
 * fact for composition: an empty wire payment is a valid wire value, not a missing one.)
 */
import { idKey, resourceTokensOf, workerAssignmentsOf } from 'sc-console/core'
import type { Command, PaymentWire, PurchaseTechnology } from 'sc-console/core'
import type { ResourceCardState, ResourceCost, ResourceType } from '../engine/types'
import { matchPurchaseTechnology, purchasableTechnologiesFromLegal } from './commandBridge'
import type { ProjectionIndex } from './projection/projectView'
import { useGameStore } from '../state/gameStore'
import { useLiveStore } from './liveStore'

/** One technology the server is offering right now: the `techName` the offered command carries
 *  VERBATIM (the cart/matcher/submit id space — doc 10 §5.1's space 1) plus the cost read off that
 *  same command's own payment. `cost: undefined` means "the offer's payment could not be typed" —
 *  render no cost rather than a wrong one; see this module's header. */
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
  // ⚠ The TOKEN half counts too (`RES-BW-105`, the engine's BW2 refactor). A resource token shaves
  // one resource of its own type off the cost before the workers cover the remainder, so a
  // token-assisted offer pays exactly as much as the worker-only one — summing only the workers
  // would report it as costing LESS, which is the "a false cost reads as fact" failure this whole
  // module exists to avoid. Unlike a worker entry, a token carries its own `ResourceType` on the
  // wire, so it needs no `typeByKey` join and can never be the un-typeable case above.
  for (const entry of resourceTokensOf(payment)) {
    if (entry.key === 'MINERAL') crystal += entry.value
    else if (entry.key === 'GAS') gas += entry.value
  }
  return { crystal, gas }
}

/**
 * Every technology currently on offer, in `legal`'s own order, with the cost each offer's own
 * payment names. The ENTIRE Technology page tile list plus its price column — `legal` is the only
 * source, never the catalog (doc 10 §3.1; `purchasableTechnologiesFromLegal` carries that
 * argument in full).
 *
 * The per-name offer is selected through `matchPurchaseTechnology` rather than re-scanning here, so
 * exactly one function in this repo decides which offered command a `techName` names. `>1`
 * candidate for one name is not expected (the engine offers one `PurchaseTechnology` per
 * purchasable design); the first is used for the cost readout and the submit path re-runs the same
 * matcher at release time, so the two can never disagree about which command a tile means.
 */
export function technologyOffersFromLegal(
  legal: readonly Command[],
  cards: readonly ResourceCardState[],
  index: ProjectionIndex,
): TechnologyOffer[] {
  const typeByKey = resourceTypeByWireCardKey(cards, index)
  return purchasableTechnologiesFromLegal(legal).map((techName) => {
    const offered = matchPurchaseTechnology(legal, { technologyId: techName }).candidates[0] as
      | PurchaseTechnology
      | undefined
    return { techName, cost: costFromOfferedPayment(offered?.payment, typeByKey) }
  })
}

/** The offers above, flattened to the `techName → ResourceCost` map `hud/build/buildCost.ts`'s
 *  `itemCost` consumes for a parked `kind: 'technology'` item. An offer whose cost couldn't be
 *  typed is OMITTED (rather than entered as a zero), so `technologyCost`'s own "unknown degrades to
 *  `{0,0}`" fallback stays the single place that decision is made. */
export function technologyCostMap(offers: readonly TechnologyOffer[]): Record<string, ResourceCost> {
  const map: Record<string, ResourceCost> = {}
  for (const offer of offers) {
    if (offer.cost) map[offer.techName] = offer.cost
  }
  return map
}

// ── the impure store reads (mirroring `placementDrag.ts`'s own `costOfBuilding`/`costOfModule`) ──

/** The current offers, straight off the live stores — `[]` when there is no projection/legal set
 *  yet (including mock mode, where neither is ever populated: doc 10 §10's live-only rule). */
export function currentTechnologyOffers(): TechnologyOffer[] {
  const { legal, index } = useLiveStore.getState()
  if (!legal || !index) return []
  return technologyOffersFromLegal(legal, useGameStore.getState().localPlayer.resourceCards, index)
}

/**
 * The cost the CURRENT legal set offers for `techName`, `{0, 0}` when it is not on offer (or its
 * payment couldn't be typed) — the same degrade-gracefully contract `buildCost.ts`'s
 * `buildingCost`/`moduleCost` have for an unrecognized id, and the reason a technology drag never
 * throws at drag-start. Read once, at drag-START, into the `PlacementDrag` (`state/placementStore.
 * ts`'s "capture once at start, don't re-derive at release" convention).
 */
export function offeredTechnologyCost(techName: string): ResourceCost {
  const offer = currentTechnologyOffers().find((o) => o.techName === techName)
  return offer?.cost ?? { crystal: 0, gas: 0 }
}
