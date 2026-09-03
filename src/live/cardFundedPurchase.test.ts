/**
 * Pure tests for `cardFundedPurchase.ts` — Iteration 6, Stream I-b (doc
 * `.../iteration6/11-strategy-payment.md` §5).
 *
 * Two rules are pinned here, and they are the whole point of the milestone:
 *
 *  1. **The price is the offered resolution's own payment, summed — and nothing else.** Whatever
 *     discount is in force is already expressed in that payment by the server
 *     (`LegalCommandGenerator.canonicalDiscountedPayment`). No test below expects a number this
 *     module computed; every expected value is a sum of bytes the fixture handed it.
 *  2. **No arithmetic anywhere subtracts a resource from a printed cost.** `free: true` — the case
 *     that most invites a special branch — arrives as an EMPTY payment and must resolve to
 *     `{0, 0}` with no flag read and no branch.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { paymentOf } from 'sc-console/core'
import type { Command, ResourceCardId, Upgrade, WorkerAssignmentsWire } from 'sc-console/core'
import { planetId } from '../engine/types'
import type { ResourceCardState } from '../engine/types'
import { PLANET_ID_MAPPING } from './projection/planetIdMap'
import type { ProjectionIndex } from './projection/projectView'
import { useGameStore } from '../state/gameStore'
import { useLiveStore } from './liveStore'
import { offeredTechnologyCost } from './technologyCost'
import {
  asPlayEventCard,
  cardFundedBuildingOrModuleOffersFromLegal,
  cardFundedBuildingOrModuleOnOffer,
  cardFundedBuildingOrModulePriceMaps,
  cardFundedTechnologyOffersFromLegal,
  cardFundedTechnologyOnOffer,
  cardFundedTechnologyPriceMap,
  currentCardFundedBuildingOrModuleOffers,
  currentCardFundedTechnologyOffers,
  offeredCardFundedBuildingOrModulePrice,
  offeredCardFundedTechnologyPrice,
} from './cardFundedPurchase'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

const MINERAL_CARD: ResourceCardId = { '@kind': 'AreaResourceCardId', planet: 'tarsonis', areaIndex: 0 }
const GAS_CARD: ResourceCardId = { '@kind': 'AreaResourceCardId', planet: 'tarsonis', areaIndex: 1 }
/** Deliberately absent from the index/cards below — the "cannot be typed" case. */
const UNKNOWN_CARD: ResourceCardId = { '@kind': 'PermanentResourceId', owner: 'p1', index: 9 }

function card(id: string, type: 'crystal' | 'gas'): ResourceCardState {
  return { id, planetId: planetId('tarsonis'), areaIndex: 0, type, value: 0, art: '', workersPlaced: 0 }
}

const CARDS: ResourceCardState[] = [card('res-tarsonis-1', 'crystal'), card('res-tarsonis-2', 'gas')]

function index(): ProjectionIndex {
  return {
    unitsByGroup: new Map(),
    uiRouteByRouteId: new Map(),
    routeIdByUiRoute: new Map(),
    planetIdMap: PLANET_ID_MAPPING,
    layout: {} as ProjectionIndex['layout'],
    resourceCardIdByUiId: new Map<string, ResourceCardId>([
      ['res-tarsonis-1', MINERAL_CARD],
      ['res-tarsonis-2', GAS_CARD],
    ]),
    baseIdByUiBase: new Map(),
    transportIdByUiMarker: new Map(),
  }
}

// The helpers take the WORKER half and compose the payment themselves — every case here is
// about worker assignments, and spelling `paymentOf([...])` at ~30 call sites would bury that.
const playCard = (card: number, techName: string, payment: WorkerAssignmentsWire, addOneToHand = false): Command =>
  cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [card],
    resolutions: [{ key: card, value: { '@kind': 'PurchaseTechnologyChoice', techName, payment: paymentOf(payment), addOneToHand } }],
  })

const offers = (legal: Command[]) => cardFundedTechnologyOffersFromLegal(legal, CARDS, index())

