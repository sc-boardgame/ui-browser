/**
 * Pure tests for `technologyCost.ts` — doc `.../iteration6/10-technology-purchase.md` §5's central,
 * counter-intuitive rule: a technology's cost comes from the OFFERED command's own payment, never
 * from a `techName → cost` lookup. The `Cloaking Field` case below is the shipped-data proof that
 * the distinction is a correctness one, not a stylistic one.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { EMPTY_PAYMENT, paymentOf } from 'sc-console/core'
import type { Command, PaymentWire, ResourceCardId, WorkerAssignmentsWire } from 'sc-console/core'
import { planetId } from '../engine/types'
import type { ResourceCardState } from '../engine/types'
import { PLANET_ID_MAPPING } from './projection/planetIdMap'
import type { ProjectionIndex } from './projection/projectView'
import { useGameStore } from '../state/gameStore'
import { useLiveStore } from './liveStore'
import {
  costFromOfferedPayment,
  currentTechnologyOffers,
  offeredTechnologyCost,
  resourceTypeByWireCardKey,
  technologyCostMap,
  technologyOffersFromLegal,
} from './technologyCost'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

const MINERAL_CARD: ResourceCardId = { '@kind': 'AreaResourceCardId', planet: 'tarsonis', areaIndex: 0 }
const GAS_CARD: ResourceCardId = { '@kind': 'AreaResourceCardId', planet: 'tarsonis', areaIndex: 1 }
/** Deliberately NOT in the index/cards below — the "cannot be typed" case. */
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
    // [merge M13←M10/M11] `ProjectionIndex` grew these two tables for the destroy handlers after
    // this stream branched; empty here — nothing in this file reads them.
    baseIdByUiBase: new Map(),
    transportIdByUiMarker: new Map(),
  }
}

const typeByKey = () => resourceTypeByWireCardKey(CARDS, index())

const purchase = (techName: string, payment: WorkerAssignmentsWire): Command =>
  cmd({ '@type': 'PurchaseTechnology', player: 'p1', order: { owner: 'p1', type: 'RESEARCH', special: false, index: 0 }, techName, payment })

describe('resourceTypeByWireCardKey', () => {
  it('joins the projected cards to their wire ids so a payment entry can be typed', () => {
    const byKey = typeByKey()
    expect(byKey.size).toBe(2)
    expect([...byKey.values()].sort()).toEqual(['crystal', 'gas'])
  })

  it('skips a ui id present in the index but absent from the projected cards (no invented type)', () => {
    const stale: ProjectionIndex = {
      ...index(),
      resourceCardIdByUiId: new Map<string, ResourceCardId>([
        ['res-tarsonis-1', MINERAL_CARD],
        ['res-tarsonis-2', GAS_CARD],
        ['res-nowhere-1', UNKNOWN_CARD], // in the index, but no projected card carries this ui id
      ]),
    }
    expect(resourceTypeByWireCardKey(CARDS, stale).size).toBe(2)
  })
})

describe('costFromOfferedPayment', () => {
  it('sums the offered payment, split by the card each entry names', () => {
    const payment: WorkerAssignmentsWire = [
      { key: MINERAL_CARD, value: 2 },
      { key: GAS_CARD, value: 1 },
    ]
    expect(costFromOfferedPayment(paymentOf(payment), typeByKey())).toEqual({ crystal: 2, gas: 1 })
  })

  it('reads an EMPTY offered payment as a real zero cost, not as "unknown"', () => {
    // `legalPurchaseTechnology` always pre-fills the exact-cost assignment, so empty means free.
    expect(costFromOfferedPayment(EMPTY_PAYMENT, typeByKey())).toEqual({ crystal: 0, gas: 0 })
    expect(costFromOfferedPayment(undefined, typeByKey())).toEqual({ crystal: 0, gas: 0 })
  })

  it('returns undefined — never a PARTIAL sum — when any entry cannot be typed', () => {
    // The failure mode `technologyCostFor`'s own rule exists to prevent: an understated cost is
    // paid short and rejected. No cost at all is honest; a wrong one reads as fact.
    const payment: WorkerAssignmentsWire = [
      { key: MINERAL_CARD, value: 2 },
      { key: UNKNOWN_CARD, value: 5 },
    ]
    expect(costFromOfferedPayment(paymentOf(payment), typeByKey())).toBeUndefined()
  })
})

