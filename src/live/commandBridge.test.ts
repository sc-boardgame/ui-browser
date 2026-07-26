import { describe, expect, it } from 'vitest'
import { withPayment } from 'sc-console/core'
import type { Command, RedactedOrder, MapEntry, PlayerView as WirePlayerView, Rejection, ResourceCardId, SubmitResult, UnitId } from 'sc-console/core'
import type { ProjectionIndex } from './projection/projectView'
import { PLANET_ID_MAPPING } from './projection/planetIdMap'
import {
  buildableTransportRoutesNow,
  buildableUnitDefIds,
  buildableWorkersNow,
  commandTypeNeedsConfirm,
  matchBuildTransport,
  matchBuildUnitDrop,
  matchBuildWorkers,
  matchDeclineBase,
  matchPassBuildStep,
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

// ── Iteration 4, item 5 (doc .../iteration4/04 §5.2) ─────────────────────────────────────────
//
// The "select, never construct" proof for the ONE gesture that edits an offered command outside
// the console's payment editor. `submitBuildPlacement` substitutes exactly one field, using core's
// own pure `withPayment` — so the command that reaches the wire must differ from the candidate the
// server offered in `payment` AND NOTHING ELSE.

describe('withPayment substitution keeps the SELECTED command (no construction)', () => {
  const AREA_CARD: ResourceCardId = { '@kind': 'AreaResourceCardId', planet: 'tarsonis', areaIndex: 0 }

  function buildFrameView(planet: string): WirePlayerView {
    const frame = {
      '@kind': 'BuildFrame',
      step: 'UNITS',
      order: order('p1', 0),
      planet,
      unitsBuilt: 0,
      baseBuilt: false,
      buildingPurchased: false,
      modulePurchased: false,
    }
    return { state: { flow: { stack: [frame] } } } as unknown as WirePlayerView
  }

  function offeredBuildUnit() {
    const wire = buildFrameView('tarsonis')
    const offered = cmd({
      '@type': 'BuildUnit',
      player: 'p1',
      unit: 'archon',
      areaIndex: 1,
      payment: [{ key: AREA_CARD, value: 9 }],
      destroys: [u('high-templar', 0), u('high-templar', 1)],
    })
    const m = matchBuildUnitDrop([offered], wire, {
      unitDefId: 'archon',
      toUiPlanetId: 'tarsonis',
      toAreaIndex: 1,
    })
    expect(m.candidates[0]).toBe(offered) // the matcher selected, it did not rebuild
    return offered as unknown as Parameters<typeof withPayment>[0]
  }

  it('differs from the offered candidate ONLY in `payment`', () => {
    const offered = offeredBuildUnit()
    const edited = withPayment(offered, [{ key: AREA_CARD, value: 2 }])

    expect(Object.keys(edited).sort()).toEqual(Object.keys(offered).sort())
    for (const key of Object.keys(offered)) {
      if (key === 'payment') continue
      expect(edited[key as keyof typeof edited]).toBe(offered[key as keyof typeof offered])
    }
    expect(edited.payment).toEqual([{ key: AREA_CARD, value: 2 }])
  })

  it('carries every server-prefilled field through verbatim (e.g. a tech unit\'s destroys set)', () => {
    const offered = offeredBuildUnit()
    const edited = withPayment(offered, []) as unknown as { destroys: unknown; unit: string; areaIndex: number }
    // Same reference, not a copy: nothing about the destroy set is re-derived client-side.
    expect(edited.destroys).toBe((offered as unknown as { destroys: unknown }).destroys)
    expect(edited.unit).toBe('archon')
    expect(edited.areaIndex).toBe(1)
  })

  it('does not mutate the offered candidate (the legal cache stays pristine)', () => {
    const offered = offeredBuildUnit()
    const before = offered.payment
    withPayment(offered, [{ key: AREA_CARD, value: 5 }])
    expect(offered.payment).toBe(before)
  })
})

// ── Iteration 4 follow-up (doc 04 §8): BuildWorkers / BuildTransport ────────────────────────────
//
// Neither matcher takes a location gesture — `matchBuildWorkers` needs only the legal set (a
// parked worker's release rule is a DOM-rect check, not a scene resolve, so there is no
// (uiPlanetId, areaIndex) to filter on); `matchBuildTransport` takes the wire `RouteId` the caller
// already resolved (`live/buildDrop.ts`'s `resolveTransportPlacementTarget` + `routeIdByUiRoute`).

describe('matchBuildWorkers', () => {
  it('matches the legal BuildWorkers for the open order', () => {
    const legal = [
      cmd({ '@type': 'BuildWorkers', player: 'p1', order: order('p1', 0), count: 1, payment: [] }),
      cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('marine', 0), destAreaIndex: 1 }),
    ]
    const m = matchBuildWorkers(legal)
    expect(m.candidates).toHaveLength(1)
    expect(m.candidates[0]).toEqual(legal[0])
    expect(m.needsConfirm).toBe(true) // BuildWorkers is payment-editable
  })

  it('is empty when no legal BuildWorkers exists', () => {
    const legal = [cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('marine', 0), destAreaIndex: 1 })]
    expect(matchBuildWorkers(legal).candidates).toEqual([])
  })

  it('is empty on an empty legal set', () => {
    expect(matchBuildWorkers([]).candidates).toEqual([])
  })
})