describe('cardFundedTechnologyOffersFromLegal', () => {
  it('prices each offer from ITS OWN resolution payment, in legal order', () => {
    const result = offers([
      playCard(7, 'Stim Packs', [{ key: MINERAL_CARD, value: 2 }]),
      playCard(7, 'Siege Mode', [
        { key: MINERAL_CARD, value: 1 },
        { key: GAS_CARD, value: 3 },
      ]),
    ])
    expect(result).toEqual([
      { techName: 'Stim Packs', card: 7, price: { crystal: 2, gas: 0 } },
      { techName: 'Siege Mode', card: 7, price: { crystal: 1, gas: 3 } },
    ])
  })

  /**
   * The shipped `Cloaking Field` case, one command over: a technology's NAME does not determine
   * its price, so two offers naming the same design must each carry their own. Here they are
   * distinct designs offered by distinct Event cards; the point is that the resolver never
   * consults a name→price table for either.
   */
  it('two offers of DIFFERENT designs at different prices each keep their own', () => {
    const result = offers([
      playCard(7, 'Cloaking Field', [{ key: GAS_CARD, value: 1 }]),
      playCard(9, 'Psionic Storm', [{ key: GAS_CARD, value: 2 }]),
    ])
    expect(result.map((o) => o.price)).toEqual([
      { crystal: 0, gas: 1 },
      { crystal: 0, gas: 2 },
    ])
  })

  /**
   * `effect.free()` ⇒ `Optional.of(Map.of())` on the wire. This must resolve to a real
   * `{0, 0}` — a genuinely free purchase whose payment must be EMPTY — and it must do so with no
   * branch: nothing here reads a `free` flag, and the empty payment sums to zero on its own.
   */
  it('a free grant (empty offered payment) prices as {0,0}, not as unknown', () => {
    expect(offers([playCard(7, 'Ghost', [])])[0]!.price).toEqual({ crystal: 0, gas: 0 })
  })

  /**
   * The discount is the server's and is ALREADY in the offered payment: when the player cannot
   * afford full price the engine pre-fills a payment one resource short. The resolver reports that
   * payment's sum verbatim — it never adds the missing resource back, and it never subtracts one
   * either. This test is the negative space of the whole milestone: no arithmetic beyond addition.
   */
  it('reports an already-discounted offered payment verbatim — never "corrects" it either way', () => {
    // A design printed at 2 mineral + 1 gas, offered one mineral short.
    const result = offers([
      playCard(7, 'Yamato Gun', [
        { key: MINERAL_CARD, value: 1 },
        { key: GAS_CARD, value: 1 },
      ]),
    ])
    expect(result[0]!.price).toEqual({ crystal: 1, gas: 1 })
  })

  it('an offer whose payment cannot be typed yields price undefined, never a partial sum', () => {
    const result = offers([
      playCard(7, 'Ghost', [
        { key: MINERAL_CARD, value: 2 },
        { key: UNKNOWN_CARD, value: 1 },
      ]),
    ])
    expect(result[0]!.price).toBeUndefined()
  })

  it('uses the FIRST legal command offering a name (de-duplicated across batches)', () => {
    const result = offers([
      playCard(7, 'Ghost', [{ key: MINERAL_CARD, value: 1 }]),
      playCard(9, 'Ghost', [{ key: MINERAL_CARD, value: 5 }]),
    ])
    expect(result).toEqual([{ techName: 'Ghost', card: 7, price: { crystal: 1, gas: 0 } }])
  })

  it('ignores the addOneToHand: true branch and every non-PlayEventCard command', () => {
    const plain = cmd({
      '@type': 'PurchaseTechnology',
      player: 'p1',
      order: { owner: 'p1', type: 'RESEARCH', special: false, index: 0 },
      techName: 'Ghost',
      payment: paymentOf([{ key: MINERAL_CARD, value: 4 }]),
    })
    expect(offers([plain, playCard(7, 'Ghost', [], true)])).toEqual([])
  })

  it('is empty for an empty legal set', () => {
    expect(offers([])).toEqual([])
  })
})

describe('cardFundedTechnologyPriceMap', () => {
  it('flattens to techName → price, OMITTING an untypeable offer rather than zeroing it', () => {
    const map = cardFundedTechnologyPriceMap([
      { techName: 'Ghost', card: 7, price: { crystal: 1, gas: 2 } },
      { techName: 'Mystery', card: 7, price: undefined },
    ])
    expect(map).toEqual({ Ghost: { crystal: 1, gas: 2 } })
    expect('Mystery' in map).toBe(false)
  })
})

describe('asPlayEventCard', () => {
  it('narrows a PlayEventCard and rejects anything else', () => {
    const play = playCard(7, 'Ghost', [])
    expect(asPlayEventCard(play)).toBe(play)
    expect(asPlayEventCard(cmd({ '@type': 'PassBuildStep', player: 'p1' }))).toBeUndefined()
  })
})

