import { describe, expect, it } from 'vitest'
import type { Command, ResourceCardId, UnitId } from 'sc-console/core'
import { planetId } from '../engine/types'
import type { ResourceCardState, ResourceCost } from '../engine/types'
import type { ProjectionIndex } from './projection/projectView'
import { PLANET_ID_MAPPING } from './projection/planetIdMap'
import {
  collapsePaymentVariants,
  selectConstructionPayment,
  stagedToPaymentWire,
} from './buildPayment'
import { EMPTY_PAYMENT, paymentOf } from 'sc-console/core'

const AREA_1: ResourceCardId = { '@kind': 'AreaResourceCardId', planet: 'tarsonis', areaIndex: 0 }
const AREA_2: ResourceCardId = { '@kind': 'AreaResourceCardId', planet: 'tarsonis', areaIndex: 1 }
const AREA_GAS: ResourceCardId = { '@kind': 'AreaResourceCardId', planet: 'braken', areaIndex: 0 }
const PERM_CRYSTAL: ResourceCardId = { '@kind': 'PermanentResourceId', owner: 'raynor', index: 0 }

function makeIndex(over: Partial<ProjectionIndex> = {}): ProjectionIndex {
  return {
    unitsByGroup: new Map<string, UnitId[]>(),
    uiRouteByRouteId: new Map(),
    routeIdByUiRoute: new Map(),
    planetIdMap: PLANET_ID_MAPPING,
    layout: {} as ProjectionIndex['layout'],
    resourceCardIdByUiId: new Map<string, ResourceCardId>([
      ['res-tarsonis-1', AREA_1],
      ['res-tarsonis-2', AREA_2],
      ['res-braken-1', AREA_GAS],
      ['default-crystal', PERM_CRYSTAL],
    ]),
    baseIdByUiBase: new Map(),
    transportIdByUiMarker: new Map(),
    ...over,
  }
}

function card(
  over: Partial<ResourceCardState> & Pick<ResourceCardState, 'id' | 'type'>,
): ResourceCardState {
  return {
    planetId: planetId('tarsonis'),
    areaIndex: 0,
    value: 0,
    art: '',
    workersPlaced: 0,
    ...over,
  }
}

const CARDS: ResourceCardState[] = [
  card({ id: 'res-tarsonis-1', type: 'crystal' }),
  card({ id: 'res-tarsonis-2', type: 'crystal' }),
  card({ id: 'res-braken-1', type: 'gas' }),
  card({ id: 'default-crystal', type: 'crystal', isDefault: true }),
]

const ZERO: ResourceCost = { crystal: 0, gas: 0 }

