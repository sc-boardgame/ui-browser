import { beforeEach, describe, expect, it } from 'vitest'
import { withPayment } from 'sc-console/core'
import type { Command, EventCardResolution, RedactedOrder, MapEntry, PlaceStartingForces, PlayerView as WirePlayerView, Rejection, ResourceCardId, SubmitResult, Upgrade, UnitId } from 'sc-console/core'
import type { ProjectionIndex } from './projection/projectView'
import { PLANET_ID_MAPPING } from './projection/planetIdMap'
import { resetSubmitGuard } from './submitGuard'
import {
  buildableTransportRoutesNow,
  buildableUnitDefIds,
  buildableWorkersNow,
  cardFundedBuildingOrModuleChoiceIn,
  cardFundedBuildingOrModulesFromLegal,
  cardFundedTechnologiesFromLegal,
  cardFundedTechnologyChoiceIn,
  commandTypeNeedsConfirm,
  draggedUnitOf,
  matchBuildBase,
  matchCardFundedBuildingOrModulePurchase,
  matchCardFundedTechnologyPurchase,
  matchBuildTransport,
  matchBuildUnitDrop,
  matchBuildWorkers,
  matchChooseFaction,
  matchChooseLeadershipCard,
  matchDeclineBase,
  matchDeclineStrategyChoice,
  matchDestroyBase,
  matchDestroyTransport,
  matchDestroyUnit,
  matchLiftBase,
  matchPassBuildStep,
  matchPassResearchStep,
  matchPlaceBase,
  matchPlacePlanet,
  matchPlaceOrder,
  matchPurchaseBuildingOrModule,
  matchPurchaseTechnology,
  matchRecallDrop,
  matchRetreatDrop,
  matchRevealOrder,
  matchRevealedFollowUp,
  revealedFollowUpNote,
  matchStartingForces,
  matchUnitDrop,
  matchUseIndustrialStrategy,
  placePlanetAttachmentSides,
  purchasableBuildingsFromLegal,
  purchasableModulesFromLegal,
  purchasableTechnologiesFromLegal,
  sourceUiPlanetOf,
  upgradeEquals,
  viewerOwnsTopOrder,
  submitDirect,
  withResolutionPayment,
  type SubmitSessionLike,
} from './commandBridge'
// [Iteration 7, Stream B, doc 04 §3 — milestone B.7] Own import line, own `describe` blocks at the
// bottom of this file, added ADDITIVELY per this file's append-only rule while Stream C appends
// its own tests concurrently. Nothing above this line is touched.
import { matchPlaceZAxisRouteMajor, matchPlaceZAxisRouteMinor } from './commandBridge'
import { EMPTY_PAYMENT, paymentOf } from 'sc-console/core'

const u = (type: string, index: number): UnitId => ({ owner: 'p1', type, index })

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
    baseIdByUiBase: new Map(),
    transportIdByUiMarker: new Map(),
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

  // sc-boardgame/ui-browser#36. A z-axis route's `uiRouteByRouteId` entry is the MAJOR end's snap
  // id alone (`zaxis-<majorPlanet>-<d>`), so reading endpoints off it made the MINOR end
  // unreachable: in the reported game Vyctor V is the minor end of BOTH its z-axis routes, so
  // every drop there was filtered out and the gesture reported "no legal move for this unit" over
  // a `TransportUnit` the server WAS offering. `layout.zAxisRoutes` carries both ends.
  const zAxisIndex = makeIndex({
    uiRouteByRouteId: new Map<number, string>([[3, 'zaxis-tarsonis-D']]),
    layout: {
      zAxisRoutes: [
        { id: 3, ends: [{ uiPlanetId: 'tarsonis', direction: 'D' }, { uiPlanetId: 'vyctorv', direction: 'R' }] },
      ],
    } as ProjectionIndex['layout'],
  })

  it('matches a TransportUnit onto the MINOR end of a z-axis route (#36)', () => {
    const legal = [
      cmd({ '@type': 'TransportUnit', player: 'p1', unit: u('marine', 0), route: 3, destAreaIndex: 1 }),
    ]
    const m = matchUnitDrop(legal, zAxisIndex, {
      groupId: 'ug-tarsonis-a0-p1',
      toUiPlanetId: 'vyctorv',
      toAreaIndex: 1,
    })
    expect(m.candidates).toHaveLength(1)
  })

  it('still rejects a z-axis TransportUnit onto a planet that is neither of its ends (#36)', () => {
    const legal = [
      cmd({ '@type': 'TransportUnit', player: 'p1', unit: u('marine', 0), route: 3, destAreaIndex: 1 }),
    ]
    const m = matchUnitDrop(legal, zAxisIndex, {
      groupId: 'ug-tarsonis-a0-p1',
      toUiPlanetId: 'braken',
      toAreaIndex: 1,
    })
    expect(m.candidates).toHaveLength(0)
  })

  it('is empty for an unknown group id', () => {
    const m = matchUnitDrop([], index, { groupId: 'ug-nope-a0-p1', toUiPlanetId: 'tarsonis', toAreaIndex: 0 })
    expect(m.candidates).toHaveLength(0)
  })

  // [Iter. 6, A1] memberIndex narrows the candidate set to the ONE dragged unit.
  it('with a valid memberIndex, selects exactly the ONE dragged unit\'s MoveUnit — no chooser', () => {
    const legal = [
      cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('marine', 0), destAreaIndex: 1 }),
      cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('marine', 1), destAreaIndex: 1 }),
    ]
    // index's 'ug-tarsonis-a0-p1' group members are [marine 0, marine 1] — memberIndex 1 is the
    // SECOND member.
    const m = matchUnitDrop(legal, index, {
      groupId: 'ug-tarsonis-a0-p1',
      toUiPlanetId: 'tarsonis',
      toAreaIndex: 1,
      memberIndex: 1,
    })
    expect(m.candidates).toHaveLength(1)
    expect((m.candidates[0] as { unit: UnitId }).unit).toEqual(u('marine', 1))
  })

  // Load-bearing (doc 02 §7 / doc 05 §2): a stale/out-of-range memberIndex must degrade to the
  // pre-Iteration-6 whole-group chooser behaviour, never to a map where nothing can be dragged.
  it('with an OUT-OF-RANGE memberIndex, falls back to the whole group (the pre-Iteration-6 chooser)', () => {
    const legal = [
      cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('marine', 0), destAreaIndex: 1 }),
      cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('marine', 1), destAreaIndex: 1 }),
    ]
    const m = matchUnitDrop(legal, index, {
      groupId: 'ug-tarsonis-a0-p1',
      toUiPlanetId: 'tarsonis',
      toAreaIndex: 1,
      memberIndex: 99, // out of range — the group only has 2 members
    })
    expect(m.candidates).toHaveLength(2)
  })

  // Pins doc 02 §2.4 case 1: a per-unit drag must still surface a genuine multi-route ambiguity
  // for THAT unit — memberIndex narrows WHICH unit, not how many routes it might take.
  it('with memberIndex, still returns >1 candidate for a genuine multi-route transport (the legitimate chooser)', () => {
    const legal = [
      cmd({ '@type': 'TransportUnit', player: 'p1', unit: u('marine', 0), route: 10, destAreaIndex: 0 }),
      cmd({ '@type': 'TransportUnit', player: 'p1', unit: u('marine', 1), route: 10, destAreaIndex: 0 }), // other member, filtered out
    ]
    // Give unit marine-0 a SECOND route to braken, distinct from route 10, so memberIndex: 0
    // still has two legal routes for the SAME dragged unit.
    const legalWithSecondRoute = [
      ...legal,
      cmd({ '@type': 'TransportUnit', player: 'p1', unit: u('marine', 0), route: 12, destAreaIndex: 0 }),
    ]
    const indexWithSecondRoute = makeIndex({
      uiRouteByRouteId: new Map<number, string>([
        [10, 'route-tarsonis-braken'],
        [11, 'route-tarsonis-halcyon'],
        [12, 'route-tarsonis-braken'],
      ]),
    })
    const m = matchUnitDrop(legalWithSecondRoute, indexWithSecondRoute, {
      groupId: 'ug-tarsonis-a0-p1',
      toUiPlanetId: 'braken',
      toAreaIndex: 0,
      memberIndex: 0,
    })
    expect(m.candidates).toHaveLength(2)
    expect(m.candidates.every((c) => (c as { unit: UnitId }).unit.type === 'marine' && (c as { unit: UnitId }).unit.index === 0)).toBe(true)
  })
})

// ── Retreat (Iteration 6, Stream B — docs .../iteration6/03-retreat-drag.md §2, doc 05 §2) ────

describe('matchRetreatDrop', () => {
  const index = makeIndex()

  /** A legal `Retreat`. `route: null` ⇒ same planet; a numeric `route` ⇒ across it. */
  const retreat = (units: UnitId[], route: number | null, destAreaIndex: number) =>
    cmd({ '@type': 'Retreat', player: 'p1', order: order('p1', 0), units, route, destAreaIndex })

  const gesture = (over: Partial<Parameters<typeof matchRetreatDrop>[2]> = {}) => ({
    draggedUnit: u('marine', 0) as UnitId | undefined,
    sourceUiPlanetId: 'tarsonis' as string | undefined,
    toUiPlanetId: 'tarsonis',
    toAreaIndex: 1,
    ...over,
  })

  it('same-planet retreat (route == null) matches only when the drop planet IS the source planet', () => {
    const legal = [retreat([u('marine', 0)], null, 1)]

    expect(matchRetreatDrop(legal, index, gesture()).candidates).toHaveLength(1)
    // Same command, dropped on a DIFFERENT planet — a null route cannot cross one.
    expect(
      matchRetreatDrop(legal, index, gesture({ toUiPlanetId: 'braken' })).candidates,
    ).toHaveLength(0)
    // An unresolvable source planet is not a licence to match a same-planet retreat either.
    expect(
      matchRetreatDrop(legal, index, gesture({ sourceUiPlanetId: undefined })).candidates,
    ).toHaveLength(0)
  })

  it('does not match when the destination AREA differs', () => {
    const legal = [retreat([u('marine', 0)], null, 1)]
    expect(matchRetreatDrop(legal, index, gesture({ toAreaIndex: 2 })).candidates).toHaveLength(0)
  })

  it('cross-route retreat matches only when the route actually reaches the drop planet', () => {
    // Route 10 is `route-tarsonis-braken`; route 11 is `route-tarsonis-halcyon` (see makeIndex).
    const legal = [retreat([u('marine', 0)], 10, 1), retreat([u('marine', 0)], 11, 1)]
    const m = matchRetreatDrop(legal, index, gesture({ toUiPlanetId: 'braken' }))
    expect(m.candidates).toHaveLength(1)
    expect((m.candidates[0] as { route: number }).route).toBe(10)
  })

  it('does not match a route id the projection has no ui route for', () => {
    const legal = [retreat([u('marine', 0)], 99, 1)] // 99 is absent from uiRouteByRouteId
    expect(
      matchRetreatDrop(legal, index, gesture({ toUiPlanetId: 'braken' })).candidates,
    ).toHaveLength(0)
  })

  // Pins §2.2: the dragged unit decides WHETHER the gesture means a retreat, never which units go.
  it('yields no candidate when the dragged unit is absent from every candidate\'s units list', () => {
    const legal = [retreat([u('marine', 1), u('marine', 2)], null, 1)]
    // marine 0 is not offered as retreat-eligible by the server — e.g. an opponent's token, or a
    // unit not in the battle.
    expect(matchRetreatDrop(legal, index, gesture()).candidates).toHaveLength(0)
    // …and the SAME legal set matches for a unit that IS in the list.
    expect(
      matchRetreatDrop(legal, index, gesture({ draggedUnit: u('marine', 2) })).candidates,
    ).toHaveLength(1)
  })

  // Pins §2.2's degrade rule: an unresolvable draggedUnit (mock mode, or a stale memberIndex)
  // must still OFFER the retreat — degrade toward offering, never toward an inert map.
  it('still offers the retreat when draggedUnit cannot be resolved (degrade, do not go inert)', () => {
    const legal = [retreat([u('marine', 1), u('marine', 2)], null, 1)]
    const m = matchRetreatDrop(legal, index, gesture({ draggedUnit: undefined }))
    expect(m.candidates).toHaveLength(1)
  })

  it('reports needsConfirm — Retreat carries the `unitList` editable aspect', () => {
    const m = matchRetreatDrop([retreat([u('marine', 0)], null, 1)], index, gesture())
    expect(m.needsConfirm).toBe(true)
  })

  // ── the load-bearing one (doc 03 §2.3, named in doc 05 §2) ──────────────────────────────────
  //
  // The engine enumerates `combinations(ownUnits, requiredCount) × destinations`
  // (`LegalCommandGenerator.java:1612-1663`). This reproduces the doc's exact worked example: 5
  // units owing a 2-unit retreat over 3 destinations = C(5,2) × 3 = 30 legal `Retreat`s, all the
  // same `@type`, differing only in `units` and the destination. It never fires in a small
  // fixture, which is precisely why it is written by hand here.
  describe('the candidate collapse', () => {
    const units = [0, 1, 2, 3, 4].map((i) => u('marine', i))
    /** All C(5,2) = 10 two-unit subsets, in a stable order. */
    const pairs: UnitId[][] = []
    for (let a = 0; a < units.length; a++) {
      for (let b = a + 1; b < units.length; b++) pairs.push([units[a]!, units[b]!])
    }

    /** Three DISTINCT destinations for the same drop, deliberately mixing a same-planet retreat
     *  with two genuinely NUMERIC routes — doc 05 §6 predicts the subtle bug here is a `route`
     *  compared/keyed as an object rather than a scalar, so a string stand-in would not catch it. */
    const destinations: { route: number | null; destAreaIndex: number }[] = [
      { route: null, destAreaIndex: 1 }, // same-planet, area 1
      { route: 10, destAreaIndex: 1 }, // across route-tarsonis-braken into area 1
      { route: 11, destAreaIndex: 1 }, // across route-tarsonis-halcyon into area 1
    ]

    const thirtyCandidates = destinations.flatMap((d) =>
      pairs.map((p) => retreat(p, d.route, d.destAreaIndex)),
    )

    it('builds the 30-candidate fixture the doc describes', () => {
      expect(pairs).toHaveLength(10)
      expect(thirtyCandidates).toHaveLength(30)
    })

    it('collapses 30 candidates over 3 destinations to 3 — one row per (route, destArea)', () => {
      // A drop that all three destinations reach: dropping on `tarsonis` area 1 matches the
      // same-planet retreat, and both routes touch `tarsonis` as an endpoint.
      const m = matchRetreatDrop(thirtyCandidates, index, {
        draggedUnit: undefined, // no membership filter — every one of the 30 is a candidate
        sourceUiPlanetId: 'tarsonis',
        toUiPlanetId: 'tarsonis',
        toAreaIndex: 1,
      })
      expect(m.candidates).toHaveLength(3)
      // Exactly one representative per distinct route, with `route` still a real scalar (a route
      // keyed as an object would have collapsed all three into ONE row).
      const routes = m.candidates.map((c) => (c as { route: number | null }).route)
      expect(routes).toEqual([null, 10, 11])
      expect(typeof routes[1]).toBe('number')
    })

    it('keeps the FIRST candidate per key as the representative', () => {
      const m = matchRetreatDrop(thirtyCandidates, index, {
        draggedUnit: undefined,
        sourceUiPlanetId: 'tarsonis',
        toUiPlanetId: 'tarsonis',
        toAreaIndex: 1,
      })
      // The first same-planet candidate built above is the first PAIR, [marine 0, marine 1].
      expect((m.candidates[0] as { units: UnitId[] }).units).toEqual([u('marine', 0), u('marine', 1)])
    })

    it('collapses per (route, destArea) — two areas on the same route stay two rows', () => {
      const twoAreas = [
        ...pairs.map((p) => retreat(p, 10, 1)),
        ...pairs.map((p) => retreat(p, 10, 2)),
      ]
      expect(
        matchRetreatDrop(twoAreas, index, {
          draggedUnit: undefined,
          sourceUiPlanetId: 'tarsonis',
          toUiPlanetId: 'braken',
          toAreaIndex: 1,
        }).candidates,
      ).toHaveLength(1)
      expect(
        matchRetreatDrop(twoAreas, index, {
          draggedUnit: undefined,
          sourceUiPlanetId: 'tarsonis',
          toUiPlanetId: 'braken',
          toAreaIndex: 2,
        }).candidates,
      ).toHaveLength(1)
    })

    it('collapses AFTER the dragged-unit filter — a filtered-out subset never becomes a representative', () => {
      // Only the 10 same-planet candidates are in play; marine 4 appears in just 4 of the pairs.
      const samePlanet = pairs.map((p) => retreat(p, null, 1))
      const m = matchRetreatDrop(samePlanet, index, {
        draggedUnit: u('marine', 4),
        sourceUiPlanetId: 'tarsonis',
        toUiPlanetId: 'tarsonis',
        toAreaIndex: 1,
      })
      expect(m.candidates).toHaveLength(1)
      // The representative must be one of the subsets that actually contains marine 4.
      const kept = (m.candidates[0] as { units: UnitId[] }).units
      expect(kept.some((x) => x.type === 'marine' && x.index === 4)).toBe(true)
    })
  })
})

// ── Stream C: UseRecall / LiftBase (Iteration 6, doc `.../iteration6/04-other-movers.md`) ────

describe('matchRecallDrop', () => {
  function wireViewWithMobilizeFrame(planet: string | undefined): WirePlayerView {
    const stack = planet ? [{ '@kind': 'MobilizeFrame', order: order('p1', 0), planet, recallUsed: false }] : []
    return { state: { flow: { stack } } } as unknown as WirePlayerView
  }

  const recall = (unit: UnitId, destAreaIndex: number) =>
    cmd({ '@type': 'UseRecall', player: 'p1', order: order('p1', 0), unit, destAreaIndex })

  it('matches a UseRecall for the dragged unit + area on the active MobilizeFrame planet', () => {
    const wire = wireViewWithMobilizeFrame('tarsonis')
    const legal = [recall(u('marine', 0), 1), recall(u('ghost', 0), 1)]
    const m = matchRecallDrop(legal, wire, { draggedUnit: u('marine', 0), toUiPlanetId: 'tarsonis', toAreaIndex: 1 })
    expect(m.candidates).toHaveLength(1)
    expect(m.candidates[0]).toBe(legal[0]) // same object identity — no reconstruction
  })

  it('is empty when dropped on a planet other than the active MobilizeFrame planet (§2 false-positive guard)', () => {
    const wire = wireViewWithMobilizeFrame('tarsonis')
    const legal = [recall(u('marine', 0), 0)]
    const m = matchRecallDrop(legal, wire, { draggedUnit: u('marine', 0), toUiPlanetId: 'braken', toAreaIndex: 0 })
    expect(m.candidates).toHaveLength(0)
  })

  it('is empty when there is no open MobilizeFrame', () => {
    const wire = wireViewWithMobilizeFrame(undefined)
    const legal = [recall(u('marine', 0), 0)]
    const m = matchRecallDrop(legal, wire, { draggedUnit: u('marine', 0), toUiPlanetId: 'tarsonis', toAreaIndex: 0 })
    expect(m.candidates).toHaveLength(0)
  })

  it('is empty when the drag names no unit', () => {
    const wire = wireViewWithMobilizeFrame('tarsonis')
    const legal = [recall(u('marine', 0), 1)]
    const m = matchRecallDrop(legal, wire, { draggedUnit: undefined, toUiPlanetId: 'tarsonis', toAreaIndex: 1 })
    expect(m.candidates).toHaveLength(0)
  })

  it('is empty when the area does not match', () => {
    const wire = wireViewWithMobilizeFrame('tarsonis')
    const legal = [recall(u('marine', 0), 0)]
    const m = matchRecallDrop(legal, wire, { draggedUnit: u('marine', 0), toUiPlanetId: 'tarsonis', toAreaIndex: 1 })
    expect(m.candidates).toHaveLength(0)
  })

  // doc 04 §2 / doc 05 §2's named risk: `UseRecall`'s fields are byte-identical to `MoveUnit`'s,
  // which tempts a same-planet-as-source gate like `matchUnitDrop`'s. `matchRecallDrop`'s own
  // signature carries NO source-planet field at all — unlike `matchUnitDrop`, which derives one
  // from the dragged group via `sourceUiPlanetOf` — so a unit whose GROUP sits on one planet still
  // matches a Recall legally offered for a drop on a completely different planet: exactly the
  // "recall from across the galaxy" case a same-planet gate would silently have excluded.
  it('matches a unit recalled onto a planet DIFFERENT from its own group\'s planet — the case matchUnitDrop would drop (§2.1)', () => {
    const index = makeIndex() // 'ug-tarsonis-a0-p1' → [marine 0, marine 1], i.e. the group is on tarsonis
    const wire = wireViewWithMobilizeFrame('braken') // the active MobilizeFrame's planet — NOT tarsonis
    const legal = [recall(u('marine', 0), 2)]

    const recalled = matchRecallDrop(legal, wire, {
      draggedUnit: u('marine', 0),
      toUiPlanetId: 'braken',
      toAreaIndex: 2,
    })
    expect(recalled.candidates).toHaveLength(1)

    // Contrast: `matchUnitDrop` only ever selects `MoveUnit`/`TransportUnit` candidates — it
    // structurally cannot offer a `UseRecall` regardless of planet, which is exactly why Recall
    // needed its own matcher rather than an extra branch inside `matchUnitDrop`.
    const asMoveAttempt = matchUnitDrop(legal, index, {
      groupId: 'ug-tarsonis-a0-p1',
      toUiPlanetId: 'braken',
      toAreaIndex: 2,
    })
    expect(asMoveAttempt.candidates).toHaveLength(0)
  })

  it('needsConfirm is false — UseRecall carries no editable aspect', () => {
    const wire = wireViewWithMobilizeFrame('tarsonis')
    const m = matchRecallDrop([recall(u('marine', 0), 1)], wire, {
      draggedUnit: u('marine', 0),
      toUiPlanetId: 'tarsonis',
      toAreaIndex: 1,
    })
    expect(m.needsConfirm).toBe(false)
  })
})