describe('technologyOffersFromLegal', () => {
  it('enumerates ONLY legal PurchaseTechnology commands, in order, de-duplicated by name', () => {
    const legal = [
      cmd({ '@type': 'PassResearchStep', player: 'p1' }),
      purchase('Stim Packs', [{ key: MINERAL_CARD, value: 1 }]),
      cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 0, payment: EMPTY_PAYMENT, destroys: [] }),
      purchase('Siege Mode', [{ key: GAS_CARD, value: 2 }]),
      purchase('Stim Packs', [{ key: MINERAL_CARD, value: 1 }]), // duplicate name
    ]
    const offers = technologyOffersFromLegal(legal, CARDS, index())
    expect(offers.map((o) => o.techName)).toEqual(['Stim Packs', 'Siege Mode'])
  })

  it('is empty when nothing is on offer — no catalog roster leaks in', () => {
    expect(technologyOffersFromLegal([], CARDS, index())).toEqual([])
  })

  /**
   * Doc 10 §5's shipped-data case, and the whole reason a name→cost lookup is WRONG rather than
   * merely indirect: two distinct `Cloaking Field` designs exist at different prices, and the
   * engine prices from the lowest-`CardId` copy in the player's own (redacted) deck. Whichever
   * design THIS player holds, the offer they are handed carries that design's price — so reading
   * the offer is exact for both, while any lookup keyed on the name can only ever be right for one.
   */
  it('prices two same-named technologies from their OWN offered payments (the Cloaking Field case)', () => {
    const cheapSeat = technologyOffersFromLegal(
      [purchase('Cloaking Field', [{ key: GAS_CARD, value: 1 }])],
      CARDS,
      index(),
    )
    const dearSeat = technologyOffersFromLegal(
      [purchase('Cloaking Field', [{ key: GAS_CARD, value: 2 }])],
      CARDS,
      index(),
    )
    expect(cheapSeat[0]).toEqual({ techName: 'Cloaking Field', cost: { crystal: 0, gas: 1 } })
    expect(dearSeat[0]).toEqual({ techName: 'Cloaking Field', cost: { crystal: 0, gas: 2 } })
    // The same NAME, two different answers — which is only possible because nothing here keys on it.
    expect(cheapSeat[0]!.cost).not.toEqual(dearSeat[0]!.cost)
  })

  it('reports an untypeable offer as cost: undefined, leaving the tile to render no price', () => {
    const offers = technologyOffersFromLegal([purchase('Ghost', [{ key: UNKNOWN_CARD, value: 1 }])], CARDS, index())
    expect(offers).toEqual([{ techName: 'Ghost', cost: undefined }])
  })
})

describe('technologyCostMap', () => {
  it('flattens offers to techName -> cost, omitting the ones with no typed cost', () => {
    const map = technologyCostMap([
      { techName: 'Stim Packs', cost: { crystal: 1, gas: 0 } },
      { techName: 'Ghost', cost: undefined },
    ])
    expect(map).toEqual({ 'Stim Packs': { crystal: 1, gas: 0 } })
  })
})

// ── the impure store reads (Iteration 6 test audit) ───────────────────────────────────────────
//
// `currentTechnologyOffers`/`offeredTechnologyCost` are what `hud/build/placementDrag.ts` actually
// calls at drag-START to stamp a price onto the `PlacementDrag`. `releasePlacementDrag` is already
// tested against a drag whose `cost` was handed in; nothing tested where that number comes FROM.
// The failure mode is the dangerous kind: a technology that silently prices as free (`{0,0}`) still
// renders a perfectly plausible chip and still submits — the player simply pays the wrong thing.

describe('currentTechnologyOffers / offeredTechnologyCost — the drag-start store reads', () => {
  const STIM_PACKS = purchase('Stim Packs', [
    { key: MINERAL_CARD, value: 2 },
    { key: GAS_CARD, value: 1 },
  ])

  function seed(legal: Command[]): void {
    useLiveStore.getState().setProjection({ player: 'p1' } as never, index())
    useLiveStore.getState().setLegal(legal, 1, 'p1')
    useGameStore.setState((s) => ({ localPlayer: { ...s.localPlayer, resourceCards: CARDS } }))
  }

  afterEach(() => {
    useLiveStore.getState().clear()
  })

  it('reads the offer straight off the live legal set', () => {
    seed([STIM_PACKS])
    expect(currentTechnologyOffers()).toEqual([{ techName: 'Stim Packs', cost: { crystal: 2, gas: 1 } }])
    expect(offeredTechnologyCost('Stim Packs')).toEqual({ crystal: 2, gas: 1 })
  })

  it('degrades a name that is NOT on offer to {0,0} rather than throwing (the drag-start contract)', () => {
    seed([STIM_PACKS])
    expect(offeredTechnologyCost('Yamato Gun')).toEqual({ crystal: 0, gas: 0 })
  })

  it('degrades an offer whose payment cannot be TYPED to {0,0}, never to a partial sum', () => {
    seed([purchase('Ghost', [{ key: UNKNOWN_CARD, value: 3 }])])
    // The offer is present but its cost is undefined (pinned above) — the store read must not turn
    // that into 3-of-something.
    expect(currentTechnologyOffers()).toEqual([{ techName: 'Ghost', cost: undefined }])
    expect(offeredTechnologyCost('Ghost')).toEqual({ crystal: 0, gas: 0 })
  })

  it('is empty with no legal set at all — mock mode never populates one (doc 10 §10)', () => {
    useLiveStore.getState().clear()
    expect(currentTechnologyOffers()).toEqual([])
    expect(offeredTechnologyCost('Stim Packs')).toEqual({ crystal: 0, gas: 0 })
  })

  it('is empty when a legal set has arrived but no projection index has (the pre-first-re-seed window)', () => {
    useLiveStore.getState().clear()
    useLiveStore.getState().setLegal([STIM_PACKS], 1, 'p1')
    expect(currentTechnologyOffers()).toEqual([])
  })
})