describe('stagedToPaymentWire — doc 03 §7, live defect fix (surplus payment rejected)', () => {
  it('empty staging against a zero cost → ok with an empty wire', () => {
    expect(stagedToPaymentWire({}, CARDS, ZERO, makeIndex())).toEqual({
      kind: 'ok',
      wire: EMPTY_PAYMENT,
      spent: {},
    })
  })

  // ── the reported bug: staged EXCEEDS cost ──
  it('staged exceeds cost → sends ONLY the cost, not the whole staged set', () => {
    const staged = { 'res-tarsonis-1': 5 }
    const cost: ResourceCost = { crystal: 2, gas: 0 }
    const result = stagedToPaymentWire(staged, CARDS, cost, makeIndex())
    expect(result).toEqual({
      kind: 'ok',
      wire: paymentOf([{ key: AREA_1, value: 2 }]),
      spent: { 'res-tarsonis-1': 2 },
    })
  })

  // ── staged exactly equal to cost ───────────────────────────────────────────────────────────
  it('staged exactly equals cost → the whole staged amount is spent', () => {
    const staged = { 'res-tarsonis-1': 3 }
    const cost: ResourceCost = { crystal: 3, gas: 0 }
    expect(stagedToPaymentWire(staged, CARDS, cost, makeIndex())).toEqual({
      kind: 'ok',
      wire: paymentOf([{ key: AREA_1, value: 3 }]),
      spent: { 'res-tarsonis-1': 3 },
    })
  })

  // ── staged insufficient for cost ───────────────────────────────────────────────────────────
  it('staged insufficient for cost → reports insufficiency instead of a short payment', () => {
    const staged = { 'res-tarsonis-1': 1 }
    const cost: ResourceCost = { crystal: 3, gas: 0 }
    expect(stagedToPaymentWire(staged, CARDS, cost, makeIndex())).toEqual({
      kind: 'insufficient',
      needed: cost,
      available: { crystal: 1, gas: 0 },
    })
  })

  it('insufficient in gas alone still reports insufficient even if crystal is covered', () => {
    const staged = { 'res-tarsonis-1': 5, 'res-braken-1': 1 }
    const cost: ResourceCost = { crystal: 2, gas: 2 }
    expect(stagedToPaymentWire(staged, CARDS, cost, makeIndex())).toEqual({
      kind: 'insufficient',
      needed: cost,
      available: { crystal: 5, gas: 1 },
    })
  })

  // ── multi-type: minerals + gas drawn from different cards ─────────────────────────────────
  it('draws minerals and gas independently from different cards', () => {
    const staged = { 'res-tarsonis-1': 4, 'res-braken-1': 3 }
    const cost: ResourceCost = { crystal: 2, gas: 2 }
    expect(stagedToPaymentWire(staged, CARDS, cost, makeIndex())).toEqual({
      kind: 'ok',
      wire: {
        workers: expect.arrayContaining([
          { key: AREA_1, value: 2 },
          { key: AREA_GAS, value: 2 },
        ]),
        tokens: [],
      },
      spent: { 'res-tarsonis-1': 2, 'res-braken-1': 2 },
    })
  })

  // ── deterministic selection order: ascending ui card id ───────────────────────────────────
  it('draws ascending by ui card id, spending the lower id first and leaving the rest on the higher one', () => {
    const staged = { 'res-tarsonis-2': 3, 'res-tarsonis-1': 3 } // insertion order deliberately reversed
    const cost: ResourceCost = { crystal: 4, gas: 0 }
    const result = stagedToPaymentWire(staged, CARDS, cost, makeIndex())
    expect(result).toEqual({
      kind: 'ok',
      wire: {
        workers: expect.arrayContaining([
          { key: AREA_1, value: 3 },
          { key: AREA_2, value: 1 },
        ]),
        tokens: [],
      },
      spent: { 'res-tarsonis-1': 3, 'res-tarsonis-2': 1 }, // res-tarsonis-1 < res-tarsonis-2
    })
  })

  it('is stable across repeated calls with the same input (same input ⇒ same output)', () => {
    const staged = { 'res-tarsonis-2': 2, 'res-tarsonis-1': 2, 'default-crystal': 2 }
    const cost: ResourceCost = { crystal: 3, gas: 0 }
    const first = stagedToPaymentWire(staged, CARDS, cost, makeIndex())
    const second = stagedToPaymentWire(staged, CARDS, cost, makeIndex())
    expect(second).toEqual(first)
    // 'default-crystal' < 'res-tarsonis-1' < 'res-tarsonis-2' lexicographically.
    expect(first).toEqual({
      kind: 'ok',
      wire: {
        workers: expect.arrayContaining([
          { key: PERM_CRYSTAL, value: 2 },
          { key: AREA_1, value: 1 },
        ]),
        tokens: [],
      },
      spent: { 'default-crystal': 2, 'res-tarsonis-1': 1 },
    })
  })

  // ── surplus left over: only the drawn ids appear in `spent` ───────────────────────────────
  it('a card staged beyond what the cost needs never appears in `spent` at all', () => {
    const staged = { 'res-tarsonis-1': 2, 'res-tarsonis-2': 5 }
    const cost: ResourceCost = { crystal: 2, gas: 0 }
    const result = stagedToPaymentWire(staged, CARDS, cost, makeIndex())
    expect(result.kind).toBe('ok')
    expect(result).toEqual({
      kind: 'ok',
      wire: paymentOf([{ key: AREA_1, value: 2 }]),
      spent: { 'res-tarsonis-1': 2 },
    })
    // res-tarsonis-2's 5 staged workers are untouched by this composition.
    expect((result as { spent: Record<string, number> }).spent['res-tarsonis-2']).toBeUndefined()
  })

  // ── degrade-gracefully cases ────────────────────────────────────────────────────────────────
  it('ignores a staged card with a non-positive amount', () => {
    const result = stagedToPaymentWire({ 'res-tarsonis-1': 0 }, CARDS, ZERO, makeIndex())
    expect(result).toEqual({ kind: 'ok', wire: EMPTY_PAYMENT, spent: {} })
  })

  it('ignores a staged id the index has no wire mapping for (stale after a re-seed)', () => {
    const staged = { 'res-stale-9': 5 }
    const cost: ResourceCost = { crystal: 5, gas: 0 }
    // unusable — the card can't be sent even though it's "staged", so this reads as insufficient.
    expect(stagedToPaymentWire(staged, CARDS, cost, makeIndex())).toEqual({
      kind: 'insufficient',
      needed: cost,
      available: { crystal: 0, gas: 0 },
    })
  })

  it('ignores a staged id with no matching card (unknown type)', () => {
    const staged = { 'res-unknown-1': 5 }
    const index = makeIndex({
      resourceCardIdByUiId: new Map<string, ResourceCardId>([['res-unknown-1', AREA_1]]),
    })
    const cost: ResourceCost = { crystal: 5, gas: 0 }
    expect(stagedToPaymentWire(staged, CARDS, cost, index)).toEqual({
      kind: 'insufficient',
      needed: cost,
      available: { crystal: 0, gas: 0 },
    })
  })
})