describe('matchLiftBase', () => {
  function wireViewWithMobilizeFrame(planet: string | undefined): WirePlayerView {
    const stack = planet ? [{ '@kind': 'MobilizeFrame', order: order('p1', 0), planet, recallUsed: false }] : []
    return { state: { flow: { stack } } } as unknown as WirePlayerView
  }

  const liftBase = (destAreaIndex: number) =>
    cmd({ '@type': 'LiftBase', player: 'p1', order: order('p1', 0), base: { owner: 'p1', index: 0 }, destAreaIndex })

  it('matches the legal LiftBase for the area on the active MobilizeFrame planet', () => {
    const wire = wireViewWithMobilizeFrame('tarsonis')
    const legal = [liftBase(1), liftBase(2)]
    const m = matchLiftBase(legal, wire, { toUiPlanetId: 'tarsonis', toAreaIndex: 1 })
    expect(m.candidates).toHaveLength(1)
    expect(m.candidates[0]).toBe(legal[0]) // same object identity — no reconstruction
  })

  it('is empty when dropped on a planet other than the active MobilizeFrame planet (false-positive guard)', () => {
    const wire = wireViewWithMobilizeFrame('tarsonis')
    const legal = [liftBase(0)]
    const m = matchLiftBase(legal, wire, { toUiPlanetId: 'braken', toAreaIndex: 0 })
    expect(m.candidates).toHaveLength(0)
  })

  it('is empty when there is no open MobilizeFrame', () => {
    const wire = wireViewWithMobilizeFrame(undefined)
    const legal = [liftBase(0)]
    const m = matchLiftBase(legal, wire, { toUiPlanetId: 'tarsonis', toAreaIndex: 0 })
    expect(m.candidates).toHaveLength(0)
  })

  it('is empty when the area does not match', () => {
    const wire = wireViewWithMobilizeFrame('tarsonis')
    const legal = [liftBase(0)]
    const m = matchLiftBase(legal, wire, { toUiPlanetId: 'tarsonis', toAreaIndex: 1 })
    expect(m.candidates).toHaveLength(0)
  })

  // >1 is not expected in practice (at most one base per planet — `BaseAlreadyOnPlanet`) but the
  // matcher makes no such assumption; a pathological duplicate falls back to the chooser like
  // every other matcher in this file, never silently picking one.
  it('falls back to the chooser (>1 candidate) if the server ever offers more than one — defensive, not expected', () => {
    const wire = wireViewWithMobilizeFrame('tarsonis')
    const legal = [liftBase(1), liftBase(1)]
    const m = matchLiftBase(legal, wire, { toUiPlanetId: 'tarsonis', toAreaIndex: 1 })
    expect(m.candidates).toHaveLength(2)
  })

  it('needsConfirm is false — LiftBase carries no editable aspect', () => {
    const wire = wireViewWithMobilizeFrame('tarsonis')
    const m = matchLiftBase([liftBase(1)], wire, { toUiPlanetId: 'tarsonis', toAreaIndex: 1 })
    expect(m.needsConfirm).toBe(false)
  })
})

describe('draggedUnitOf', () => {
  const index = makeIndex() // 'ug-tarsonis-a0-p1' → [marine 0, marine 1]

  it('resolves the member at memberIndex', () => {
    expect(draggedUnitOf(index, 'ug-tarsonis-a0-p1', 1)).toEqual(u('marine', 1))
  })

  it('is undefined for an absent, out-of-range, or unknown-group index (all degrade the same way)', () => {
    expect(draggedUnitOf(index, 'ug-tarsonis-a0-p1', undefined)).toBeUndefined()
    expect(draggedUnitOf(index, 'ug-tarsonis-a0-p1', 99)).toBeUndefined()
    expect(draggedUnitOf(index, 'ug-nope-a0-p1', 0)).toBeUndefined()
  })
})

describe('sourceUiPlanetOf', () => {
  const index = makeIndex()

  it('recovers the ui planet from a `ug-<uiPlanet>-a<area>-…` group id', () => {
    expect(sourceUiPlanetOf(index, 'ug-tarsonis-a0-p1')).toBe('tarsonis')
  })

  it('is undefined for an unrecognised group id', () => {
    expect(sourceUiPlanetOf(index, 'ug-nowhere-a0-p1')).toBeUndefined()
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

// p1 owns the TOP token on braken + pridewater; on tarsonis p1 is BLOCKED (p2 sits on top). Kept
// for `viewerOwnsTopOrder`, which is still used by `orderStackActionable`'s post-reveal follow-up
// branch (see that function's own doc comment) — just no longer by `matchRevealOrder` itself.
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

// Engine commit bf6039b (doc .../iteration5/07 §B2): `RevealOrder` now names only the (public)
// `planet` — no `order`/`OrderId` field at all — so a fixture candidate carries `planet` and
// nothing that could identify the face-down order's type.
const reveal = (owner: string, planet: string): Command =>
  ({ '@type': 'RevealOrder', player: owner, planet }) as unknown as Command

describe('matchRevealOrder', () => {
  // The whole point of the engine fix: revealable orders on SEVERAL different planets at once, and
  // a click on one planet must yield ONLY that planet's command.
  const legal = [reveal('p1', 'braken'), reveal('p1', 'pridewater'), reveal('p1', 'tarsonis')]

  it('matches ONLY the clicked planet’s RevealOrder, not the others, with several revealable planets legal', () => {
    const braken = matchRevealOrder(legal, { uiPlanetId: 'braken' })
    expect(braken.candidates).toEqual([legal[0]])
    const pridewater = matchRevealOrder(legal, { uiPlanetId: 'pridewater' })
    expect(pridewater.candidates).toEqual([legal[1]])
    const tarsonis = matchRevealOrder(legal, { uiPlanetId: 'tarsonis' })
    expect(tarsonis.candidates).toEqual([legal[2]])
  })

  it('is the single-match direct-submit shape: exactly one candidate, needsConfirm false', () => {
    const m = matchRevealOrder(legal, { uiPlanetId: 'braken' })
    expect(m.candidates).toHaveLength(1)
    expect(m.needsConfirm).toBe(false)
  })

  it('is empty (nothing to submit) for a planet with no legal reveal offered', () => {
    const legal2 = [reveal('p1', 'braken')]
    expect(matchRevealOrder(legal2, { uiPlanetId: 'tarsonis' }).candidates).toHaveLength(0)
  })

  it('is empty for an unknown ui planet id', () => {
    expect(matchRevealOrder(legal, { uiPlanetId: 'no-such-planet' }).candidates).toHaveLength(0)
  })

  it('returns the offered candidate verbatim — same object identity, no reconstruction', () => {
    const m = matchRevealOrder(legal, { uiPlanetId: 'braken' })
    expect(m.candidates[0]).toBe(legal[0])
  })

  // PLAN-BG-060: a face-down order's TYPE stays hidden until it flips. `RevealOrder` no longer has
  // an `order`/`OrderId` field to leak it through in the first place — pin that shape so a later
  // reader doesn't "helpfully" add a type/order field back onto the command or its fixture.
  it('never carries the order’s type — RevealOrder only ever names player + planet', () => {
    const m = matchRevealOrder(legal, { uiPlanetId: 'braken' })
    expect(m.candidates).toHaveLength(1)
    const keys = Object.keys(m.candidates[0] as unknown as Record<string, unknown>).sort()
    expect(keys).toEqual(['@type', 'planet', 'player'])
    expect((m.candidates[0] as unknown as Record<string, unknown>)['order']).toBeUndefined()
    expect((m.candidates[0] as unknown as Record<string, unknown>)['type']).toBeUndefined()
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

describe('revealedFollowUpNote (ui-browser #122)', () => {
  const view = () =>
    ({
      player: 'p1',
      state: {
        ruleset: { broodWar: true, variants: [] },
        players: [{ key: 'p1', value: { specialOrderPool: [{ key: 'BUILD', value: 2 }] } }],
      },
    }) as unknown as WirePlayerView
  const o = (special: boolean) => ({ ...order('p1', 0), special })

  it('is null while Execute is offered', () => {
    const legal = [
      cmd({ '@type': 'ExecuteOrder', player: 'p1', order: o(true) }),
      cmd({ '@type': 'TakeEventCardOption', player: 'p1', order: o(true) }),
    ]
    expect(revealedFollowUpNote(legal, view())).toBeNull()
  })

  it('names the full Special Order Pool when only the Event card is offered for a special order', () => {
    const legal = [cmd({ '@type': 'TakeEventCardOption', player: 'p1', order: o(true) })]
    expect(revealedFollowUpNote(legal, view())).toContain(
      'Special Order Pool is full (2 special orders',
    )
  })

  it('falls back to a generic note for a standard order', () => {
    const legal = [cmd({ '@type': 'TakeEventCardOption', player: 'p1', order: o(false) })]
    expect(revealedFollowUpNote(legal, view())).toContain("Can't execute this order")
  })

  it('is null with no follow-up at all', () => {
    expect(revealedFollowUpNote([], view())).toBeNull()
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

// [Iter. 6, Stream F, doc 08 §2/§6] The three `matchDestroy*` matchers: a plain `idKey` equality
// filter over `legal`, never an ownership comparison — see the "no ownerId ===" review check
// this block pins alongside the functional cases.
describe('matchDestroyUnit / matchDestroyBase / matchDestroyTransport', () => {
  it('matchDestroyUnit selects the legal DestroyUnit naming exactly this unit, needsConfirm false', () => {
    const legal = [
      cmd({ '@type': 'DestroyUnit', player: 'p1', unit: u('marine', 0) }),
      cmd({ '@type': 'DestroyUnit', player: 'p1', unit: u('marine', 1) }),
    ]
    const m = matchDestroyUnit(legal, u('marine', 0))
    expect(m.candidates).toEqual([cmd({ '@type': 'DestroyUnit', player: 'p1', unit: u('marine', 0) })])
    expect(m.needsConfirm).toBe(false)
  })

  it('matchDestroyBase selects the legal DestroyBase naming exactly this base, needsConfirm false', () => {
    const base = { owner: 'raynor', index: 0 }
    const otherBase = { owner: 'raynor', index: 1 }
    const legal = [
      cmd({ '@type': 'DestroyBase', player: 'raynor', base }),
      cmd({ '@type': 'DestroyBase', player: 'raynor', base: otherBase }),
    ]
    const m = matchDestroyBase(legal, base)
    expect(m.candidates).toEqual([cmd({ '@type': 'DestroyBase', player: 'raynor', base })])
    expect(m.needsConfirm).toBe(false)
  })

  it('matchDestroyTransport selects the legal DestroyTransport naming exactly this transport, needsConfirm false', () => {
    const transport = { owner: 'raynor', index: 0 }
    const otherTransport = { owner: 'kerrigan', index: 0 }
    const legal = [
      cmd({ '@type': 'DestroyTransport', player: 'raynor', transport }),
      cmd({ '@type': 'DestroyTransport', player: 'kerrigan', transport: otherTransport }),
    ]
    const m = matchDestroyTransport(legal, transport)
    expect(m.candidates).toEqual([cmd({ '@type': 'DestroyTransport', player: 'raynor', transport })])
    expect(m.needsConfirm).toBe(false)
  })

  // §4.3: "0 candidates ⇒ do nothing at all (no chooser, no toast)" — the silent case.
  it('returns 0 candidates for an entity with no legal destroy command at all', () => {
    expect(matchDestroyUnit([], u('marine', 0)).candidates).toHaveLength(0)
    expect(matchDestroyBase([], { owner: 'raynor', index: 0 }).candidates).toHaveLength(0)
    expect(matchDestroyTransport([], { owner: 'raynor', index: 0 }).candidates).toHaveLength(0)
  })

  // doc 08 §6's negative case: "Nothing offers a destroy during a battle
  // (CannotDestroyDuringBattle)." The matcher never evaluates the rule itself — it comes for free
  // from `legal` simply not containing the command while a BattleFrame is open. Simulated here by
  // a `legal` set that (as the real engine would produce mid-battle) omits the player's own
  // DestroyUnit even though the SAME unit is named by an unrelated legal command — proving the
  // matcher doesn't fall back to any other signal (e.g. mere unit existence) to manufacture one.
  it('offers nothing for a unit mid-battle — legal simply omits its DestroyUnit (CannotDestroyDuringBattle)', () => {
    const legal = [cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('marine', 0), destAreaIndex: 1 })]
    expect(matchDestroyUnit(legal, u('marine', 0)).candidates).toHaveLength(0)
  })

  // doc 08 §2: a presence check, never an ownership comparison — an opponent's unit with no
  // matching legal command offers nothing, exactly like the battle case; there is no separate
  // "is it mine" branch to test because none exists in the implementation.
  it('offers nothing for an entity legal simply never names (no ownership check anywhere)', () => {
    const legal = [cmd({ '@type': 'DestroyUnit', player: 'p1', unit: u('marine', 0) })]
    expect(matchDestroyUnit(legal, u('ghost', 9)).candidates).toHaveLength(0)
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
      cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: EMPTY_PAYMENT }),
      cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'ghost', areaIndex: 1, payment: EMPTY_PAYMENT }),
    ]
    const m = matchBuildUnitDrop(legal, wire, { unitDefId: 'marine', toUiPlanetId: 'tarsonis', toAreaIndex: 1 })
    expect(m.candidates).toHaveLength(1)
    expect(m.needsConfirm).toBe(true)
  })

  it('is empty when dropped on a planet other than the active BuildFrame planet (false-positive guard)', () => {
    const wire = wireViewWithBuildFrame('tarsonis')
    const legal = [cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 0, payment: EMPTY_PAYMENT })]
    const m = matchBuildUnitDrop(legal, wire, { unitDefId: 'marine', toUiPlanetId: 'braken', toAreaIndex: 0 })
    expect(m.candidates).toHaveLength(0)
  })

  it('is empty when there is no open BuildFrame', () => {
    const wire = wireViewWithBuildFrame(undefined)
    const legal = [cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 0, payment: EMPTY_PAYMENT })]
    const m = matchBuildUnitDrop(legal, wire, { unitDefId: 'marine', toUiPlanetId: 'tarsonis', toAreaIndex: 0 })
    expect(m.candidates).toHaveLength(0)
  })

  it('is empty when the area does not match', () => {
    const wire = wireViewWithBuildFrame('tarsonis')
    const legal = [cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 0, payment: EMPTY_PAYMENT })]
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
      payment: EMPTY_PAYMENT,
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
    const offered = cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 0, payment: EMPTY_PAYMENT, destroys: [] })
    const legal = [offered]
    const m = matchBuildUnitDrop(legal, wire, { unitDefId: 'marine', toUiPlanetId: 'tarsonis', toAreaIndex: 0 })
    expect(m.candidates).toEqual([offered])
    expect((m.candidates[0] as unknown as { destroys: unknown[] }).destroys).toEqual([])
  })

  // sc-boardgame/ui-browser#9 verification: this matcher is purely structural (unit/area/planet) —
  // it must never read `payment`/`useSpecialDiscount` at all, so a genuinely EMPTY payment (the
  // SPO-BG-060 fully-discounted case) matches exactly the same as any other candidate, and BOTH a
  // discounted and non-discounted candidate for the same unit+area are returned together (never
  // silently deduped or filtered by payment shape).
  it('matches a candidate with an EMPTY payment and useSpecialDiscount:true identically to an ordinary one (issue #9)', () => {
    const wire = wireViewWithBuildFrame('tarsonis')
    const discounted = cmd({
      '@type': 'BuildUnit',
      player: 'p1',
      unit: 'marine',
      areaIndex: 1,
      payment: EMPTY_PAYMENT,
      destroys: [],
      useSpecialDiscount: true,
    })
    const m = matchBuildUnitDrop([discounted], wire, { unitDefId: 'marine', toUiPlanetId: 'tarsonis', toAreaIndex: 1 })
    expect(m.candidates).toEqual([discounted])
    expect(m.needsConfirm).toBe(true)
  })

  it('returns BOTH a discounted and non-discounted candidate for the same unit+area together (never deduped)', () => {
    const wire = wireViewWithBuildFrame('tarsonis')
    const plain = cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: EMPTY_PAYMENT, destroys: [], useSpecialDiscount: false })
    const discounted = cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: EMPTY_PAYMENT, destroys: [], useSpecialDiscount: true })
    const m = matchBuildUnitDrop([plain, discounted], wire, { unitDefId: 'marine', toUiPlanetId: 'tarsonis', toAreaIndex: 1 })
    expect(m.candidates).toEqual([plain, discounted])
  })
})

describe('buildableUnitDefIds', () => {
  it('collects unit types with at least one legal BuildUnit', () => {
    const legal = [
      cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 0, payment: EMPTY_PAYMENT }),
      cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: EMPTY_PAYMENT }),
      cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'ghost', areaIndex: 0, payment: EMPTY_PAYMENT }),
      cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('marine', 0), destAreaIndex: 1 }),
    ]
    expect(buildableUnitDefIds(legal)).toEqual(new Set(['marine', 'ghost']))
  })

  it('is empty for a legal set with no BuildUnit', () => {
    expect(buildableUnitDefIds([]).size).toBe(0)
  })

  // sc-boardgame/ui-browser#9 verification: presence-only — a legal BuildUnit whose ONLY
  // affordable payment is EMPTY (the fully-discounted, zero-mineral case) must still mark the unit
  // buildable. Nothing here may read `payment`/`useSpecialDiscount`/cost at all: a zero-cost-after-
  // discount item must present as buildable, never inert.
  it('a candidate with an EMPTY payment (fully discounted) still marks the unit buildable (issue #9)', () => {
    const legal = [
      cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: EMPTY_PAYMENT, useSpecialDiscount: true }),
    ]
    expect(buildableUnitDefIds(legal)).toEqual(new Set(['marine']))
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

  beforeEach(resetSubmitGuard)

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
      payment: paymentOf([{ key: AREA_CARD, value: 9 }]),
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
    const edited = withPayment(offered, paymentOf([{ key: AREA_CARD, value: 2 }]))

    expect(Object.keys(edited).sort()).toEqual(Object.keys(offered).sort())
    for (const key of Object.keys(offered)) {
      if (key === 'payment') continue
      expect(edited[key as keyof typeof edited]).toBe(offered[key as keyof typeof offered])
    }
    expect(edited.payment).toEqual(paymentOf([{ key: AREA_CARD, value: 2 }]))
  })

  it('carries every server-prefilled field through verbatim (e.g. a tech unit\'s destroys set)', () => {
    const offered = offeredBuildUnit()
    const edited = withPayment(offered, EMPTY_PAYMENT) as unknown as { destroys: unknown; unit: string; areaIndex: number }
    // Same reference, not a copy: nothing about the destroy set is re-derived client-side.
    expect(edited.destroys).toBe((offered as unknown as { destroys: unknown }).destroys)
    expect(edited.unit).toBe('archon')
    expect(edited.areaIndex).toBe(1)
  })

  it('does not mutate the offered candidate (the legal cache stays pristine)', () => {
    const offered = offeredBuildUnit()
    const before = offered.payment
    withPayment(offered, paymentOf([{ key: AREA_CARD, value: 5 }]))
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
      cmd({ '@type': 'BuildWorkers', player: 'p1', order: order('p1', 0), count: 1, payment: EMPTY_PAYMENT }),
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
    const onRoute = cmd({ '@type': 'BuildTransport', player: 'p1', order: order('p1', 0), route: 10, payment: EMPTY_PAYMENT })
    const otherRoute = cmd({ '@type': 'BuildTransport', player: 'p1', order: order('p1', 0), route: 11, payment: EMPTY_PAYMENT })
    const m = matchBuildTransport([onRoute, otherRoute], { route: 10 })
    expect(m.candidates).toEqual([onRoute])
    expect(m.needsConfirm).toBe(true)
  })

  it('is empty when no BuildTransport targets that route', () => {
    const otherRoute = cmd({ '@type': 'BuildTransport', player: 'p1', order: order('p1', 0), route: 11, payment: EMPTY_PAYMENT })
    expect(matchBuildTransport([otherRoute], { route: 10 }).candidates).toEqual([])
  })

  it('ignores other command types entirely', () => {
    const legal = [cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 0, payment: EMPTY_PAYMENT })]
    expect(matchBuildTransport(legal, { route: 10 }).candidates).toEqual([])
  })
})

describe('buildableWorkersNow', () => {
  it('true when at least one legal BuildWorkers exists', () => {
    const legal = [cmd({ '@type': 'BuildWorkers', player: 'p1', order: order('p1', 0), count: 1, payment: EMPTY_PAYMENT })]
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
      cmd({ '@type': 'BuildTransport', player: 'p1', order: order('p1', 0), route: 10, payment: EMPTY_PAYMENT }),
      cmd({ '@type': 'BuildTransport', player: 'p1', order: order('p1', 0), route: 11, payment: EMPTY_PAYMENT }),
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

// ── Regrouping: Industrial Strategy payment (Iteration 6, Stream I-a, doc
//    `.../iteration6/11-strategy-payment.md` §2/§4/§6) ───────────────────────────────────────
//
// Both matchers are presence-only, exactly like `matchPassBuildStep`/`matchBuildWorkers` above —
// no gesture shape, no selection logic. `matchUseIndustrialStrategy`'s single candidate is asserted
// via `toBe` (same object identity), pinning that it SELECTS the server's offer rather than
// reconstructing it.

describe('matchUseIndustrialStrategy', () => {
  it('matches the legal UseIndustrialStrategy for the owed choice', () => {
    const offered = cmd({ '@type': 'UseIndustrialStrategy', player: 'p1', card: 5, payment: EMPTY_PAYMENT })
    const legal = [offered, cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('marine', 0), destAreaIndex: 1 })]
    const m = matchUseIndustrialStrategy(legal)
    expect(m.candidates).toHaveLength(1)
    expect(m.candidates[0]).toBe(offered) // same object identity — no reconstruction
    expect(m.needsConfirm).toBe(true) // UseIndustrialStrategy is payment-editable
  })

  it('is empty when no legal UseIndustrialStrategy exists (no Strategy choice owed)', () => {
    const legal = [cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('marine', 0), destAreaIndex: 1 })]
    expect(matchUseIndustrialStrategy(legal).candidates).toEqual([])
  })

  it('is empty on an empty legal set', () => {
    expect(matchUseIndustrialStrategy([]).candidates).toEqual([])
  })
})

