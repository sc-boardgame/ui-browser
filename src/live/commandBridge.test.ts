import { describe, expect, it } from 'vitest'
import type { Command, RedactedOrder, MapEntry, OrderId, PlayerView as WirePlayerView, Rejection, SubmitResult, UnitId } from 'sc-console/core'
import type { ProjectionIndex } from './projection/projectView'
import { PLANET_ID_MAPPING } from './projection/planetIdMap'
import {
  buildableUnitDefIds,
  commandTypeNeedsConfirm,
  matchBuildUnitDrop,
  matchDeclineBase,
  matchPlaceBase,
  matchPlaceOrder,
  matchRevealOrder,
  matchRevealedFollowUp,
  matchUnitDrop,
  resolveRevealedOrderSlot,
  resolveRevealOrderPlanet,
  submitDirect,
  type SubmitSessionLike,
} from './commandBridge'

const u = (type: string, index: number): UnitId => ({ type, index })

/** Minimal `ProjectionIndex` carrying only the tables the matchers read (real planet mapping). */
function makeIndex(over: Partial<ProjectionIndex> = {}): ProjectionIndex {
  return {
    unitsByGroup: new Map<string, UnitId[]>([
      ['ug-tarsonis-a0-p1', [u('marine', 0), u('marine', 1)]],
    ]),
    uiRouteByRouteId: new Map<number, string>([
      [10, 'route-tarsonis-braken'],
      [11, 'route-tarsonis-halcyon'],
    ]),
    routeIdByUiRoute: new Map(),
    planetIdMap: PLANET_ID_MAPPING,
    layout: {} as ProjectionIndex['layout'],
    ...over,
  }
}

const order = (owner: string, index: number) => ({ owner, type: 'BUILD' as const, special: false, index })

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

describe('matchUnitDrop', () => {
  const index = makeIndex()

  it('matches a MoveUnit for a group member onto the SAME planet + area', () => {
    const legal = [
      cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('marine', 0), destAreaIndex: 1 }),
      cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('ghost', 9), destAreaIndex: 1 }), // not in group
    ]
    const m = matchUnitDrop(legal, index, { groupId: 'ug-tarsonis-a0-p1', toUiPlanetId: 'tarsonis', toAreaIndex: 1 })
    expect(m.candidates).toHaveLength(1)
    expect(m.needsConfirm).toBe(false)
  })

  it('is empty when the destination area does not match', () => {
    const legal = [cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('marine', 0), destAreaIndex: 1 })]
    const m = matchUnitDrop(legal, index, { groupId: 'ug-tarsonis-a0-p1', toUiPlanetId: 'tarsonis', toAreaIndex: 0 })
    expect(m.candidates).toHaveLength(0)
  })

  it('does NOT match a MoveUnit when dropping on a DIFFERENT planet', () => {
    const legal = [cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('marine', 0), destAreaIndex: 0 })]
    const m = matchUnitDrop(legal, index, { groupId: 'ug-tarsonis-a0-p1', toUiPlanetId: 'braken', toAreaIndex: 0 })
    expect(m.candidates).toHaveLength(0)
  })

  it('offers one TransportUnit per legal route reaching the drop planet (chooser case)', () => {
    const legal = [
      cmd({ '@type': 'TransportUnit', player: 'p1', unit: u('marine', 0), route: 10, destAreaIndex: 0 }),
      // a second route to braken for the same unit/area → a second candidate
      cmd({ '@type': 'TransportUnit', player: 'p1', unit: u('marine', 1), route: 10, destAreaIndex: 0 }),
      // a route that does NOT reach braken (goes to halcyon) → filtered out
      cmd({ '@type': 'TransportUnit', player: 'p1', unit: u('marine', 0), route: 11, destAreaIndex: 0 }),
    ]
    const m = matchUnitDrop(legal, index, { groupId: 'ug-tarsonis-a0-p1', toUiPlanetId: 'braken', toAreaIndex: 0 })
    expect(m.candidates).toHaveLength(2)
    expect(m.candidates.every((c) => c['@type'] === 'TransportUnit')).toBe(true)
  })

  it('is empty for an unknown group id', () => {
    const m = matchUnitDrop([], index, { groupId: 'ug-nope-a0-p1', toUiPlanetId: 'tarsonis', toAreaIndex: 0 })
    expect(m.candidates).toHaveLength(0)
  })
})