// ── selectConstructionPayment (sc-boardgame/ui-browser#9, SPO-BG-060) ──
// The candidate-selection rule this module's header derives from `rulesEngine`'s
// `BuildDecider.paysCost`/`BuildApplier.markDiscountUsed` (read-only): prefer the non-discounted
// candidate whenever the staged payment can pay the FULL price (a discounted candidate would
// also accept it, per `paysCost`'s own unconditional first branch, but accepting it still burns
// the order's one-time discount for nothing); use the discounted candidate only when staged is
// exactly one resource short of the full price.

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

describe('selectConstructionPayment — SPO-BG-060 candidate selection (issue #9)', () => {
  const COST: ResourceCost = { crystal: 2, gas: 0 }
  const plain = cmd({
    '@type': 'BuildUnit',
    player: 'raynor',
    unit: 'marine',
    areaIndex: 0,
    payment: EMPTY_PAYMENT,
    useSpecialDiscount: false,
  })
  const discounted = cmd({
    '@type': 'BuildUnit',
    player: 'raynor',
    unit: 'marine',
    areaIndex: 0,
    payment: EMPTY_PAYMENT,
    useSpecialDiscount: true,
  })

  it("a single candidate (today's only case, or a non-special order) behaves exactly like a direct stagedToPaymentWire call", () => {
    const staged = { 'res-tarsonis-1': 2 }
    const result = selectConstructionPayment([plain], staged, CARDS, COST, makeIndex())
    expect(result.chosen).toBe(plain)
    expect(result.composition).toEqual(stagedToPaymentWire(staged, CARDS, COST, makeIndex()))
  })

  it('a single DISCOUNTED-only candidate is still selected and paid in full when staged covers the full price', () => {
    const staged = { 'res-tarsonis-1': 2 }
    const result = selectConstructionPayment([discounted], staged, CARDS, COST, makeIndex())
    expect(result.chosen).toBe(discounted)
    expect(result.composition).toEqual({
      kind: 'ok',
      wire: paymentOf([{ key: AREA_1, value: 2 }]),
      spent: { 'res-tarsonis-1': 2 },
    })
  })

  it('both variants present, staged pays the FULL price → prefers the NON-discounted candidate (never burns the discount for nothing)', () => {
    const staged = { 'res-tarsonis-1': 2 }
    const result = selectConstructionPayment([plain, discounted], staged, CARDS, COST, makeIndex())
    expect(result.chosen).toBe(plain)
    expect(result.composition).toEqual({
      kind: 'ok',
      wire: paymentOf([{ key: AREA_1, value: 2 }]),
      spent: { 'res-tarsonis-1': 2 },
    })
  })

  it('takes the discount when the staged resources must also pay for what can get none', () => {
    const staged = { 'res-tarsonis-1': 2 }
    const select = (reserved: ResourceCost, offered = [plain, discounted]) =>
      selectConstructionPayment(offered, staged, CARDS, COST, makeIndex(), reserved)

    const result = select({ crystal: 1, gas: 0 })
    expect(result.chosen).toBe(discounted)
    expect(result.composition).toMatchObject({ kind: 'ok', spent: { 'res-tarsonis-1': 1 } })
    expect(select(ZERO).chosen).toBe(plain)
    // No discount on offer: it is paid in full.
    expect(select({ crystal: 1, gas: 0 }, [plain])).toMatchObject({
      chosen: plain,
      composition: { kind: 'ok', spent: { 'res-tarsonis-1': 2 } },
    })
  })

  // ── issue #9's OWN reported scenario: a 1-mineral item, ZERO staged, made free by the discount. ──
  // The engine's discounted payment for a one-mineral item is an EMPTY payment map — a valid
  // wire value, not a missing field. Zero-staged is the boundary case most likely to be mistaken
  // for "nothing staged yet / not ready" by a naive client-side heuristic; this pins that it is
  // not.
  it('issue #9 regression: cost is 1 mineral, staged is ZERO → selects the discounted candidate and composes a genuinely EMPTY payment (never "insufficient")', () => {
    const oneMineral: ResourceCost = { crystal: 1, gas: 0 }
    const result = selectConstructionPayment(
      [plain, discounted],
      {},
      CARDS,
      oneMineral,
      makeIndex(),
    )
    expect(result.chosen).toBe(discounted)
    expect(result.composition).toEqual({ kind: 'ok', wire: EMPTY_PAYMENT, spent: {} })
    // Explicit, since an easy mistake here is treating an empty array/object as falsy/"nothing":
    expect(result.composition.kind).toBe('ok')
    if (result.composition.kind === 'ok') {
      // ⚠ Both halves, and the OBJECT-ness of the payment itself. An empty payment is
      // `{workers: [], tokens: []}` — a real, submittable value the engine requires for a free
      // purchase — never the bare `[]` it was before the BW2 wire refactor, which the server codec
      // now refuses outright.
      expect(Array.isArray(result.composition.wire)).toBe(false)
      expect(result.composition.wire.workers).toHaveLength(0)
      expect(result.composition.wire.tokens).toHaveLength(0)
      expect(Object.keys(result.composition.spent)).toHaveLength(0)
    }
  })

  it('issue #9 regression: the same 1-mineral/zero-staged case with ONLY the discounted variant legal still composes the empty payment', () => {
    const oneMineral: ResourceCost = { crystal: 1, gas: 0 }
    const result = selectConstructionPayment([discounted], {}, CARDS, oneMineral, makeIndex())
    expect(result.chosen).toBe(discounted)
    expect(result.composition).toEqual({ kind: 'ok', wire: EMPTY_PAYMENT, spent: {} })
  })

  it('both variants present, staged is exactly ONE MINERAL short → selects the discounted candidate, paying cost.crystal-1', () => {
    const staged = { 'res-tarsonis-1': 1 } // cost.crystal is 2 — exactly one short
    const result = selectConstructionPayment([plain, discounted], staged, CARDS, COST, makeIndex())
    expect(result.chosen).toBe(discounted)
    expect(result.composition).toEqual({
      kind: 'ok',
      wire: paymentOf([{ key: AREA_1, value: 1 }]),
      spent: { 'res-tarsonis-1': 1 },
    })
  })

  it('both variants present, staged is exactly ONE GAS short → selects the discounted candidate, paying cost.gas-1', () => {
    const gasCost: ResourceCost = { crystal: 1, gas: 2 }
    const staged = { 'res-tarsonis-1': 1, 'res-braken-1': 1 } // gas is one short (1 staged, needs 2)
    const result = selectConstructionPayment(
      [plain, discounted],
      staged,
      CARDS,
      gasCost,
      makeIndex(),
    )
    expect(result.chosen).toBe(discounted)
    expect(result.composition).toEqual({
      kind: 'ok',
      wire: {
        workers: expect.arrayContaining([
          { key: AREA_1, value: 1 },
          { key: AREA_GAS, value: 1 },
        ]),
        tokens: [],
      },
      spent: { 'res-tarsonis-1': 1, 'res-braken-1': 1 },
    })
  })

  it('both variants present, staged is genuinely insufficient (short by more than the discount covers) → reports insufficient against the FULL cost', () => {
    const staged = { 'res-tarsonis-1': 0 }
    const result = selectConstructionPayment([plain, discounted], staged, CARDS, COST, makeIndex())
    // `chosen` is inert here (submission never reaches an insufficient composition) but must still
    // be a real candidate, never `undefined` — that would misroute into the ambiguous-chooser path.
    expect(result.chosen).toBeDefined()
    expect(result.composition).toEqual({
      kind: 'insufficient',
      needed: COST,
      available: { crystal: 0, gas: 0 },
    })
  })

  it('a cost of zero in a type has nothing to discount there — falls through to the other type only', () => {
    const zeroGasCost: ResourceCost = { crystal: 2, gas: 0 }
    const staged = { 'res-tarsonis-1': 1 } // one short on crystal; gas has nothing to discount (already 0)
    const result = selectConstructionPayment(
      [plain, discounted],
      staged,
      CARDS,
      zeroGasCost,
      makeIndex(),
    )
    expect(result.chosen).toBe(discounted)
    expect(result.composition).toEqual({
      kind: 'ok',
      wire: paymentOf([{ key: AREA_1, value: 1 }]),
      spent: { 'res-tarsonis-1': 1 },
    })
  })

  it('candidates differing by more than useSpecialDiscount (e.g. destroys) are NOT resolved here — chosen is undefined', () => {
    const a = cmd({
      '@type': 'BuildUnit',
      player: 'raynor',
      unit: 'archon',
      areaIndex: 0,
      payment: EMPTY_PAYMENT,
      destroys: [],
    })
    const b = cmd({
      '@type': 'BuildUnit',
      player: 'raynor',
      unit: 'archon',
      areaIndex: 0,
      payment: EMPTY_PAYMENT,
      destroys: [1],
    })
    const result = selectConstructionPayment([a, b], {}, CARDS, COST, makeIndex())
    expect(result.chosen).toBeUndefined()
  })

  it('three candidates (not a clean discounted/non-discounted pair) are left unresolved — chosen is undefined', () => {
    const extra = cmd({
      '@type': 'BuildUnit',
      player: 'raynor',
      unit: 'marine',
      areaIndex: 0,
      payment: EMPTY_PAYMENT,
      useSpecialDiscount: false,
      destroys: [1],
    })
    const result = selectConstructionPayment(
      [plain, extra, discounted],
      {},
      CARDS,
      COST,
      makeIndex(),
    )
    expect(result.chosen).toBeUndefined()
  })
})