describe('matchDeclineStrategyChoice', () => {
  it('matches the legal DeclineStrategyChoice for the owed choice', () => {
    const offered = cmd({ '@type': 'DeclineStrategyChoice', player: 'p1', card: 5 })
    const legal = [offered, cmd({ '@type': 'UseIndustrialStrategy', player: 'p1', card: 5, payment: EMPTY_PAYMENT })]
    const m = matchDeclineStrategyChoice(legal)
    expect(m.candidates).toHaveLength(1)
    expect(m.candidates[0]).toBe(offered)
    expect(m.needsConfirm).toBe(false) // DeclineStrategyChoice has no editable aspect
  })

  it('is empty when no legal DeclineStrategyChoice exists', () => {
    const legal = [cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('marine', 0), destAreaIndex: 1 })]
    expect(matchDeclineStrategyChoice(legal).candidates).toEqual([])
  })

  it('is empty on an empty legal set', () => {
    expect(matchDeclineStrategyChoice([]).candidates).toEqual([])
  })
})

// ── Buildings/Modules page: PurchaseBuildingOrModule (Iteration 5, Stream 8 part C, doc 09 §3/§5/§6) ──

const purchaseBuilding = (buildingDefId: string) =>
  cmd({
    '@type': 'PurchaseBuildingOrModule',
    player: 'p1',
    order: order('p1', 0),
    upgrade: { '@kind': 'Building', id: buildingDefId },
    payment: EMPTY_PAYMENT,
    useSpecialDiscount: false,
  })

const purchaseModule = (race: string, type: string) =>
  cmd({
    '@type': 'PurchaseBuildingOrModule',
    player: 'p1',
    order: order('p1', 0),
    upgrade: { '@kind': 'Module', id: { race, type } },
    payment: EMPTY_PAYMENT,
    useSpecialDiscount: false,
  })

describe('matchPurchaseBuildingOrModule', () => {
  it('matches the legal PurchaseBuildingOrModule for a specific BuildingDefId', () => {
    const offered = purchaseBuilding('terran_barracks_2')
    const legal = [offered, purchaseBuilding('terran_factory_1')]
    const m = matchPurchaseBuildingOrModule(legal, { kind: 'building', buildingDefId: 'terran_barracks_2' })
    expect(m.candidates).toHaveLength(1)
    expect(m.candidates[0]).toBe(offered) // same object identity — no reconstruction
    // `PurchaseBuildingOrModule` carries a payment `editable` aspect (same shape as `BuildUnit`) —
    // this matcher is never the one that routes it, but `needsConfirm` is still computed honestly.
    expect(m.needsConfirm).toBe(true)
  })

  it('is empty for a building id not currently offered — e.g. a track already at max level (BLG-BG-030/040)', () => {
    // Only level 2 is offered (one level above current); the matcher never re-derives that rule —
    // it's simply not IN `legal`, so a level-3 gesture structurally finds nothing.
    const legal = [purchaseBuilding('terran_barracks_2')]
    const m = matchPurchaseBuildingOrModule(legal, { kind: 'building', buildingDefId: 'terran_barracks_3' })
    expect(m.candidates).toEqual([])
  })

  it('matches the legal PurchaseBuildingOrModule for a specific ModuleDefId (race + type)', () => {
    const offered = purchaseModule('TERRAN', 'SUPPLY')
    const legal = [offered, purchaseModule('TERRAN', 'AIR_SUPPORT')]
    const m = matchPurchaseBuildingOrModule(legal, {
      kind: 'module',
      moduleDefId: { race: 'TERRAN', type: 'SUPPLY' },
    })
    expect(m.candidates).toHaveLength(1)
    expect(m.candidates[0]).toBe(offered)
  })

  it('is empty for a module race that never appears — e.g. Zerg SUPPLY (MOD-BG-020, no ModuleDefId offered at all)', () => {
    const legal = [purchaseModule('TERRAN', 'SUPPLY'), purchaseModule('PROTOSS', 'SUPPLY')]
    const m = matchPurchaseBuildingOrModule(legal, { kind: 'module', moduleDefId: { race: 'ZERG', type: 'SUPPLY' } })
    expect(m.candidates).toEqual([])
  })

  it('a Module upgrade never matches a building gesture and vice versa (the @kind discriminates)', () => {
    const legal = [purchaseBuilding('terran_barracks_2'), purchaseModule('TERRAN', 'SUPPLY')]
    expect(
      matchPurchaseBuildingOrModule(legal, { kind: 'module', moduleDefId: { race: 'TERRAN', type: 'SUPPLY' } })
        .candidates,
    ).toHaveLength(1)
    expect(
      matchPurchaseBuildingOrModule(legal, { kind: 'building', buildingDefId: 'terran_barracks_2' }).candidates,
    ).toHaveLength(1)
  })

  it('is empty on an empty legal set', () => {
    expect(
      matchPurchaseBuildingOrModule([], { kind: 'building', buildingDefId: 'terran_barracks_2' }).candidates,
    ).toEqual([])
  })
})

describe('purchasableBuildingsFromLegal / purchasableModulesFromLegal (doc 09 §3.1 — sourced from legal, never the catalog)', () => {
  it('lists distinct BuildingDefIds currently offered, de-duplicated, preserving legal\'s order', () => {
    const legal = [
      purchaseBuilding('terran_barracks_2'),
      purchaseBuilding('terran_barracks_2'), // defensive dup — never expected, still de-duplicated
      purchaseModule('TERRAN', 'SUPPLY'), // never mistaken for a building offer
      cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('marine', 0), destAreaIndex: 1 }),
    ]
    expect(purchasableBuildingsFromLegal(legal)).toEqual(['terran_barracks_2'])
  })

  it('a track already at its max level offers no further PurchaseBuildingOrModule at all — renders as ABSENT, not filtered client-side', () => {
    // No client-side "is this the max level" check anywhere — the list is simply whatever `legal`
    // contains, and here that is nothing for this track.
    const legal = [purchaseModule('TERRAN', 'SUPPLY')] // some other legal offer, no building at all
    expect(purchasableBuildingsFromLegal(legal)).toEqual([])
  })

  it('lists distinct ModuleDefIds (race+type) currently offered, de-duplicated', () => {
    const legal = [
      purchaseModule('TERRAN', 'SUPPLY'),
      purchaseModule('TERRAN', 'SUPPLY'), // defensive dup
      purchaseModule('PROTOSS', 'SUPPLY'), // same type, different race — NOT a duplicate
      purchaseBuilding('terran_barracks_2'),
    ]
    expect(purchasableModulesFromLegal(legal)).toEqual([
      { race: 'TERRAN', type: 'SUPPLY' },
      { race: 'PROTOSS', type: 'SUPPLY' },
    ])
  })

  it('a full module space (MOD-BG-010) or Zerg\'s absent Supply (MOD-BG-020) offer no matching PurchaseBuildingOrModule — renders as ABSENT, not filtered client-side', () => {
    const legal = [purchaseBuilding('terran_barracks_2')] // no module offers at all this order
    expect(purchasableModulesFromLegal(legal)).toEqual([])
  })

  it('both are empty on an empty legal set', () => {
    expect(purchasableBuildingsFromLegal([])).toEqual([])
    expect(purchasableModulesFromLegal([])).toEqual([])
  })
})

// ── Base page: BuildBase (Iteration 5, Stream 8 part C, doc 09 §4) ───────────────────────────

describe('matchBuildBase', () => {
  function wireViewWithBuildFrame(planet: string | undefined): WirePlayerView {
    const stack = planet
      ? [{ '@kind': 'BuildFrame', step: 'BASE', order: order('p1', 0), planet, unitsBuilt: 0, baseBuilt: false, buildingPurchased: false, modulePurchased: false }]
      : []
    return { state: { flow: { stack } } } as unknown as WirePlayerView
  }

  const buildBase = (areaIndex: number) =>
    cmd({ '@type': 'BuildBase', player: 'p1', order: order('p1', 0), areaIndex, payment: EMPTY_PAYMENT, useSpecialDiscount: false })

  it('matches a BuildBase for the area on the active BuildFrame planet', () => {
    const wire = wireViewWithBuildFrame('tarsonis')
    const legal = [buildBase(1), buildBase(2)]
    const m = matchBuildBase(legal, wire, { toUiPlanetId: 'tarsonis', toAreaIndex: 1 })
    expect(m.candidates).toHaveLength(1)
    expect(m.candidates[0]).toBe(legal[0]) // same object identity — no reconstruction
    // `BuildBase` carries a payment `editable` aspect (same shape as `BuildUnit`) — this matcher
    // is never the one that routes it (§3's deliberate deviation, `liveGestures.ts`'s header), but
    // `needsConfirm` is still computed honestly.
    expect(m.needsConfirm).toBe(true)
  })

  it('is empty when dropped on a planet other than the active BuildFrame planet (false-positive guard)', () => {
    const wire = wireViewWithBuildFrame('tarsonis')
    const legal = [buildBase(0)]
    const m = matchBuildBase(legal, wire, { toUiPlanetId: 'braken', toAreaIndex: 0 })
    expect(m.candidates).toHaveLength(0)
  })

  it('is empty when there is no open BuildFrame', () => {
    const wire = wireViewWithBuildFrame(undefined)
    const legal = [buildBase(0)]
    const m = matchBuildBase(legal, wire, { toUiPlanetId: 'tarsonis', toAreaIndex: 0 })
    expect(m.candidates).toHaveLength(0)
  })

  it('is empty when the area does not match', () => {
    const wire = wireViewWithBuildFrame('tarsonis')
    const legal = [buildBase(0)]
    const m = matchBuildBase(legal, wire, { toUiPlanetId: 'tarsonis', toAreaIndex: 1 })
    expect(m.candidates).toHaveLength(0)
  })

  it('returns the offered candidate verbatim, including useSpecialDiscount (doc 09 §7 — never reconstructed)', () => {
    const wire = wireViewWithBuildFrame('tarsonis')
    const offered = cmd({
      '@type': 'BuildBase',
      player: 'p1',
      order: order('p1', 0),
      areaIndex: 1,
      payment: EMPTY_PAYMENT,
      useSpecialDiscount: true,
    })
    const m = matchBuildBase([offered], wire, { toUiPlanetId: 'tarsonis', toAreaIndex: 1 })
    expect(m.candidates[0]).toBe(offered)
    expect((m.candidates[0] as unknown as { useSpecialDiscount: boolean }).useSpecialDiscount).toBe(true)
  })
})

// ── Technology page (Iteration 6, Stream H2 — doc `.../iteration6/10-technology-purchase.md`
//    §3.1/§6/§7) ────────────────────────────────────────────────────────────────────────────────

const researchOrder = { owner: 'p1', type: 'RESEARCH' as const, special: false, index: 0 }

const purchaseTech = (techName: string, workers: unknown[] = []): Command =>
  cmd({ '@type': 'PurchaseTechnology', player: 'p1', order: researchOrder, techName, payment: paymentOf(workers as never) })

describe('purchasableTechnologiesFromLegal (doc 10 §3.1)', () => {
  it('enumerates ONLY the legal PurchaseTechnology commands, in legal order', () => {
    const legal = [
      cmd({ '@type': 'PassResearchStep', player: 'p1', order: researchOrder }),
      purchaseTech('Stim Packs'),
      cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 0, payment: EMPTY_PAYMENT, destroys: [] }),
      purchaseTech('Siege Mode'),
    ]
    expect(purchasableTechnologiesFromLegal(legal)).toEqual(['Stim Packs', 'Siege Mode'])
  })

  it('de-duplicates a repeated name while preserving first-seen order', () => {
    const legal = [purchaseTech('Burrow'), purchaseTech('Ghost'), purchaseTech('Burrow')]
    expect(purchasableTechnologiesFromLegal(legal)).toEqual(['Burrow', 'Ghost'])
  })

  // The acceptance line: an already-purchased technology never appears, and NO code filters a
  // catalog to achieve that. The proof is negative and structural — the only input is `legal`, so
  // a technology the server stops offering simply stops being enumerated, with no `if` involved.
  it('is empty for a legal set with no PurchaseTechnology — no catalog roster leaks in', () => {
    const legal = [
      cmd({ '@type': 'PassResearchStep', player: 'p1', order: researchOrder }),
      cmd({ '@type': 'DrawResearchCombatCards', player: 'p1', order: researchOrder }),
    ]
    expect(purchasableTechnologiesFromLegal(legal)).toEqual([])
    expect(purchasableTechnologiesFromLegal([])).toEqual([])
  })
})

describe('matchPurchaseTechnology (doc 10 §6)', () => {
  it('selects the offered command for exactly that techName, by identity — never reconstructed', () => {
    const wanted = purchaseTech('Stim Packs', [{ key: { '@kind': 'PermanentResourceId', index: 0 }, value: 1 }])
    const other = purchaseTech('Siege Mode')
    const m = matchPurchaseTechnology([other, wanted], { technologyId: 'Stim Packs' })
    expect(m.candidates).toHaveLength(1)
    expect(m.candidates[0]).toBe(wanted) // same object — the payment rides along untouched
  })

  it('is empty for a technology the server is not offering', () => {
    const m = matchPurchaseTechnology([purchaseTech('Siege Mode')], { technologyId: 'Stim Packs' })
    expect(m.candidates).toHaveLength(0)
  })

  it('never matches a different command type that happens to carry a techName-shaped field', () => {
    const decoy = cmd({ '@type': 'ChooseSpecialResearchCapability', player: 'p1', order: researchOrder, techName: 'Stim Packs' })
    expect(matchPurchaseTechnology([decoy], { technologyId: 'Stim Packs' }).candidates).toHaveLength(0)
  })

  // `PurchaseTechnology` declares `editable: ['payment']`, so this is honestly true — and the
  // submit path deliberately does NOT act on it (see `submitPurchaseTechnologyPlacement`'s header:
  // the resource modal IS this gesture's payment editor).
  it('reports needsConfirm === true (it has a payment aspect)', () => {
    expect(matchPurchaseTechnology([purchaseTech('Ghost')], { technologyId: 'Ghost' }).needsConfirm).toBe(true)
  })
})

describe('matchPassResearchStep (doc 10 §7)', () => {
  it('selects the offered PassResearchStep verbatim', () => {
    const offered = cmd({ '@type': 'PassResearchStep', player: 'p1', order: researchOrder })
    const m = matchPassResearchStep([offered, purchaseTech('Ghost')])
    expect(m.candidates).toHaveLength(1)
    expect(m.candidates[0]).toBe(offered)
    expect(m.needsConfirm).toBe(false) // no editable aspect — a plain direct submit
  })

  // The two pass commands are NOT interchangeable: the Next-step button picks its matcher by page
  // (doc 10 §7), and each matcher must ignore the other's command entirely.
  it('never matches a PassBuildStep, and matchPassBuildStep never matches a PassResearchStep', () => {
    const passBuild = cmd({ '@type': 'PassBuildStep', player: 'p1', order: order('p1', 0) })
    const passResearch = cmd({ '@type': 'PassResearchStep', player: 'p1', order: researchOrder })
    expect(matchPassResearchStep([passBuild]).candidates).toHaveLength(0)
    expect(matchPassBuildStep([passResearch]).candidates).toHaveLength(0)
    // …and each finds its own in a mixed set.
    expect(matchPassResearchStep([passBuild, passResearch]).candidates).toEqual([passResearch])
    expect(matchPassBuildStep([passBuild, passResearch]).candidates).toEqual([passBuild])
  })

  it('is empty when no pass is offered (the button stays disabled)', () => {
    expect(matchPassResearchStep([]).candidates).toHaveLength(0)
  })
})

// ── Iteration 6, Stream I-b: the CARD-FUNDED technology purchase (doc 11 §5) ────────────────────

const AC = (areaIndex: number): ResourceCardId => ({ '@kind': 'AreaResourceCardId', planet: 'tarsonis', areaIndex })

/** One `PlayEventCard` offering to fund `techName`. `addOneToHand` defaults to `false` — the branch
 *  a drag-out-of-Staging gesture names (see the matcher's own section header). */
// `workers` is the bare worker assignment; the `Payment { workers, tokens }` wrapper the engine
// introduced in BW2 is applied here so the call sites stay readable.
const playCard = (
  card: number,
  techName: string,
  workers: unknown[] = [],
  addOneToHand = false,
  extraResolutions: unknown[] = [],
): Command =>
  cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [card],
    resolutions: [
      ...extraResolutions,
      { key: card, value: { '@kind': 'PurchaseTechnologyChoice', techName, payment: paymentOf(workers as never), addOneToHand } },
    ],
  })

describe('cardFundedTechnologiesFromLegal (doc 11 §5)', () => {
  it('enumerates legal only, preserves order, de-duplicates', () => {
    const legal = [
      playCard(7, 'Stim Packs'),
      playCard(7, 'Siege Mode'),
      playCard(9, 'Stim Packs'), // a second batch funding the same design
    ]
    expect(cardFundedTechnologiesFromLegal(legal)).toEqual(['Stim Packs', 'Siege Mode'])
  })

  it('ignores the addOneToHand: true branch the engine also enumerates', () => {
    // `LegalCommandGenerator.grantsTechnologyChoices` emits BOTH values per design. Only the
    // `false` branch is what a Staging drag means (the gesture carries no "…and add to hand").
    const legal = [playCard(7, 'Ghost', [], true)]
    expect(cardFundedTechnologiesFromLegal(legal)).toEqual([])
    expect(cardFundedTechnologiesFromLegal([...legal, playCard(7, 'Ghost')])).toEqual(['Ghost'])
  })

  it('ignores PlayEventCards whose resolutions are some OTHER effect', () => {
    const other = cmd({
      '@type': 'PlayEventCard',
      player: 'p1',
      cards: [3],
      resolutions: [{ key: 3, value: { '@kind': 'GainConquestPointChoice' } }],
    })
    expect(cardFundedTechnologiesFromLegal([other])).toEqual([])
  })

  it('is empty for a plain PurchaseTechnology — the two commands never bleed into each other', () => {
    expect(cardFundedTechnologiesFromLegal([purchaseTech('Stim Packs')])).toEqual([])
  })
})

describe('matchCardFundedTechnologyPurchase (doc 11 §5)', () => {
  it('selects the offered PlayEventCard for that technology, never constructs one', () => {
    const offered = playCard(7, 'Stim Packs')
    const m = matchCardFundedTechnologyPurchase([offered, playCard(7, 'Siege Mode')], {
      technologyId: 'Stim Packs',
    })
    expect(m.candidates).toHaveLength(1)
    expect(m.candidates[0]).toBe(offered) // same object identity
  })

  /**
   * The resolver's stated invariant: matchers stay DISJOINT by command `@type`. The card-funded
   * purchase selects `PlayEventCard`; M13's plain purchase selects `PurchaseTechnology`. Neither
   * can ever see the other's command, which is what keeps M13's page byte-identical.
   */
  it('is disjoint from matchPurchaseTechnology by command @type — in both directions', () => {
    const plain = purchaseTech('Stim Packs')
    const funded = playCard(7, 'Stim Packs')
    expect(matchCardFundedTechnologyPurchase([plain], { technologyId: 'Stim Packs' }).candidates).toHaveLength(0)
    expect(matchPurchaseTechnology([funded], { technologyId: 'Stim Packs' }).candidates).toHaveLength(0)
    // …and in a mixed set each finds only its own.
    expect(matchCardFundedTechnologyPurchase([plain, funded], { technologyId: 'Stim Packs' }).candidates).toEqual([funded])
    expect(matchPurchaseTechnology([plain, funded], { technologyId: 'Stim Packs' }).candidates).toEqual([plain])
  })

  it('does not match the addOneToHand: true branch', () => {
    expect(
      matchCardFundedTechnologyPurchase([playCard(7, 'Ghost', [], true)], { technologyId: 'Ghost' }).candidates,
    ).toHaveLength(0)
  })

  it('reports needsConfirm === true (PlayEventCard has an eventCardResolution aspect)', () => {
    // Honestly true — and the submit path deliberately does NOT act on it. Routing here through
    // `openConfirmFor` would hand the gesture to the console `ResolutionEditor` this milestone
    // exists to stop being the only surface (README §5, decision 5).
    expect(
      matchCardFundedTechnologyPurchase([playCard(7, 'Ghost')], { technologyId: 'Ghost' }).needsConfirm,
    ).toBe(true)
  })

  it('returns BOTH batches when two distinct PlayEventCards could fund the same technology', () => {
    const a = playCard(7, 'Ghost')
    const b = playCard(9, 'Ghost')
    expect(matchCardFundedTechnologyPurchase([a, b], { technologyId: 'Ghost' }).candidates).toEqual([a, b])
  })
})

describe('cardFundedTechnologyChoiceIn (doc 11 §5)', () => {
  it('returns the card id the resolution is filed under, and the choice itself', () => {
    const found = cardFundedTechnologyChoiceIn(playCard(42, 'Ghost', [{ key: AC(0), value: 1 }]), 'Ghost')
    expect(found?.card).toBe(42)
    expect(found?.choice.techName).toBe('Ghost')
    expect(found?.choice.payment).toEqual(paymentOf([{ key: AC(0), value: 1 }]))
  })

  it('is undefined for a non-PlayEventCard, an unknown name, and the addOneToHand branch', () => {
    expect(cardFundedTechnologyChoiceIn(purchaseTech('Ghost'), 'Ghost')).toBeUndefined()
    expect(cardFundedTechnologyChoiceIn(playCard(1, 'Ghost'), 'Stim Packs')).toBeUndefined()
    expect(cardFundedTechnologyChoiceIn(playCard(1, 'Ghost', [], true), 'Ghost')).toBeUndefined()
  })
})