describe('matchBuildTransport', () => {
  it('matches the legal BuildTransport for the given route only', () => {
    const onRoute = cmd({ '@type': 'BuildTransport', player: 'p1', order: order('p1', 0), route: 10, payment: [] })
    const otherRoute = cmd({ '@type': 'BuildTransport', player: 'p1', order: order('p1', 0), route: 11, payment: [] })
    const m = matchBuildTransport([onRoute, otherRoute], { route: 10 })
    expect(m.candidates).toEqual([onRoute])
    expect(m.needsConfirm).toBe(true)
  })

  it('is empty when no BuildTransport targets that route', () => {
    const otherRoute = cmd({ '@type': 'BuildTransport', player: 'p1', order: order('p1', 0), route: 11, payment: [] })
    expect(matchBuildTransport([otherRoute], { route: 10 }).candidates).toEqual([])
  })

  it('ignores other command types entirely', () => {
    const legal = [cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 0, payment: [] })]
    expect(matchBuildTransport(legal, { route: 10 }).candidates).toEqual([])
  })
})

describe('buildableWorkersNow', () => {
  it('true when at least one legal BuildWorkers exists', () => {
    const legal = [cmd({ '@type': 'BuildWorkers', player: 'p1', order: order('p1', 0), count: 1, payment: [] })]
    expect(buildableWorkersNow(legal)).toBe(true)
  })

  it('false when none exists', () => {
    expect(buildableWorkersNow([cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('marine', 0), destAreaIndex: 1 })])).toBe(
      false,
    )
    expect(buildableWorkersNow([])).toBe(false)
  })
})

describe('buildableTransportRoutesNow', () => {
  it('collects every route with a legal BuildTransport', () => {
    const legal = [
      cmd({ '@type': 'BuildTransport', player: 'p1', order: order('p1', 0), route: 10, payment: [] }),
      cmd({ '@type': 'BuildTransport', player: 'p1', order: order('p1', 0), route: 11, payment: [] }),
      cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('marine', 0), destAreaIndex: 1 }),
    ]
    expect(buildableTransportRoutesNow(legal)).toEqual(new Set([10, 11]))
  })

  it('is empty when no legal BuildTransport exists', () => {
    expect(buildableTransportRoutesNow([]).size).toBe(0)
  })
})

// Iteration 5, doc 09 §2 — the Build overlay's Next-step button. Presence-only, like every other
// matcher in this file: no field of `PassBuildStep` is inspected beyond `@type`, so a fixture
// candidate is returned VERBATIM (asserted via `toBe`, not `toEqual`) — proving the matcher never
// reconstructs the command (doc 09 §7's whole point: a field the server adds/removes later, e.g.
// M10.4's `useSpecialDiscount`, can never desync a matcher that only ever selects).
describe('matchPassBuildStep', () => {
  it('matches the legal PassBuildStep for the open order', () => {
    const offered = cmd({ '@type': 'PassBuildStep', player: 'p1', order: order('p1', 0) })
    const legal = [offered, cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('marine', 0), destAreaIndex: 1 })]
    const m = matchPassBuildStep(legal)
    expect(m.candidates).toHaveLength(1)
    expect(m.candidates[0]).toBe(offered) // same object identity — no reconstruction
    expect(m.needsConfirm).toBe(false) // PassBuildStep has no editable aspect
  })

  it('is empty when no legal PassBuildStep exists (not your turn / no open BuildFrame)', () => {
    const legal = [cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('marine', 0), destAreaIndex: 1 })]
    expect(matchPassBuildStep(legal).candidates).toEqual([])
  })

  it('is empty on an empty legal set', () => {
    expect(matchPassBuildStep([]).candidates).toEqual([])
  })
})