// ── The BW2 payment wire break ──
// This module is the one place in `ui-browser` that COMPOSES a payment, so the shape it emits is
// what every construction/purchase submit puts on the wire.
describe('stagedToPaymentWire emits the BW2 payment shape', () => {
  it('emits an OBJECT with both halves, never the pre-BW2 bare array', () => {
    const staged = { 'res-tarsonis-1': 2 }
    const result = stagedToPaymentWire(staged, CARDS, { crystal: 2, gas: 0 }, makeIndex())
    expect(result.kind).toBe('ok')
    if (result.kind !== 'ok') return
    expect(Array.isArray(result.wire)).toBe(false)
    expect(result.wire.workers).toEqual([{ key: AREA_1, value: 2 }])
    expect(result.wire.tokens).toEqual([])
  })

  it('a zero-cost build emits `{workers: [], tokens: []}` — a real value, not an omission', () => {
    // A free purchase must send exactly this; the engine refuses anything else for a free design.
    const result = stagedToPaymentWire({}, CARDS, ZERO, makeIndex())
    expect(result.kind).toBe('ok')
    if (result.kind !== 'ok') return
    expect(result.wire).toEqual({ workers: [], tokens: [] })
  })

  it('never spends a resource token — this composer stages WORKERS onto Resource cards', () => {
    // The token half (`RES-BW-105`) is only ever carried through from a candidate the SERVER
    // offered (`sc-console`'s `toWire` does that); nothing client-side invents one.
    const staged = { 'res-tarsonis-1': 4, 'res-braken-1': 3 }
    const result = stagedToPaymentWire(staged, CARDS, { crystal: 2, gas: 2 }, makeIndex())
    expect(result.kind).toBe('ok')
    if (result.kind !== 'ok') return
    expect(result.wire.tokens).toEqual([])
  })
})