describe('withResolutionPayment (doc 11 §5) — substitution, never construction', () => {
  it('replaces ONLY the matched resolution entry payment; every other field survives verbatim', () => {
    const offered = playCard(7, 'Ghost', [{ key: AC(0), value: 1 }], false, [
      { key: 7, value: { '@kind': 'GainConquestPointChoice' } },
    ]) as unknown as Parameters<typeof withResolutionPayment>[0]

    const edited = withResolutionPayment(offered, 7, 'Ghost', paymentOf([{ key: AC(3), value: 2 }]))

    expect(edited['@type']).toBe('PlayEventCard')
    expect(edited.player).toBe('p1')
    expect(edited.cards).toEqual([7])
    // The unrelated resolution entry is untouched, and still first.
    expect(edited.resolutions[0]).toBe(offered.resolutions[0])
    expect(edited.resolutions[1]!.value).toEqual({
      '@kind': 'PurchaseTechnologyChoice',
      techName: 'Ghost',
      payment: paymentOf([{ key: AC(3), value: 2 }]),
      addOneToHand: false,
    })
  })

  it('does not mutate the offered command', () => {
    const offered = playCard(7, 'Ghost', [{ key: AC(0), value: 1 }]) as unknown as Parameters<
      typeof withResolutionPayment
    >[0]
    withResolutionPayment(offered, 7, 'Ghost', EMPTY_PAYMENT)
    const value = offered.resolutions[0]!.value as { payment: unknown }
    expect(value.payment).toEqual(paymentOf([{ key: AC(0), value: 1 }]))
  })

  it('substitutes exactly one entry even when two entries name the same technology', () => {
    const offered = playCard(7, 'Ghost', [], false, [
      { key: 7, value: { '@kind': 'PurchaseTechnologyChoice', techName: 'Ghost', payment: EMPTY_PAYMENT, addOneToHand: false } },
    ]) as unknown as Parameters<typeof withResolutionPayment>[0]

    const edited = withResolutionPayment(offered, 7, 'Ghost', paymentOf([{ key: AC(1), value: 5 }]))

    const payments = edited.resolutions.map((e) => (e.value as { payment?: unknown }).payment)
    expect(payments).toEqual([paymentOf([{ key: AC(1), value: 5 }]), EMPTY_PAYMENT])
  })

  it('leaves a command carrying no such entry untouched rather than throwing', () => {
    const offered = playCard(7, 'Ghost') as unknown as Parameters<typeof withResolutionPayment>[0]
    expect(withResolutionPayment(offered, 99, 'Ghost', paymentOf([{ key: AC(0), value: 1 }]))).toEqual(offered)
    expect(withResolutionPayment(offered, 7, 'Siege Mode', paymentOf([{ key: AC(0), value: 1 }]))).toEqual(offered)
  })
})

// ── Iteration 11, M6b: the CARD-FUNDED building/module purchase (doc `.../iteration11/
//    03-resolution-kinds/09-purchaseBuildingOrModule.md`) ──────────────────────────────────────
//
// `cardFundedTechnologiesFromLegal`/`matchCardFundedTechnologyPurchase`/`cardFundedTechnologyChoiceIn`'s
// exact test shape, one command over — Base Construction / Brilliant Engineering fund a
// `PurchaseBuildingOrModuleChoice` instead of a `PurchaseTechnologyChoice`. APPEND-ONLY from here:
// nothing above this line (including the `withResolutionPayment` block M6a's own generalization
// commit landed unmodified) is touched.

const BUILDING_UPGRADE = { '@kind': 'Building', id: 'terran_barracks_2' } as const
const MODULE_UPGRADE = { '@kind': 'Module', id: { race: 'TERRAN', type: 'SUPPLY' } } as const

/** One `PlayEventCard` offering to fund `upgrade`. */
const playCardUpgrade = (card: number, upgrade: unknown, workers: unknown[] = []): Command =>
  cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [card],
    resolutions: [{ key: card, value: { '@kind': 'PurchaseBuildingOrModuleChoice', upgrade, payment: paymentOf(workers as never) } }],
  })

const purchaseUpgrade = (upgrade: unknown, workers: unknown[] = []): Command =>
  cmd({
    '@type': 'PurchaseBuildingOrModule',
    player: 'p1',
    order: order('p1', 0),
    upgrade,
    payment: paymentOf(workers as never),
    useSpecialDiscount: false,
  })

describe('upgradeEquals', () => {
  it('two Building upgrades are equal iff their id matches', () => {
    expect(upgradeEquals(BUILDING_UPGRADE, { '@kind': 'Building', id: 'terran_barracks_2' })).toBe(true)
    expect(upgradeEquals(BUILDING_UPGRADE, { '@kind': 'Building', id: 'terran_shipyard' })).toBe(false)
  })

  it('two Module upgrades are equal iff their composite {race, type} matches', () => {
    expect(upgradeEquals(MODULE_UPGRADE, { '@kind': 'Module', id: { race: 'TERRAN', type: 'SUPPLY' } })).toBe(true)
    expect(upgradeEquals(MODULE_UPGRADE, { '@kind': 'Module', id: { race: 'PROTOSS', type: 'SUPPLY' } })).toBe(false)
    expect(
      upgradeEquals(MODULE_UPGRADE, { '@kind': 'Module', id: { race: 'TERRAN', type: 'AIR_SUPPORT' } }),
    ).toBe(false)
  })

  it('a Building and a Module are never equal, whatever their ids', () => {
    expect(upgradeEquals(BUILDING_UPGRADE, MODULE_UPGRADE)).toBe(false)
  })
})

describe('cardFundedBuildingOrModulesFromLegal (Iteration 11, M6b)', () => {
  it('enumerates legal only, preserves order, de-duplicates by upgrade', () => {
    const legal = [
      playCardUpgrade(7, BUILDING_UPGRADE),
      playCardUpgrade(7, MODULE_UPGRADE),
      playCardUpgrade(9, BUILDING_UPGRADE), // a second batch funding the same upgrade
    ]
    expect(cardFundedBuildingOrModulesFromLegal(legal)).toEqual([BUILDING_UPGRADE, MODULE_UPGRADE])
  })

  it('ignores PlayEventCards whose resolutions are some OTHER effect', () => {
    const other = cmd({
      '@type': 'PlayEventCard',
      player: 'p1',
      cards: [3],
      resolutions: [{ key: 3, value: { '@kind': 'GainConquestPointChoice' } }],
    })
    expect(cardFundedBuildingOrModulesFromLegal([other])).toEqual([])
  })

  it('is empty for a plain PurchaseBuildingOrModule — the two commands never bleed into each other', () => {
    expect(cardFundedBuildingOrModulesFromLegal([purchaseUpgrade(BUILDING_UPGRADE)])).toEqual([])
  })
})

describe('matchCardFundedBuildingOrModulePurchase (Iteration 11, M6b)', () => {
  it('selects the offered PlayEventCard for that upgrade, never constructs one', () => {
    const offered = playCardUpgrade(7, BUILDING_UPGRADE)
    const m = matchCardFundedBuildingOrModulePurchase([offered, playCardUpgrade(7, MODULE_UPGRADE)], {
      upgrade: BUILDING_UPGRADE,
    })
    expect(m.candidates).toHaveLength(1)
    expect(m.candidates[0]).toBe(offered) // same object identity
  })

  /**
   * §2.6's first disjointness pair: the card-funded purchase selects `PlayEventCard`; the plain
   * purchase selects `PurchaseBuildingOrModule`. Neither can ever see the other's command, in
   * EITHER direction, with both commands present in one legal set.
   */
  it('is disjoint from matchPurchaseBuildingOrModule by command @type — in both directions', () => {
    const plain = purchaseUpgrade(BUILDING_UPGRADE)
    const funded = playCardUpgrade(7, BUILDING_UPGRADE)
    expect(
      matchCardFundedBuildingOrModulePurchase([plain], { upgrade: BUILDING_UPGRADE }).candidates,
    ).toHaveLength(0)
    expect(
      matchPurchaseBuildingOrModule([funded], { kind: 'building', buildingDefId: 'terran_barracks_2' })
        .candidates,
    ).toHaveLength(0)
    // …and in a mixed set each finds only its own.
    expect(
      matchCardFundedBuildingOrModulePurchase([plain, funded], { upgrade: BUILDING_UPGRADE }).candidates,
    ).toEqual([funded])
    expect(
      matchPurchaseBuildingOrModule([plain, funded], { kind: 'building', buildingDefId: 'terran_barracks_2' })
        .candidates,
    ).toEqual([plain])
  })

  it('reports needsConfirm === true (PlayEventCard has an eventCardResolution aspect)', () => {
    expect(
      matchCardFundedBuildingOrModulePurchase([playCardUpgrade(7, BUILDING_UPGRADE)], {
        upgrade: BUILDING_UPGRADE,
      }).needsConfirm,
    ).toBe(true)
  })

  it('returns BOTH batches when two distinct PlayEventCards could fund the same upgrade', () => {
    const a = playCardUpgrade(7, BUILDING_UPGRADE)
    const b = playCardUpgrade(9, BUILDING_UPGRADE)
    expect(
      matchCardFundedBuildingOrModulePurchase([a, b], { upgrade: BUILDING_UPGRADE }).candidates,
    ).toEqual([a, b])
  })

  it('matches a Module upgrade by its composite {race, type}, never by a Building id', () => {
    const offered = playCardUpgrade(7, MODULE_UPGRADE)
    expect(
      matchCardFundedBuildingOrModulePurchase([offered], { upgrade: MODULE_UPGRADE }).candidates,
    ).toEqual([offered])
    expect(
      matchCardFundedBuildingOrModulePurchase([offered], { upgrade: BUILDING_UPGRADE }).candidates,
    ).toHaveLength(0)
  })
})

describe('cardFundedBuildingOrModuleChoiceIn (Iteration 11, M6b)', () => {
  it('returns the card id the resolution is filed under, and the choice itself', () => {
    const found = cardFundedBuildingOrModuleChoiceIn(
      playCardUpgrade(42, BUILDING_UPGRADE, [{ key: AC(0), value: 1 }]),
      BUILDING_UPGRADE,
    )
    expect(found?.card).toBe(42)
    expect(found?.choice.upgrade).toEqual(BUILDING_UPGRADE)
    expect(found?.choice.payment).toEqual(paymentOf([{ key: AC(0), value: 1 }]))
  })

  it('is undefined for a non-PlayEventCard and an upgrade this command does not name', () => {
    expect(cardFundedBuildingOrModuleChoiceIn(purchaseUpgrade(BUILDING_UPGRADE), BUILDING_UPGRADE)).toBeUndefined()
    expect(cardFundedBuildingOrModuleChoiceIn(playCardUpgrade(1, BUILDING_UPGRADE), MODULE_UPGRADE)).toBeUndefined()
  })
})

describe('withResolutionPayment — the building/module locator (Iteration 11, M6b)', () => {
  /** The EXACT predicate `liveGestures.ts`'s `submitCardFundedBuildingOrModulePurchase` calls
   *  `withResolutionPayment` with — pinned here so a drift in either place is caught. */
  const upgradeLocator = (upgrade: Upgrade) => (value: EventCardResolution) =>
    value['@kind'] === 'PurchaseBuildingOrModuleChoice' && upgradeEquals(value.upgrade, upgrade)

  it('replaces ONLY the matched resolution entry payment; every other field survives verbatim', () => {
    const offered = cmd({
      '@type': 'PlayEventCard',
      player: 'p1',
      cards: [7],
      resolutions: [
        { key: 7, value: { '@kind': 'GainConquestPointChoice' } },
        { key: 7, value: { '@kind': 'PurchaseBuildingOrModuleChoice', upgrade: BUILDING_UPGRADE, payment: EMPTY_PAYMENT } },
      ],
    }) as unknown as Parameters<typeof withResolutionPayment>[0]

    const edited = withResolutionPayment(offered, 7, upgradeLocator(BUILDING_UPGRADE), paymentOf([{ key: AC(3), value: 2 }]))

    expect(edited.resolutions[0]).toBe(offered.resolutions[0]) // untouched, still first
    expect(edited.resolutions[1]!.value).toEqual({
      '@kind': 'PurchaseBuildingOrModuleChoice',
      upgrade: BUILDING_UPGRADE,
      payment: paymentOf([{ key: AC(3), value: 2 }]),
    })
  })

  it('a Module locator does not match a Building entry for a different upgrade, and vice versa', () => {
    const offered = playCardUpgrade(7, BUILDING_UPGRADE, []) as unknown as Parameters<typeof withResolutionPayment>[0]
    const edited = withResolutionPayment(offered, 7, upgradeLocator(MODULE_UPGRADE), paymentOf([{ key: AC(0), value: 1 }]))
    expect(edited).toEqual(offered) // no entry matched — untouched, never thrown
  })
})

// ── Iteration 7, Stream A: matchChooseFaction (doc 02 §6, §8) ───────────────────────────────
describe('matchChooseFaction', () => {
  const legal = [
    cmd({ '@type': 'ChooseFaction', player: 'p1', faction: 'RAYNOR' }),
    cmd({ '@type': 'ChooseFaction', player: 'p1', faction: 'MENGSK' }),
    cmd({ '@type': 'PlaceOrder', player: 'p1', planet: 'tarsonis', order: { owner: 'p1', type: 'BUILD', special: false, index: 0 } }),
  ]

  it('selects only the legal ChooseFaction naming the clicked faction', () => {
    const m = matchChooseFaction(legal, { faction: 'RAYNOR' })
    expect(m.candidates).toHaveLength(1)
    expect(m.candidates[0]).toEqual(cmd({ '@type': 'ChooseFaction', player: 'p1', faction: 'RAYNOR' }))
    expect(m.needsConfirm).toBe(false)
  })

  it('is empty for a faction with no legal ChooseFaction (already taken, or not your turn)', () => {
    expect(matchChooseFaction(legal, { faction: 'KERRIGAN' }).candidates).toHaveLength(0)
    expect(matchChooseFaction([], { faction: 'RAYNOR' }).candidates).toHaveLength(0)
  })

  it('never constructs a command — every candidate is a legal entry, verbatim', () => {
    const m = matchChooseFaction(legal, { faction: 'MENGSK' })
    expect(m.candidates[0]).toBe(legal[1])
  })
})

// [Iteration 7, Stream B, doc 03 §4/§7 — milestone B.3] `matchPlacePlanet` +
// `placePlanetAttachmentSides`. The second block is the one that matters: it is the ONLY reader in
// `src/**` of `Attachment`'s existing-planet side, and the component has already been renamed once
// on the wire (`existingSide` -> `existingPlanetPrintedSide`, engine `b7d2bc8`) in a way the
// wire-manifest drift alarm cannot see. One case per spelling, both resolving.
describe('matchPlacePlanet', () => {
  const index = makeIndex()
  const attach = (existing: string, existingSide: string, newSide: string) => ({
    existingPlanet: existing,
    existingPlanetPrintedSide: existingSide,
    newPlanetPrintedSide: newSide,
  })

  it('filters the legal set by the dragged planet id, keeping every offered placement', () => {
    const legal = [
      cmd({ '@type': 'PlacePlanet', player: 'p1', planet: 'braken', attachment: attach('tarsonis', 'NORTH', 'SOUTH') }),
      cmd({ '@type': 'PlacePlanet', player: 'p1', planet: 'braken', attachment: attach('tarsonis', 'EAST', 'WEST') }),
      cmd({ '@type': 'PlacePlanet', player: 'p1', planet: 'halcyon', attachment: attach('tarsonis', 'NORTH', 'SOUTH') }),
    ]
    const m = matchPlacePlanet(legal, index, { uiPlanetId: 'braken' })
    expect(m.candidates).toHaveLength(2)
    expect(m.candidates.every((c) => (c as unknown as { planet: string }).planet === 'braken')).toBe(true)
    // `PlacePlanet` carries no `editable` aspect ⇒ it never routes through the confirm mailbox.
    expect(m.needsConfirm).toBe(false)
  })

  it('returns the single attachment:null candidate on an empty map', () => {
    const legal = [cmd({ '@type': 'PlacePlanet', player: 'p1', planet: 'braken', attachment: null })]
    const m = matchPlacePlanet(legal, index, { uiPlanetId: 'braken' })
    expect(m.candidates).toHaveLength(1)
    expect((m.candidates[0] as unknown as { attachment: unknown }).attachment).toBeNull()
  })

  it('is inert for an unknown ui planet id and for a legal set with no PlacePlanet', () => {
    const legal = [cmd({ '@type': 'PlacePlanet', player: 'p1', planet: 'braken', attachment: null })]
    expect(matchPlacePlanet(legal, index, { uiPlanetId: 'not-a-planet' }).candidates).toHaveLength(0)
    expect(matchPlacePlanet([cmd({ '@type': 'DeclineBasePlacement', player: 'p1' })], index, {
      uiPlanetId: 'braken',
    }).candidates).toHaveLength(0)
  })
})

describe('placePlanetAttachmentSides — both wire spellings of the existing-planet side', () => {
  const place = (attachment: unknown) =>
    cmd({ '@type': 'PlacePlanet', player: 'p1', planet: 'braken', attachment }) as unknown as Parameters<
      typeof placePlanetAttachmentSides
    >[0]

  it('resolves the CURRENT spelling (engine >= b7d2bc8): existingPlanetPrintedSide', () => {
    expect(
      placePlanetAttachmentSides(
        place({ existingPlanet: 'vyctor_v', existingPlanetPrintedSide: 'EAST', newPlanetPrintedSide: 'WEST' }),
      ),
    ).toEqual({ existingEnginePlanetId: 'vyctor_v', existingPrintedSide: 'EAST', newPrintedSide: 'WEST' })
  })

  it('resolves the LEGACY spelling (engine <= bf6039b): existingSide', () => {
    expect(
      placePlanetAttachmentSides(
        place({ existingPlanet: 'vyctor_v', existingSide: 'EAST', newPlanetPrintedSide: 'WEST' }),
      ),
    ).toEqual({ existingEnginePlanetId: 'vyctor_v', existingPrintedSide: 'EAST', newPrintedSide: 'WEST' })
  })

  it('prefers the current spelling when a server somehow sends both', () => {
    expect(
      placePlanetAttachmentSides(
        place({
          existingPlanet: 'vyctor_v',
          existingPlanetPrintedSide: 'NORTH',
          existingSide: 'SOUTH',
          newPlanetPrintedSide: 'WEST',
        }),
      )?.existingPrintedSide,
    ).toBe('NORTH')
  })

  it('is null for the empty-map candidate and for an attachment carrying NEITHER spelling', () => {
    expect(placePlanetAttachmentSides(place(null))).toBeNull()
    // A hypothetical third rename: report absence, never a side invented from the other component.
    expect(
      placePlanetAttachmentSides(place({ existingPlanet: 'vyctor_v', newPlanetPrintedSide: 'WEST' })),
    ).toBeNull()
  })
})

// ── matchStartingForces (Iteration 7, Stream C, doc 05 §4/§7) ────────────────────────────────

describe('matchStartingForces', () => {
  const psf = (unitAreaIndexes: number[], transportRoute: number) =>
    cmd({ '@type': 'PlaceStartingForces', player: 'p1', unitAreaIndexes, transportRoute })
  const draftOf = (unitAreaIndexes: number[], transportRoute: number) =>
    psf(unitAreaIndexes, transportRoute) as unknown as PlaceStartingForces

  it('matches the one legal candidate that is EXACTLY equal to the draft', () => {
    const legal = [psf([0, 1, 2], 7), psf([1, 0, 2], 7)]
    const m = matchStartingForces(legal, { draft: draftOf([0, 1, 2], 7) })
    expect(m.candidates).toEqual([legal[0]])
  })

  it('a PERMUTATION of the same multiset does NOT match — order-sensitive equality', () => {
    const legal = [psf([1, 0, 2], 7)] // same numbers, different order than the draft below
    const m = matchStartingForces(legal, { draft: draftOf([0, 1, 2], 7) })
    expect(m.candidates).toEqual([])
  })

  it('a differing transportRoute ⇒ empty', () => {
    const legal = [psf([0, 1, 2], 8)]
    const m = matchStartingForces(legal, { draft: draftOf([0, 1, 2], 7) })
    expect(m.candidates).toEqual([])
  })

  it('a wrong unitAreaIndexes LENGTH ⇒ empty', () => {
    const legal = [psf([0, 1], 7)]
    const m = matchStartingForces(legal, { draft: draftOf([0, 1, 2], 7) })
    expect(m.candidates).toEqual([])
  })

  it('ignores non-PlaceStartingForces commands in the legal set', () => {
    const legal = [cmd({ '@type': 'MoveUnit', player: 'p1' })]
    const m = matchStartingForces(legal, { draft: draftOf([0, 1, 2], 7) })
    expect(m.candidates).toEqual([])
  })

  it('needsConfirm is true — PlaceStartingForces declares an editable aspect', () => {
    const legal = [psf([0, 1, 2], 7)]
    const m = matchStartingForces(legal, { draft: draftOf([0, 1, 2], 7) })
    expect(m.needsConfirm).toBe(true)
  })
})

// ── Setup: PlaceZAxisRoute (Iteration 7, Stream B, doc 04 §3 — milestone B.7) ─────────────────
// Own describe blocks, own `pzr` helper — appended per this file's own header note above.

const pzr = (majorPlanet: string, majorSide: string, minorPlanet: string, minorSide: string) =>
  cmd({
    '@type': 'PlaceZAxisRoute',
    player: 'p1',
    majorEnd: { planet: majorPlanet, side: majorSide },
    minorEnd: { planet: minorPlanet, side: minorSide },
  })

