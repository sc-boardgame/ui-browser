/**
 * cardFundedPurchase — what a CARD-FUNDED technology purchase costs this player right now
 * (Iteration 6, Stream I-b, doc `.../iteration6/11-strategy-payment.md` §5).
 *
 * Sibling of `technologyCost.ts`, one command over: that module prices the Research order's own
 * `PurchaseTechnology`, this one prices the `PurchaseTechnologyChoice` a `PlayEventCard` carries
 * (Technological Advance / Technological Breakthrough). The two share `technologyCost.ts`'s two
 * building blocks verbatim — `resourceTypeByWireCardKey` (the ui-card → wire-card-id → type join)
 * and `costFromOfferedPayment` (sum a `PaymentWire`, `undefined` if ANY entry can't be typed, never
 * a partial sum) — because the arithmetic is identical and there is no second payment mechanism in
 * the rules to reimplement.
 *
 * ## The one thing this module is careful about, and why it is called `price`, not `cost`
 *
 * `technologyCost.ts` can honestly call its number "the cost": `PurchaseTechnology` carries no
 * discount of any kind, so its canonical payment is necessarily the exact printed cost. **That is
 * NOT true here.** `LegalCommandGenerator.canonicalDiscountedPayment` pre-fills the offered
 * resolution with the printed cost when the player can afford it and with a payment ONE RESOURCE
 * SHORT when he cannot — and `effect.free()` pre-fills an EMPTY map. So the number summed here is
 * *the price the server is currently offering this player*, which may legitimately be below the
 * printed cost. It is deliberately never presented as "what this technology costs", and nothing
 * downstream may treat it as a printed price.
 *
 * **This is also the whole of the discount handling in this repo, and it is subtraction-free.** The
 * discount is the server's: it is already expressed in the offered payment. Nothing here reads
 * `EventCardDef.effects`' `free` flag, nothing restates `BuildDecider.paysCost`'s "one mineral OR
 * one gas less, never both", and nothing subtracts from a printed cost. `free: true` needs no
 * special case at all — its offered payment is empty, so the price sums to `{0, 0}`, and
 * `stagedToPaymentWire` composes the empty payment the engine requires with no branch anywhere.
 * (`docs/design/ui-design/10-known-limitations.md` records what that costs: when the player CAN
 * afford full price the server offers full price, so this surface pays full price. Claiming the
 * discount anyway — which the engine allows and `ui-console`'s `discountPayment` does — would mean
 * computing a reduced price client-side, and that is exactly the line this repo does not cross.)
 *
 * Pure functions first, then the two impure store reads, mirroring `technologyCost.ts`'s own
 * layout. Mock mode never populates `legal`/`index`, so every impure read degrades to "no offers".
 *
 * [Iteration 11, M6b — doc `.../iteration11/03-resolution-kinds/09-purchaseBuildingOrModule.md`]
 * The back half of this file is the exact sibling one command over: Base Construction / Brilliant
 * Engineering fund a `PurchaseBuildingOrModuleChoice` instead of a `PurchaseTechnologyChoice`.
 * Every claim this header makes about the technology half — "price, not cost"; subtraction-free;
 * `free` never read — holds verbatim for the building/module half too, so it is not restated a
 * second time below; only what genuinely differs (the identifying value is a structural `Upgrade`,
 * not a bare name, so there is no bare-id map key to generalize FROM) gets its own note.
 */
import type { Command, EventCardId, PlayEventCard, Upgrade } from 'sc-console/core'
import { moduleCatalogKey } from '../engine/types'
import type { ResourceCardState, ResourceCost } from '../engine/types'
import {
  cardFundedBuildingOrModuleChoiceIn,
  cardFundedBuildingOrModulesFromLegal,
  cardFundedTechnologiesFromLegal,
  cardFundedTechnologyChoiceIn,
  upgradeKey,
} from './commandBridge'
import { costFromOfferedPayment, resourceTypeByWireCardKey } from './technologyCost'
import { wireRaceToUiRace } from './projection/projectCatalog'
import type { ProjectionIndex } from './projection/projectView'
import { useGameStore } from '../state/gameStore'
import { useLiveStore } from './liveStore'

/**
 * One technology an Event card is currently offering to fund. `techName` is carried VERBATIM from
 * the offered resolution (the cart/matcher/submit id space, doc 10 §5.1's space 1); `card` is the
 * `EventCardId` the resolution is filed under, kept so the tile can name the funding card without a
 * second scan. `price: undefined` means the offer's payment could not be typed — render no readout
 * rather than a wrong one, `technologyCost.ts`'s own rule.
 */