describe('matchPlaceOrder', () => {
  it('selects PlaceOrder for the clicked planet, mapping ui→engine id', () => {
    const index = makeIndex()
    const legal = [
      cmd({ '@type': 'PlaceOrder', player: 'p1', type: 'BUILD', planet: 'antiga_prime' }),
      cmd({ '@type': 'PlaceOrder', player: 'p1', type: 'MOBILIZE', planet: 'antiga_prime' }),
      cmd({ '@type': 'PlaceOrder', player: 'p1', type: 'BUILD', planet: 'tarsonis' }),
    ]
    // ui id 'antigaprime' → engine id 'antiga_prime'
    const m = matchPlaceOrder(legal, index, { uiPlanetId: 'antigaprime' })
    expect(m.candidates).toHaveLength(2)
    expect(m.needsConfirm).toBe(false)
  })
})

describe('resolveRevealOrderPlanet / matchRevealOrder', () => {
  const orderStacks: MapEntry<string, RedactedOrder[]>[] = [
    { key: 'tarsonis', value: [{ owner: 'p1' }, { owner: 'p2' }] },
    { key: 'braken', value: [{ owner: 'p1' }] },
  ]

  it('resolves the planet by the flattened owner-filtered order index (labels.ts convention)', () => {
    expect(resolveRevealOrderPlanet(order('p1', 0), orderStacks)).toBe('tarsonis')
    expect(resolveRevealOrderPlanet(order('p1', 1), orderStacks)).toBe('braken')
    expect(resolveRevealOrderPlanet(order('p2', 0), orderStacks)).toBe('tarsonis')
    expect(resolveRevealOrderPlanet(order('p1', 5), orderStacks)).toBeUndefined()
  })

  it('matchRevealOrder selects only the RevealOrder(s) targeting the clicked planet', () => {
    const wireView = { orderStacks } as unknown as WirePlayerView
    const legal = [
      cmd({ '@type': 'RevealOrder', player: 'p1', order: order('p1', 0) }), // tarsonis
      cmd({ '@type': 'RevealOrder', player: 'p1', order: order('p1', 1) }), // braken
    ]
    const m = matchRevealOrder(legal, wireView, { uiPlanetId: 'braken' })
    expect(m.candidates).toHaveLength(1)
    expect((m.candidates[0] as { order: { index: number } }).order.index).toBe(1)
  })

  // The regression `orderLocations` exists to fix: the engine mints OrderId.index per
  // (owner, type, special), not globally per owner, so p1's first BUILD and first MOBILIZE are
  // BOTH index:0 — here on DIFFERENT planets. The legacy flatten (a running index over every
  // owner-matching entry across ALL stacks, ignoring type) cannot distinguish them; it would
  // resolve BOTH to 'tarsonis' (the first entry it encounters for p1). orderLocations resolves
  // each to its own, correct planet.
  describe('index-0 BUILD/MOBILIZE collision (orderLocations correctness)', () => {
    // Deliberately misleading flatten shape: both of p1's orders sit at owner-relative
    // position 0 within their own stack, so the legacy path (ignoring type) would collapse
    // them onto whichever stack it visits first.
    const collidingOrderStacks: MapEntry<string, RedactedOrder[]>[] = [
      { key: 'tarsonis', value: [{ owner: 'p1' }] },
      { key: 'braken', value: [{ owner: 'p1' }] },
    ]
    const collidingOrderLocations: MapEntry<OrderId, string>[] = [
      { key: { owner: 'p1', type: 'BUILD', special: false, index: 0 }, value: 'tarsonis' },
      { key: { owner: 'p1', type: 'MOBILIZE', special: false, index: 0 }, value: 'braken' },
    ]
    const build0 = { owner: 'p1', type: 'BUILD' as const, special: false, index: 0 }
    const mobilize0 = { owner: 'p1', type: 'MOBILIZE' as const, special: false, index: 0 }

    it('resolveRevealOrderPlanet resolves each colliding index to its OWN planet via orderLocations', () => {
      expect(resolveRevealOrderPlanet(build0, collidingOrderStacks, collidingOrderLocations)).toBe('tarsonis')
      expect(resolveRevealOrderPlanet(mobilize0, collidingOrderStacks, collidingOrderLocations)).toBe('braken')
    })

    it('resolveRevealedOrderSlot resolves the slotIndex as the TOP of the resolved planet\'s stack', () => {
      expect(resolveRevealedOrderSlot(mobilize0, collidingOrderStacks, collidingOrderLocations)).toEqual({
        planet: 'braken',
        slotIndex: 0, // braken's stack has one entry → top = length-1 = 0
      })
    })

    it('matchRevealOrder threads wireView.orderLocations through and picks the correct planet', () => {
      const wireView = {
        orderStacks: collidingOrderStacks,
        orderLocations: collidingOrderLocations,
      } as unknown as WirePlayerView
      const legal = [
        cmd({ '@type': 'RevealOrder', player: 'p1', order: build0 }),
        cmd({ '@type': 'RevealOrder', player: 'p1', order: mobilize0 }),
      ]
      const onTarsonis = matchRevealOrder(legal, wireView, { uiPlanetId: 'tarsonis' })
      expect(onTarsonis.candidates).toHaveLength(1)
      expect((onTarsonis.candidates[0] as { order: { type: string } }).order.type).toBe('BUILD')

      const onBraken = matchRevealOrder(legal, wireView, { uiPlanetId: 'braken' })
      expect(onBraken.candidates).toHaveLength(1)
      expect((onBraken.candidates[0] as { order: { type: string } }).order.type).toBe('MOBILIZE')
    })

    it('falls back to the legacy flatten (both resolve to tarsonis) when orderLocations is absent — no regression pre-migration', () => {
      // Without orderLocations, resolveRevealOrderPlanet/matchRevealOrder must still work
      // exactly as before this field existed — reproducing the documented bug, not crashing.
      expect(resolveRevealOrderPlanet(build0, collidingOrderStacks)).toBe('tarsonis')
      expect(resolveRevealOrderPlanet(mobilize0, collidingOrderStacks)).toBe('tarsonis')

      const wireView = { orderStacks: collidingOrderStacks } as unknown as WirePlayerView
      const legal = [
        cmd({ '@type': 'RevealOrder', player: 'p1', order: build0 }),
        cmd({ '@type': 'RevealOrder', player: 'p1', order: mobilize0 }),
      ]
      const onTarsonis = matchRevealOrder(legal, wireView, { uiPlanetId: 'tarsonis' })
      expect(onTarsonis.candidates).toHaveLength(2) // the known-buggy collision, reproduced
    })
  })
})

