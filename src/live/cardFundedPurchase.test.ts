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
import { describe, expect, it } from 'vitest'
import type { Command, PaymentWire, ResourceCardId } from 'sc-console/core'
import { planetId } from '../engine/types'
import type { ResourceCardState } from '../engine/types'
import { PLANET_ID_MAPPING } from './projection/planetIdMap'
import type { ProjectionIndex } from './projection/projectView'
import {
  asPlayEventCard,
  cardFundedTechnologyOffersFromLegal,
  cardFundedTechnologyPriceMap,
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
    baseIdByUiPlanet: new Map(),
    transportIdByUiMarker: new Map(),
  }
}

const playCard = (card: number, techName: string, payment: PaymentWire, addOneToHand = false): Command =>
  cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [card],
    resolutions: [{ key: card, value: { '@kind': 'PurchaseTechnologyChoice', techName, payment, addOneToHand } }],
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
      payment: [{ key: MINERAL_CARD, value: 4 }],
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