describe('stagedToPaymentWire — marked resource tokens (RES-BW-105)', () => {
  const STAGED_WORKERS = { 'res-tarsonis-1': 2, 'res-braken-1': 1 }

  it('pays with marked tokens first and the rest with workers', () => {
    const result = stagedToPaymentWire(
      { ...STAGED_WORKERS, 'token:crystal': 1 },
      CARDS,
      { crystal: 2, gas: 1 },
      makeIndex(),
    )
    expect(result).toEqual({
      kind: 'ok',
      wire: paymentOf(
        [
          { key: AREA_1, value: 1 },
          { key: AREA_GAS, value: 1 },
        ],
        [{ key: 'MINERAL', value: 1 }],
      ),
      spent: { 'token:crystal': 1, 'res-tarsonis-1': 1, 'res-braken-1': 1 },
    })
  })

  it('never spends more tokens of a type than the cost charges for it', () => {
    const result = stagedToPaymentWire(
      { 'token:crystal': 3, 'token:gas': 2 },
      CARDS,
      { crystal: 1, gas: 0 },
      makeIndex(),
    )
    expect(result).toEqual({
      kind: 'ok',
      wire: paymentOf([], [{ key: 'MINERAL', value: 1 }]),
      spent: { 'token:crystal': 1 },
    })
  })

  it('counts marked tokens as available when the staging falls short', () => {
    const result = stagedToPaymentWire(
      { 'token:gas': 1 },
      CARDS,
      { crystal: 1, gas: 2 },
      makeIndex(),
    )
    expect(result).toEqual({
      kind: 'insufficient',
      needed: { crystal: 1, gas: 2 },
      available: { crystal: 0, gas: 1 },
    })
  })
})