describe('matchPlaceZAxisRouteMajor', () => {
  const index = makeIndex()

  it('selects every candidate sharing that major end', () => {
    const legal = [
      pzr('tarsonis', 'SOUTH', 'vyctor_v', 'EAST'),
      pzr('tarsonis', 'SOUTH', 'braken', 'WEST'),
      pzr('braken', 'NORTH', 'vyctor_v', 'EAST'), // a different major end
    ]
    const m = matchPlaceZAxisRouteMajor(legal, index, { uiPlanetId: 'tarsonis', direction: 'D' })
    expect(m.candidates).toHaveLength(2)
    expect(m.needsConfirm).toBe(false)
  })

  it('does not match when the direction differs (same planet, wrong stub)', () => {
    const legal = [pzr('tarsonis', 'NORTH', 'vyctor_v', 'EAST')]
    const m = matchPlaceZAxisRouteMajor(legal, index, { uiPlanetId: 'tarsonis', direction: 'D' })
    expect(m.candidates).toHaveLength(0)
  })

  it('an unknown ui planet id yields zero candidates rather than throwing', () => {
    const legal = [pzr('tarsonis', 'SOUTH', 'vyctor_v', 'EAST')]
    const m = matchPlaceZAxisRouteMajor(legal, index, { uiPlanetId: 'not-a-planet', direction: 'D' })
    expect(m.candidates).toHaveLength(0)
  })

  // ── the #36-shaped asymmetry trap, one field over (see this section's own header note) ──────
  it('a planet that is ONLY ever a MINOR end in the legal set never matches as a major endpoint', () => {
    // vyctorv appears exclusively as a minorEnd below — a legal set that genuinely omits any
    // candidate naming it as a majorEnd (doc 04 §6's instruction: assert against the DATA, not a
    // client-side same-planet/role check).
    const legal = [
      pzr('tarsonis', 'SOUTH', 'vyctor_v', 'EAST'),
      pzr('braken', 'NORTH', 'vyctor_v', 'EAST'),
    ]
    const m = matchPlaceZAxisRouteMajor(legal, index, { uiPlanetId: 'vyctorv', direction: 'R' })
    expect(m.candidates).toHaveLength(0)
  })
})

describe('matchPlaceZAxisRouteMinor', () => {
  const index = makeIndex()
  const major = { uiPlanetId: 'tarsonis', direction: 'D' as const }

  it('narrows to exactly ONE candidate for a full (major, minor) pair', () => {
    const legal = [
      pzr('tarsonis', 'SOUTH', 'vyctor_v', 'EAST'),
      pzr('tarsonis', 'SOUTH', 'braken', 'WEST'),
    ]
    const m = matchPlaceZAxisRouteMinor(legal, index, {
      major,
      minor: { uiPlanetId: 'vyctorv', direction: 'R' },
    })
    expect(m.candidates).toHaveLength(1)
    expect((m.candidates[0] as { minorEnd: { planet: string } }).minorEnd.planet).toBe('vyctor_v')
  })

  it('does not match a minor end belonging to a DIFFERENT major end', () => {
    const legal = [pzr('braken', 'NORTH', 'vyctor_v', 'EAST')]
    const m = matchPlaceZAxisRouteMinor(legal, index, {
      major,
      minor: { uiPlanetId: 'vyctorv', direction: 'R' },
    })
    expect(m.candidates).toHaveLength(0)
  })

  it('an unknown ui planet id (major or minor) yields zero candidates rather than throwing', () => {
    const legal = [pzr('tarsonis', 'SOUTH', 'vyctor_v', 'EAST')]
    const m = matchPlaceZAxisRouteMinor(legal, index, {
      major: { uiPlanetId: 'not-a-planet', direction: 'D' },
      minor: { uiPlanetId: 'vyctorv', direction: 'R' },
    })
    expect(m.candidates).toHaveLength(0)
  })

  // ── GAL-BG-110: a minor end on the major end's own planet, asserted against data that omits it,
  // never against a client-side same-planet check (doc 04 §6's explicit instruction). ───────────
  it("a minor end on the major end's own planet never appears, because the server never offers one", () => {
    const legal = [
      pzr('tarsonis', 'SOUTH', 'vyctor_v', 'EAST'),
      pzr('tarsonis', 'SOUTH', 'braken', 'WEST'),
      // NOTE: no `pzr('tarsonis', 'SOUTH', 'tarsonis', ...)` — GAL-BG-110 means the server never
      // generates one; there is nothing here for the matcher to (correctly) reject.
    ]
    const m = matchPlaceZAxisRouteMinor(legal, index, {
      major,
      minor: { uiPlanetId: 'tarsonis', direction: 'D' },
    })
    expect(m.candidates).toHaveLength(0)
  })

  // ── the #36-shaped asymmetry trap, one field over ────────────────────────────────────────────
  it('a planet that is the MAJOR end of an unrelated candidate never leaks in as a minor match', () => {
    const legal = [
      pzr('tarsonis', 'SOUTH', 'vyctor_v', 'EAST'),
      // braken is a MAJOR end of its OWN candidate — never offered as tarsonis's minor end.
      pzr('braken', 'NORTH', 'halcyon', 'SOUTH'),
    ]
    const m = matchPlaceZAxisRouteMinor(legal, index, {
      major,
      minor: { uiPlanetId: 'braken', direction: 'L' },
    })
    expect(m.candidates).toHaveLength(0)
  })

  it('resolving a >1-candidate result is the CALLER\'s cue to open the chooser (not this matcher\'s job)', () => {
    // Two structurally-identical duplicate candidates (shouldn't happen server-side, since
    // (majorEnd, minorEnd) is the command's whole identity — doc 04 §3) still both surface here;
    // this matcher does not itself decide 1-vs-many, it only filters.
    const legal = [
      pzr('tarsonis', 'SOUTH', 'vyctor_v', 'EAST'),
      pzr('tarsonis', 'SOUTH', 'vyctor_v', 'EAST'),
    ]
    const m = matchPlaceZAxisRouteMinor(legal, index, {
      major,
      minor: { uiPlanetId: 'vyctorv', direction: 'R' },
    })
    expect(m.candidates).toHaveLength(2)
  })
})

// ── Battle: the eleven turn-1/2/3/4/5/6 commands (Iteration 9, milestone A.2, doc 01 §B) ─────
// Own import line, own describe blocks — appended per this file's append-only rule while other
// streams append theirs. Nothing above this line is touched.
import { combatUnitId } from './projection/projectBattle'
import {
  matchAssignSupport,
  matchBattleConfirm,
  matchPairSkirmish,
  matchPlaceCombatCard,
  matchResolveSkirmish,
  matchUnassignSupport,
  matchUnpairSkirmish,
  matchUnplaceCombatCard,
} from './commandBridge'

/** A tiny `order` stand-in — none of the battle matchers filter on it (§ header of the section
 *  they belong to: every legal command in `legal` is already scoped to the right order by the
 *  server), so its exact shape is irrelevant to every test below. */
const anyOrder = { owner: 'raynor', type: 'BUILD' as const, special: false, index: 0 }

/** `ProjectionIndex.battle`, built the same way `projectBattle.ts` builds it — one entry per unit,
 *  keyed by `combatUnitId`, never hand-parsed. */
function battleIndexOf(units: UnitId[]): NonNullable<ProjectionIndex['battle']> {
  const unitIdByCombatUnitId = new Map<string, UnitId>()
  for (const id of units) unitIdByCombatUnitId.set(combatUnitId(id), id)
  return { unitIdByCombatUnitId }
}

describe('matchPairSkirmish', () => {
  const attackerUnit = { owner: 'raynor', type: 'marine', index: 0 }
  const defenderUnit = { owner: 'mengsk', type: 'zergling', index: 0 }
  const otherDefender = { owner: 'mengsk', type: 'zergling', index: 1 }
  const index = makeIndex({ battle: battleIndexOf([attackerUnit, defenderUnit, otherDefender]) })

  const pair = (attacker: UnitId, defender: UnitId) =>
    cmd({ '@type': 'PairSkirmish', player: 'raynor', order: anyOrder, attackerUnit: attacker, defenderUnit: defender })

  it('selects the legal PairSkirmish naming exactly these two units — referential identity, never constructed', () => {
    const legal = [pair(attackerUnit, otherDefender), pair(attackerUnit, defenderUnit)]
    const m = matchPairSkirmish(legal, index, {
      attackerUnit: combatUnitId(attackerUnit),
      defenderUnit: combatUnitId(defenderUnit),
    })
    expect(m.candidates).toHaveLength(1)
    // The load-bearing assertion: the SAME object reference already in `legal`, not a deep-equal
    // lookalike a matcher could have hand-assembled from the gesture's two ids.
    expect(m.candidates[0]).toBe(legal[1])
    expect(m.needsConfirm).toBe(false)
  })

  it('an unresolvable attacker id (unknown to the index) yields zero candidates, never a throw', () => {
    const legal = [pair(attackerUnit, defenderUnit)]
    const m = matchPairSkirmish(legal, index, { attackerUnit: 'bu-nobody|ghost|9', defenderUnit: combatUnitId(defenderUnit) })
    expect(m.candidates).toHaveLength(0)
  })

  it('no battle projected at all (index.battle undefined) degrades to zero candidates', () => {
    const noBattle = makeIndex()
    const legal = [pair(attackerUnit, defenderUnit)]
    const m = matchPairSkirmish(legal, noBattle, {
      attackerUnit: combatUnitId(attackerUnit),
      defenderUnit: combatUnitId(defenderUnit),
    })
    expect(m.candidates).toHaveLength(0)
  })

  it('two units the server declines to pair (Assist unit, already front-line, …) is a real zero, not an error', () => {
    const legal = [pair(attackerUnit, otherDefender)] // legal only offers the OTHER pairing
    const m = matchPairSkirmish(legal, index, {
      attackerUnit: combatUnitId(attackerUnit),
      defenderUnit: combatUnitId(defenderUnit),
    })
    expect(m.candidates).toHaveLength(0)
  })
})

describe('matchUnpairSkirmish', () => {
  const unpair = (skirmishIndex: number) =>
    cmd({ '@type': 'UnpairSkirmish', player: 'raynor', order: anyOrder, skirmishIndex })

  it('selects the legal UnpairSkirmish for that row — referential identity', () => {
    const legal = [unpair(0), unpair(1)]
    const m = matchUnpairSkirmish(legal, { skirmishIndex: 1 })
    expect(m.candidates).toHaveLength(1)
    expect(m.candidates[0]).toBe(legal[1])
    expect(m.needsConfirm).toBe(false)
  })

  it('a padded, still-empty row (no Skirmish behind it yet) simply has nothing in legal to select', () => {
    const legal = [unpair(0)]
    const m = matchUnpairSkirmish(legal, { skirmishIndex: 3 })
    expect(m.candidates).toHaveLength(0)
  })
})

describe('matchAssignSupport', () => {
  const supportingUnit = { owner: 'raynor', type: 'marine', index: 2 }
  const otherUnit = { owner: 'raynor', type: 'marine', index: 3 }
  const index = makeIndex({ battle: battleIndexOf([supportingUnit, otherUnit]) })

  const assign = (unit: UnitId, skirmishIndex: number) =>
    cmd({ '@type': 'AssignSupport', player: 'raynor', order: anyOrder, supportingUnit: unit, skirmishIndex })

  it('selects the legal AssignSupport naming this unit and row — referential identity', () => {
    const legal = [assign(supportingUnit, 0), assign(supportingUnit, 1), assign(otherUnit, 1)]
    const m = matchAssignSupport(legal, index, { supportingUnit: combatUnitId(supportingUnit), skirmishIndex: 1 })
    expect(m.candidates).toHaveLength(1)
    expect(m.candidates[0]).toBe(legal[1])
    expect(m.needsConfirm).toBe(false)
  })

  it('an unresolvable unit id yields zero candidates', () => {
    const legal = [assign(supportingUnit, 0)]
    const m = matchAssignSupport(legal, index, { supportingUnit: 'bu-nobody|ghost|9', skirmishIndex: 0 })
    expect(m.candidates).toHaveLength(0)
  })

  it('no battle projected degrades to zero candidates rather than throwing', () => {
    const legal = [assign(supportingUnit, 0)]
    const m = matchAssignSupport(legal, makeIndex(), { supportingUnit: combatUnitId(supportingUnit), skirmishIndex: 0 })
    expect(m.candidates).toHaveLength(0)
  })
})

describe('matchUnassignSupport', () => {
  const supportingUnit = { owner: 'raynor', type: 'marine', index: 2 }
  const otherUnit = { owner: 'raynor', type: 'marine', index: 3 }
  const index = makeIndex({ battle: battleIndexOf([supportingUnit, otherUnit]) })

  const unassign = (unit: UnitId) =>
    cmd({ '@type': 'UnassignSupport', player: 'raynor', order: anyOrder, supportingUnit: unit })

  it('selects the legal UnassignSupport naming this unit — referential identity', () => {
    const legal = [unassign(otherUnit), unassign(supportingUnit)]
    const m = matchUnassignSupport(legal, index, { supportingUnit: combatUnitId(supportingUnit) })
    expect(m.candidates).toHaveLength(1)
    expect(m.candidates[0]).toBe(legal[1])
    expect(m.needsConfirm).toBe(false)
  })

  it('an unresolvable unit id yields zero candidates', () => {
    const legal = [unassign(supportingUnit)]
    const m = matchUnassignSupport(legal, index, { supportingUnit: 'bu-nobody|ghost|9' })
    expect(m.candidates).toHaveLength(0)
  })
})

describe('matchPlaceCombatCard', () => {
  const standard = (skirmishIndex: number, card: number) =>
    cmd({ '@type': 'PlaceStandardCard', player: 'raynor', order: anyOrder, skirmishIndex, card })
  const reinforcement = (skirmishIndex: number, card: number) =>
    cmd({ '@type': 'PlaceReinforcementCard', player: 'raynor', order: anyOrder, skirmishIndex, card })

  it('slot STANDARD selects the legal PlaceStandardCard — referential identity', () => {
    const legal = [standard(0, 101), reinforcement(0, 101)] // same (skirmishIndex, card) both ways
    const m = matchPlaceCombatCard(legal, { skirmishIndex: 0, card: 101, slot: 'STANDARD' })
    expect(m.candidates).toHaveLength(1)
    expect(m.candidates[0]).toBe(legal[0])
    expect(m.needsConfirm).toBe(false)
  })

  it('slot REINFORCEMENT selects the legal PlaceReinforcementCard, never the STANDARD sibling', () => {
    const legal = [standard(0, 101), reinforcement(0, 101)]
    const m = matchPlaceCombatCard(legal, { skirmishIndex: 0, card: 101, slot: 'REINFORCEMENT' })
    expect(m.candidates).toHaveLength(1)
    expect(m.candidates[0]).toBe(legal[1])
  })

  it('a differing card id ⇒ empty, for either slot', () => {
    const legal = [standard(0, 101)]
    expect(matchPlaceCombatCard(legal, { skirmishIndex: 0, card: 999, slot: 'STANDARD' }).candidates).toHaveLength(0)
  })

  // doc 01 §B.5 / this file's own header fact 1: legal in TWO contexts (BattleDecider.java:
  // 2661-2697 — ordinary PLACE_COMBAT_CARDS, or a step-7 Cancel-replacement), and this matcher is
  // deliberately NOT keyed on step, so it selects correctly in either without knowing which.
  it('matches regardless of which BattleDecider context legal is offering the command from (no step gate)', () => {
    const legal = [standard(2, 55)]
    const m = matchPlaceCombatCard(legal, { skirmishIndex: 2, card: 55, slot: 'STANDARD' })
    expect(m.candidates[0]).toBe(legal[0])
  })
})

describe('matchUnplaceCombatCard', () => {
  const unplace = (skirmishIndex: number, slot: 'STANDARD' | 'REINFORCEMENT') =>
    cmd({ '@type': 'UnplaceCombatCard', player: 'raynor', order: anyOrder, skirmishIndex, slot })

  it('selects the legal UnplaceCombatCard for that row and slot — referential identity', () => {
    const legal = [unplace(0, 'STANDARD'), unplace(0, 'REINFORCEMENT')]
    const m = matchUnplaceCombatCard(legal, { skirmishIndex: 0, slot: 'REINFORCEMENT' })
    expect(m.candidates).toHaveLength(1)
    expect(m.candidates[0]).toBe(legal[1])
    expect(m.needsConfirm).toBe(false)
  })

  it('a differing skirmishIndex ⇒ empty', () => {
    const legal = [unplace(0, 'STANDARD')]
    expect(matchUnplaceCombatCard(legal, { skirmishIndex: 1, slot: 'STANDARD' }).candidates).toHaveLength(0)
  })
})

describe('matchBattleConfirm', () => {
  const confirm = (type: 'ConfirmArrangement' | 'ConfirmSupport' | 'ConfirmCardPlacement') =>
    cmd({ '@type': type, player: 'raynor', order: anyOrder })

  it('ESTABLISH_SKIRMISHES selects the legal ConfirmArrangement — referential identity', () => {
    const legal = [confirm('ConfirmArrangement')]
    const m = matchBattleConfirm(legal, 'ESTABLISH_SKIRMISHES')
    expect(m.candidates).toHaveLength(1)
    expect(m.candidates[0]).toBe(legal[0])
    expect(m.needsConfirm).toBe(false)
  })

  it('ASSIGN_SUPPORT selects the legal ConfirmSupport — referential identity', () => {
    const legal = [confirm('ConfirmSupport')]
    const m = matchBattleConfirm(legal, 'ASSIGN_SUPPORT')
    expect(m.candidates[0]).toBe(legal[0])
  })

  it('PLACE_COMBAT_CARDS selects the legal ConfirmCardPlacement — referential identity', () => {
    const legal = [confirm('ConfirmCardPlacement')]
    const m = matchBattleConfirm(legal, 'PLACE_COMBAT_CARDS')
    expect(m.candidates[0]).toBe(legal[0])
  })

  it('the incomplete-phase case: Confirm simply absent from legal ⇒ empty, not a rule evaluated here', () => {
    const m = matchBattleConfirm([], 'ESTABLISH_SKIRMISHES')
    expect(m.candidates).toHaveLength(0)
  })

  // The defensive step-gate (this file's own header note): a stale `legal` snapshot carrying a
  // Confirm meant for a DIFFERENT step must not leak through just because it is present.
  it('a step outside the three battle-Confirm steps never matches, even if legal (stale reseed) still carries one', () => {
    const legal = [confirm('ConfirmArrangement')]
    const m = matchBattleConfirm(legal, 'RESOLVE_SKIRMISHES')
    expect(m.candidates).toHaveLength(0)
  })

  it('the wrong Confirm type for the given step never matches, even though both are "a Confirm"', () => {
    const legal = [confirm('ConfirmSupport')] // offered for ASSIGN_SUPPORT, not this step
    const m = matchBattleConfirm(legal, 'ESTABLISH_SKIRMISHES')
    expect(m.candidates).toHaveLength(0)
  })
})

describe('matchResolveSkirmish', () => {
  const resolve = (skirmishIndex: number) =>
    cmd({ '@type': 'ResolveSkirmish', player: 'raynor', order: anyOrder, skirmishIndex })

  it('selects the legal ResolveSkirmish for that row — referential identity', () => {
    const legal = [resolve(0), resolve(1)]
    const m = matchResolveSkirmish(legal, { skirmishIndex: 1 })
    expect(m.candidates).toHaveLength(1)
    expect(m.candidates[0]).toBe(legal[1])
    expect(m.needsConfirm).toBe(false)
  })

  // doc 01 §C.5 / this file's own header fact 2: BattleDecider.java:1188-1190 refuses
  // ResolveSkirmish outright while frame.resolvingSkirmish().isPresent() (SkirmishResolutionPending)
  // — simulated here the only way a pure matcher CAN observe it: `legal` simply omits the command.
  // No `pending`-aware branch exists in matchResolveSkirmish; this plain presence filter already
  // degrades correctly on its own.
  it('while a resolution is pending, legal simply omits ResolveSkirmish for that row ⇒ zero candidates', () => {
    // Row 2 has a pending decision (SkirmishResolutionPending) — the server never re-offers a
    // ResolveSkirmish for it until the decision is made, so `legal` names only the OTHER row.
    const legal = [resolve(0)]
    const m = matchResolveSkirmish(legal, { skirmishIndex: 2 })
    expect(m.candidates).toHaveLength(0)
  })
})

describe('commandTypeNeedsConfirm — the eleven in-scope battle types (doc 01 §B.2, A.2 tripwire)', () => {
  const IN_SCOPE_BATTLE_TYPES = [
    'PairSkirmish',
    'UnpairSkirmish',
    'ConfirmArrangement',
    'AssignSupport',
    'UnassignSupport',
    'ConfirmSupport',
    'PlaceStandardCard',
    'PlaceReinforcementCard',
    'UnplaceCombatCard',
    'ConfirmCardPlacement',
    'ResolveSkirmish',
  ] as const

  it.each(IN_SCOPE_BATTLE_TYPES.map((t) => [t] as const))(
    '%s carries no editable aspect in the REAL production COMMAND_SPECS today',
    (type) => {
      // Reads `sc-console/core`'s actual `COMMAND_SPECS` (via `commandTypeNeedsConfirm`, imported
      // at the top of this file) — not a hand-built fixture. If `catalogOfCommands.ts` ever grows
      // an `editable` aspect for one of these eleven types, THIS assertion flips from false to true
      // and fails — the tripwire doc 02's A.2 acceptance row asks for, so the confirm mailbox does
      // not silently stay closed for a battle command that starts needing it.
      expect(commandTypeNeedsConfirm(type)).toBe(false)
    },
  )
})

// ── Battle: step 2's Pass, and the stall allowlist (Iteration 10, milestones S.2/S.4) ─────────
// APPEND-ONLY section — own import block, own describe blocks, nothing above this line touched.

import { ALL_COMMAND_TYPES } from 'sc-console/core'
import type { CommandType } from 'sc-console/core'
import {
  PANEL_BATTLE_COMMANDS,
  VIEWPORT_DRIVEN_BATTLE_COMMANDS,
  matchPassStartOfBattleAbilities,
  undrivenBattleCommands,
} from './commandBridge'
import { COMMANDS_AREA_TIERS, EXCLUDED_COMMAND_TYPES } from './commandsArea'