describe('matchRevealedFollowUp', () => {
  it('pairs the legal ExecuteOrder + TakeEventCardOption', () => {
    const o = order('p1', 0)
    const legal = [
      cmd({ '@type': 'ExecuteOrder', player: 'p1', order: o }),
      cmd({ '@type': 'TakeEventCardOption', player: 'p1', order: o }),
      cmd({ '@type': 'PlaceOrder', player: 'p1', type: 'BUILD', planet: 'tarsonis' }),
    ]
    const m = matchRevealedFollowUp(legal)
    expect(m.candidates).toHaveLength(2)
    expect(m.needsConfirm).toBe(false)
  })
})

describe('matchPlaceBase / matchDeclineBase', () => {
  const index = makeIndex()
  const legal = [
    cmd({ '@type': 'PlaceBase', player: 'p1', planet: 'tarsonis', areaIndex: 0 }),
    cmd({ '@type': 'PlaceBase', player: 'p1', planet: 'tarsonis', areaIndex: 1 }),
    cmd({ '@type': 'DeclineBasePlacement', player: 'p1' }),
  ]

  it('selects PlaceBase for the clicked planet+area', () => {
    const m = matchPlaceBase(legal, index, { uiPlanetId: 'tarsonis', areaIndex: 1 })
    expect(m.candidates).toHaveLength(1)
  })

  it('surfaces the legal DeclineBasePlacement separately', () => {
    expect(matchDeclineBase(legal).candidates).toHaveLength(1)
    expect(matchDeclineBase([]).candidates).toHaveLength(0)
  })
})