// ── the fork (Iteration 6 test audit) ────────────────────────────────────────────────────────
//
// `cardFundedTechnologyOnOffer` is the single boolean that decides WHICH of the two technology
// commands a Staging release submits (`hud/build/placementDrag.ts`'s `technologyFunding`), and
// `offeredCardFundedTechnologyPrice`/`offeredTechnologyCost` decide what price is stamped onto the
// drag beside it. `placementDrag.test.ts` covers both release paths thoroughly — but it injects a
// `PlacementDrag` whose `funding` and `cost` are already set, so nothing anywhere exercised the
// code that CHOOSES them. That is the highest-risk shape of untested logic in this iteration: a
// wrong answer renders a perfectly plausible price chip and submits a perfectly legal command —
// just the other one, at the other price.
describe('the funding fork — currentCardFundedTechnologyOffers / cardFundedTechnologyOnOffer / offeredCardFundedTechnologyPrice', () => {
  /** The Research order's own purchase of the same technology, at a DIFFERENT price, so a test
   *  that reads the wrong one cannot accidentally agree with the right one. */
  const ORDER_PURCHASE = cmd({
    '@type': 'PurchaseTechnology',
    player: 'p1',
    order: { owner: 'p1', type: 'RESEARCH', special: false, index: 0 },
    techName: 'Stim Packs',
    payment: paymentOf([
      { key: MINERAL_CARD, value: 2 },
      { key: GAS_CARD, value: 1 },
    ] satisfies WorkerAssignmentsWire),
  })
  /** The Event-card funding of the same technology — one resource cheaper, as the server offers it. */
  const CARD_FUNDED = playCard(7, 'Stim Packs', [
    { key: MINERAL_CARD, value: 2 },
  ])

  function seed(legal: Command[]): void {
    useLiveStore.getState().setProjection({ player: 'p1' } as never, index())
    useLiveStore.getState().setLegal(legal, 1, 'p1')
    useGameStore.setState((s) => ({ localPlayer: { ...s.localPlayer, resourceCards: CARDS } }))
  }

  afterEach(() => {
    useLiveStore.getState().clear()
  })

  it('is false when ONLY the Research-order purchase is legal — M13\'s path, byte-identical', () => {
    seed([ORDER_PURCHASE])
    expect(currentCardFundedTechnologyOffers()).toEqual([])
    expect(cardFundedTechnologyOnOffer('Stim Packs')).toBe(false)
  })

  it('is true when an Event card is offering to fund that exact technology', () => {
    seed([CARD_FUNDED])
    expect(cardFundedTechnologyOnOffer('Stim Packs')).toBe(true)
    expect(offeredCardFundedTechnologyPrice('Stim Packs')).toEqual({ crystal: 2, gas: 0 })
  })

  // The case the fork exists for. Both commands legal at once for the same name: the fork must
  // pick the card-funded one AND the price must come from that same offer, not the other.
  it('with BOTH legal for the same name, picks the card-funded offer AND its own (cheaper) price', () => {
    seed([ORDER_PURCHASE, CARD_FUNDED])
    expect(cardFundedTechnologyOnOffer('Stim Packs')).toBe(true)
    expect(offeredCardFundedTechnologyPrice('Stim Packs')).toEqual({ crystal: 2, gas: 0 })
    // …and the order-funded reader still reports the order's own, dearer payment for the same
    // name — the two prices never cross over.
    expect(offeredTechnologyCost('Stim Packs')).toEqual({ crystal: 2, gas: 1 })
  })

  it('names are matched EXACTLY — a card funding a different technology never forks this one', () => {
    seed([playCard(7, 'Yamato Gun', [{ key: MINERAL_CARD, value: 1 }])])
    expect(cardFundedTechnologyOnOffer('Stim Packs')).toBe(false)
    expect(offeredCardFundedTechnologyPrice('Stim Packs')).toEqual({ crystal: 0, gas: 0 })
  })

  it('degrades an untypeable card-funded payment to {0,0}, never to a partial sum', () => {
    seed([playCard(7, 'Stim Packs', [{ key: UNKNOWN_CARD, value: 4 }])])
    expect(cardFundedTechnologyOnOffer('Stim Packs')).toBe(true) // still on offer…
    expect(offeredCardFundedTechnologyPrice('Stim Packs')).toEqual({ crystal: 0, gas: 0 }) // …at an unknown price
  })

  it('is false with no legal set at all — mock mode never populates one', () => {
    useLiveStore.getState().clear()
    expect(currentCardFundedTechnologyOffers()).toEqual([])
    expect(cardFundedTechnologyOnOffer('Stim Packs')).toBe(false)
  })
})