// ── sc-boardgame/ui-browser#134: no "pay with a worker or a resource token" menu ──
// While a player holds a resource token of a type a cost charges for, the engine offers every
// construction twice (`RES-BW-105`, `LegalCommandGenerator.paymentOptions`/`pricings`): paid by
// workers alone, and token-assisted. The staged payment replaces either one, spending exactly
// the tokens marked in the resource overview, so the pair must never surface as a choice.
describe('collapsePaymentVariants / selectConstructionPayment — worker-paid vs token-assisted (#134)', () => {
  const workerPaid = cmd({
    '@type': 'BuildUnit',
    player: 'raynor',
    unit: 'marine',
    areaIndex: 0,
    payment: paymentOf([{ key: AREA_1, value: 1 }]),
    useSpecialDiscount: false,
  })
  const tokenAssisted = cmd({
    '@type': 'BuildUnit',
    player: 'raynor',
    unit: 'marine',
    areaIndex: 0,
    payment: paymentOf([], [{ key: 'MINERAL', value: 1 }]),
    useSpecialDiscount: false,
  })
  const ONE_MINERAL: ResourceCost = { crystal: 1, gas: 0 }

  it("collapses candidates that differ only in payment, keeping the first (the engine's worker-only one)", () => {
    expect(collapsePaymentVariants([workerPaid, tokenAssisted])).toEqual([workerPaid])
    expect(collapsePaymentVariants([workerPaid, tokenAssisted])[0]).toBe(workerPaid)
  })

  it('keeps candidates apart when any other field differs', () => {
    const discounted = cmd({ ...(tokenAssisted as object), useSpecialDiscount: true })
    const otherArea = cmd({ ...(tokenAssisted as object), areaIndex: 1 })
    expect(collapsePaymentVariants([workerPaid, discounted, otherArea])).toEqual([
      workerPaid,
      discounted,
      otherArea,
    ])
  })

  it('a worker-paid/token-assisted pair is resolved, never left to the chooser — a marked token pays', () => {
    const result = selectConstructionPayment(
      [workerPaid, tokenAssisted],
      { 'token:crystal': 1 },
      CARDS,
      ONE_MINERAL,
      makeIndex(),
    )
    expect(result.chosen).toBeDefined()
    expect(result.composition).toEqual({
      kind: 'ok',
      wire: paymentOf([], [{ key: 'MINERAL', value: 1 }]),
      spent: { 'token:crystal': 1 },
    })
  })

  it('with no token marked the same pair is paid by the staged workers alone — no token is spent', () => {
    const result = selectConstructionPayment(
      [workerPaid, tokenAssisted],
      { 'res-tarsonis-1': 1 },
      CARDS,
      ONE_MINERAL,
      makeIndex(),
    )
    expect(result.chosen).toBeDefined()
    expect(result.composition).toEqual({
      kind: 'ok',
      wire: paymentOf([{ key: AREA_1, value: 1 }]),
      spent: { 'res-tarsonis-1': 1 },
    })
  })

  it("the pair alongside a special order's discounted pair still resolves as one discount pair", () => {
    const discountedWorker = cmd({
      ...(workerPaid as object),
      useSpecialDiscount: true,
      payment: EMPTY_PAYMENT,
    })
    const discountedToken = cmd({
      ...(tokenAssisted as object),
      useSpecialDiscount: true,
      payment: EMPTY_PAYMENT,
    })
    const result = selectConstructionPayment(
      [workerPaid, tokenAssisted, discountedWorker, discountedToken],
      { 'res-tarsonis-1': 1 },
      CARDS,
      ONE_MINERAL,
      makeIndex(),
    )
    expect(result.chosen).toBe(workerPaid)
  })
})