describe('matchPassStartOfBattleAbilities (S.4) — step 2, the command without which no battle starts', () => {
  const pass = cmd({ '@type': 'PassStartOfBattleAbilities', player: 'raynor', order: anyOrder })

  it('selects the legal PassStartOfBattleAbilities — referential identity, never a construction', () => {
    const legal = [cmd({ '@type': 'ResolveSkirmish', player: 'raynor', order: anyOrder, skirmishIndex: 0 }), pass]
    const m = matchPassStartOfBattleAbilities(legal)
    expect(m.candidates).toHaveLength(1)
    // `toBe`, not `toEqual`: a constructed lookalike would pass a deep-equality check.
    expect(m.candidates[0]).toBe(legal[1])
  })

  it('carries no editable aspect — the confirm mailbox is never involved', () => {
    expect(matchPassStartOfBattleAbilities([pass]).needsConfirm).toBe(false)
    // The tripwire half, read against the REAL production COMMAND_SPECS: if
    // `catalogOfCommands.ts` ever gives this command an `editable` aspect, this flips and fails
    // loudly rather than silently skipping the console's editor.
    expect(commandTypeNeedsConfirm('PassStartOfBattleAbilities')).toBe(false)
  })

  it("the other side's turn is indistinguishable from 'no candidates', and that is the contract (D1)", () => {
    // `legalPassStartOfBattleAbilities` (LegalCommandGenerator.java:1011) offers the command only
    // while `openAwaitedBattleFrame` names THIS seat; `decidePassStartOfBattleAbilities`
    // (BattleDecider.java:236-246) refuses anyone else via `currentAwaitedStep`'s `NotYourTurn`
    // guard. So a seat that is not awaited simply sees an empty match — no branch here asks why.
    expect(matchPassStartOfBattleAbilities([]).candidates).toHaveLength(0)
  })
})

describe('the battle-command allowlists (S.2) — the drift alarm', () => {
  /** `commandsArea.ts`'s own set of `BattleFrame` exclusions — 35 battle command types (the
   *  original 25, plus the 10 the engine's Brood War expansion adds), derived from that file
   *  rather than re-listed here, so the two tables cannot silently disagree. That file already has
   *  its own alarm against `ALL_COMMAND_TYPES`, which makes this a two-link chain a new upstream
   *  battle command cannot slip through — and this is exactly the link that caught the Brood War
   *  ten. */
  const BATTLE_TYPES = new Set(
    Object.entries(EXCLUDED_COMMAND_TYPES)
      .filter(([, reason]) => reason.startsWith('BattleFrame'))
      .map(([type]) => type),
  )

  it('finds the battle exclusions to compare against (the derivation itself is not vacuous)', () => {
    expect(BATTLE_TYPES.size).toBe(35)
  })

  it('driven ∪ console-only EQUALS commandsArea.ts’s battle exclusions — no gaps, no strays', () => {
    const classified = new Set([
      ...VIEWPORT_DRIVEN_BATTLE_COMMANDS,
      ...Object.keys(PANEL_BATTLE_COMMANDS),
    ])
    // Both directions, so a battle command added upstream (missing here) and a stale/typo entry
    // (present here, unknown there) each fail with a readable diff.
    expect([...classified].sort()).toEqual([...BATTLE_TYPES].sort())
  })

  it('the two tables are disjoint — no type is both driven here and delegated elsewhere', () => {
    for (const type of VIEWPORT_DRIVEN_BATTLE_COMMANDS) {
      expect(Object.prototype.hasOwnProperty.call(PANEL_BATTLE_COMMANDS, type), type).toBe(false)
    }
  })

  it('every entry in both tables is a REAL command type in ALL_COMMAND_TYPES', () => {
    const all = new Set<string>(ALL_COMMAND_TYPES as readonly CommandType[])
    for (const type of [...VIEWPORT_DRIVEN_BATTLE_COMMANDS, ...Object.keys(PANEL_BATTLE_COMMANDS)]) {
      expect(all.has(type), `${type} is not a real command type`).toBe(true)
    }
  })

  it('Retreat is VIEWPORT-DRIVEN as of R.1, and nothing is delegated to the map any more', () => {
    // ⚠ CORRECTION (Iteration 10, R.1). This test used to assert the opposite — that `Retreat` was
    // the ONE `where: 'map'` row — on the grounds that a retreat's destination is chosen spatially
    // and the viewport occludes the map. The occlusion is unchanged; what changed is that the
    // viewport now asks the destination question itself, from `legal`, via
    // `matchRetreatDestinations` + the shipped `CommandChooser` + the shipped `RetreatPicker`
    // (`hud/combat/CombatRetreatPrompt.tsx`). The stall banner and that prompt render on the SAME
    // surface under the SAME condition, so a `where: 'map'` row would have told the player to leave
    // for a surface he no longer needs, right beside a working button.
    expect(VIEWPORT_DRIVEN_BATTLE_COMMANDS.has('Retreat')).toBe(true)
    expect(Object.prototype.hasOwnProperty.call(PANEL_BATTLE_COMMANDS, 'Retreat')).toBe(false)
    const mapDelegated = Object.entries(PANEL_BATTLE_COMMANDS)
      .filter(([, v]) => v.where === 'map')
      .map(([type]) => type)
    expect(mapDelegated).toEqual([])
  })

  it('a legal Retreat therefore never lights the stall banner', () => {
    // The end-to-end consequence of the row above, asserted through the function the bar calls
    // rather than through the table it reads — so a future re-classification cannot pass this test
    // while still printing "use the map" on screen.
    const retreat = cmd({
      '@type': 'Retreat',
      player: 'raynor',
      order: anyOrder,
      units: [u('marine', 0)],
      route: null,
      destAreaIndex: 2,
    })
    expect(undrivenBattleCommands([retreat])).toEqual([])
  })
})

describe('undrivenBattleCommands (S.2) — a set difference over server output, never a rule', () => {
  const splash = cmd({ '@type': 'ChooseSplashCasualty', player: 'raynor', order: anyOrder, target: {} })
  const resolve = cmd({ '@type': 'ResolveSkirmish', player: 'raynor', order: anyOrder, skirmishIndex: 0 })
  const pass = cmd({ '@type': 'PassStartOfBattleAbilities', player: 'raynor', order: anyOrder })

  it('a legal ChooseSplashCasualty the viewport cannot issue is reported, by name and in words', () => {
    const rows = undrivenBattleCommands([splash])
    expect(rows.map((r) => r.type)).toEqual(['ChooseSplashCasualty'])
    expect(rows[0]!.label).toBe('choose a splash casualty')
    expect(rows[0]!.where).toBe('panel')
  })

  it('commands the viewport DOES drive are never reported', () => {
    expect(undrivenBattleCommands([resolve, pass])).toEqual([])
  })

  it('ordinary non-battle commands never light the banner', () => {
    const legal = [
      cmd({ '@type': 'PassMobilizeStep', player: 'raynor', order: anyOrder }),
      cmd({ '@type': 'DeclineEventCards', player: 'raynor' }),
      cmd({ '@type': 'MoveUnit', player: 'raynor', order: anyOrder, unit: {}, destAreaIndex: 0 }),
    ]
    expect(undrivenBattleCommands(legal)).toEqual([])
  })

  // ⚠ H17: the whole point. Step 8 has `frame.pending === null` throughout
  // (`autoTransitionSplash` returns `List.of()` and waits, BattleDecider.java:528-539), so a
  // pending-keyed banner would read "nothing pending". This function never sees `pending` at all.
  it('reads ONLY legal: an empty legal is [] regardless of step, pending or awaiting', () => {
    expect(undrivenBattleCommands([])).toEqual([])
    // There is no second parameter to pass a step/pending/awaiting through — asserted structurally.
    expect(undrivenBattleCommands.length).toBe(1)
  })

  it('de-duplicates by type and preserves legal’s own order', () => {
    // ⚠ CORRECTION (this task). This fixture used to be two `WithdrawCloakedUnit`s — that command
    // moved to `VIEWPORT_DRIVEN_BATTLE_COMMANDS` this task (see the allowlist describe block below),
    // so it is no longer an `undrivenBattleCommands` row at all and would silently make this test
    // vacuous for its own `splash` half. `PlaceCombatCardFromDeck` is still genuinely console-only
    // (Step 6's from-deck placement) and exercises the identical de-dup path.
    const fromDeck1 = cmd({ '@type': 'PlaceCombatCardFromDeck', player: 'raynor', order: anyOrder, skirmishIndex: 0 })
    const fromDeck2 = cmd({ '@type': 'PlaceCombatCardFromDeck', player: 'raynor', order: anyOrder, skirmishIndex: 1 })
    const rows = undrivenBattleCommands([fromDeck1, splash, fromDeck2])
    expect(rows.map((r) => r.type)).toEqual(['PlaceCombatCardFromDeck', 'ChooseSplashCasualty'])
  })

  // The RUNTIME half of the drift alarm (the compile-time half is the describe block above). A
  // command type no table in this repo has ever seen degrades toward SAYING SO, never toward
  // silence — the opposite of the blank-bar failure this whole milestone exists to remove.
  it('an entirely unknown command type is reported by its bare name, not silently swallowed', () => {
    const rows = undrivenBattleCommands([cmd({ '@type': 'ChooseWhateverComesNext', player: 'raynor' })])
    expect(rows).toEqual([{ type: 'ChooseWhateverComesNext', label: 'ChooseWhateverComesNext', where: 'panel' }])
  })

  it('a known-but-non-battle type is NOT treated as unknown (arm 3 vs arm 4)', () => {
    // `UseDoubleTime` lives in COMMANDS_AREA_TIERS, not in EXCLUDED_COMMAND_TYPES — both tables are
    // consulted, so the Tier-2 half cannot leak into the banner either.
    expect(Object.prototype.hasOwnProperty.call(COMMANDS_AREA_TIERS, 'UseDoubleTime')).toBe(true)
    expect(undrivenBattleCommands([cmd({ '@type': 'UseDoubleTime', player: 'raynor', order: anyOrder })])).toEqual([])
  })
})

// ── Battle: the step-7/8 UNIT choosers (Iteration 10, milestones C.2/C.1/C.3) ──────────────────
// Own import line, own describe blocks — appended per this file's append-only rule. Nothing above
// this line is touched. Fixtures are local, per this file's own "no cross-file test dependency"
// convention.
import {
  COMBAT_CHOICE_COMMAND_TYPES,
  combatChoiceCandidateIds,
  combatChoiceCommandsByUnit,
  matchCombatChoice,
} from './commandBridge'

/** The resolving skirmish's cast. `FRONT_*` are the two front-line units; `SUP_*` the supporters;
 *  `STAGED` is a unit in NO skirmish at all — only a battle-scoped `ChooseSplashCasualty` can ever
 *  name it, which is exactly what makes it worth having. */
const FRONT_ATT: UnitId = { owner: 'raynor', type: 'terran_marine', index: 1 }
const FRONT_DEF: UnitId = { owner: 'mengsk', type: 'zerg_zergling', index: 2 }
const SUP_DEF_A: UnitId = { owner: 'mengsk', type: 'zerg_hydralisk', index: 3 }
const SUP_DEF_B: UnitId = { owner: 'mengsk', type: 'zerg_mutalisk', index: 4 }
const STAGED: UnitId = { owner: 'mengsk', type: 'zerg_drone', index: 9 }
const CHOICE_UNITS = [FRONT_ATT, FRONT_DEF, SUP_DEF_A, SUP_DEF_B, STAGED]

const choiceIndex = makeIndex({ battle: battleIndexOf(CHOICE_UNITS) })

const target = (skirmishIndex: number, unit: UnitId) =>
  cmd({ '@type': 'ChooseSkirmishTarget', player: 'mengsk', order: anyOrder, skirmishIndex, target: unit })
const endOfDestroy = (skirmishIndex: number, unit: UnitId) =>
  cmd({
    '@type': 'ChooseEndOfDestroyUnitsCasualty',
    player: 'mengsk',
    order: anyOrder,
    skirmishIndex,
    target: unit,
  })
const splash = (unit: UnitId) =>
  cmd({ '@type': 'ChooseSplashCasualty', player: 'mengsk', order: anyOrder, target: unit })

describe('combatChoiceCandidateIds / matchCombatChoice (C.2) — one derivation, three commands', () => {
  it('ChooseSkirmishTarget: the candidate set is exactly the units the server enumerated', () => {
    const legal = [target(2, SUP_DEF_A), target(2, SUP_DEF_B)]
    expect([...combatChoiceCandidateIds(legal, choiceIndex)]).toEqual([
      combatUnitId(SUP_DEF_A),
      combatUnitId(SUP_DEF_B),
    ])
    // The unit the server did NOT offer is not a candidate, however plausible it looks.
    expect(combatChoiceCandidateIds(legal, choiceIndex).has(combatUnitId(FRONT_DEF))).toBe(false)
  })

  it('clicking a candidate SELECTS the exact object out of legal — toBe, never toEqual', () => {
    const legal = [target(2, SUP_DEF_A), target(2, SUP_DEF_B)]
    const m = matchCombatChoice(legal, choiceIndex, { unit: combatUnitId(SUP_DEF_B) })
    expect(m.candidates).toHaveLength(1)
    // The load-bearing assertion: a constructed lookalike would pass a deep-equality check.
    expect(m.candidates[0]).toBe(legal[1])
    expect(m.needsConfirm).toBe(false)
  })

  it('ChooseEndOfDestroyUnitsCasualty resolves the same way, through the same two functions', () => {
    const legal = [endOfDestroy(2, FRONT_DEF), endOfDestroy(2, SUP_DEF_A)]
    expect([...combatChoiceCandidateIds(legal, choiceIndex)]).toEqual([
      combatUnitId(FRONT_DEF),
      combatUnitId(SUP_DEF_A),
    ])
    const m = matchCombatChoice(legal, choiceIndex, { unit: combatUnitId(FRONT_DEF) })
    expect(m.candidates[0]).toBe(legal[0])
  })

  // ⚠⚠ The owner-vs-actor trap (doc 01 §A.3's box, `PendingBattleDecision.java:45-47`).
  // `awaitingEndOfDestroyChoice` holds the ABILITY OWNER's side; the player who must choose is that
  // side's OPPONENT — and `LegalCommandGenerator.legalChooseEndOfDestroyUnitsCasualties:1337-1374`
  // performs that flip itself before enumerating, then refuses every other seat. So the actor is
  // never derived here; it is read off which seat's `legal` carries the command.
  it('never derives an actor: there is structurally no pending/side/step parameter to derive one from', () => {
    // Arity is the assertion. Both functions take exactly (legal, index) — a third parameter is
    // where an `awaitingEndOfDestroyChoice` read would have to enter, and there isn't one.
    expect(combatChoiceCandidateIds.length).toBe(2)
    expect(combatChoiceCommandsByUnit.length).toBe(2)
    // A legal set carrying ONLY the defender's end-of-destroy commands — the shape the DEFENDER's
    // seat sees when the ATTACKER's Spawn Broodling triggered. The candidates are the defender's
    // own units, and nothing in the input says whose ability it was.
    const defenderSeatLegal = [endOfDestroy(2, FRONT_DEF), endOfDestroy(2, SUP_DEF_B)]
    expect([...combatChoiceCandidateIds(defenderSeatLegal, choiceIndex)]).toEqual([
      combatUnitId(FRONT_DEF),
      combatUnitId(SUP_DEF_B),
    ])
    // And the ability owner's own seat — whose `legal` the generator left empty — gets nothing.
    expect([...combatChoiceCandidateIds([], choiceIndex)]).toEqual([])
  })

  it('ChooseSplashCasualty is battle-scoped: it can name a unit in NO skirmish, and does', () => {
    // `commands.ts:354-357` — the command carries `target` and no `skirmishIndex` at all, and
    // `BattleQuery.splashCasualtyCandidates` is not skirmish-bounded.
    const legal = [splash(STAGED), splash(SUP_DEF_A)]
    expect([...combatChoiceCandidateIds(legal, choiceIndex)]).toEqual([
      combatUnitId(STAGED),
      combatUnitId(SUP_DEF_A),
    ])
    expect(matchCombatChoice(legal, choiceIndex, { unit: combatUnitId(STAGED) }).candidates[0]).toBe(
      legal[0],
    )
  })

  // ⚠⚠ The four facets are CONCURRENT, not alternatives (`PendingBattleDecision.java:14-22`).
  it('TWO facets live at once are BOTH usable, off one legal array, in one pass', () => {
    const legal = [target(2, SUP_DEF_A), endOfDestroy(2, FRONT_DEF)]
    const ids = combatChoiceCandidateIds(legal, choiceIndex)
    expect(ids.has(combatUnitId(SUP_DEF_A))).toBe(true)
    expect(ids.has(combatUnitId(FRONT_DEF))).toBe(true)
    // Each resolves to ITS OWN command, not to the other's and not to a merged one.
    expect(matchCombatChoice(legal, choiceIndex, { unit: combatUnitId(SUP_DEF_A) }).candidates[0]).toBe(
      legal[0],
    )
    expect(matchCombatChoice(legal, choiceIndex, { unit: combatUnitId(FRONT_DEF) }).candidates[0]).toBe(
      legal[1],
    )
  })

  it('one unit named by two concurrent facets yields TWO candidates — the caller opens the chooser', () => {
    // Not an error and not a merge: two genuinely different decisions name the same unit, and the
    // click does not say which. `submitCombatCandidates`' >1 arm answers this by asking.
    const legal = [target(2, SUP_DEF_A), endOfDestroy(2, SUP_DEF_A)]
    const m = matchCombatChoice(legal, choiceIndex, { unit: combatUnitId(SUP_DEF_A) })
    expect(m.candidates).toHaveLength(2)
    expect(m.candidates[0]).toBe(legal[0])
    expect(m.candidates[1]).toBe(legal[1])
  })

  it('the highlighted set and the submit are the SAME predicate, not two equivalent ones', () => {
    // Guide §5.2's invariant, applied to a choice instead of a drop: for EVERY unit the index
    // knows, "is it highlighted" and "does the submit find a candidate" agree — in both directions.
    const legal = [target(2, SUP_DEF_A), splash(STAGED), endOfDestroy(2, FRONT_DEF)]
    const ids = combatChoiceCandidateIds(legal, choiceIndex)
    for (const unit of CHOICE_UNITS) {
      const uiId = combatUnitId(unit)
      const submittable = matchCombatChoice(legal, choiceIndex, { unit: uiId }).candidates.length > 0
      expect(ids.has(uiId), uiId).toBe(submittable)
    }
  })

  it('reads ONLY legal and the id index — a non-choice command is never a candidate', () => {
    const legal = [
      cmd({ '@type': 'ResolveSkirmish', player: 'raynor', order: anyOrder, skirmishIndex: 2 }),
      cmd({ '@type': 'WithdrawCloakedUnit', player: 'mengsk', order: anyOrder, skirmishIndex: 2, destAreaIndex: 1 }),
      cmd({ '@type': 'MoveUnit', player: 'mengsk', order: anyOrder, unit: FRONT_DEF, destAreaIndex: 1 }),
    ]
    expect([...combatChoiceCandidateIds(legal, choiceIndex)]).toEqual([])
  })

  it('an empty legal yields no active choice at all', () => {
    expect([...combatChoiceCandidateIds([], choiceIndex)]).toEqual([])
    expect(matchCombatChoice([], choiceIndex, { unit: combatUnitId(SUP_DEF_A) }).candidates).toHaveLength(0)
  })

  it('a target unknown to the index degrades to ZERO candidates, never a throw (A.2s convention)', () => {
    const ghost: UnitId = { owner: 'nobody', type: 'ghost_unit', index: 99 }
    const legal = [target(2, ghost), target(2, SUP_DEF_A)]
    // The ghost is silently dropped; the resolvable one still works.
    expect([...combatChoiceCandidateIds(legal, choiceIndex)]).toEqual([combatUnitId(SUP_DEF_A)])
    expect(matchCombatChoice(legal, choiceIndex, { unit: combatUnitId(ghost) }).candidates).toHaveLength(0)
  })

  it('no battle projected at all (index.battle undefined) degrades to zero, never a throw', () => {
    const noBattle = makeIndex()
    const legal = [target(2, SUP_DEF_A)]
    expect([...combatChoiceCandidateIds(legal, noBattle)]).toEqual([])
    expect(matchCombatChoice(legal, noBattle, { unit: combatUnitId(SUP_DEF_A) }).candidates).toHaveLength(0)
  })

  it('the returned candidate arrays are the callers own — mutating one cannot corrupt the next read', () => {
    const legal = [target(2, SUP_DEF_A)]
    const first = matchCombatChoice(legal, choiceIndex, { unit: combatUnitId(SUP_DEF_A) })
    first.candidates.length = 0
    expect(
      matchCombatChoice(legal, choiceIndex, { unit: combatUnitId(SUP_DEF_A) }).candidates,
    ).toHaveLength(1)
  })

  it('none of the three carries an editable aspect — the confirm mailbox is never involved', () => {
    // The tripwire half, read against the REAL production COMMAND_SPECS: if `catalogOfCommands.ts`
    // ever gives one of these an `editable` aspect (a future payment-bearing choice), this flips
    // and fails loudly instead of silently skipping the console's editor.
    for (const type of COMBAT_CHOICE_COMMAND_TYPES) {
      expect(commandTypeNeedsConfirm(type as CommandType), type).toBe(false)
    }
  })
})