// ── Iteration 11, M6b: the CARD-FUNDED building/module sibling (doc `.../iteration11/
//    03-resolution-kinds/09-purchaseBuildingOrModule.md`) ──────────────────────────────────────
//
// The exact test shape above, one command over — Base Construction / Brilliant Engineering.
// APPEND-ONLY from here.

const BUILDING_UPGRADE: Upgrade = { '@kind': 'Building', id: 'terran_barracks_2' }
const MODULE_UPGRADE: Upgrade = { '@kind': 'Module', id: { race: 'TERRAN', type: 'SUPPLY' } }

const playCardUpgrade = (card: number, upgrade: Upgrade, payment: WorkerAssignmentsWire): Command =>
  cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [card],
    resolutions: [{ key: card, value: { '@kind': 'PurchaseBuildingOrModuleChoice', upgrade, payment: paymentOf(payment) } }],
  })

const upgradeOffers = (legal: Command[]) => cardFundedBuildingOrModuleOffersFromLegal(legal, CARDS, index())

describe('cardFundedBuildingOrModuleOffersFromLegal', () => {
  it('prices each offer from ITS OWN resolution payment, in legal order', () => {
    const result = upgradeOffers([
      playCardUpgrade(7, BUILDING_UPGRADE, [{ key: MINERAL_CARD, value: 2 }]),
      playCardUpgrade(7, MODULE_UPGRADE, [
        { key: MINERAL_CARD, value: 1 },
        { key: GAS_CARD, value: 3 },
      ]),
    ])
    expect(result).toEqual([
      { upgrade: BUILDING_UPGRADE, card: 7, price: { crystal: 2, gas: 0 } },
      { upgrade: MODULE_UPGRADE, card: 7, price: { crystal: 1, gas: 3 } },
    ])
  })

  /**
   * Brilliant Engineering, at its sharpest: `GrantsBuildingOrModule(free: true)`'s empty offered
   * payment must resolve to a real `{0, 0}` with NO `free`-flag read anywhere — the empty payment
   * sums to zero on its own.
   */
  it('a free grant (empty offered payment) prices as {0,0}, not as unknown', () => {
    expect(upgradeOffers([playCardUpgrade(7, BUILDING_UPGRADE, [])])[0]!.price).toEqual({
      crystal: 0,
      gas: 0,
    })
  })

  it('an offer whose payment cannot be typed yields price undefined, never a partial sum', () => {
    const result = upgradeOffers([
      playCardUpgrade(7, BUILDING_UPGRADE, [
        { key: MINERAL_CARD, value: 2 },
        { key: UNKNOWN_CARD, value: 1 },
      ]),
    ])
    expect(result[0]!.price).toBeUndefined()
  })

  it('uses the FIRST legal command offering an upgrade (de-duplicated across batches)', () => {
    const result = upgradeOffers([
      playCardUpgrade(7, BUILDING_UPGRADE, [{ key: MINERAL_CARD, value: 1 }]),
      playCardUpgrade(9, BUILDING_UPGRADE, [{ key: MINERAL_CARD, value: 5 }]),
    ])
    expect(result).toEqual([{ upgrade: BUILDING_UPGRADE, card: 7, price: { crystal: 1, gas: 0 } }])
  })

  it('ignores every non-PlayEventCard command', () => {
    const plain = cmd({
      '@type': 'PurchaseBuildingOrModule',
      player: 'p1',
      order: { owner: 'p1', type: 'BUILD', special: false, index: 0 },
      upgrade: BUILDING_UPGRADE,
      payment: paymentOf([{ key: MINERAL_CARD, value: 4 }]),
      useSpecialDiscount: false,
    })
    expect(upgradeOffers([plain])).toEqual([])
  })

  it('is empty for an empty legal set', () => {
    expect(upgradeOffers([])).toEqual([])
  })
})