describe('matchBuildUnitDrop', () => {
  function wireViewWithBuildFrame(planet: string | undefined): WirePlayerView {
    const stack = planet
      ? [{ '@kind': 'BuildFrame', step: 'UNITS', order: order('p1', 0), planet, unitsBuilt: 0, baseBuilt: false, buildingPurchased: false, modulePurchased: false }]
      : []
    return { state: { flow: { stack } } } as unknown as WirePlayerView
  }

  it('matches a BuildUnit for the unit type + area on the active BuildFrame planet', () => {
    const wire = wireViewWithBuildFrame('tarsonis')
    const legal = [
      cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: [] }),
      cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'ghost', areaIndex: 1, payment: [] }),
    ]
    const m = matchBuildUnitDrop(legal, wire, { unitDefId: 'marine', toUiPlanetId: 'tarsonis', toAreaIndex: 1 })
    expect(m.candidates).toHaveLength(1)
    expect(m.needsConfirm).toBe(true)
  })

  it('is empty when dropped on a planet other than the active BuildFrame planet (false-positive guard)', () => {
    const wire = wireViewWithBuildFrame('tarsonis')
    const legal = [cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 0, payment: [] })]
    const m = matchBuildUnitDrop(legal, wire, { unitDefId: 'marine', toUiPlanetId: 'braken', toAreaIndex: 0 })
    expect(m.candidates).toHaveLength(0)
  })

  it('is empty when there is no open BuildFrame', () => {
    const wire = wireViewWithBuildFrame(undefined)
    const legal = [cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 0, payment: [] })]
    const m = matchBuildUnitDrop(legal, wire, { unitDefId: 'marine', toUiPlanetId: 'tarsonis', toAreaIndex: 0 })
    expect(m.candidates).toHaveLength(0)
  })

  it('is empty when the area does not match', () => {
    const wire = wireViewWithBuildFrame('tarsonis')
    const legal = [cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 0, payment: [] })]
    const m = matchBuildUnitDrop(legal, wire, { unitDefId: 'marine', toUiPlanetId: 'tarsonis', toAreaIndex: 1 })
    expect(m.candidates).toHaveLength(0)
  })
})

describe('buildableUnitDefIds', () => {
  it('collects unit types with at least one legal BuildUnit', () => {
    const legal = [
      cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 0, payment: [] }),
      cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: [] }),
      cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'ghost', areaIndex: 0, payment: [] }),
      cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('marine', 0), destAreaIndex: 1 }),
    ]
    expect(buildableUnitDefIds(legal)).toEqual(new Set(['marine', 'ghost']))
  })

  it('is empty for a legal set with no BuildUnit', () => {
    expect(buildableUnitDefIds([]).size).toBe(0)
  })
})

describe('commandTypeNeedsConfirm', () => {
  it('is false for direct-submit M3 types and true for a payment-bearing build', () => {
    expect(commandTypeNeedsConfirm('MoveUnit')).toBe(false)
    expect(commandTypeNeedsConfirm('PlaceOrder')).toBe(false)
    expect(commandTypeNeedsConfirm('PlaceBase')).toBe(false)
    expect(commandTypeNeedsConfirm('BuildUnit')).toBe(true) // editable: ['payment']
  })
})

describe('submitDirect', () => {
  const command = cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('marine', 0), destAreaIndex: 1 })
  const rejection = { '@kind': 'NotYourTurn', rule: 'R-TURN-1' } as unknown as Rejection
  const fake = (behavior: () => Promise<SubmitResult>): SubmitSessionLike => ({ submit: () => behavior() })

  it('classifies an accepted submit as ok', async () => {
    const out = await submitDirect(fake(async () => ({ ok: true, events: [] })), command)
    expect(out.kind).toBe('ok')
  })

  it('classifies a rejection, carrying the rejection through', async () => {
    const out = await submitDirect(fake(async () => ({ ok: false, rejection })), command)
    expect(out.kind).toBe('rejected')
    if (out.kind !== 'rejected') throw new Error('expected rejected')
    expect(out.rejection['@kind']).toBe('NotYourTurn')
  })

  it('classifies a thrown transport error into an error message', async () => {
    const out = await submitDirect(
      fake(async () => {
        throw new Error('cannot reach server')
      }),
      command,
    )
    expect(out.kind).toBe('error')
    if (out.kind !== 'error') throw new Error('expected error')
    expect(out.message).toContain('cannot reach server')
  })
})