describe('the chooser types vs. the allowlists (C.2) — the two tables agree about what is driven', () => {
  it('ChooseSkirmishTarget and ChooseEndOfDestroyUnitsCasualty moved to VIEWPORT_DRIVEN', () => {
    // Every candidate either can name is a front-line or supporting unit of the resolving skirmish,
    // i.e. always rendered at a `combatSlots()` position — so the in-scene chooser fully covers
    // them and the stall banner must NOT also send the player to the console.
    expect(VIEWPORT_DRIVEN_BATTLE_COMMANDS.has('ChooseSkirmishTarget')).toBe(true)
    expect(VIEWPORT_DRIVEN_BATTLE_COMMANDS.has('ChooseEndOfDestroyUnitsCasualty')).toBe(true)
    expect(undrivenBattleCommands([target(2, SUP_DEF_A), endOfDestroy(2, FRONT_DEF)])).toEqual([])
  })

  it('ChooseSplashCasualty stays in the banner even though the chooser drives it — deliberately', () => {
    // It is battle-scoped and its candidates can be units in NO skirmish (see the STAGED case
    // above), which the in-scene overlay cannot reach until C.5 makes the staging tiles pickable.
    // Removing the banner row now would leave such a choice with no affordance AND no explanation —
    // the exact silent stall this iteration exists to remove.
    expect(VIEWPORT_DRIVEN_BATTLE_COMMANDS.has('ChooseSplashCasualty')).toBe(false)
    expect(undrivenBattleCommands([splash(STAGED)]).map((r) => r.type)).toEqual(['ChooseSplashCasualty'])
  })

  it('the cloak pair is NOT a unit chooser and is not in the chooser type list (H16s corollary)', () => {
    // The unit is named by the SERVER; the player picks a destination area. Folding it in here
    // would still offer the wrong gesture entirely — H16 holds regardless of which allowlist the
    // pair sits in.
    expect(COMBAT_CHOICE_COMMAND_TYPES).not.toContain('WithdrawCloakedUnit')
    expect(COMBAT_CHOICE_COMMAND_TYPES).not.toContain('DeclineCloakWithdrawal')
    // ⚠ CORRECTION (this task). This used to assert the pair was CONSOLE_ONLY — the maintainer's
    // dead-end report on `awaitingCloakWithdrawal` and the `Retreat` map-pick precedent together
    // mean it now has its own map-pick surface instead, so it moved to VIEWPORT_DRIVEN. It is still
    // not a unit chooser (the two assertions above are unaffected either way).
    expect(VIEWPORT_DRIVEN_BATTLE_COMMANDS.has('WithdrawCloakedUnit')).toBe(true)
    expect(VIEWPORT_DRIVEN_BATTLE_COMMANDS.has('DeclineCloakWithdrawal')).toBe(true)
    expect(Object.prototype.hasOwnProperty.call(PANEL_BATTLE_COMMANDS, 'WithdrawCloakedUnit')).toBe(false)
    expect(Object.prototype.hasOwnProperty.call(PANEL_BATTLE_COMMANDS, 'DeclineCloakWithdrawal')).toBe(false)
  })

  it('a legal WithdrawCloakedUnit/DeclineCloakWithdrawal therefore never lights the stall banner', () => {
    // The end-to-end consequence of the row above, asserted through the function the bar calls —
    // mirrors the identical `Retreat` assertion above this describe block.
    const withdraw = cmd({
      '@type': 'WithdrawCloakedUnit',
      player: 'raynor',
      order: anyOrder,
      skirmishIndex: 0,
      destAreaIndex: 1,
    })
    const decline = cmd({
      '@type': 'DeclineCloakWithdrawal',
      player: 'raynor',
      order: anyOrder,
      skirmishIndex: 0,
    })
    expect(undrivenBattleCommands([withdraw, decline])).toEqual([])
  })

  it('every chooser type is classified by exactly one of the two allowlists', () => {
    for (const type of COMBAT_CHOICE_COMMAND_TYPES) {
      const driven = VIEWPORT_DRIVEN_BATTLE_COMMANDS.has(type)
      const deferred = Object.prototype.hasOwnProperty.call(PANEL_BATTLE_COMMANDS, type)
      expect(driven !== deferred, type).toBe(true)
    }
  })
})

// ── Combat step 9: the retreat's destinations (Iteration 10, milestone R.1) ────────────────────
// Own import line, own `describe` block at the bottom of this file, added ADDITIVELY per this
// file's append-only rule. Nothing above this line is touched except the two `where: 'map'`
// assertions the table move invalidated, which carry their own CORRECTION.
import { matchRetreatDestinations } from './commandBridge'

describe('matchRetreatDestinations (R.1) — one row per destination, selected from `legal`', () => {
  const retreat = (units: UnitId[], route: number | null, destAreaIndex: number): Command =>
    cmd({ '@type': 'Retreat', player: 'raynor', order: anyOrder, units, route, destAreaIndex })

  const m0 = u('marine', 0)
  const m1 = u('marine', 1)
  const m2 = u('marine', 2)

  it('collapses the unit×destination cross product `legalRetreats` emits to one row per destination', () => {
    // `LegalCommandGenerator.legalRetreats:1538-1587` enumerates
    // `combinations(ownUnits, requiredCount)` × every destination, so `legal` holds one command per
    // (unit set, destination) pair. Three unit sets over two destinations = six commands, two rows.
    const legal = [
      retreat([m0], null, 1),
      retreat([m1], null, 1),
      retreat([m2], null, 1),
      retreat([m0], null, 3),
      retreat([m1], null, 3),
      retreat([m2], null, 3),
    ]
    const { candidates } = matchRetreatDestinations(legal)
    expect(candidates.length).toBe(2)
    expect(candidates.map((c) => (c as { destAreaIndex: number }).destAreaIndex)).toEqual([1, 3])
  })

  it('SELECTS, never constructs — every row is referentially an entry in `legal`', () => {
    // The R6 invariant, pinned by identity rather than by shape: `toBe`, not `toEqual`. The opaque
    // `order`, the `route` and the `destAreaIndex` are the server's own values and cannot drift,
    // and `RetreatPicker`/`withRetreatUnits` substitutes exactly one field of this object.
    const legal = [retreat([m0], null, 1), retreat([m1], null, 1), retreat([m0], 7, 0)]
    const { candidates } = matchRetreatDestinations(legal)
    expect(candidates.length).toBe(2)
    expect(candidates[0]).toBe(legal[0]) // the FIRST seen for a destination survives the collapse
    expect(candidates[1]).toBe(legal[2])
  })

  it('a route-crossing retreat is a DIFFERENT destination from a same-planet one at the same area index', () => {
    // `matchRetreatDrop`'s own key format and its own reason: `?? 'same'` keeps `route: null`
    // distinct from route 0, which a naive `${c.route}|${c.destAreaIndex}` would fold together.
    const legal = [retreat([m0], null, 0), retreat([m0], 0, 0), retreat([m0], 1, 0)]
    expect(matchRetreatDestinations(legal).candidates.length).toBe(3)
  })

  it('distinct routes to the same area index stay distinct rows', () => {
    const legal = [retreat([m0], 4, 2), retreat([m0], 9, 2)]
    const { candidates } = matchRetreatDestinations(legal)
    expect(candidates.length).toBe(2)
    expect(candidates.map((c) => (c as { route: number | null }).route)).toEqual([4, 9])
  })

  it('is a pure filter — no `Retreat` in `legal` yields no candidates, whatever else is there', () => {
    // "No retreat is owed" needs no second predicate: `legalRetreats` returns `List.of()` outright
    // to any player who is not the side `frame.pendingRetreat()` names (`:1547-1551`), so absence
    // from `legal` IS the server's answer. Nothing here reads a step, a side, or a `pending`.
    const other = cmd({ '@type': 'ResolveSkirmish', player: 'raynor', order: anyOrder, skirmishIndex: 0 })
    expect(matchRetreatDestinations([]).candidates).toEqual([])
    expect(matchRetreatDestinations([other]).candidates).toEqual([])
  })

  it('never needs the confirm mailbox — a Retreat row is always a direct hand-off, never `openConfirmFor`', () => {
    // `Retreat` DOES declare `editable: ['unitList']`, so `commandTypeNeedsConfirm` is true and
    // `GestureMatch.needsConfirm` honestly reports it. That is exactly why `submitAndReport`
    // intercepts `Retreat` BEFORE its `commandTypeNeedsConfirm` branch and opens the in-HUD picker
    // instead (the console redirect README §5 decision 5 forbids). This test pins the tripwire: if
    // that interception is ever removed, a retreat silently starts opening the console panel.
    expect(commandTypeNeedsConfirm('Retreat')).toBe(true)
    expect(matchRetreatDestinations([retreat([m0], null, 1)]).needsConfirm).toBe(true)
  })
})

// ── Combat step 9: is a destination's retreat UNAMBIGUOUS? ── REMOVED (retreat task) ──────────
// `retreatDestinationCandidates` and its whole block are deleted with the in-combat retreat
// destination pick they served (*"Retreating should only be happening via the map (drag and
// drop)"*). `matchRetreatDrop` (the surviving map drag) and `matchRetreatDestinations` (still the
// "does this seat owe a retreat" gate) keep their own blocks above, untouched.


// ── Combat step 7: the cloak withdrawal's destination + decline (this task) ────────────────────
import {
  matchCloakWithdrawalDestinations,
  matchCloakWithdrawalDecline,
  cloakWithdrawalDestinationCandidates,
} from './commandBridge'

describe("matchCloakWithdrawalDestinations / matchCloakWithdrawalDecline (this task) — selected from `legal`, never constructed", () => {
  const withdraw = (destAreaIndex: number, player = 'raynor'): Command =>
    cmd({ '@type': 'WithdrawCloakedUnit', player, order: anyOrder, skirmishIndex: 3, destAreaIndex })
  const decline = (player = 'raynor'): Command =>
    cmd({ '@type': 'DeclineCloakWithdrawal', player, order: anyOrder, skirmishIndex: 3 })

  it('one row per offered area — no route/unit-combination dimension to collapse, unlike Retreat', () => {
    const w1 = withdraw(1)
    const w2 = withdraw(2)
    const { candidates } = matchCloakWithdrawalDestinations([w1, w2])
    expect(candidates).toHaveLength(2)
    // `toBe`, not `toEqual`: selected, never constructed.
    expect(candidates[0]).toBe(w1)
    expect(candidates[1]).toBe(w2)
  })

  it('the decline is at most one, selected by identity', () => {
    const d = decline()
    const { candidates } = matchCloakWithdrawalDecline([withdraw(1), d])
    expect(candidates).toHaveLength(1)
    expect(candidates[0]).toBe(d)
  })

  it('both are `[]` when `legal` offers neither — the whole of "nothing is owed right now"', () => {
    expect(matchCloakWithdrawalDestinations([]).candidates).toEqual([])
    expect(matchCloakWithdrawalDecline([]).candidates).toEqual([])
    const other = cmd({ '@type': 'ResolveSkirmish', player: 'raynor', order: anyOrder, skirmishIndex: 0 })
    expect(matchCloakWithdrawalDestinations([other]).candidates).toEqual([])
    expect(matchCloakWithdrawalDecline([other]).candidates).toEqual([])
  })

  it('neither carries an editable aspect — the confirm mailbox is never involved', () => {
    expect(matchCloakWithdrawalDestinations([withdraw(1)]).needsConfirm).toBe(false)
    expect(matchCloakWithdrawalDecline([decline()]).needsConfirm).toBe(false)
    // The tripwire half, read against REAL production COMMAND_SPECS.
    expect(commandTypeNeedsConfirm('WithdrawCloakedUnit')).toBe(false)
    expect(commandTypeNeedsConfirm('DeclineCloakWithdrawal')).toBe(false)
  })
})

describe('cloakWithdrawalDestinationCandidates (this task) — the same predicate drives the highlight and the click', () => {
  const withdraw = (destAreaIndex: number): Command =>
    cmd({ '@type': 'WithdrawCloakedUnit', player: 'raynor', order: anyOrder, skirmishIndex: 3, destAreaIndex })

  it('exactly the legal command landing on this area, by identity', () => {
    const w1 = withdraw(1)
    const w2 = withdraw(2)
    const hit = cloakWithdrawalDestinationCandidates([w1, w2], 2)
    expect(hit).toHaveLength(1)
    expect(hit[0]).toBe(w2)
  })

  it('`[]` for an area not on offer — the highlight predicate', () => {
    expect(cloakWithdrawalDestinationCandidates([withdraw(1)], 5)).toEqual([])
  })

  it('`[]` when nothing in `legal` is a `WithdrawCloakedUnit` at all', () => {
    const other = cmd({ '@type': 'DeclineCloakWithdrawal', player: 'raynor', order: anyOrder, skirmishIndex: 3 })
    expect(cloakWithdrawalDestinationCandidates([other], 1)).toEqual([])
  })

  it('the ordinary case: exactly one candidate for the offered area', () => {
    // `legalWithdrawCloakedUnits`'s own loop tries each area index once
    // (`LegalCommandGenerator.java:1397-1403`), so `legal` can never actually hold two
    // `WithdrawCloakedUnit`s for the same area — this pure function does not enforce that
    // invariant itself (it is a plain filter), but the ordinary case it is built to serve always
    // has exactly one, which is the fact `liveGestures.submitCloakWithdrawalClick` relies on to
    // submit directly with no chooser fallback.
    expect(cloakWithdrawalDestinationCandidates([withdraw(1)], 1)).toHaveLength(1)
  })
})

// ── Iteration 11, M7: the Event card unit gift (doc `.../iteration11/03-resolution-kinds/ ────────
//    01-gainUnits.md`) ─────────────────────────────────────────────────────────────────────────
// Own import line, own `describe` blocks at the BOTTOM of this file, added ADDITIVELY per this
// file's append-only rule while sibling milestones append their own tests concurrently. Nothing
// above this line is touched.
import { grantedUnitOptionIndexesFromLegal, matchGainUnitsChoice } from './commandBridge'
import { uiEventCardId } from './projection/projectCatalog'

/** One `PlayEventCard` offering ONE `GainUnitsChoice` — the shape the engine's `gainUnitsChoices`
 *  emits, one candidate per (printed option × friendly-or-empty area). `planet` is the ENGINE id
 *  (`antiga_prime`), which is what the wire carries; the matcher maps it to the ui id itself. */
const giftCard = (
  card: number,
  optionIndex: number,
  planet: string,
  areaIndex: number,
  extraResolutions: unknown[] = [],
): Command =>
  cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [card],
    resolutions: [
      ...extraResolutions,
      { key: card, value: { '@kind': 'GainUnitsChoice', optionIndex, planet, areaIndex } },
    ],
  })

describe('matchGainUnitsChoice (iteration 11 M7, doc 03-resolution-kinds/01-gainUnits.md)', () => {
  const SCOUTING_PARTY = uiEventCardId(20)

  it('selects the offered PlayEventCard for that card/option/area, never constructs one', () => {
    const offered = giftCard(20, 1, 'tarsonis', 2)
    const m = matchGainUnitsChoice([giftCard(20, 0, 'tarsonis', 2), offered], {
      cardId: SCOUTING_PARTY,
      optionIndex: 1,
      toUiPlanetId: 'tarsonis',
      toAreaIndex: 2,
    })
    expect(m.candidates).toHaveLength(1)
    expect(m.candidates[0]).toBe(offered) // same object identity — selection, not construction
  })

  it('translates the engine planet id to the ui one it is matched against', () => {
    // `antiga_prime` on the wire is `antigaprime` everywhere in `scene/**` — the drop reports the
    // latter, and nothing in this repo rewrites the wire value.
    const offered = giftCard(20, 0, 'antiga_prime', 0)
    const m = matchGainUnitsChoice([offered], {
      cardId: SCOUTING_PARTY,
      optionIndex: 0,
      toUiPlanetId: 'antigaprime',
      toAreaIndex: 0,
    })
    expect(m.candidates[0]).toBe(offered)
  })

  it('a wrong areaIndex selects nothing (the drop is refused through the ordinary path)', () => {
    const legal = [giftCard(20, 0, 'tarsonis', 2)]
    expect(
      matchGainUnitsChoice(legal, {
        cardId: SCOUTING_PARTY,
        optionIndex: 0,
        toUiPlanetId: 'tarsonis',
        toAreaIndex: 3,
      }).candidates,
    ).toHaveLength(0)
  })

  it('a wrong planet, option or card selects nothing either', () => {
    const legal = [giftCard(20, 0, 'tarsonis', 2)]
    const base = { cardId: SCOUTING_PARTY, optionIndex: 0, toUiPlanetId: 'tarsonis', toAreaIndex: 2 }
    expect(matchGainUnitsChoice(legal, { ...base, toUiPlanetId: 'braken' }).candidates).toHaveLength(0)
    expect(matchGainUnitsChoice(legal, { ...base, optionIndex: 1 }).candidates).toHaveLength(0)
    expect(matchGainUnitsChoice(legal, { ...base, cardId: uiEventCardId(21) }).candidates).toHaveLength(0)
  })

  it('offers every batch that carries the same resolution (>1 defers to the chooser)', () => {
    // `PlayEventCard.cards` is a BATCH; two distinct batches can each carry this resolution.
    const a = giftCard(20, 0, 'tarsonis', 2)
    const b = giftCard(20, 0, 'tarsonis', 2)
    const m = matchGainUnitsChoice([a, b], {
      cardId: SCOUTING_PARTY,
      optionIndex: 0,
      toUiPlanetId: 'tarsonis',
      toAreaIndex: 2,
    })
    expect(m.candidates).toEqual([a, b])
  })

  it('ignores a PlayEventCard whose resolutions are some OTHER effect', () => {
    const other = cmd({
      '@type': 'PlayEventCard',
      player: 'p1',
      cards: [20],
      resolutions: [{ key: 20, value: { '@kind': 'GainConquestPointChoice' } }],
    })
    expect(
      matchGainUnitsChoice([other], {
        cardId: SCOUTING_PARTY,
        optionIndex: 0,
        toUiPlanetId: 'tarsonis',
        toAreaIndex: 0,
      }).candidates,
    ).toHaveLength(0)
  })

  it('honestly reports needsConfirm — PlayEventCard has an editable aspect, and the caller bypasses it', () => {
    // The flag is computed truthfully (`editable: ['eventCardResolution']`); the deliberate
    // decision not to route through `openConfirmFor` lives in `submitGrantedUnitPlacement`, which
    // documents it, rather than in a lie told here.
    const m = matchGainUnitsChoice([giftCard(20, 0, 'tarsonis', 0)], {
      cardId: SCOUTING_PARTY,
      optionIndex: 0,
      toUiPlanetId: 'tarsonis',
      toAreaIndex: 0,
    })
    expect(m.needsConfirm).toBe(true)
  })

  // ── 05-testing.md §2.6's second pair: matchGainUnitsChoice vs matchBuildUnitDrop ──────────────
  // Both gestures put a unit in a planet area, through the SAME `AreaMarkers` drop targets; only
  // the command `@type` separates them. Asserted in BOTH directions, with both commands present in
  // one legal set.
  describe('disjointness from matchBuildUnitDrop, in both directions', () => {
    const wireView = {
      state: {
        flow: {
          stack: [
            {
              '@kind': 'BuildFrame',
              step: 'UNITS',
              order: order('p1', 0),
              planet: 'tarsonis',
              unitsBuilt: 0,
              baseBuilt: false,
              buildingPurchased: false,
              modulePurchased: false,
            },
          ],
        },
      },
    } as unknown as WirePlayerView

    const build = cmd({
      '@type': 'BuildUnit',
      player: 'p1',
      order: order('p1', 0),
      unit: 'terran_marine',
      areaIndex: 2,
      payment: EMPTY_PAYMENT,
      destroys: [],
    })
    const gift = giftCard(20, 0, 'tarsonis', 2)
    const legal = [build, gift]

    it('matchGainUnitsChoice sees only the PlayEventCard', () => {
      const m = matchGainUnitsChoice(legal, {
        cardId: SCOUTING_PARTY,
        optionIndex: 0,
        toUiPlanetId: 'tarsonis',
        toAreaIndex: 2,
      })
      expect(m.candidates).toEqual([gift])
    })

    it('matchBuildUnitDrop sees only the BuildUnit', () => {
      const m = matchBuildUnitDrop(legal, wireView, {
        unitDefId: 'terran_marine',
        toUiPlanetId: 'tarsonis',
        toAreaIndex: 2,
      })
      expect(m.candidates).toEqual([build])
    })
  })
})

describe('grantedUnitOptionIndexesFromLegal (iteration 11 M7)', () => {
  const SCOUTING_PARTY = uiEventCardId(20)

  it('enumerates legal only, preserves order, de-duplicates across areas and batches', () => {
    const legal = [
      giftCard(20, 0, 'tarsonis', 0),
      giftCard(20, 0, 'tarsonis', 1), // the same branch, a second destination
      giftCard(20, 2, 'braken', 0),
      giftCard(20, 1, 'tarsonis', 0),
    ]
    expect(grantedUnitOptionIndexesFromLegal(legal, SCOUTING_PARTY)).toEqual([0, 2, 1])
  })

  it('is empty for a card the server is not offering a gift for — no tile exists', () => {
    expect(grantedUnitOptionIndexesFromLegal([giftCard(20, 0, 'tarsonis', 0)], uiEventCardId(21))).toEqual([])
  })

  it('is empty for a plain BuildUnit — the two commands never bleed into each other', () => {
    const build = cmd({
      '@type': 'BuildUnit',
      player: 'p1',
      order: order('p1', 0),
      unit: 'terran_marine',
      areaIndex: 0,
      payment: EMPTY_PAYMENT,
      destroys: [],
    })
    expect(grantedUnitOptionIndexesFromLegal([build], SCOUTING_PARTY)).toEqual([])
  })

  it('reads only the entry filed under THIS card, even in a multi-card batch', () => {
    // A two-card play (Versatile Strategy) carries one resolution entry per card; the option index
    // of a sibling card is not this card's.
    const batch = cmd({
      '@type': 'PlayEventCard',
      player: 'p1',
      cards: [20, 21],
      resolutions: [
        { key: 20, value: { '@kind': 'GainUnitsChoice', optionIndex: 1, planet: 'tarsonis', areaIndex: 0 } },
        { key: 21, value: { '@kind': 'GainUnitsChoice', optionIndex: 2, planet: 'tarsonis', areaIndex: 0 } },
      ],
    })
    expect(grantedUnitOptionIndexesFromLegal([batch], SCOUTING_PARTY)).toEqual([1])
    expect(grantedUnitOptionIndexesFromLegal([batch], uiEventCardId(21))).toEqual([2])
  })
})

// ── Regrouping Step 8: the event-card matchers (Iteration 11, M3/M4) ─────────────────────────
// APPEND-ONLY section, own import block below — nothing above this line is touched.
import {
  matchDeclineEventCards,
  matchPlayEventCard,
  matchResolveDrawnEventCard,
} from './commandBridge'