describe('cardFundedBuildingOrModulePriceMaps', () => {
  it('splits Building and Module offers into two separately-keyed maps, OMITTING untypeable ones', () => {
    const { buildings, modules } = cardFundedBuildingOrModulePriceMaps([
      { upgrade: BUILDING_UPGRADE, card: 7, price: { crystal: 1, gas: 2 } },
      { upgrade: MODULE_UPGRADE, card: 7, price: { crystal: 0, gas: 1 } },
      { upgrade: { '@kind': 'Building', id: 'mystery' }, card: 7, price: undefined },
    ])
    // Buildings keyed bare by id — matching `buildCost.ts`'s own `buildingCost` lookup key.
    expect(buildings).toEqual({ terran_barracks_2: { crystal: 1, gas: 2 } })
    expect('mystery' in buildings).toBe(false)
    // Modules keyed by `moduleCatalogKey(uiRace, type)` — matching `moduleCost`'s own lookup key.
    expect(modules).toEqual({ 'terran:SUPPLY': { crystal: 0, gas: 1 } })
  })
})

describe('the funding fork — currentCardFundedBuildingOrModuleOffers / cardFundedBuildingOrModuleOnOffer / offeredCardFundedBuildingOrModulePrice', () => {
  const ORDER_PURCHASE = cmd({
    '@type': 'PurchaseBuildingOrModule',
    player: 'p1',
    order: { owner: 'p1', type: 'BUILD', special: false, index: 0 },
    upgrade: BUILDING_UPGRADE,
    payment: paymentOf([
      { key: MINERAL_CARD, value: 2 },
      { key: GAS_CARD, value: 1 },
    ] satisfies WorkerAssignmentsWire),
    useSpecialDiscount: false,
  })
  const CARD_FUNDED = playCardUpgrade(7, BUILDING_UPGRADE, [{ key: MINERAL_CARD, value: 2 }])

  function seed(legal: Command[]): void {
    useLiveStore.getState().setProjection({ player: 'p1' } as never, index())
    useLiveStore.getState().setLegal(legal, 1, 'p1')
    useGameStore.setState((s) => ({ localPlayer: { ...s.localPlayer, resourceCards: CARDS } }))
  }

  afterEach(() => {
    useLiveStore.getState().clear()
  })

  it('is false when ONLY the plain purchase is legal — the pre-existing path, byte-identical', () => {
    seed([ORDER_PURCHASE])
    expect(currentCardFundedBuildingOrModuleOffers()).toEqual([])
    expect(cardFundedBuildingOrModuleOnOffer(BUILDING_UPGRADE)).toBe(false)
  })

  it('is true when an Event card is offering to fund that exact upgrade', () => {
    seed([CARD_FUNDED])
    expect(cardFundedBuildingOrModuleOnOffer(BUILDING_UPGRADE)).toBe(true)
    expect(offeredCardFundedBuildingOrModulePrice(BUILDING_UPGRADE)).toEqual({ crystal: 2, gas: 0 })
  })

  it('with BOTH legal for the same upgrade, picks the card-funded offer AND its own (cheaper) price', () => {
    seed([ORDER_PURCHASE, CARD_FUNDED])
    expect(cardFundedBuildingOrModuleOnOffer(BUILDING_UPGRADE)).toBe(true)
    expect(offeredCardFundedBuildingOrModulePrice(BUILDING_UPGRADE)).toEqual({ crystal: 2, gas: 0 })
  })

  it('upgrades are matched EXACTLY — a card funding a different upgrade never forks this one', () => {
    seed([playCardUpgrade(7, MODULE_UPGRADE, [{ key: MINERAL_CARD, value: 1 }])])
    expect(cardFundedBuildingOrModuleOnOffer(BUILDING_UPGRADE)).toBe(false)
    expect(offeredCardFundedBuildingOrModulePrice(BUILDING_UPGRADE)).toEqual({ crystal: 0, gas: 0 })
  })

  it('degrades an untypeable card-funded payment to {0,0}, never to a partial sum', () => {
    seed([playCardUpgrade(7, BUILDING_UPGRADE, [{ key: UNKNOWN_CARD, value: 4 }])])
    expect(cardFundedBuildingOrModuleOnOffer(BUILDING_UPGRADE)).toBe(true) // still on offer…
    expect(offeredCardFundedBuildingOrModulePrice(BUILDING_UPGRADE)).toEqual({ crystal: 0, gas: 0 })
  })

  it('is false with no legal set at all — mock mode never populates one', () => {
    useLiveStore.getState().clear()
    expect(currentCardFundedBuildingOrModuleOffers()).toEqual([])
    expect(cardFundedBuildingOrModuleOnOffer(BUILDING_UPGRADE)).toBe(false)
  })
})