// ── The BW2 payment wire break ────────────────────────────────────────────────────────────────
//
// `PaymentWire` was a bare `MapEntry<ResourceCardId, number>[]` until the engine's BW2 milestone
// replaced every payment-carrying command's `Map<ResourceCardId,Integer>` with an
// `engine.command.Payment(workers, tokens)` record. `sc-console`'s wire model had not absorbed it,
// so this module was iterating an object as an array. Two consequences, both pinned here.
describe('costFromOfferedPayment across the BW2 payment shape', () => {
  it('reads the WORKER half of a {workers, tokens} payment', () => {
    const payment = paymentOf([
      { key: MINERAL_CARD, value: 2 },
      { key: GAS_CARD, value: 1 },
    ])
    expect(costFromOfferedPayment(payment, typeByKey())).toEqual({ crystal: 2, gas: 1 })
  })

  /**
   * ⚠ The token half COUNTS. A resource token (`RES-BW-105`) shaves one resource of its own type
   * off the cost before the workers cover the remainder, so a token-assisted offer pays exactly as
   * much as the worker-only one — it just pays part of it with tokens. Summing only the workers
   * would price it LOWER, which is a wrong number presented as fact: precisely what this module's
   * "never a partial sum" rule exists to prevent.
   */
  it('counts resource tokens, so a token-assisted offer prices the same as a worker-only one', () => {
    const workerOnly = paymentOf([
      { key: MINERAL_CARD, value: 2 },
      { key: GAS_CARD, value: 1 },
    ])
    const tokenAssisted = paymentOf(
      [{ key: MINERAL_CARD, value: 2 }],
      [{ key: 'GAS', value: 1 }],
    )
    expect(costFromOfferedPayment(tokenAssisted, typeByKey())).toEqual(
      costFromOfferedPayment(workerOnly, typeByKey()),
    )
    expect(costFromOfferedPayment(tokenAssisted, typeByKey())).toEqual({ crystal: 2, gas: 1 })
  })

  it('maps a MINERAL token to `crystal` — the same wire→UI bridge the worker half gets', () => {
    // This module owns the one `{mineral,gas}` → `{crystal,gas}` conversion point (see its header).
    // A token names its type on the wire in the ENGINE's vocabulary, so it needs the bridge too.
    expect(costFromOfferedPayment(paymentOf([], [{ key: 'MINERAL', value: 3 }]), typeByKey())).toEqual({
      crystal: 3,
      gas: 0,
    })
  })

  it('needs no catalog join for a token — it can never be the un-typeable case', () => {
    // A worker entry is a Resource-CARD id that has to be typed through `typeByKey`, and an
    // un-typeable one makes the whole cost `undefined`. A token carries its own `ResourceType`, so
    // an empty join still prices it.
    const noJoin = new Map<string, never>()
    expect(costFromOfferedPayment(paymentOf([], [{ key: 'GAS', value: 2 }]), noJoin)).toEqual({
      crystal: 0,
      gas: 2,
    })
  })

  it('still refuses a partial sum when a WORKER entry cannot be typed, tokens present or not', () => {
    const untypeable = paymentOf(
      [{ key: { '@kind': 'AreaResourceCardId', planet: 'nowhere', areaIndex: 9 }, value: 1 }],
      [{ key: 'GAS', value: 1 }],
    )
    expect(costFromOfferedPayment(untypeable, typeByKey())).toBeUndefined()
  })

  /**
   * The transitional tolerance, exercised end-to-end from this side: the `server` repo has not
   * absorbed BW2 (its `CommandCodecRoundTripTest` still builds commands from a bare
   * `Map<ResourceCardId,Integer>` and so does not compile against the current engine), so a server
   * built before that lands still emits the old array. Reading it as `undefined → []` would price
   * every technology at ZERO, which is worse than pricing none.
   */
  it('a pre-BW2 bare array still prices, rather than silently reading as free', () => {
    const legacy = [
      { key: MINERAL_CARD, value: 2 },
      { key: GAS_CARD, value: 1 },
    ] as unknown as PaymentWire
    expect(costFromOfferedPayment(legacy, typeByKey())).toEqual({ crystal: 2, gas: 1 })
  })
})