export interface CardFundedTechnologyOffer {
  techName: string
  card: EventCardId
  /** **The price the SERVER is offering**, summed off the offered resolution's own payment — not
   *  necessarily the printed cost. See this module's header. */
  price: ResourceCost | undefined
}

/**
 * Every technology a legal `PlayEventCard` is offering to fund, in `legal`'s own order, each with
 * the price that offer's own payment names. The card-funded page's entire tile list plus its price
 * column — `legal` is the only source (`cardFundedTechnologiesFromLegal` carries that argument in
 * full).
 *
 * The per-name offer is selected through `cardFundedTechnologyChoiceIn` rather than re-scanning
 * here, so exactly one function in this repo decides which resolution entry a `techName` names —
 * and the submit path re-runs that same function at release time, so the readout and the payment
 * can never disagree about which offer a tile meant.
 */
export function cardFundedTechnologyOffersFromLegal(
  legal: readonly Command[],
  cards: readonly ResourceCardState[],
  index: ProjectionIndex,
): CardFundedTechnologyOffer[] {
  const typeByKey = resourceTypeByWireCardKey(cards, index)
  const offers: CardFundedTechnologyOffer[] = []
  for (const techName of cardFundedTechnologiesFromLegal(legal)) {
    for (const cmd of legal) {
      const found = cardFundedTechnologyChoiceIn(cmd, techName)
      if (!found) continue
      offers.push({
        techName,
        card: found.card,
        price: costFromOfferedPayment(found.choice.payment, typeByKey),
      })
      break
    }
  }
  return offers
}

/** The offers above flattened to the `techName → ResourceCost` map `hud/build/buildCost.ts`'s
 *  `itemCost` consumes for a parked `kind: 'technology'` item — the same shape (and the same
 *  "omit an untypeable offer rather than enter it as a zero" rule) as `technologyCostMap`. */
export function cardFundedTechnologyPriceMap(
  offers: readonly CardFundedTechnologyOffer[],
): Record<string, ResourceCost> {
  const map: Record<string, ResourceCost> = {}
  for (const offer of offers) {
    if (offer.price) map[offer.techName] = offer.price
  }
  return map
}

/** The `PlayEventCard` a matched candidate is, narrowed — `undefined` for anything else. Exists so
 *  the submit narrows through one named function instead of an inline cast. */
export function asPlayEventCard(cmd: Command): PlayEventCard | undefined {
  return cmd['@type'] === 'PlayEventCard' ? cmd : undefined
}

// ── the impure store reads (mirroring `technologyCost.ts`'s own two) ─────────────────────────

/** The current card-funded offers, straight off the live stores — `[]` when there is no
 *  projection/legal set yet, including mock mode (which never populates either). */
export function currentCardFundedTechnologyOffers(): CardFundedTechnologyOffer[] {
  const { legal, index } = useLiveStore.getState()
  if (!legal || !index) return []
  return cardFundedTechnologyOffersFromLegal(
    legal,
    useGameStore.getState().localPlayer.resourceCards,
    index,
  )
}

/**
 * Whether an Event card is offering to fund `techName` RIGHT NOW. This is the fork that decides
 * which of the two technology submits a Staging release runs (`hud/build/placementDrag.ts`), and it
 * is a presence check over `legal` — "did the server offer this" — never a phase/frame/rule test.
 * `false` whenever the plain Research-order purchase is the one on offer, which is what keeps
 * M13's path byte-identical.
 */
export function cardFundedTechnologyOnOffer(techName: string): boolean {
  return currentCardFundedTechnologyOffers().some((o) => o.techName === techName)
}

/**
 * The price the CURRENT legal set offers for a card-funded `techName`, `{0, 0}` when it is not on
 * offer (or its payment couldn't be typed) — the same degrade-gracefully contract
 * `offeredTechnologyCost` has, and the reason a technology drag never throws at drag-start. Read
 * once, at drag-START, into the `PlacementDrag` (`state/placementStore.ts`'s "capture once at
 * start, don't re-derive at release" convention), and handed to the submit EXPLICITLY: the submit
 * must never re-read a price off a payment that may legitimately be one resource short.
 */
export function offeredCardFundedTechnologyPrice(techName: string): ResourceCost {
  const offer = currentCardFundedTechnologyOffers().find((o) => o.techName === techName)
  return offer?.price ?? { crystal: 0, gas: 0 }
}

// ── the CARD-FUNDED building/module sibling (Iteration 11, M6b) ─────────────────────────────

/** One building/module an Event card is currently offering to fund. `upgrade` is carried VERBATIM
 *  from the offered resolution — the same "selection, not construction" rule `techName` follows
 *  above, over a structural value instead of a bare string. `price: undefined` means the offer's
 *  payment could not be typed — render no readout rather than a wrong one. */