describe('matchPlayEventCard / matchDeclineEventCards / matchResolveDrawnEventCard (iteration 11, M3/M4)', () => {
  const playOne = cmd({ '@type': 'PlayEventCard', player: 'p1', cards: [7], resolutions: [] })
  const playBatch = cmd({ '@type': 'PlayEventCard', player: 'p1', cards: [7, 11], resolutions: [] })
  const playOther = cmd({ '@type': 'PlayEventCard', player: 'p1', cards: [11], resolutions: [] })
  const decline = cmd({ '@type': 'DeclineEventCards', player: 'p1' })
  const drawn = cmd({ '@type': 'ResolveDrawnEventCard', player: 'p1', card: 7, resolutions: [] })

  it('selects the offered PlayEventCard for this card — by identity, not by value', () => {
    const hit = matchPlayEventCard([playOther, playOne, decline], { cardId: 7 })
    expect(hit.candidates).toHaveLength(1)
    expect(hit.candidates[0]).toBe(playOne)
  })

  it('selects a BATCH whose `cards` group merely CONTAINS this card (Versatile Strategy)', () => {
    const hit = matchPlayEventCard([playOne, playBatch], { cardId: 7 })
    expect(hit.candidates).toHaveLength(2)
    expect(hit.candidates[0]).toBe(playOne)
    expect(hit.candidates[1]).toBe(playBatch)
  })

  it('empty for a card id nothing in `legal` names', () => {
    expect(matchPlayEventCard([playOne, playBatch, drawn], { cardId: 42 }).candidates).toEqual([])
  })

  it('reports `needsConfirm` honestly — PlayEventCard carries an editable aspect', () => {
    // The caller (`liveGestures.submitEventCardOption`) deliberately does NOT route it through
    // `openConfirmFor` regardless — see that function's own doc comment and doc 01 §4.4.
    expect(commandTypeNeedsConfirm('PlayEventCard')).toBe(true)
    expect(matchPlayEventCard([playOne], { cardId: 7 }).needsConfirm).toBe(true)
  })

  it('matchDeclineEventCards selects the offered DeclineEventCards (R7 verification only)', () => {
    const hit = matchDeclineEventCards([playOne, decline])
    expect(hit.candidates).toHaveLength(1)
    expect(hit.candidates[0]).toBe(decline)
    expect(hit.needsConfirm).toBe(false)
  })

  it('matchResolveDrawnEventCard reads the SINGULAR `card` field through resolvedCardsOf', () => {
    const hit = matchResolveDrawnEventCard([playOne, drawn], { cardId: 7 })
    expect(hit.candidates).toHaveLength(1)
    expect(hit.candidates[0]).toBe(drawn)
    expect(matchResolveDrawnEventCard([drawn], { cardId: 11 }).candidates).toEqual([])
  })

  // 05-testing.md §2.6's third pair. Post-`cf028d6` the SAME card can be offered under BOTH
  // `@type`s at once, and those are two different offers that must not merge.
  it('DISJOINTNESS, both directions: one legal set offering the same card under both @types', () => {
    const legal = [playOne, drawn]
    const asPlay = matchPlayEventCard(legal, { cardId: 7 })
    const asDrawn = matchResolveDrawnEventCard(legal, { cardId: 7 })
    expect(asPlay.candidates).toHaveLength(1)
    expect(asPlay.candidates[0]).toBe(playOne)
    expect(asDrawn.candidates).toHaveLength(1)
    expect(asDrawn.candidates[0]).toBe(drawn)
    expect(asPlay.candidates[0]).not.toBe(asDrawn.candidates[0])
  })

  it('neither matcher ever sees a DeclineEventCards', () => {
    expect(matchPlayEventCard([decline], { cardId: 7 }).candidates).toEqual([])
    expect(matchResolveDrawnEventCard([decline], { cardId: 7 }).candidates).toEqual([])
  })
})

// ── Iteration 12, M7 — Surprise Assault: RelocateUnitsChoice (doc
//    `.../iteration12/04-milestones.md` §2 Wave 3, `07-implementation-seams.md` §§1-3) ────────────
// APPEND-ONLY section, own import line — nothing above this line is touched.

import { matchRelocateUnitsDrop } from './commandBridge'

describe('matchRelocateUnitsDrop (Iteration 12, M7 — Surprise Assault)', () => {
  const index = makeIndex() // 'ug-tarsonis-a0-p1' → [marine 0, marine 1]

  /** One legal `PlayEventCard`/`ResolveDrawnEventCard` carrying a `RelocateUnitsChoice`. */
  const relocate = (
    card: number,
    units: UnitId[],
    planet: string,
    areaIndex: number,
    type: 'PlayEventCard' | 'ResolveDrawnEventCard' = 'PlayEventCard',
  ): Command =>
    type === 'PlayEventCard'
      ? cmd({
          '@type': 'PlayEventCard',
          player: 'p1',
          cards: [card],
          resolutions: [{ key: card, value: { '@kind': 'RelocateUnitsChoice', units, planet, areaIndex } }],
        })
      : cmd({
          '@type': 'ResolveDrawnEventCard',
          player: 'p1',
          card,
          resolutions: [{ key: card, value: { '@kind': 'RelocateUnitsChoice', units, planet, areaIndex } }],
        })

  const gesture = (over: Partial<Parameters<typeof matchRelocateUnitsDrop>[2]> = {}) => ({
    groupId: 'ug-tarsonis-a0-p1',
    toUiPlanetId: 'tarsonis',
    toAreaIndex: 1,
    ...over,
  })

  it('matches (membership, not identity) and REWRITES units wholesale to the dragged group — the composed-submit identity rule', () => {
    // The server offered marine 0 + ghost 3; the drag names the WHOLE group at 'ug-tarsonis-a0-p1'
    // (marine 0, marine 1). Marine 0's membership is enough to decide this IS a relocation —
    // exactly `matchRetreatDrop`'s own "membership, not identity" rule — and the submitted
    // command carries the dragged group, not the server's own offered subset.
    const offered = relocate(7, [u('marine', 0), u('ghost', 3)], 'tarsonis', 1)
    const m = matchRelocateUnitsDrop([offered], index, gesture())

    expect(m.candidates).toHaveLength(1)
    const submitted = m.candidates[0] as unknown as {
      '@type': string
      player: string
      cards: number[]
      resolutions: MapEntry<number, EventCardResolution>[]
    }
    // Composed-submit identity rule (07-implementation-seams.md §3 step 5): every field but
    // `resolutions` is `toBe`-identical to the carrier — the SAME shape `withRetreatUnits`/
    // `withResolutionPayment` are tested with.
    expect(submitted['@type']).toBe('PlayEventCard')
    expect(submitted.player).toBe((offered as unknown as { player: string }).player)
    expect(submitted.cards).toBe((offered as unknown as { cards: number[] }).cards) // same array reference
    expect(submitted.resolutions).not.toBe((offered as unknown as { resolutions: unknown }).resolutions)
    expect(submitted.resolutions).toEqual([
      { key: 7, value: { '@kind': 'RelocateUnitsChoice', units: [u('marine', 0), u('marine', 1)], planet: 'tarsonis', areaIndex: 1 } },
    ])
  })

  it('narrows to the ONE dragged unit when memberIndex is given, instead of the whole group', () => {
    const offered = relocate(7, [u('marine', 0), u('marine', 1)], 'tarsonis', 1)
    const m = matchRelocateUnitsDrop([offered], index, gesture({ memberIndex: 1 }))
    expect(m.candidates).toHaveLength(1)
    const value = (m.candidates[0] as unknown as { resolutions: MapEntry<number, EventCardResolution>[] })
      .resolutions[0]!.value as { units: UnitId[] }
    expect(value.units).toEqual([u('marine', 1)])
  })

  it('matches a ResolveDrawnEventCard exactly like a PlayEventCard', () => {
    const offered = relocate(7, [u('marine', 0)], 'tarsonis', 1, 'ResolveDrawnEventCard')
    const m = matchRelocateUnitsDrop([offered], index, gesture())
    expect(m.candidates).toHaveLength(1)
    expect((m.candidates[0] as unknown as { '@type': string })['@type']).toBe('ResolveDrawnEventCard')
  })

  it('does not match when the destination area differs', () => {
    const offered = relocate(7, [u('marine', 0)], 'tarsonis', 2)
    expect(matchRelocateUnitsDrop([offered], index, gesture({ toAreaIndex: 1 })).candidates).toHaveLength(0)
  })

  it('does not match when the destination planet differs', () => {
    const offered = relocate(7, [u('marine', 0)], 'braken', 1)
    expect(matchRelocateUnitsDrop([offered], index, gesture({ toUiPlanetId: 'tarsonis' })).candidates).toHaveLength(0)
  })

  it('does not match when NEITHER dragged unit is named by the offered candidate', () => {
    // The dragged group is marine 0 / marine 1; the server offered a relocation for ghost 3 only.
    const offered = relocate(7, [u('ghost', 3)], 'tarsonis', 1)
    expect(matchRelocateUnitsDrop([offered], index, gesture()).candidates).toHaveLength(0)
  })

  it('is empty for an unknown group id', () => {
    const offered = relocate(7, [u('marine', 0)], 'tarsonis', 1)
    expect(
      matchRelocateUnitsDrop([offered], index, gesture({ groupId: 'ug-nope-a0-p1' })).candidates,
    ).toHaveLength(0)
  })

  it('reports needsConfirm — PlayEventCard/ResolveDrawnEventCard carry the eventCardResolution editable aspect', () => {
    const offered = relocate(7, [u('marine', 0)], 'tarsonis', 1)
    expect(matchRelocateUnitsDrop([offered], index, gesture()).needsConfirm).toBe(true)
  })

  // The single most important test in this milestone (04-milestones.md §2.6's M7 "done when" row):
  // seeding a `RelocateUnitsChoice` into `legal` must leave the three OTHER `UNIT_DROP_MATCHERS`
  // entries' candidates byte-for-byte unchanged — the iteration-11 M3×M7 defect class, where two
  // individually-correct surfaces each read the same `legal` fact and neither knew about the other.
  it('DISJOINTNESS: seeding a RelocateUnitsChoice into `legal` leaves the three existing UNIT_DROP_MATCHERS entries unchanged', () => {
    const moveCmd = cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('marine', 0), destAreaIndex: 1 })
    const retreatCmd = cmd({
      '@type': 'Retreat',
      player: 'p1',
      order: order('p1', 0),
      units: [u('marine', 0)],
      route: null,
      destAreaIndex: 1,
    })
    const recallCmd = cmd({
      '@type': 'UseRecall',
      player: 'p1',
      order: order('p1', 0),
      unit: u('marine', 0),
      destAreaIndex: 1,
    })
    const relocateCmd = relocate(7, [u('marine', 0)], 'tarsonis', 1)
    const wire = { state: { flow: { stack: [{ '@kind': 'MobilizeFrame', order: order('p1', 0), planet: 'tarsonis', recallUsed: false }] } } } as unknown as WirePlayerView

    const withoutRelocate = [moveCmd, retreatCmd, recallCmd]
    const withRelocate = [...withoutRelocate, relocateCmd]
    const g = gesture()

    expect(matchUnitDrop(withRelocate, index, g).candidates).toEqual(matchUnitDrop(withoutRelocate, index, g).candidates)
    expect(
      matchRetreatDrop(withRelocate, index, { draggedUnit: u('marine', 0), sourceUiPlanetId: 'tarsonis', ...g }).candidates,
    ).toEqual(
      matchRetreatDrop(withoutRelocate, index, { draggedUnit: u('marine', 0), sourceUiPlanetId: 'tarsonis', ...g }).candidates,
    )
    expect(
      matchRecallDrop(withRelocate, wire, { draggedUnit: u('marine', 0), ...g }).candidates,
    ).toEqual(matchRecallDrop(withoutRelocate, wire, { draggedUnit: u('marine', 0), ...g }).candidates)

    // …and, in the other direction, `matchRelocateUnitsDrop` itself never surfaces a
    // MoveUnit/Retreat/UseRecall — disjoint by `@type` in both directions.
    const relocateMatches = matchRelocateUnitsDrop(withRelocate, index, g).candidates
    expect(relocateMatches).toHaveLength(1)
    expect(relocateMatches.every((c) => c['@type'] === 'PlayEventCard' || c['@type'] === 'ResolveDrawnEventCard')).toBe(true)
  })
})

// ── Combat step 2: the card-bearing start-of-battle abilities ─────────────────────────────────
// Own import line, own `describe` block at the bottom of this file, added ADDITIVELY per this
// file's append-only rule. Nothing above this line is touched: the union-equality drift alarm and
// the disjointness alarm both still pass unedited, because the four types MOVED between the two
// tables rather than being added to or removed from their union.
import { matchStartOfBattleAbilities } from './commandBridge'

describe('step 2’s four card-bearing abilities are viewport-driven, not console-only', () => {
  const FOUR = [
    'UseStartOfBattleAbility',
    'UseConsume',
    'UseEventCardStartOfBattleAbility',
    'UseRetreatEventCard',
  ] as const

  it.each(FOUR)('%s is in VIEWPORT_DRIVEN_BATTLE_COMMANDS and not in CONSOLE_ONLY', (type) => {
    // ⚠ CORRECTION. All four used to be CONSOLE_ONLY, on the grounds that they *"carry a
    // payment/card choice the console's editor owns"*. The CARD choice is now this viewport's own
    // (`hud/combat/CombatStartOfBattleAbilities.tsx`, one tile per legal command); the payment
    // choice deliberately is not, and the one consequence of that is recorded in
    // `live/startOfBattleAbilities.ts`'s header.
    expect(VIEWPORT_DRIVEN_BATTLE_COMMANDS.has(type)).toBe(true)
    expect(Object.prototype.hasOwnProperty.call(PANEL_BATTLE_COMMANDS, type)).toBe(false)
  })

  it('a legal start-of-battle ability therefore never lights the stall banner', () => {
    // The end-to-end consequence, asserted through the function `CombatCommands.tsx` actually calls
    // — so a future re-classification cannot pass the row-level assertions above while still
    // printing "use the console panel" beside a working tile. This is the defect that was on
    // screen: at step 2 the banner was ALSO suppressed by the arm-2 filter (Pass always makes
    // `combatHasDrivableAction()` true there), so the player saw neither a tile nor a pointer.
    const legal = [
      cmd({ '@type': 'UseStartOfBattleAbility', player: 'raynor', order: anyOrder, ability: 7, payment: EMPTY_PAYMENT }),
      cmd({ '@type': 'UseConsume', player: 'raynor', order: anyOrder, ability: 9, unitToDestroy: null }),
      cmd({ '@type': 'UseEventCardStartOfBattleAbility', player: 'raynor', order: anyOrder, card: 12 }),
      cmd({ '@type': 'UseRetreatEventCard', player: 'raynor', order: anyOrder, card: 3, destAreaIndex: 1 }),
    ]
    expect(undrivenBattleCommands(legal)).toEqual([])
  })

  it('matchStartOfBattleAbilities selects the server’s own commands, verbatim and in order', () => {
    const a = cmd({ '@type': 'UseStartOfBattleAbility', player: 'raynor', order: anyOrder, ability: 7, payment: EMPTY_PAYMENT })
    const b = cmd({ '@type': 'UseEventCardStartOfBattleAbility', player: 'raynor', order: anyOrder, card: 12 })
    const pass = cmd({ '@type': 'PassStartOfBattleAbilities', player: 'raynor', order: anyOrder })
    const { candidates } = matchStartOfBattleAbilities([pass, a, b], {})
    // `toBe` per element: these are the exact objects out of `legal`, never rebuilt.
    expect(candidates).toHaveLength(2)
    expect(candidates[0]).toBe(a)
    expect(candidates[1]).toBe(b)
  })

  it('offers nothing when `legal` holds no ability — Pass alone is not a tile', () => {
    const pass = cmd({ '@type': 'PassStartOfBattleAbilities', player: 'raynor', order: anyOrder })
    expect(matchStartOfBattleAbilities([pass], {}).candidates).toEqual([])
    expect(matchStartOfBattleAbilities([], {}).candidates).toEqual([])
  })

  it('needsConfirm is honestly true for the payment-bearing type — the caller ignores it on purpose', () => {
    // `COMMAND_SPECS.UseStartOfBattleAbility.editable === ['payment']`, so the shared `match()`
    // reports `needsConfirm`. `liveGestures.submitCombatStartOfBattleAbility` deliberately does NOT
    // route through the console confirm flow — same documented reason `matchPurchaseTechnology`'s
    // caller gives. Pinned so the honesty of the flag and the deliberateness of ignoring it stay
    // two separate, visible facts.
    const a = cmd({ '@type': 'UseStartOfBattleAbility', player: 'raynor', order: anyOrder, ability: 7, payment: EMPTY_PAYMENT })
    expect(matchStartOfBattleAbilities([a], {}).needsConfirm).toBe(true)
    const b = cmd({ '@type': 'UseEventCardStartOfBattleAbility', player: 'raynor', order: anyOrder, card: 12 })
    expect(matchStartOfBattleAbilities([b], {}).needsConfirm).toBe(false)
  })
})

// ── Setup: matchChooseLeadershipCard (`SET-BW-075`) ─────────────────────────────────────────
describe('matchChooseLeadershipCard', () => {
  const covert = cmd({
    '@type': 'ChooseLeadershipCard',
    player: 'p1',
    card: { faction: 'RAYNOR', stage: 'I', index: 0 },
    resolution: null,
  })
  const raiders = cmd({
    '@type': 'ChooseLeadershipCard',
    player: 'p1',
    card: { faction: 'RAYNOR', stage: 'I', index: 2 },
    resolution: null,
  })
  const legal = [covert, raiders, cmd({ '@type': 'ChooseFaction', player: 'p1', faction: 'RAYNOR' })]

  it('selects only the legal ChooseLeadershipCard naming the exact {faction, stage, index}', () => {
    const m = matchChooseLeadershipCard(legal, { faction: 'RAYNOR', stage: 'I', index: 2 })
    expect(m.candidates).toHaveLength(1)
    expect(m.candidates[0]).toBe(raiders)
    expect(m.needsConfirm).toBe(false)
  })

  it('is empty for a card the server did not offer — another index, stage or faction, or nothing legal', () => {
    expect(matchChooseLeadershipCard(legal, { faction: 'RAYNOR', stage: 'I', index: 1 }).candidates).toHaveLength(0)
    expect(matchChooseLeadershipCard(legal, { faction: 'RAYNOR', stage: 'II', index: 0 }).candidates).toHaveLength(0)
    expect(matchChooseLeadershipCard(legal, { faction: 'MENGSK', stage: 'I', index: 0 }).candidates).toHaveLength(0)
    expect(matchChooseLeadershipCard([], { faction: 'RAYNOR', stage: 'I', index: 0 }).candidates).toHaveLength(0)
  })

  it('never constructs a command — the candidate is the legal entry itself, verbatim', () => {
    expect(matchChooseLeadershipCard(legal, { faction: 'RAYNOR', stage: 'I', index: 0 }).candidates[0]).toBe(covert)
  })
})

// ── Psi-Disruptor: planet click and retreat drag ────────────────────────────────────────────────
import { matchPsiDisruptorPlanetClick, matchPsiDisruptorRetreatDrop } from './commandBridge'

describe('matchPsiDisruptorPlanetClick', () => {
  it('selects the ChoosePsiDisruptorPlanet naming the clicked planet, mapping ui→engine id', () => {
    const index = makeIndex()
    const legal = [
      cmd({ '@type': 'ChoosePsiDisruptorPlanet', player: 'p1', planet: 'antiga_prime' }),
      cmd({ '@type': 'ChoosePsiDisruptorPlanet', player: 'p1', planet: 'tarsonis' }),
    ]
    const m = matchPsiDisruptorPlanetClick(legal, index, { uiPlanetId: 'antigaprime' })
    expect(m.candidates).toEqual([legal[0]])
    expect(matchPsiDisruptorPlanetClick(legal, index, { uiPlanetId: 'braken' }).candidates).toEqual([])
  })
})

describe('matchPsiDisruptorRetreatDrop', () => {
  const index = makeIndex()
  const units = [u('marine', 0), u('marine', 1)]
  const retreat = (route: number, destAreaIndex: number) =>
    cmd({ '@type': 'RetreatFromPsiDisruptor', player: 'p1', units, route, destAreaIndex })
  const gesture = (over: Partial<Parameters<typeof matchPsiDisruptorRetreatDrop>[2]> = {}) => ({
    draggedUnit: u('marine', 1) as UnitId | undefined,
    sourceUiPlanetId: 'tarsonis' as string | undefined,
    toUiPlanetId: 'braken',
    toAreaIndex: 1,
    ...over,
  })

  it('matches the offer whose route reaches the drop planet and whose area is the drop area', () => {
    // Route 10 is `route-tarsonis-braken`; route 11 is `route-tarsonis-halcyon` (see makeIndex).
    const legal = [retreat(10, 1), retreat(10, 2), retreat(11, 1)]
    expect(matchPsiDisruptorRetreatDrop(legal, index, gesture()).candidates).toEqual([legal[0]])
    expect(matchPsiDisruptorRetreatDrop(legal, index, gesture({ toAreaIndex: 2 })).candidates).toEqual([legal[1]])
  })

  it('ignores a drop back onto the source planet and a unit that is not retreating', () => {
    const legal = [retreat(10, 1)]
    expect(
      matchPsiDisruptorRetreatDrop(legal, index, gesture({ toUiPlanetId: 'tarsonis' })).candidates,
    ).toEqual([])
    expect(
      matchPsiDisruptorRetreatDrop(legal, index, gesture({ draggedUnit: u('marine', 5) })).candidates,
    ).toEqual([])
  })

  it('submits the units exactly as offered — the drag never rewrites them', () => {
    const legal = [retreat(10, 1)]
    const [only] = matchPsiDisruptorRetreatDrop(legal, index, gesture()).candidates
    expect(only).toBe(legal[0])
  })
})
