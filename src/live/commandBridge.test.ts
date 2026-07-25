import { describe, expect, it } from 'vitest'
import type { Command, RedactedOrder, MapEntry, PlayerView as WirePlayerView, Rejection, SubmitResult, UnitId } from 'sc-console/core'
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
  viewerOwnsTopOrder,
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
    resourceCardIdByUiId: new Map(),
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

/** A RevealOrder wire command with an explicit order type (index defaults to 0 — the reported
 *  bug is exactly a cross-TYPE collision where distinct orders share `index:0`). */
const reveal = (owner: string, type: string, index = 0): Command =>
  ({ '@type': 'RevealOrder', player: owner, order: { owner, type, special: false, index } }) as unknown as Command

// p1 owns the TOP token on braken + pridewater; on tarsonis p1 is BLOCKED (p2 sits on top).
const revealStacks: MapEntry<string, RedactedOrder[]>[] = [
  { key: 'braken', value: [{ owner: 'p1' }] },
  { key: 'tarsonis', value: [{ owner: 'p1' }, { owner: 'p2' }] },
  { key: 'pridewater', value: [{ owner: 'p1' }] },
]

describe('viewerOwnsTopOrder', () => {
  const wireView = { player: 'p1', orderStacks: revealStacks } as unknown as WirePlayerView

  it('is true only where the viewer owns the top (last, bottom→top) token', () => {
    expect(viewerOwnsTopOrder(wireView, 'braken')).toBe(true)
    expect(viewerOwnsTopOrder(wireView, 'pridewater')).toBe(true)
  })

  it('is false where the viewer is present but not on top (blocked by an opponent)', () => {
    expect(viewerOwnsTopOrder(wireView, 'tarsonis')).toBe(false)
  })

  it('is false for an unknown or empty stack', () => {
    expect(viewerOwnsTopOrder(wireView, 'halcyon')).toBe(false)
    const empty = { player: 'p1', orderStacks: [{ key: 'braken', value: [] }] } as unknown as WirePlayerView
    expect(viewerOwnsTopOrder(empty, 'braken')).toBe(false)
  })
})

describe('matchRevealOrder', () => {
  const wireView = { player: 'p1', orderStacks: revealStacks } as unknown as WirePlayerView
  // The reported bug: two DIFFERENT order types, both `index:0`, on two different planets. The old
  // flatten mapped both to the same wrong planet (and offered reveals on the blocked one). The fix
  // keys purely off owner + top-of-stack, which the engine deliberately makes public (PLAN-BG-060).
  const legal = [reveal('p1', 'BUILD'), reveal('p1', 'MOBILIZE')]

  it('offers the legal reveals on EVERY planet whose top token is the viewer’s own', () => {
    expect(matchRevealOrder(legal, wireView, { uiPlanetId: 'braken' }).candidates).toHaveLength(2)
    expect(matchRevealOrder(legal, wireView, { uiPlanetId: 'pridewater' }).candidates).toHaveLength(2)
  })

  it('offers NO reveal on a planet where the viewer is blocked (top token is an opponent’s)', () => {
    expect(matchRevealOrder(legal, wireView, { uiPlanetId: 'tarsonis' }).candidates).toHaveLength(0)
  })

  it('yields exactly one candidate when there is a single legal reveal (single revealable planet)', () => {
    const single = { player: 'p1', orderStacks: [{ key: 'braken', value: [{ owner: 'p1' }] }] } as unknown as WirePlayerView
    const m = matchRevealOrder([reveal('p1', 'BUILD')], single, { uiPlanetId: 'braken' })
    expect(m.candidates).toHaveLength(1)
    expect(m.needsConfirm).toBe(false)
  })

  it('is empty for an unknown ui planet id', () => {
    expect(matchRevealOrder(legal, wireView, { uiPlanetId: 'no-such-planet' }).candidates).toHaveLength(0)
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

  // M10.1: `BuildUnit` gained a server-prefilled `destroys: UnitId[]` field (empty for an
  // ordinary unit, a canonical tech-required-unit destroy set for e.g. Archon/Guardian). The
  // matcher filters structurally on `unit`/`areaIndex` and must return the server-offered
  // candidate object VERBATIM — never reconstruct it and drop the field.
  it('carries a tech-required unit BuildUnit candidate\'s destroys set through unmodified', () => {
    const wire = wireViewWithBuildFrame('tarsonis')
    const offered = cmd({
      '@type': 'BuildUnit',
      player: 'p1',
      unit: 'archon',
      areaIndex: 1,
      payment: [],
      destroys: [u('high-templar', 0), u('high-templar', 1)],
    })
    const legal = [offered]
    const m = matchBuildUnitDrop(legal, wire, { unitDefId: 'archon', toUiPlanetId: 'tarsonis', toAreaIndex: 1 })
    expect(m.candidates).toHaveLength(1)
    expect(m.candidates[0]).toBe(offered) // same object identity — no reconstruction
    expect((m.candidates[0] as unknown as { destroys: unknown }).destroys).toEqual([
      u('high-templar', 0),
      u('high-templar', 1),
    ])
  })

  it('leaves an ordinary unit\'s empty destroys set intact', () => {
    const wire = wireViewWithBuildFrame('tarsonis')
    const offered = cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 0, payment: [], destroys: [] })
    const legal = [offered]
    const m = matchBuildUnitDrop(legal, wire, { unitDefId: 'marine', toUiPlanetId: 'tarsonis', toAreaIndex: 0 })
    expect(m.candidates).toEqual([offered])
    expect((m.candidates[0] as unknown as { destroys: unknown[] }).destroys).toEqual([])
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