export interface CardFundedBuildingOrModuleOffer {
  upgrade: Upgrade
  card: EventCardId
  /** **The price the SERVER is offering** — see this module's header. Brilliant Engineering's
   *  empty offered payment sums to `{0, 0}`, a real free price, never "unknown". */
  price: ResourceCost | undefined
}

/**
 * Every building/module a legal `PlayEventCard` is offering to fund, in `legal`'s own order, each
 * with the price that offer's own payment names — the exact `cardFundedTechnologyOffersFromLegal`
 * shape one command over.
 */
export function cardFundedBuildingOrModuleOffersFromLegal(
  legal: readonly Command[],
  cards: readonly ResourceCardState[],
  index: ProjectionIndex,
): CardFundedBuildingOrModuleOffer[] {
  const typeByKey = resourceTypeByWireCardKey(cards, index)
  const offers: CardFundedBuildingOrModuleOffer[] = []
  for (const upgrade of cardFundedBuildingOrModulesFromLegal(legal)) {
    for (const cmd of legal) {
      const found = cardFundedBuildingOrModuleChoiceIn(cmd, upgrade)
      if (!found) continue
      offers.push({
        upgrade,
        card: found.card,
        price: costFromOfferedPayment(found.choice.payment, typeByKey),
      })
      break
    }
  }
  return offers
}

/**
 * The offers above, split and flattened to the TWO key formats `hud/build/buildCost.ts`'s
 * `buildingCost`/`moduleCost` already look up by — a bare `BuildingDefId` for buildings,
 * `moduleCatalogKey(race, type)` (UI-race casing) for modules — so `itemCost`'s new card-funded
 * override reads with NO further key translation at the call site, the exact
 * `cardFundedTechnologyPriceMap` role one command over, kept as two maps rather than one merged
 * one because the two underlying catalog maps (`Catalog.buildings`/`Catalog.modules`) are
 * themselves two maps with no shared key space — merging would risk a bare building id colliding
 * with a `race:type` module key that happens to look the same.
 */
export function cardFundedBuildingOrModulePriceMaps(offers: readonly CardFundedBuildingOrModuleOffer[]): {
  buildings: Record<string, ResourceCost>
  modules: Record<string, ResourceCost>
} {
  const buildings: Record<string, ResourceCost> = {}
  const modules: Record<string, ResourceCost> = {}
  for (const offer of offers) {
    if (!offer.price) continue
    if (offer.upgrade['@kind'] === 'Building') {
      buildings[offer.upgrade.id] = offer.price
    } else {
      modules[moduleCatalogKey(wireRaceToUiRace(offer.upgrade.id.race), offer.upgrade.id.type)] = offer.price
    }
  }
  return { buildings, modules }
}

/** The current card-funded building/module offers, straight off the live stores — `[]` with no
 *  projection/legal set yet, including mock mode. */
export function currentCardFundedBuildingOrModuleOffers(): CardFundedBuildingOrModuleOffer[] {
  const { legal, index } = useLiveStore.getState()
  if (!legal || !index) return []
  return cardFundedBuildingOrModuleOffersFromLegal(
    legal,
    useGameStore.getState().localPlayer.resourceCards,
    index,
  )
}

/**
 * Whether an Event card is offering to fund this specific `upgrade` RIGHT NOW — the fork that
 * decides which of the two building/module commands a Staging release runs
 * (`hud/build/placementDrag.ts`), the exact `cardFundedTechnologyOnOffer` role one command over. A
 * presence check over `legal`, never a phase/frame/rule test; `false` whenever the plain
 * `PurchaseBuildingOrModule` is the one on offer, which is what keeps the pre-existing path
 * byte-identical.
 */
export function cardFundedBuildingOrModuleOnOffer(upgrade: Upgrade): boolean {
  return currentCardFundedBuildingOrModuleOffers().some((o) => upgradeKey(o.upgrade) === upgradeKey(upgrade))
}

/** The price the CURRENT legal set offers for a card-funded `upgrade`, `{0, 0}` when it is not on
 *  offer (or its payment couldn't be typed) — read once at drag-START into the `PlacementDrag`,
 *  the exact `offeredCardFundedTechnologyPrice` contract one command over. */
export function offeredCardFundedBuildingOrModulePrice(upgrade: Upgrade): ResourceCost {
  const offer = currentCardFundedBuildingOrModuleOffers().find((o) => upgradeKey(o.upgrade) === upgradeKey(upgrade))
  return offer?.price ?? { crystal: 0, gas: 0 }
}
